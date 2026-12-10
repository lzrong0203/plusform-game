// 中場：颱風前一晚（v0.5，docs/design/v05_設計.md 第 5 節）。在阿嬤家門口演，畫面分四段，字在 scripts.json 的 night 腳本裡：
// night 天黑、門口亮燈 → tv 客廳的電視（颱風一直轉、跑馬燈）→ swirl 窗戶旁邊探出一團小風（轉的方向跟電視上的颱風一樣，不講破，玩家自己比）
// → chase 阿橘追過去被吹回來撞到門。天亮由腳本的 goto 重新進地圖（天氣跟著換成第二天）。
// v1.0 颱風夜（設計第 6 節）也在這裡：storm 停電、只剩窗邊一根蠟燭 → radio 收音機報路徑 → phone 電話響。雨由天氣那層下。
// 只暗地圖、不暗人物（跟颱風倒數的雲影同一個做法）。「減少動態」時不轉、不飛，直接擺好。
import Phaser from 'phaser';
import { reducedMotion } from '../input';
import { sfx } from '../sfx';
import { drawSwirl } from './page';
import { RES, viewSize } from './view';
import TV_FRAME from './tv_frame.json';

const NIGHT = 0x0f1a33;
const WARM = 0xffd89a;

const tween = (scene: Phaser.Scene, cfg: Phaser.Types.Tweens.TweenBuilderConfig) =>
  new Promise<void>((r) => scene.tweens.add({ ...cfg, onComplete: () => r() }));
const wait = (scene: Phaser.Scene, ms: number) => new Promise<void>((r) => scene.time.delayedCall(ms, r));

/** 颱風（電視上）和小風（窗戶旁）轉一圈幾毫秒：一樣快、一樣逆時針（北半球的颱風） */
const SPIN_MS = 2600;

/** 暖色光暈：一圈一圈疊上去，中間最亮 */
function glowTexture(scene: Phaser.Scene) {
  const key = 'night_glow';
  if (scene.textures.exists(key)) return key;
  const r = 64;
  const g = scene.make.graphics({}, false);
  for (let i = 16; i >= 1; i--) g.fillStyle(WARM, 0.07).fillCircle(r, r, (r * i) / 16);
  g.generateTexture(key, r * 2, r * 2);
  g.destroy();
  return key;
}

/** 插畫上某一點的介面座標（插畫沒開或還沒排好就是 null／undefined） */
type Anchor = () => { x: number; y: number } | null | undefined;

export class NightScene {
  private wind?: Phaser.GameObjects.Container;
  private tvBox?: Phaser.GameObjects.Container;
  private radioBox?: Phaser.GameObjects.Container;
  private radioWave?: Phaser.Tweens.Tween;

  constructor(private scene: Phaser.Scene, private T: number) {}

  /** 天黑：整張地圖蓋一層深藍，門口和窗戶亮暖色的燈 */
  async start(door: [number, number], windowAt: [number, number], mapW: number, mapH: number) {
    const s = this.scene, T = this.T;
    const dark = s.add.rectangle(-mapW, -mapH, mapW * 3, mapH * 3, NIGHT, 1).setOrigin(0).setDepth(1.5).setAlpha(0);
    // 燈光：中間亮、往外淡掉的暖黃（硬邊的橢圓看起來像貼了一塊黃色，不像光）
    const lights = [door, windowAt].map(([x, y], i) =>
      s.add.image(x * T + T / 2, (y + 1) * T - (i ? T * 0.55 : T * 0.1), glowTexture(s))
        .setDisplaySize(T * (i ? 2 : 2.8), T * (i ? 1.5 : 1.9)).setDepth(1.6).setAlpha(0).setBlendMode(Phaser.BlendModes.ADD));
    // 燈：第一版看不到，是 ellipse 的 fillAlpha 傳了 0（物件的 alpha 再怎麼調都是透明的）
    if (reducedMotion()) { dark.setAlpha(0.6); lights.forEach((l) => l.setAlpha(0.9)); return; }
    await tween(s, { targets: dark, alpha: 0.6, duration: 900, ease: 'Sine.inOut' });
    await tween(s, { targets: lights, alpha: 0.9, duration: 400 });
  }

  /** 介面座標的 x 收進畫面裡（左右各留 margin） */
  private inView(x: number, margin: number) {
    const { width } = viewSize(this.scene);
    return Math.min(width - margin, Math.max(margin, x));
  }

  /** 客廳的電視：畫面上方中間，木頭外框、深藍的螢幕、一個一直轉的颱風，下面紅色跑馬燈 */
  /** avoid：底下那幾個人的左右範圍（介面座標）。電視放在沒有人的那一側，不蓋到臉（v1.1.32 盲測 Codex t0332：電視框遮住阿伯半張臉） */
  async tv(avoid?: { left: number; right: number }) {
    const s = this.scene;
    const { width } = viewSize(s);
    // 手繪的電視框（v1.3；v1.1.5 盲測 Gemini：扁平色塊跟手繪的畫面不搭）：螢幕挖空，新聞畫在洞後面。圖沒載到就照舊畫木框
    const art = s.textures.exists('tv_frame') ? s.textures.getFrame('tv_frame') : null;
    const W = art ? 380 : 340, H = art ? Math.round(380 * art.height / art.width) : 222;
    const scr = art
      ? { x: -W / 2 + TV_FRAME.screen.x * W, y: -H / 2 + TV_FRAME.screen.y * H, w: TV_FRAME.screen.w * W, h: TV_FRAME.screen.h * H }
      : { x: -(W - 36) / 2, y: -H / 2 + 14, w: W - 36, h: H - 40 };
    const cx = scr.x + scr.w / 2, cy = scr.y + scr.h / 2;
    let x = width / 2;
    if (avoid && x + W / 2 > avoid.left - 12 && x - W / 2 < avoid.right + 12) {
      const toLeft = avoid.left - 16 - W / 2, toRight = avoid.right + 16 + W / 2;
      const fitL = toLeft >= W / 2 + 8, fitR = toRight <= width - W / 2 - 8;
      if (fitL && (!fitR || avoid.left >= width - avoid.right)) x = toLeft;
      else if (fitR) x = toRight;
    }
    const c = s.add.container(x, 24 + H / 2).setScrollFactor(0).setDepth(9000);
    this.tvBox = c;
    const g = s.add.graphics();
    if (art) {
      // 螢幕底色畫大一點，邊緣藏在電視框底下
      g.fillStyle(0x1d3a5f, 1).fillRect(scr.x - 4, scr.y - 4, scr.w + 8, scr.h + 8);
    } else {
      g.fillStyle(0x000000, 0.25).fillRoundedRect(-W / 2 + 4, -H / 2 + 6, W, H, 18);
      g.fillStyle(0x6b4a2f, 1).fillRoundedRect(-W / 2, -H / 2, W, H, 18);
      g.lineStyle(3, 0x3f2a1a, 1).strokeRoundedRect(-W / 2, -H / 2, W, H, 18);
      g.fillStyle(0x1d3a5f, 1).fillRoundedRect(scr.x, scr.y, scr.w, scr.h, 10);
    }
    // 台灣：簡化的輪廓（照經緯度描十幾個點，不是精確的地圖），村子在西邊平原一個小紅點
    // （v1.1.3 盲測 Codex：原本一顆綠色橢圓，很難認成台灣）
    const TW: [number, number][] = [[12, -37], [22, -31], [19, -21], [13, -9], [10, 4], [4, 19], [-3, 37], [-8, 28],
      [-16, 22], [-20, 11], [-19, 0], [-13, -13], [-4, -26], [4, -34]];
    const ix = cx - scr.w * 0.28, iy = cy - 4;
    g.fillStyle(0x5a8a4a, 1).fillPoints(TW.map(([x, y]) => new Phaser.Math.Vector2(ix + x, iy + y)), true);
    g.lineStyle(2, 0x8fc27a, 1).strokePoints(TW.map(([x, y]) => new Phaser.Math.Vector2(ix + x, iy + y)), true);
    g.fillStyle(0xe0503c, 1).fillCircle(ix - 9, iy + 3, 3.5);
    c.add(g);
    // 螢幕上方固定一句（跑馬燈會跑走，瞄一眼的玩家要看得到）
    c.add(s.add.text(cx, scr.y + 8, '明天傍晚可能登陸', {
      fontFamily: 'Huninn, sans-serif', fontSize: '18px', color: '#ffffff', resolution: RES * 2,
    }).setOrigin(0.5, 0));
    // 颱風：白色螺旋，慢慢往島靠近、一直逆時針轉
    const storm = s.add.container(cx + scr.w * 0.22, cy - 8);
    const sg = s.add.graphics();
    drawSwirl(sg, 3, 1.4, { color: 0xf3f6fa, eyes: false });
    storm.add(sg);
    c.add(storm);
    // 跑馬燈：字 19px（第一版 15px，手機截圖幾乎看不清），貼著螢幕下緣
    const bandY = scr.y + scr.h - 16;
    const band = s.add.rectangle(cx, bandY, scr.w + 8, 28, 0xb8342a);
    // 兩段接在一起捲，紅帶上一直有字（v1.1.3 盲測 Codex：截到的兩張，一張只露幾個字、一張整條空白）
    const text = s.add.text(scr.x + 8, bandY, '颱風警報　明天停班停課　門窗要關好　'.repeat(2), {
      fontFamily: 'Huninn, sans-serif', fontSize: '19px', color: '#ffffff', resolution: RES * 2,
    }).setOrigin(0, 0.5);
    const maskG = s.make.graphics({}, false).fillRect(scr.x, bandY - 14, scr.w, 28);
    c.add([band, text]);
    if (art) c.add(s.add.image(0, 0, 'tv_frame').setDisplaySize(W, H));
    // 遮罩用畫面座標：每一格跟著容器的位置（進場、退場時電視在動；12/05 Codex review：退場時字先從紅帶消失）
    const place = () => maskG.setPosition(c.x, c.y);
    place();
    s.events.on('postupdate', place);
    text.setMask(maskG.createGeometryMask());
    const loops: Phaser.Tweens.Tween[] = [];
    // 電視收走時一起停掉一直跑的動畫（12/05 Codex review：容器拆了，颱風和跑馬燈的動畫還在跑）
    c.once(Phaser.GameObjects.Events.DESTROY, () => { s.events.off('postupdate', place); loops.forEach((t) => t.remove()); maskG.destroy(); });
    if (reducedMotion()) return;
    loops.push(s.tweens.add({ targets: storm, angle: -360, duration: SPIN_MS, repeat: -1 }));
    loops.push(s.tweens.add({ targets: storm, x: cx + scr.w * 0.05, duration: 6000, yoyo: true, repeat: -1, ease: 'Sine.inOut' }));
    const x0 = text.x;
    loops.push(s.tweens.add({ targets: text, x: x0 - text.width / 2, duration: 7000, repeat: -1, onRepeat: () => text.setX(x0) }));
    c.setY(-H);
    await tween(s, { targets: c, y: 24 + H / 2, duration: 380, ease: 'Back.out' });
  }

  /** 颱風夜：停電，比颱風前一晚更暗；過一下窗邊亮起一根蠟燭（小小的、會晃） */
  async storm(windowAt: [number, number], mapW: number, mapH: number) {
    const s = this.scene, T = this.T;
    const dark = s.add.rectangle(-mapW, -mapH, mapW * 3, mapH * 3, NIGHT, 1).setOrigin(0).setDepth(1.5).setAlpha(0);
    const candle = s.add.image(windowAt[0] * T + T / 2, (windowAt[1] + 1) * T - T * 0.5, glowTexture(s))
      .setDisplaySize(T * 1.5, T * 1.2).setDepth(1.6).setAlpha(0).setBlendMode(Phaser.BlendModes.ADD);
    if (reducedMotion()) { dark.setAlpha(0.68); candle.setAlpha(0.85); return; }
    s.cameras.main.shake(260, 0.003);
    sfx(s, 'gust', 0.5);
    await tween(s, { targets: dark, alpha: 0.68, duration: 700, ease: 'Sine.inOut' });
    await wait(s, 700);
    await tween(s, { targets: candle, alpha: 0.85, duration: 500 });
    // 燭火晃：亮度、大小一直小小地變
    const flick = () => {
      if (!candle.active) return;
      // 演到一半打開「減少動態」：燭光停在固定的亮度（v1.0 Codex review）
      if (reducedMotion()) { candle.setAlpha(0.85); return; }
      s.tweens.add({ targets: candle, alpha: 0.65 + Math.random() * 0.3, scaleX: candle.scaleX * (0.94 + Math.random() * 0.12), duration: 120 + Math.random() * 220, onComplete: flick });
    };
    flick();
    // 風一陣一陣：每隔幾秒鏡頭晃一下、風聲
    s.time.addEvent({ delay: 3800, loop: true, callback: () => { if (!reducedMotion()) s.cameras.main.shake(220, 0.0025); sfx(s, 'gust', 0.35); } });
  }

  /** 收音機：畫面上方中間，木頭外殼、圓圓的喇叭、轉台的刻度；喇叭旁邊一圈一圈的聲波 */
  /**
   * at：颱風夜的插畫開著時，插畫裡那台收音機的左緣（介面座標）。只畫聲波，不另外疊一台收音機
   * （v1.1.5 盲測 Gemini：插畫收掉、改在雨中的馬路上聽收音機，跟「回到阿嬤家」對不上；扁平的收音機框也跟插畫不搭）
   */
  async radio(anchor?: Anchor | null) {
    const s = this.scene;
    const at = anchor?.();
    if (anchor && at) {
      const c = s.add.container(this.inView(at.x, 40), at.y).setScrollFactor(0).setDepth(960);
      const waves = s.add.graphics();
      c.add(waves);
      this.radioBox = c;
      // 畫面大小變了（轉向、網址列收起）：插畫重新置中，聲波跟著收音機走（插畫的 resize 先註冊，先跑）
      const follow = () => { const q = anchor(); if (q && c.active) c.setPosition(this.inView(q.x, 40), q.y); };
      s.scale.on(Phaser.Scale.Events.RESIZE, follow);
      c.once(Phaser.GameObjects.Events.DESTROY, () => s.scale.off(Phaser.Scale.Events.RESIZE, follow));
      if (reducedMotion()) { waves.lineStyle(3, 0xfff6d8, 0.9).beginPath().arc(0, 0, 22, Math.PI * 0.75, Math.PI * 1.25).strokePath(); return; }
      const wave = { t: 0 };
      this.radioWave = s.tweens.add({ targets: wave, t: 1, duration: 1100, repeat: -1, onUpdate: () => {
        if (!waves.active) return;
        waves.clear();
        for (let k = 0; k < 2; k++) {
          const t = (wave.t + k * 0.5) % 1;
          waves.lineStyle(3, 0xfff6d8, 1 - t).beginPath().arc(0, 0, 14 + t * 30, Math.PI * 0.75, Math.PI * 1.25).strokePath();
        }
      } });
      return;
    }
    const { width } = viewSize(s);
    const W = 280, H = 150;
    const c = s.add.container(width / 2, 24 + H / 2).setScrollFactor(0).setDepth(9000);
    const g = s.add.graphics();
    g.fillStyle(0x000000, 0.25).fillRoundedRect(-W / 2 + 4, -H / 2 + 6, W, H, 22);
    g.fillStyle(0x8a5a36, 1).fillRoundedRect(-W / 2, -H / 2, W, H, 22);
    g.lineStyle(3, 0x4a2f1c, 1).strokeRoundedRect(-W / 2, -H / 2, W, H, 22);
    // 提把
    g.lineStyle(6, 0x4a2f1c, 1).beginPath().arc(0, -H / 2, 60, Math.PI * 1.15, Math.PI * 1.85).strokePath();
    // 喇叭：布面、格線
    const sx = -W / 2 + 76;
    g.fillStyle(0xd9c7a0, 1).fillCircle(sx, 6, 48);
    g.lineStyle(1.5, 0xa8916a, 1);
    for (let k = -40; k <= 40; k += 10) g.lineBetween(sx - Math.sqrt(48 * 48 - k * k), 6 + k, sx + Math.sqrt(48 * 48 - k * k), 6 + k);
    // 轉台刻度和指針、兩個旋鈕
    g.fillStyle(0xf4e8c8, 1).fillRoundedRect(8, -44, 112, 40, 6);
    g.lineStyle(1.5, 0x6b4a2f, 1);
    for (let k = 0; k < 9; k++) g.lineBetween(18 + k * 12, -40, 18 + k * 12, -30 + (k % 2) * 4);
    g.lineStyle(2.5, 0xc0392b, 1).lineBetween(70, -42, 70, -8);
    g.fillStyle(0x4a2f1c, 1).fillCircle(36, 36, 15).fillCircle(92, 36, 15);
    c.add(g);
    // 聲波：從喇叭往外擴散、淡掉
    const waves = s.add.graphics();
    c.add(waves);
    this.radioBox = c;
    if (reducedMotion()) return;
    const wave = { t: 0 };
    this.radioWave = s.tweens.add({ targets: wave, t: 1, duration: 1100, repeat: -1, onUpdate: () => {
      if (!waves.active) return;
      waves.clear();
      for (let k = 0; k < 2; k++) {
        const t = (wave.t + k * 0.5) % 1;
        waves.lineStyle(3, 0xfff6d8, 1 - t).beginPath().arc(-W / 2 - 4, 6, 18 + t * 26, Math.PI * 0.75, Math.PI * 1.25).strokePath();
      }
    } });
    c.setY(-H);
    await tween(s, { targets: c, y: 24 + H / 2, duration: 380, ease: 'Back.out' });
  }

  /** 電話響（門那一格頭上冒「鈴～」，響兩聲）；收音機收起來 */
  /** at：插畫開著時，插畫裡那支電話上方（介面座標）：「鈴～」從那裡冒 */
  async phone(door: [number, number], anchor?: Anchor | null) {
    const s = this.scene, T = this.T;
    const r = this.radioBox;
    this.radioBox = undefined;
    // 收音機收起來，聲波也停（v1.0 Codex review：不停的話一直重畫到換地圖）
    this.radioWave?.remove();
    this.radioWave = undefined;
    if (r) { if (reducedMotion()) r.destroy(); else void tween(s, { targets: r, y: -200, duration: 300, ease: 'Quad.in' }).then(() => r.destroy()); }
    for (let k = 0; k < 2; k++) {
      sfx(s, 'ring', 0.9);
      const at = anchor?.(); // 每一聲重新算：兩聲之間畫面大小可能變了
      const t = s.add.text(at ? at.x : door[0] * T + T / 2, at ? at.y : door[1] * T - 4, '鈴～', {
        fontFamily: 'Huninn, sans-serif', fontSize: at ? '26px' : '20px', color: '#fff6d8', stroke: '#3a2a18', strokeThickness: 4, resolution: RES * 2,
      }).setOrigin(0.5, 1).setDepth(at ? 960 : 9500);
      // 4:3 的平板插畫左右裁掉比較多，電話會在畫面外：字往內收，整個留在畫面裡（12/05 Codex review：iPad 上 x 是 -77）
      if (at) t.setScrollFactor(0).setX(this.inView(at.x, t.width / 2 + 8));
      if (reducedMotion()) { await wait(s, 700); t.destroy(); continue; }
      s.tweens.add({ targets: t, y: t.y - 22, alpha: 0, duration: 900, ease: 'Sine.out', onComplete: () => t.destroy() });
      await wait(s, 1100);
    }
  }

  /** 窗戶旁邊探出一團小風：跟電視上的颱風一樣逆時針轉 */
  async peek(at: [number, number]) {
    const s = this.scene, T = this.T;
    // 新聞播完、電視先收上去：小風在窗邊探頭的位置剛好在電視後面（v1.1.5 盲測 Codex：先讀完新聞才知道該找小風；截圖裡小風整個被電視蓋住）
    const tvBox = this.tvBox;
    this.tvBox = undefined;
    if (tvBox) {
      if (reducedMotion()) tvBox.destroy();
      else { await tween(s, { targets: tvBox, y: -tvBox.getBounds().height, duration: 320, ease: 'Quad.in' }); tvBox.destroy(); }
    }
    const c = s.add.container(at[0] * T, at[1] * T).setDepth(at[1] * T + T);
    const g = s.add.graphics();
    drawSwirl(g, 2, 1.3, { color: 0xdfe9f5 });
    c.add(g);
    this.wind = c;
    if (reducedMotion()) return;
    s.tweens.add({ targets: c, angle: -360, duration: SPIN_MS, repeat: -1 });
    c.setScale(0).setAlpha(0);
    await tween(s, { targets: c, scale: 1, alpha: 1, duration: 420, ease: 'Back.out' });
    // 探頭：往旁邊晃一下、縮回來一點
    await tween(s, { targets: c, x: c.x + 8, duration: 260, yoyo: true, ease: 'Sine.inOut' });
  }

  /** 阿橘追過去，被一陣風吹回來撞到門（door：門那一格），小風不見 */
  async chase(cat: Phaser.GameObjects.Image, door: [number, number]) {
    const s = this.scene, T = this.T, w = this.wind;
    if (!w) return;
    const home = { x: cat.x, y: cat.y };
    if (reducedMotion()) { w.destroy(); this.wind = undefined; sfx(s, 'hitWeak'); return; }
    // 跑過去
    await tween(s, { targets: cat, x: w.x + T * 0.7, y: Math.max(w.y + T * 0.9, home.y - T), duration: 420, ease: 'Quad.in' });
    // 一陣風：三條白線往阿橘吹
    const lines = s.add.graphics().setDepth(w.depth + 1);
    lines.lineStyle(2.5, 0xffffff, 0.85);
    for (let k = -1; k <= 1; k++) lines.lineBetween(w.x + 10, w.y + k * 10, w.x + T * 1.2, w.y + k * 14 + 6);
    sfx(s, 'miss');
    // 被吹回來：轉一圈飛到門上、咚
    const dx = door[0] * T + T / 2, dy = (door[1] + 1) * T - 6;
    await tween(s, { targets: cat, x: dx, y: dy, angle: 360, duration: 460, ease: 'Quad.out' });
    lines.destroy();
    cat.setAngle(0);
    sfx(s, 'hitWeak');
    s.cameras.main.shake(160, 0.004);
    // 小風一下子就不見了
    void tween(s, { targets: w, scale: 1.6, alpha: 0, duration: 380, onComplete: () => w.destroy() });
    this.wind = undefined;
    await wait(s, 160);
    // 滑下來回到原本的地方
    await tween(s, { targets: cat, x: home.x, y: home.y, duration: 380, ease: 'Bounce.out' });
  }
}
