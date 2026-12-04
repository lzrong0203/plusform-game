// 進戰鬥的轉場：一圈風從畫面中間捲出來，畫面變成紙的顏色（盲測 v0.2.1：原本閃兩下白、變黑，太硬）。
// 風捲的樣子呼應颱風、作業上的漩渦。畫在介面層（不跟地圖鏡頭一起縮放），最後整個畫面蓋成紙色，戰鬥再從紙色淡進來。
import Phaser from 'phaser';
import { viewSize } from './view';

export const rgbOf = (color: number) => {
  const c = Phaser.Display.Color.IntegerToRGB(color);
  return [c.r, c.g, c.b] as const;
};

export function windWipe(scene: Phaser.Scene, paper: number, ms = 480): Promise<void> {
  const v = viewSize(scene);
  const cx = v.width / 2, cy = v.height / 2;
  const g = scene.add.graphics().setScrollFactor(0).setDepth(9700).setPosition(cx, cy);
  // 四條往外捲的風（阿基米德螺線的一段），粗細從裡往外變細
  for (let arm = 0; arm < 4; arm++) {
    const a0 = (arm * Math.PI) / 2;
    const pts: Phaser.Math.Vector2[] = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const r = 40 + t * 230, a = a0 + t * 2.4;
      pts.push(new Phaser.Math.Vector2(Math.cos(a) * r, Math.sin(a) * r * 0.82));
    }
    for (let i = 1; i < pts.length; i++) {
      const t = i / pts.length;
      g.lineStyle(16 - t * 11, 0xffffff, 0.92 - t * 0.35);
      g.lineBetween(pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y);
    }
  }
  g.setScale(0.35).setAlpha(0.95);
  const cover = scene.add.rectangle(0, 0, v.width, v.height, paper).setOrigin(0).setScrollFactor(0).setDepth(9710).setAlpha(0);
  return new Promise((done) => {
    scene.tweens.add({ targets: g, scale: 2.8, angle: 150, duration: ms, ease: 'Quad.in' });
    scene.tweens.add({ targets: cover, alpha: 1, delay: ms * 0.45, duration: ms * 0.55, ease: 'Quad.in', onComplete: () => done() });
  });
}
