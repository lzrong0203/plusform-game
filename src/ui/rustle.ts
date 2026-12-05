// 草叢沙沙：走進高草叢的那一格，幾根草往兩邊晃、幾片碎葉往上跳（v0.3 盲測：走進草叢沒有反應，新手不知道那裡可以找島獸）。
// 顏色取自地圖上草叢的亮部（tools 量的：暗 #2b4026、中 #33492d、亮 #415931），再提亮一點才看得出在動。
// 「減少動態」時不畫。
import Phaser from 'phaser';
import { reducedMotion } from '../input';

// 第一版用地圖草叢的顏色，手機截圖幾乎看不見；改用草尖的亮綠（截圖量的約 #6e9a46–#a3c76e）
// v1.1.7 盲測 Codex：亮綠草葉筆直、邊緣很硬，跟腳下柔暗的長草像兩套素材 → 草葉改成彎的、細尖，底下接近地圖的草、越往上越亮
const BASE = [0x3f6a2c, 0x46722f, 0x4f7c36];
const BLADE = [0x6f9e48, 0x7aa64f, 0x86b05a];
const LEAF = [0xa3c76e, 0x8cb85c];

/** 一片彎的草葉：底部寬、尖端細，往 bend 那邊彎（from、to 是從底到尖的哪一段，0–1） */
function blade(h: number, w: number, bend: number, from = 0, to = 1) {
  const pts: Phaser.Types.Math.Vector2Like[] = [];
  const N = 6, at = (t: number, side: number) => ({ x: bend * t * t + side * (w / 2) * (1 - t), y: -h * t });
  for (let k = 0; k <= N; k++) pts.push(at(from + (to - from) * (k / N), -1));
  for (let k = N; k >= 0; k--) pts.push(at(from + (to - from) * (k / N), 1));
  return pts;
}

/** (x, y) 是腳底（設計座標）；depth 用腳底的 y，畫在走路的人前面一點。size 1 = 主角，貓小一點。 */
export function rustle(scene: Phaser.Scene, x: number, y: number, size = 1, onTop = 0) {
  if (reducedMotion()) return;
  const depth = y + 1 + onTop;
  // 草：從腳兩邊冒出來，往外倒再彈回
  const blades = [-20, -13, -6, 7, 14, 21].map((dx, i) => {
    const h = (24 + (i % 3) * 5) * size, w = 6 * size;
    const bend = (dx < 0 ? -1 : 1) * (5 + (i % 3) * 2) * size;
    const g = scene.add.graphics().setDepth(depth).setPosition(x + dx * size, y + 2);
    g.fillStyle(BASE[i % BASE.length], 0.95).fillPoints(blade(h, w, bend), true);
    g.fillStyle(BLADE[i % BLADE.length], 0.95).fillPoints(blade(h, w, bend, 0.4, 1), true);
    g.fillStyle(LEAF[0], 0.8).fillPoints(blade(h, w * 0.5, bend, 0.72, 1), true);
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
