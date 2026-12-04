// 中場：颱風前一晚（v0.5，docs/design/v05_設計.md 第 5 節）。在阿嬤家門口演，畫面分四段，字在 scripts.json 的 night 腳本裡：
// night 天黑、門口亮燈 → tv 客廳的電視（颱風一直轉、跑馬燈）→ swirl 窗戶旁邊探出一團小風（轉的方向跟電視上的颱風一樣，不講破，玩家自己比）
// → chase 阿橘追過去被吹回來撞到門。天亮由腳本的 goto 重新進地圖（天氣跟著換成第二天）。
// 只暗地圖、不暗人物（跟颱風倒數的雲影同一個做法）。「減少動態」時不轉、不飛，直接擺好。
import Phaser from 'phaser';
import { reducedMotion } from '../input';
import { sfx } from '../sfx';
import { drawSwirl } from './page';
import { RES, viewSize } from './view';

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

export class NightScene {
  private wind?: Phaser.GameObjects.Container;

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

  /** 客廳的電視：畫面上方中間，木頭外框、深藍的螢幕、一個一直轉的颱風，下面紅色跑馬燈 */
  async tv() {
    const s = this.scene;
    const { width } = viewSize(s);
    const W = 340, H = 222;
    const c = s.add.container(width / 2, 24 + H / 2).setScrollFactor(0).setDepth(9000);
    const g = s.add.graphics();
    g.fillStyle(0x000000, 0.25).fillRoundedRect(-W / 2 + 4, -H / 2 + 6, W, H, 18);
    g.fillStyle(0x6b4a2f, 1).fillRoundedRect(-W / 2, -H / 2, W, H, 18);
    g.lineStyle(3, 0x3f2a1a, 1).strokeRoundedRect(-W / 2, -H / 2, W, H, 18);
    const sw = W - 36, sh = H - 40;
    g.fillStyle(0x1d3a5f, 1).fillRoundedRect(-sw / 2, -H / 2 + 14, sw, sh, 10);
    // 海上的島（不是任何真的地圖，只是一塊綠色）
    g.fillStyle(0x5a8a4a, 1).fillEllipse(-sw * 0.28, -6, 46, 70);
    c.add(g);
    // 颱風：白色螺旋，慢慢往島靠近、一直逆時針轉
    const storm = s.add.container(sw * 0.22, -14);
    const sg = s.add.graphics();
    drawSwirl(sg, 3, 1.4, { color: 0xf3f6fa, eyes: false });
    storm.add(sg);
    c.add(storm);
    // 跑馬燈
    // 跑馬燈：字 19px（第一版 15px，手機截圖幾乎看不清）
    const tick = H / 2 - 32;
    const band = s.add.rectangle(0, tick + 12, sw, 28, 0xb8342a);
    const text = s.add.text(sw / 2, tick + 12, '颱風警報　明天停班停課　門窗要關好　', {
      fontFamily: 'Huninn, sans-serif', fontSize: '19px', color: '#ffffff', resolution: RES * 2,
    }).setOrigin(0, 0.5);
    const maskG = s.make.graphics({}, false).fillRect(-sw / 2, tick - 2, sw, 28);
    c.add([band, text]);
    // 遮罩用畫面座標：跟著容器的位置
    const place = () => maskG.setPosition(c.x, c.y);
    place();
    text.setMask(maskG.createGeometryMask());
    c.once(Phaser.GameObjects.Events.DESTROY, () => maskG.destroy());
    if (reducedMotion()) return;
    s.tweens.add({ targets: storm, angle: -360, duration: SPIN_MS, repeat: -1 });
    s.tweens.add({ targets: storm, x: sw * 0.05, duration: 6000, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    s.tweens.add({ targets: text, x: -sw / 2 - text.width, duration: 7000, repeat: -1, onRepeat: () => text.setX(sw / 2) });
    c.setY(-H);
    await tween(s, { targets: c, y: 24 + H / 2, duration: 380, ease: 'Back.out' });
  }

  /** 窗戶旁邊探出一團小風：跟電視上的颱風一樣逆時針轉 */
  async peek(at: [number, number]) {
    const s = this.scene, T = this.T;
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
