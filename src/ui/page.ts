// 撿回來的暑假作業（故事 A）：地上會飄的紙片、攤開來看的作業頁、角落那個「不是主角畫的」漩渦。
// 漩渦用程式畫，不畫進圖裡：一張比一張清楚要能精準控制（研究：story_research.md 第 5 節「謎團與揭曉」、風險 4）。
import Phaser from 'phaser';
import type { PageDef } from '../core/data';
import { reducedMotion } from '../input';
import { session } from '../session';
import { sfx } from '../sfx';
import type { Theme } from '../theme';
import { RES, viewSize } from './view';
import { BAND, uiOffset } from './widgets';

/** 每張作業下面那行小孩寫的字（主角暑假前畫的，跟颱風無關）。第五張她還沒畫，回來的時候已經畫好了，下面那行還空著 */
export const kidLine = (id: string) => KID_LINE[id] ?? '';
const KID_LINE: Record<string, string> = {
  page1: '阿嬤家前面是稻田，阿橘最喜歡睡在門口。',
  page2: '竹林裡的小橋，走起來會搖。',
  page3: '廟口的石獅子嘴巴裡有一顆球，拿不出來。',
  page4: '茶園的阿婆採茶好快，我和阿明比賽爬到最上面。',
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

/** 紙下面的光暈：中間亮、往外淡掉 */
function glowTexture(scene: Phaser.Scene) {
  const key = 'paper_glow';
  if (scene.textures.exists(key)) return key;
  const r = 26 * RES;
  const g = scene.make.graphics({}, false);
  for (let i = 12; i >= 1; i--) g.fillStyle(0xfff6d2, 0.1).fillCircle(r, r, (r * i) / 12);
  g.generateTexture(key, r * 2, r * 2);
  g.destroy();
  return key;
}

/** 一閃一閃的小星星（四個尖角） */
function sparkleTexture(scene: Phaser.Scene) {
  const key = 'paper_sparkle';
  if (scene.textures.exists(key)) return key;
  const r = 7 * RES, k = RES;
  const g = scene.make.graphics({}, false);
  g.fillStyle(0xffffff, 1);
  g.fillTriangle(r, 0, r - 1.6 * k, r, r + 1.6 * k, r).fillTriangle(r, 2 * r, r - 1.6 * k, r, r + 1.6 * k, r);
  g.fillTriangle(0, r, r, r - 1.6 * k, r, r + 1.6 * k).fillTriangle(2 * r, r, r, r - 1.6 * k, r, r + 1.6 * k);
  g.generateTexture(key, r * 2, r * 2);
  g.destroy();
  return key;
}

/**
 * 地上一張還沒撿的作業：放在格子中間，輕輕飄；下面有一圈光、偶爾閃一下（盲測 v0.2.1：紙太小、沒提示，容易錯過）。
 * 減少動態時不飄、不閃，光暈還在。光暈和星星跟著紙顯示／消失。
 */
/** 地上撿得起來的東西：作業紙，或給了 art（v1.1 被風吹走的斗笠、木牌…）就畫那張圖，寬 size 個設計單位。一樣發光、輕輕晃 */
export function makePaper(scene: Phaser.Scene, x: number, y: number, art?: string, size = 40) {
  const item = !!art && scene.textures.exists(art);
  const s = item ? scene.add.image(x, y, art) : scene.add.image(x, y, paperTexture(scene));
  if (item) s.setScale(size / Math.max(s.width, s.height)).setDepth(0.6).setAngle(-6);
  else s.setScale(1 / RES).setDepth(0.6).setAngle(-12);
  const glow = scene.add.image(x, y + 4, glowTexture(scene)).setScale(1 / RES).setDepth(0.55).setAlpha(1);
  const spark = scene.add.image(x + 9, y - 12, sparkleTexture(scene)).setScale(0).setDepth(0.62);
  if (!reducedMotion()) {
    scene.tweens.add({ targets: s, angle: item ? 6 : 10, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    scene.tweens.add({ targets: s, y: y - 3, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    scene.tweens.add({ targets: glow, scale: 1.25 / RES, alpha: 0.6, duration: 1100, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    scene.tweens.add({ targets: spark, scale: 1.3 / RES, angle: 45, duration: 300, yoyo: true, repeat: -1, repeatDelay: 1300, ease: 'Sine.out' });
  }
  const sync = () => { glow.setVisible(s.visible); spark.setVisible(s.visible); };
  scene.events.on(Phaser.Scenes.Events.UPDATE, sync);
  s.once(Phaser.GameObjects.Events.DESTROY, () => {
    scene.events.off(Phaser.Scenes.Events.UPDATE, sync);
    // 一直重複的 tween 要一起停，不然撿走以後還在更新已刪掉的紙（12/04 Codex review）
    scene.tweens.killTweensOf([s, glow, spark]);
    glow.destroy(); spark.destroy();
  });
  return s;
}

/**
 * 漩渦：從中心往外畫的螺線。level 1 淡淡的小漩渦；2 大一點、多兩個點像眼睛；3 更大更清楚；4 一大一小兩個；
 * 5 最後一張：跟 2 一樣大小、有眼睛，筆畫清楚（opt.upto：只畫到螺線的幾成，用來演「補上最後一筆」）。
 * g 已經放在漩渦中心（容器裡），這裡只畫線。
 */
/** opt.color：預設鉛筆色（畫在作業紙上）；夜裡、電視上用淺色。opt.eyes：預設 level ≥ 2 才有眼睛（電視上的颱風不要眼睛） */
export function drawSwirl(g: Phaser.GameObjects.Graphics, level: number, scale = 1, opt: { color?: number; eyes?: boolean; upto?: number } = {}) {
  const color = opt.color ?? PENCIL;
  const spec = [
    { r: 13, turns: 1.6, a: 0.55, w: 1.8 },
    { r: 18, turns: 2.1, a: 0.68, w: 2 },
    { r: 26, turns: 2.5, a: 0.9, w: 2.4 },
    { r: 26, turns: 2.5, a: 0.92, w: 2.4 },
    { r: 20, turns: 2.1, a: 0.92, w: 2.4 },
  ][Math.min(5, Math.max(1, level)) - 1];
  const upto = opt.upto ?? 1;
  const one = (cx: number, cy: number, r: number, eyes: boolean) => {
    g.lineStyle(spec.w * scale, color, spec.a);
    g.beginPath();
    const n = 64, th = spec.turns * Math.PI * 2;
    for (let i = 0; i <= Math.round(n * upto); i++) {
      const t = i / n, ang = -t * th; // 逆時針（北半球的颱風也是逆時針）
      const rr = r * t * scale;
      const px = cx + Math.cos(ang) * rr, py = cy + Math.sin(ang) * rr;
      if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
    }
    g.strokePath();
    if (eyes) {
      g.fillStyle(color, spec.a);
      g.fillCircle(cx - r * 0.28 * scale, cy - r * 0.18 * scale, Math.max(1.6, r * 0.09) * scale);
      g.fillCircle(cx + r * 0.22 * scale, cy - r * 0.2 * scale, Math.max(1.6, r * 0.09) * scale);
    }
  };
  if (level === 4) { one(-14, 4, spec.r, true); one(spec.r + 4, -6, spec.r * 0.5, true); }
  else one(0, 0, spec.r, opt.eyes ?? level >= 2);
}

/**
 * 攤開一張作業：畫面變暗，作業紙放在對話框上面，角落有漩渦。回傳關掉的函式；
 * 函式上的 drawn：第五張第一次攤開時，等漩渦補完最後一筆、揮手、離開才 resolve（其他時候馬上 resolve）。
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
  // foot 留兩行：小孩那句太長，以前縮成一行只剩約 14 像素（v0.3 盲測：作業頁底的小字比對白難讀）
  const head = 34, foot = 62, pad = 12;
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
  const room = cardW - pad * 2 - 8;
  const line = scene.add.text(-cardW / 2 + pad + 4, cardH / 2 - 12, KID_LINE[p.id] ?? '',
    { ...kid, fontSize: '20px', lineSpacing: 2, wordWrap: { width: room, useAdvancedWrap: true } }).setOrigin(0, 1);
  if (line.height > foot - 6) line.setScale((foot - 6) / line.height); // 兩行還放不下才縮小，不要超出紙
  card.add(line);

  // 漩渦：放在圖上空白的天空（pages.json 的 swirlAt）
  const sw = scene.add.graphics().setPosition(-picW / 2 + picW * p.swirlAt[0], picY + picH * p.swirlAt[1]);
  // 第五張第一次攤開：漩渦還差最後一筆，過一下自己補上、揮一揮、轉一圈離開紙面（設計第 6 節；Codex：玩家等的答案是誰畫了漩渦）。
  // 之後再打開，右上角就是空的（它回去了）。
  let drawn = Promise.resolve();
  // 再打開第五張：漩渦已經回去了，不畫。一樣交給紙張容器，關頁時一起清掉（v1.0 Codex review：之前每開一次留一個）
  if (p.swirl === 5 && session.game.flags.page5_drawn) { sw.setVisible(false); card.add(sw); }
  else if (p.swirl === 5) {
    session.game.flags.page5_drawn = true;
    const rm = reducedMotion();
    drawSwirl(sw, 5, 1, rm ? {} : { upto: 0.72 });
    card.add(sw);
    drawn = new Promise<void>((done) => {
      if (rm) { scene.time.delayedCall(1600, () => { sw.setVisible(false); done(); }); return; }
      const pen = { u: 0.72 };
      scene.tweens.add({
        targets: pen, u: 1, delay: 1300, duration: 900, ease: 'Sine.inOut',
        onUpdate: () => { sw.clear(); drawSwirl(sw, 5, 1, { upto: pen.u }); },
        onComplete: () => {
          sfx(scene, 'peek', 0.6);
          // 揮手：左右晃兩下；再轉一圈、縮小淡掉
          scene.tweens.chain({ targets: sw, tweens: [
            { angle: -16, duration: 170, yoyo: true, repeat: 1, ease: 'Sine.inOut', delay: 300 },
            { angle: -360, scale: 0.2, alpha: 0, y: sw.y - 40, duration: 900, ease: 'Quad.in', delay: 250 },
          ], onComplete: () => scene.time.delayedCall(300, done) });
        },
      });
    });
  } else {
    drawSwirl(sw, p.swirl);
    card.add(sw);
  }

  // 攤開的時候畫面大小變了（手機網址列收起、轉向、全螢幕）：暗幕和紙跟著重排（12/04 Codex review）
  const relayout = () => {
    const v = viewSize(scene), off = uiOffset(scene);
    dim.setSize(v.width, v.height);
    c.setPosition(off.x, off.y);
  };
  scene.scale.on(Phaser.Scale.Events.RESIZE, relayout);
  if (!reducedMotion()) {
    c.setAlpha(0); dim.setAlpha(0);
    card.setScale(0.9);
    scene.tweens.add({ targets: [c, dim], alpha: 1, duration: 180 });
    scene.tweens.add({ targets: card, scale: 1, duration: 260, ease: 'Back.out' });
    // 漩渦慢慢浮出來，再放大一下又縮回去，讓人注意到角落（v1.1.11 盲測 Gemini 688 秒、Codex 圖 24：手機上看不出漩渦一張比一張大）。
    // 第五張是一筆一筆畫出來的（上面另外演），不跳
    sw.setAlpha(0);
    scene.tweens.add({ targets: sw, alpha: 1, delay: 450, duration: 700 });
    // 放大多少看漩渦右邊離紙邊還有多遠：第四張是一大一小兩個，右邊伸到約 43，放 1.6 倍會畫出紙外（Codex review v1.1.14）
    const reach = p.swirl === 4 ? 43 : [13, 18, 26][p.swirl - 1] ?? 26;
    const room = picW * (1 - p.swirlAt[0]) + pad - 6;
    const k = Math.max(1.1, Math.min(1.6, room / reach));
    if (p.swirl !== 5) scene.tweens.add({ targets: sw, scale: k, delay: 1150, duration: 260, yoyo: true, hold: 180, ease: 'Sine.out' });
  }
  const close = () => { scene.scale.off(Phaser.Scale.Events.RESIZE, relayout); c.destroy(); dim.destroy(); };
  return Object.assign(close, { drawn });
}

/**
 * 三張作業並排（第三張之後；盲測 v0.2.1 Codex：「讓玩家並排看三張作業的右上角，把發現那雙眼睛的機會留給玩家」）。
 * 先攤開，角落的漩渦一張一張浮出來、跳一下，接著圖變淡、只剩漩渦清楚，不用字說破。
 * ready 在漩渦都浮出來之後 resolve；close 關掉。
 */
export function openPagesRow(scene: Phaser.Scene, _theme: Theme, pages: PageDef[]) {
  const o = uiOffset(scene);
  const { width: W, height: H } = viewSize(scene);
  const rm = reducedMotion();
  const dim = scene.add.rectangle(0, 0, W, H, 0x000000, 0.6).setOrigin(0).setDepth(900).setScrollFactor(0);
  const c = scene.add.container(o.x, o.y).setDepth(1095).setScrollFactor(0);
  const n = pages.length, gap = 18, top = 16, bottom = BAND.y - 14;
  const cardW = Math.floor((960 - gap * (n + 1)) / n);
  const head = 30, pad = 10;
  // 單張作業頁的圖有多高（漩渦照比例縮）
  const singlePicH = (BAND.y - 24) - 34 - 42 - 12;
  const pics: Phaser.GameObjects.Image[] = [];
  const swirls: Phaser.GameObjects.Graphics[] = [];
  const nums = ['一', '二', '三', '四', '五', '六', '七', '八'];
  const tilt = [-1.6, 0.8, -0.6, 1.2];
  pages.forEach((p, i) => {
    const tex = session.tex(p.image);
    const src = scene.textures.get(tex).getSourceImage() as { width: number; height: number };
    let picW = cardW - pad * 2, picH = Math.round(picW * src.height / src.width);
    const maxPicH = bottom - top - head - pad * 2;
    if (picH > maxPicH) { picH = maxPicH; picW = Math.round(picH * src.width / src.height); }
    const cardH = head + picH + pad * 2;
    const card = scene.add.container(gap + cardW / 2 + i * (cardW + gap), top + cardH / 2).setAngle(rm ? 0 : tilt[i % tilt.length]);
    c.add(card);
    const g = scene.add.graphics();
    g.fillStyle(0x000000, 0.3).fillRect(-cardW / 2 + 4, -cardH / 2 + 6, cardW, cardH);
    g.fillStyle(0xfbf7ec, 1).fillRect(-cardW / 2, -cardH / 2, cardW, cardH);
    g.lineStyle(1, 0xd8cfb8, 1).strokeRect(-cardW / 2, -cardH / 2, cardW, cardH);
    card.add(g);
    card.add(scene.add.text(-cardW / 2 + pad + 2, -cardH / 2 + 6, `（${nums[p.n - 1] ?? p.n}）${p.title}`,
      { fontFamily: 'Huninn, sans-serif', color: '#3d4a66', fontSize: '18px', resolution: RES * 1.5 }));
    const picY = -cardH / 2 + head;
    const pic = scene.add.image(0, picY, tex).setOrigin(0.5, 0).setDisplaySize(picW, picH);
    card.add(pic);
    pics.push(pic);
    const sw = scene.add.graphics().setPosition(-picW / 2 + picW * p.swirlAt[0], picY + picH * p.swirlAt[1]);
    // 三張並排的紙比較小，漩渦照比例縮會只剩幾個像素：三張都放大 1.4 倍（一張比一張大的差別不變）
    drawSwirl(sw, p.swirl, (picH / singlePicH) * 1.4);
    card.add(sw);
    swirls.push(sw);
  });

  let ready: Promise<void>;
  if (rm) {
    pics.forEach((x) => x.setAlpha(0.45));
    ready = Promise.resolve();
  } else {
    c.setAlpha(0); dim.setAlpha(0);
    scene.tweens.add({ targets: [c, dim], alpha: 1, duration: 220 });
    swirls.forEach((sw, i) => {
      sw.setAlpha(0);
      scene.tweens.add({ targets: sw, alpha: 1, delay: 500 + i * 650, duration: 380 });
      scene.tweens.add({ targets: sw, scale: 1.35, delay: 500 + i * 650 + 380, duration: 180, yoyo: true, ease: 'Sine.out' });
    });
    const t = 500 + n * 650 + 300;
    scene.tweens.add({ targets: pics, alpha: 0.45, delay: t, duration: 600 });
    ready = new Promise((r) => scene.time.delayedCall(t + 700, r));
  }
  const relayout = () => {
    const v = viewSize(scene), off = uiOffset(scene);
    dim.setSize(v.width, v.height);
    c.setPosition(off.x, off.y);
  };
  scene.scale.on(Phaser.Scale.Events.RESIZE, relayout);
  return { ready, close: () => { scene.scale.off(Phaser.Scale.Events.RESIZE, relayout); c.destroy(); dim.destroy(); } };
}
