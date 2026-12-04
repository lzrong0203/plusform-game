// 撿回來的暑假作業（故事 A）：地上會飄的紙片、攤開來看的作業頁、角落那個「不是主角畫的」漩渦。
// 漩渦用程式畫，不畫進圖裡：一張比一張清楚要能精準控制（研究：story_research.md 第 5 節「謎團與揭曉」、風險 4）。
import Phaser from 'phaser';
import type { PageDef } from '../core/data';
import { reducedMotion } from '../input';
import { session } from '../session';
import type { Theme } from '../theme';
import { RES, viewSize } from './view';
import { BAND, uiOffset } from './widgets';

/** 每張作業下面那行小孩寫的字（主角暑假前畫的，跟颱風無關） */
const KID_LINE: Record<string, string> = {
  page1: '阿嬤家前面是稻田，阿橘最喜歡睡在門口。',
  page2: '竹林裡的小橋，走起來會搖。',
  page3: '廟口的石獅子嘴巴裡有一顆球，拿不出來。',
};

const PENCIL = 0x4f5d7a;

/** 地上的紙片（還沒撿的作業）：白紙上幾條蠟筆線，會輕輕飄 */
export function paperTexture(scene: Phaser.Scene) {
  const key = 'paper_scrap';
  if (scene.textures.exists(key)) return key;
  const w = 22 * RES, h = 28 * RES, k = RES;
  const g = scene.make.graphics({}, false);
  g.fillStyle(0x000000, 0.25).fillRect(2 * k, 3 * k, w - 2 * k, h - 3 * k);
  g.fillStyle(0xfbf7ec, 1).fillRect(0, 0, w - 2 * k, h - 3 * k);
  g.lineStyle(1 * k, 0xd8cfb8, 1).strokeRect(0, 0, w - 2 * k, h - 3 * k);
  const lines: [number, number][] = [[0xd2553f, 5], [0x5aa05a, 10], [0x4a7fc0, 15]];
  for (const [c, y] of lines) g.lineStyle(1.6 * k, c, 0.9).lineBetween(4 * k, y * k, (w - 7 * k), (y + 1.5) * k);
  g.lineStyle(1 * k, 0xb9c9e0, 1).lineBetween(3 * k, 20 * k, w - 5 * k, 20 * k);
  g.generateTexture(key, w, h);
  g.destroy();
  return key;
}

/** 地上一張還沒撿的作業：放在格子中間，輕輕飄（減少動態時不動） */
export function makePaper(scene: Phaser.Scene, x: number, y: number) {
  const s = scene.add.image(x, y, paperTexture(scene)).setScale(1 / RES).setDepth(0.6).setAngle(-12);
  if (!reducedMotion()) {
    scene.tweens.add({ targets: s, angle: 10, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    scene.tweens.add({ targets: s, y: y - 3, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
  }
  return s;
}

/**
 * 漩渦：從中心往外畫的螺線。level 1 淡淡的小漩渦；2 大一點、多兩個點像眼睛；3 更大更清楚；4 一大一小兩個。
 * g 已經放在漩渦中心（容器裡），這裡只畫線。
 */
export function drawSwirl(g: Phaser.GameObjects.Graphics, level: number, scale = 1) {
  const spec = [
    { r: 13, turns: 1.6, a: 0.55, w: 1.8 },
    { r: 18, turns: 2.1, a: 0.68, w: 2 },
    { r: 26, turns: 2.5, a: 0.9, w: 2.4 },
    { r: 26, turns: 2.5, a: 0.92, w: 2.4 },
  ][Math.min(4, Math.max(1, level)) - 1];
  const one = (cx: number, cy: number, r: number, eyes: boolean) => {
    g.lineStyle(spec.w * scale, PENCIL, spec.a);
    g.beginPath();
    const n = 64, th = spec.turns * Math.PI * 2;
    for (let i = 0; i <= n; i++) {
      const t = i / n, ang = -t * th; // 逆時針（北半球的颱風也是逆時針）
      const rr = r * t * scale;
      const px = cx + Math.cos(ang) * rr, py = cy + Math.sin(ang) * rr;
      if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
    }
    g.strokePath();
    if (eyes) {
      g.fillStyle(PENCIL, spec.a);
      g.fillCircle(cx - r * 0.28 * scale, cy - r * 0.18 * scale, Math.max(1.6, r * 0.09) * scale);
      g.fillCircle(cx + r * 0.22 * scale, cy - r * 0.2 * scale, Math.max(1.6, r * 0.09) * scale);
    }
  };
  if (level >= 4) { one(-14, 4, spec.r, true); one(spec.r + 4, -6, spec.r * 0.5, true); }
  else one(0, 0, spec.r, level >= 2);
}

/**
 * 攤開一張作業：畫面變暗，作業紙放在對話框上面，角落有漩渦。回傳關掉的函式。
 * 介面元件一律 scrollFactor 0（地圖場景的介面鏡頭只拍這些）。
 */
export function openPage(scene: Phaser.Scene, _theme: Theme, p: PageDef) {
  const o = uiOffset(scene);
  const { width: W, height: H } = viewSize(scene);
  // 變暗的那層在對話框下面（900）；作業紙在選單、資訊框（1090）上面（1095，跟對話框不重疊）
  const dim = scene.add.rectangle(0, 0, W, H, 0x000000, 0.55).setOrigin(0).setDepth(900).setScrollFactor(0);
  const c = scene.add.container(o.x, o.y).setDepth(1095).setScrollFactor(0);

  // 作業紙：上面一行標題、中間是圖、下面一行小孩寫的字
  const top = 12, bottom = BAND.y - 12;
  const cardH = bottom - top;
  const head = 34, foot = 42, pad = 12;
  const tex = session.tex(p.image);
  const src = scene.textures.get(tex).getSourceImage() as { width: number; height: number };
  const picH = cardH - head - foot - pad;
  const picW = Math.round(picH * (src.width / src.height));
  const cardW = picW + pad * 2;
  const card = scene.add.container(480, top + cardH / 2).setAngle(reducedMotion() ? 0 : -1.2);
  c.add(card);
  const g = scene.add.graphics();
  g.fillStyle(0x000000, 0.3).fillRect(-cardW / 2 + 5, -cardH / 2 + 7, cardW, cardH);
  g.fillStyle(0xfbf7ec, 1).fillRect(-cardW / 2, -cardH / 2, cardW, cardH);
  g.lineStyle(1, 0xd8cfb8, 1).strokeRect(-cardW / 2, -cardH / 2, cardW, cardH);
  // 下面的橫線
  g.lineStyle(1.5, 0xb9c9e0, 1).lineBetween(-cardW / 2 + pad, cardH / 2 - 10, cardW / 2 - pad, cardH / 2 - 10);
  card.add(g);
  const kid = { fontFamily: 'Huninn, sans-serif', color: '#3d4a66', resolution: RES * 1.5 };
  const nums = ['一', '二', '三', '四', '五', '六', '七', '八'];
  card.add(scene.add.text(-cardW / 2 + pad + 4, -cardH / 2 + 6, `我的家鄉（${nums[p.n - 1] ?? p.n}）　${p.title}`, { ...kid, fontSize: '21px' }));
  const picY = -cardH / 2 + head;
  card.add(scene.add.image(0, picY, tex).setOrigin(0.5, 0).setDisplaySize(picW, picH));
  const line = scene.add.text(-cardW / 2 + pad + 4, cardH / 2 - 12, KID_LINE[p.id] ?? '', { ...kid, fontSize: '19px' }).setOrigin(0, 1);
  const room = cardW - pad * 2 - 8;
  if (line.width > room) line.setScale(room / line.width); // 字太多就縮小，不要超出紙
  card.add(line);

  // 漩渦：放在圖上空白的天空（pages.json 的 swirlAt）
  const sw = scene.add.graphics().setPosition(-picW / 2 + picW * p.swirlAt[0], picY + picH * p.swirlAt[1]);
  drawSwirl(sw, p.swirl);
  card.add(sw);

  if (!reducedMotion()) {
    c.setAlpha(0); dim.setAlpha(0);
    card.setScale(0.9);
    scene.tweens.add({ targets: [c, dim], alpha: 1, duration: 180 });
    scene.tweens.add({ targets: card, scale: 1, duration: 260, ease: 'Back.out' });
    // 漩渦慢慢浮出來，讓人注意到角落
    sw.setAlpha(0);
    scene.tweens.add({ targets: sw, alpha: 1, delay: 450, duration: 700 });
  }
  return () => { c.destroy(); dim.destroy(); };
}
