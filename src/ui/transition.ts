// 進戰鬥的轉場：一圈風從畫面中間捲出來，畫面變成紙的顏色（盲測 v0.2.1：原本閃兩下白、變黑，太硬）。
// 風捲的樣子呼應颱風、作業上的漩渦。畫在介面層（不跟地圖鏡頭一起縮放），最後整個畫面蓋成紙色，戰鬥再從紙色淡進來。
import Phaser from 'phaser';
import { viewSize } from './view';

export const rgbOf = (color: number) => {
  const c = Phaser.Display.Color.IntegerToRGB(color);
  return [c.r, c.g, c.b] as const;
};

/**
 * 轉場蓋上去的顏色。暗的地方（燈塔裡）用暗一點的紙色：v1.1.31 錄影量到進最後一場時畫面平均亮度 0.2 秒內從 99 跳到 239，
 * Gemini 兩輪說昏暗燈塔突然全白很刺眼（v1.1.29 UX9）。混 45% 的深褐，蓋上去約 150，跟戰鬥畫面本身（約 154）差不多亮。
 */
export function wipeColor(paper: number, dim?: boolean): number {
  if (!dim) return paper;
  const a = Phaser.Display.Color.IntegerToRGB(paper), k = 0.45;
  const mix = (c: number, d: number) => Math.round(c * (1 - k) + d * k);
  return Phaser.Display.Color.GetColor(mix(a.r, 0x2a), mix(a.g, 0x20), mix(a.b, 0x18));
}

/** dim：暗的地方，風也畫成紙色、不畫白的（白色漩渦在暗處一樣刺眼） */
export function windWipe(scene: Phaser.Scene, paper: number, ms = 480, dim = false): Promise<void> {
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
      g.lineStyle(16 - t * 11, dim ? paper : 0xffffff, 0.92 - t * 0.35);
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
