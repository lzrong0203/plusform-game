// 插畫卡（v1.0）：故事的三個停格（送它回去、颱風夜、隔天早上）。整個畫面鋪滿一張插畫，對話框照樣疊在上面。
// 介面鏡頭拍（scrollFactor 0）；深度在對話框（1000）下面、送別的畫面（900）上面。「減少動態」時不淡入淡出。
import Phaser from 'phaser';
import { reducedMotion } from '../input';
import { session } from '../session';
import { viewSize } from './view';
import { setCinema } from './hints';
import { ensureImages } from './lazy';

const DEPTH = 950;

export class StoryCard {
  private img?: Phaser.GameObjects.Image;
  private relayout = () => this.fit();

  constructor(private scene: Phaser.Scene) {}

  get shown() { return this.img?.texture.key ?? null; }

  /** 插畫上某一點（0–1 的相對位置）在畫面上的位置（介面座標）；沒開卡就是 null */
  pointAt(rx: number, ry: number): { x: number; y: number } | null {
    const img = this.img;
    if (!img) return null;
    const k = img.scaleX;
    return { x: img.x + (rx - 0.5) * img.width * k, y: img.y + (ry - 0.5) * img.height * k };
  }

  /** 打開一張（換另一張時直接蓋過去）。沒有這張圖就跳過 */
  async open(name: string) {
    const s = this.scene, key = session.tex(name);
    await ensureImages(s, [key]);
    if (!s.textures.exists(key)) return;
    const old = this.img;
    if (!old) setCinema(true);
    this.img = s.add.image(0, 0, key).setScrollFactor(0).setDepth(DEPTH);
    this.fit();
    s.scale.off(Phaser.Scale.Events.RESIZE, this.relayout);
    s.scale.on(Phaser.Scale.Events.RESIZE, this.relayout);
    if (reducedMotion()) { old?.destroy(); return; }
    this.img.setAlpha(0);
    await new Promise<void>((r) => s.tweens.add({ targets: this.img, alpha: 1, duration: 800, ease: 'Sine.inOut', onComplete: () => r() }));
    old?.destroy();
  }

  /** 場景關掉時：腳本直接換地圖、進片尾，沒有走 close()（v1.0 Codex review：resize 監聽留著） */
  dispose() {
    this.scene.scale.off(Phaser.Scale.Events.RESIZE, this.relayout);
    if (this.img) setCinema(false);
    this.img = undefined;
  }

  async close() {
    const s = this.scene, img = this.img;
    this.img = undefined;
    s.scale.off(Phaser.Scale.Events.RESIZE, this.relayout);
    if (!img) return;
    setCinema(false);
    if (reducedMotion()) { img.destroy(); return; }
    await new Promise<void>((r) => s.tweens.add({ targets: img, alpha: 0, duration: 500, onComplete: () => { img.destroy(); r(); } }));
  }

  /** 鋪滿畫面（裁掉多的，置中） */
  private fit() {
    const img = this.img;
    if (!img) return;
    const { width: W, height: H } = viewSize(this.scene);
    img.setPosition(W / 2, H / 2).setScale(Math.max(W / img.width, H / img.height));
  }
}
