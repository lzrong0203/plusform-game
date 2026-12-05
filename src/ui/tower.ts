// 燈塔裡（v1.0，docs/design/v10_設計.md 第 3 節）：小風在前面帶路、三樓從陽台門口灌下來的陣風。
// 「減少動態」時：小風直接出現在下一個點、陣風的紙片不飛（照樣會把人往後推，推的時候不滑、直接到位）。
import Phaser from 'phaser';
import type { MapDef } from '../core/map';
import { reducedMotion } from '../input';
import { sfx } from '../sfx';
import { drawSwirl } from './page';

/** 小風帶路：站在 points[i]，主角走到 near 格內就飛到下一個點；最後一個點：主角靠近就從門縫鑽出去（淡掉） */
export class Guide {
  private c: Phaser.GameObjects.Container;
  private i = 0;
  private flying = false;
  gone = false;

  constructor(private scene: Phaser.Scene, private T: number, private points: [number, number][], private near = 3, start = 0) {
    this.i = start;
    const [x, y] = this.at(start);
    this.c = scene.add.container(x, y).setDepth(y + T);
    const g = scene.add.graphics();
    drawSwirl(g, 2, 1.4, { color: 0xdfe9f5 });
    this.c.add(g);
    if (!reducedMotion()) {
      scene.tweens.add({ targets: this.c, angle: -360, duration: 2600, repeat: -1 });
      scene.tweens.add({ targets: g, y: -6, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    }
  }

  private at(i: number): [number, number] {
    const [tx, ty] = this.points[i];
    return [tx * this.T + this.T / 2, ty * this.T + this.T * 0.2];
  }

  get index() { return this.i; }

  /** 主角走完一格叫一次 */
  update(hx: number, hy: number) {
    if (this.gone || this.flying) return;
    const [px, py] = this.points[this.i];
    if (Math.abs(px - hx) + Math.abs(py - hy) > this.near) return;
    if (this.i === this.points.length - 1) { this.leave(); return; }
    this.i += 1;
    const [x, y] = this.at(this.i);
    if (reducedMotion()) { this.c.setPosition(x, y).setDepth(y + this.T); return; }
    this.flying = true;
    this.scene.tweens.add({
      targets: this.c, x, y, duration: 900, ease: 'Sine.inOut',
      onUpdate: () => this.c.setDepth(this.c.y + this.T),
      onComplete: () => { this.flying = false; },
    });
  }

  /** 從門縫鑽出去：縮小、往上淡掉 */
  private leave() {
    this.gone = true;
    if (reducedMotion()) { this.c.destroy(); return; }
    this.scene.tweens.add({ targets: this.c, y: this.c.y - this.T * 0.8, scale: 0.2, alpha: 0, duration: 700, ease: 'Quad.in', onComplete: () => this.c.destroy() });
  }
}

export interface GustDef {
  /** 會被吹到的範圍（格子，含兩端） */
  lane: [number, number, number, number];
  every: number;
  /** 預告：紙片先飛起來，幾毫秒後風才到 */
  warn: number;
  /** 被吹到往後（下）推幾格 */
  push: number;
  /** 這個旗標設了才開始吹（阿明攔住你之後） */
  from?: string;
  until?: string;
}

/**
 * 三樓的陣風：每 every 毫秒一陣。先預告（走道上的紙片飛起來、沙沙聲），warn 毫秒後白色的風從門口往下灌；
 * 這時主角站在走道裡就被往下推 push 格。不扣血。對話、過場、選單中不吹（站著被吹很冤）。
 */
export class Gusts {
  private ev: Phaser.Time.TimerEvent;
  count = 0;
  pushes = 0;
  warning = false;

  constructor(private scene: Phaser.Scene, private T: number, private def: GustDef,
    private hooks: { hero: () => [number, number]; idle: () => boolean; on: () => boolean; push: (n: number, still: () => boolean) => void }) {
    this.ev = scene.time.addEvent({ delay: def.every, loop: true, callback: () => this.cycle() });
  }

  destroy() { this.ev.remove(); }

  /** 第一陣（阿明攔人之前那陣）：預告、風灌下來，不推人。腳本的過場叫 */
  async demo() {
    this.papers();
    sfx(this.scene, 'peek', 0.5);
    await new Promise<void>((r) => this.scene.time.delayedCall(reducedMotion() ? 200 : this.def.warn, r));
    this.streaks();
    sfx(this.scene, 'gust', 0.8);
    await new Promise<void>((r) => this.scene.time.delayedCall(reducedMotion() ? 100 : 600, r));
  }

  private inLane(x: number, y: number) {
    const [x0, y0, x1, y1] = this.def.lane;
    return x >= x0 && x <= x1 && y >= y0 && y <= y1;
  }

  private cycle() {
    if (!this.hooks.on() || !this.hooks.idle()) return;
    this.warning = true;
    this.papers();
    sfx(this.scene, 'peek', 0.5);
    this.scene.time.delayedCall(this.def.warn, () => {
      this.warning = false;
      if (!this.hooks.on()) return;
      this.count++;
      this.streaks();
      sfx(this.scene, 'gust', 0.8);
      const [hx, hy] = this.hooks.hero();
      if (this.hooks.idle() && this.inLane(hx, hy)) {
        this.pushes++;
        this.hooks.push(this.def.push, () => this.hooks.idle() && this.inLane(...this.hooks.hero()));
      }
    });
  }

  /** 預告：走道上幾張紙片抖一下、飄起來。「減少動態」時紙片不飛，靜靜地出現在走道上、風過了就收掉（v1.0 Codex review：不然沒有任何預告）。
   *  紙片放大一半、地上留一塊影子（紙飛起來影子變淡變小）：v1.1.13 盲測 Codex 圖 29，手機上只是地板上幾個米色小方塊，眼睛會被兩旁的大齒輪吸走 */
  private papers() {
    const [x0, y0, x1, y1] = this.def.lane;
    const T = this.T, s = this.scene;
    const slip = (x: number, y: number, angle: number) => {
      const shadow = s.add.ellipse(x, y + T * 0.14, T * 0.4, T * 0.13, 0x000000, 0.3).setDepth(y + T - 1);
      const p = s.add.rectangle(x, y, T * 0.34, T * 0.25, 0xfbf7ec).setStrokeStyle(2, 0x6b5b3e).setDepth(y + T).setAngle(angle);
      return { p, shadow };
    };
    if (reducedMotion()) {
      for (let i = 0; i < 6; i++) {
        const x = (x0 + ((i * 0.37) % 1) * (x1 - x0 + 1)) * T, y = (y0 + ((i * 0.61) % 1) * (y1 - y0 + 1)) * T + T * 0.6;
        const { p, shadow } = slip(x, y, i % 2 ? 20 : -15);
        s.time.delayedCall(this.def.warn, () => { p.destroy(); shadow.destroy(); });
      }
      return;
    }
    for (let i = 0; i < 6; i++) {
      const x = (x0 + Math.random() * (x1 - x0 + 1)) * T, y = (y0 + Math.random() * (y1 - y0 + 1)) * T + T * 0.6;
      const { p, shadow } = slip(x, y, Math.random() * 60 - 30);
      // 紙翻面（左右壓扁再張開）、左右飄，像真的紙被風掀起來（v1.1.7 盲測 Gemini：紙片飛起來有點僵硬）
      const flip = s.tweens.add({ targets: p, scaleX: -1, duration: 150 + Math.random() * 120, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
      const sway = s.tweens.add({ targets: p, x: x + (i % 2 ? 1 : -1) * T * 0.3, duration: 260 + Math.random() * 140, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
      const done = () => { flip.remove(); sway.remove(); p.destroy(); shadow.destroy(); };
      s.tweens.add({ targets: shadow, scaleX: 0.6, scaleY: 0.6, alpha: 0.12, duration: this.def.warn, ease: 'Sine.out' });
      s.tweens.add({
        targets: p, y: y - T * 0.6, angle: p.angle + 120 + Math.random() * 80, duration: this.def.warn, ease: 'Sine.out',
        onComplete: () => {
          s.tweens.add({ targets: shadow, alpha: 0, duration: 300 });
          s.tweens.add({ targets: p, y: y + T * 2.5, alpha: 0, duration: 420, ease: 'Quad.in', onComplete: done });
        },
      });
    }
  }

  /** 風：一排白色的線從門口往下灌 */
  private streaks() {
    const [x0, y0, x1, y1] = this.def.lane;
    const T = this.T;
    if (reducedMotion()) return;
    this.scene.cameras.main.shake(180, 0.004);
    for (let i = 0; i < 10; i++) {
      const x = (x0 + 0.1 + Math.random() * (x1 - x0 + 0.8)) * T;
      const len = T * (0.9 + Math.random() * 0.9);
      const g = this.scene.add.graphics().setDepth(99999);
      g.lineStyle(i % 2 ? 4 : 6, 0xffffff, 0.8).beginPath().moveTo(0, 0).lineTo(0, len).strokePath();
      g.setPosition(x, y0 * T - len);
      this.scene.tweens.add({ targets: g, y: (y1 + 3) * T, alpha: 0, delay: i * 35, duration: 520, ease: 'Quad.in', onComplete: () => g.destroy() });
    }
  }
}

export const towerOf = (m: MapDef) => ({ guide: m.guide, gusts: m.gusts });
