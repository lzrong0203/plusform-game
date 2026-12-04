// 草叢沙沙：走進高草叢的那一格，幾根草往兩邊晃、幾片碎葉往上跳（v0.3 盲測：走進草叢沒有反應，新手不知道那裡可以找島獸）。
// 顏色取自地圖上草叢的亮部（tools 量的：暗 #2b4026、中 #33492d、亮 #415931），再提亮一點才看得出在動。
// 「減少動態」時不畫。
import Phaser from 'phaser';
import { reducedMotion } from '../input';

// 第一版用地圖草叢的顏色，手機截圖幾乎看不見；改用草尖的亮綠（截圖量的約 #6e9a46–#a3c76e）
const BLADE = [0x5d8c3c, 0x6f9e48, 0x80ad55];
const LEAF = [0xa3c76e, 0x8cb85c];

/** (x, y) 是腳底（設計座標）；depth 用腳底的 y，畫在走路的人前面一點。size 1 = 主角，貓小一點。 */
export function rustle(scene: Phaser.Scene, x: number, y: number, size = 1, onTop = 0) {
  if (reducedMotion()) return;
  const depth = y + 1 + onTop;
  // 草：從腳兩邊冒出來，往外倒再彈回
  const blades = [-20, -13, -6, 7, 14, 21].map((dx, i) => {
    const h = (24 + (i % 3) * 5) * size, w = 5 * size;
    const g = scene.add.graphics().setDepth(depth).setPosition(x + dx * size, y + 2);
    g.fillStyle(BLADE[i % BLADE.length], 1).fillTriangle(-w / 2, 0, w / 2, 0, (dx < 0 ? -2 : 2) * size, -h);
    g.fillStyle(LEAF[0], 0.9).fillTriangle(-w / 4, -h * 0.45, w / 4, -h * 0.45, (dx < 0 ? -2 : 2) * size, -h);
    const lean = (dx < 0 ? -1 : 1) * (18 + (i % 2) * 8);
    scene.tweens.add({ targets: g, angle: lean, duration: 140, ease: 'Quad.out', yoyo: true, hold: 60,
      onComplete: () => scene.tweens.add({ targets: g, alpha: 0, duration: 160, onComplete: () => g.destroy() }) });
    return g;
  });
  // 碎葉：往上跳一下、落下、淡掉
  for (let i = 0; i < 4; i++) {
    const dx = (i - 1.5) * 10 * size + Phaser.Math.Between(-3, 3);
    const leaf = scene.add.ellipse(x + dx, y - 10 * size, 9 * size, 4 * size, LEAF[i % LEAF.length]).setDepth(depth).setAngle(Phaser.Math.Between(-40, 40));
    const peak = y - (30 + Phaser.Math.Between(0, 10)) * size;
    scene.tweens.add({ targets: leaf, y: peak, x: leaf.x + (i - 1.5) * 8 * size, angle: leaf.angle + 90, duration: 200, ease: 'Quad.out',
      onComplete: () => scene.tweens.add({ targets: leaf, y: peak + 16 * size, alpha: 0, duration: 320, ease: 'Quad.in', onComplete: () => leaf.destroy() }) });
  }
  return blades.length;
}
