// 細雨：從畫面上方斜斜落下的雨絲。可以設一塊「擋雨」的範圍（傘面），雨落到那裡就消失，傘下就沒有雨。
import Phaser from 'phaser';
import { reducedMotion } from '../input';

const KEY = 'raindrop';

function dropTexture(scene: Phaser.Scene) {
  if (scene.textures.exists(KEY)) return KEY;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  // 淡藍灰、中間亮兩邊淡：亮的背景（稻田、石板）上也看得到
  g.fillStyle(0xb9cadb, 1).fillRect(0, 0, 3, 20);
  g.fillStyle(0xf2f7fb, 1).fillRect(1, 0, 1, 20);
  g.generateTexture(KEY, 3, 20);
  g.destroy();
  return KEY;
}

/**
 * 在 (x0..x1, 從 top 落到 bottom) 這一塊下雨。shelter：擋雨的範圍（雨絲碰到就消失）。
 * 減少動態：不下雨（回傳 null）。
 */
export function startRain(scene: Phaser.Scene, area: { x0: number; x1: number; top: number; bottom: number },
  shelter: Phaser.Geom.Rectangle | Phaser.Geom.Ellipse, depth: number, opt: { alpha?: number; quantity?: number; frequency?: number } = {}) {
  if (reducedMotion()) return null;
  const fall = 620, slant = -70;
  const a = opt.alpha ?? 0.85;
  const em = scene.add.particles(0, 0, dropTexture(scene), {
    x: { min: area.x0, max: area.x1 + 80 },
    y: area.top - 20,
    speedY: { min: fall * 0.85, max: fall * 1.15 },
    speedX: slant,
    rotate: Phaser.Math.RadToDeg(Math.atan2(-slant, fall)),
    lifespan: ((area.bottom - area.top + 40) / fall) * 1000,
    frequency: opt.frequency ?? 10,
    quantity: opt.quantity ?? 3,
    alpha: { start: a, end: a * 0.6 },
    deathZone: { type: 'onEnter', source: shelter },
  });
  em.setDepth(depth);
  return em;
}

/** 雨慢慢停：不再落新的，等已經在落的落完再拿掉 */
export function stopRain(scene: Phaser.Scene, em: Phaser.GameObjects.Particles.ParticleEmitter | null) {
  if (!em) return;
  em.stop();
  scene.time.delayedCall(900, () => em.destroy());
}
