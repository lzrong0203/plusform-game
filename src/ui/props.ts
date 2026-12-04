import type Phaser from 'phaser';
import type { Prop } from '../core/map';

/** 旗標設了才畫的小東西（v0.5 第二天颱風倒數）。畫在地圖上、人物後面（depth 0.5），程式畫，不是新的生成圖。 */
const WOOD = 0xa9784a, WOOD_DARK = 0x6e4a2c, LINE = 0x3d2a1a, NAIL = 0x2b2b2b, ROPE = 0xd8bf86, ROPE_DARK = 0x8a7040;

export function drawProp(scene: Phaser.Scene, p: Prop, T: number): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics().setDepth(0.5);
  const x = p.x * T, y = p.y * T, w = p.w * T, h = p.h * T;
  if (p.kind === 'planks') {
    // 窗戶釘兩片木板，一片斜一點；兩頭超出窗框、四個釘子
    const bh = Math.max(6, h * 0.24);
    const board = (cy: number, ang: number) => {
      const cx = x + w / 2, len = w * 1.12;
      const c = Math.cos(ang), s = Math.sin(ang);
      const pts = [[-len / 2, -bh / 2], [len / 2, -bh / 2], [len / 2, bh / 2], [-len / 2, bh / 2]].map(([u, v]) => ({ x: cx + u * c - v * s, y: cy + u * s + v * c }));
      g.fillStyle(WOOD, 1).fillPoints(pts, true);
      g.lineStyle(2, LINE, 1).strokePoints(pts, true);
      g.lineStyle(1, WOOD_DARK, 0.7).lineBetween((pts[0].x + pts[3].x) / 2 + 4 * c, (pts[0].y + pts[3].y) / 2 + 4 * s, (pts[1].x + pts[2].x) / 2 - 4 * c, (pts[1].y + pts[2].y) / 2 - 4 * s);
      for (const k of [-0.42, 0.42]) g.fillStyle(NAIL, 1).fillCircle(cx + k * len * c, cy + k * len * s, Math.max(1.5, bh * 0.12));
    };
    board(y + h * 0.3, -0.06);
    board(y + h * 0.72, 0.09);
  } else {
    // 繩子：斜斜繞幾圈
    const n = Math.max(2, Math.round(p.w * 2));
    for (let i = 0; i < n; i++) {
      const x0 = x + (w * (i + 0.5)) / n - T * 0.08, x1 = x0 + T * 0.16;
      g.lineStyle(5, ROPE_DARK, 1).lineBetween(x0, y, x1, y + h);
      g.lineStyle(3, ROPE, 1).lineBetween(x0, y, x1, y + h);
    }
  }
  return g;
}
