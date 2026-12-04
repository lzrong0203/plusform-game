// 隔天早上（v1.0，docs/design/v10_設計.md 第 6 節）：最後一張作業從天上飄下來；隊伍裡最常上場的那隻跑回來蹭阿橘。
// 字在 scripts.json 的 last_morning，這裡只演畫面。「減少動態」時不飄、不跑，直接擺到結果。
import Phaser from 'phaser';
import { reducedMotion } from '../input';
import { sfx } from '../sfx';
import { paperTexture } from './page';
import { RES } from './view';

const tween = (scene: Phaser.Scene, cfg: Phaser.Types.Tweens.TweenBuilderConfig) =>
  new Promise<void>((r) => scene.tweens.add({ ...cfg, onComplete: () => r() }));

/** 一張紙從畫面上方左右晃著飄下來，落在 (x, y)（設計座標，腳底）。回傳地上的紙，攤開作業時收掉 */
export async function pageFall(scene: Phaser.Scene, x: number, y: number) {
  const cam = scene.cameras.main;
  const top = cam.worldView.y - 40;
  const p = scene.add.image(x - 60, top, paperTexture(scene)).setScale(1.3 / RES).setDepth(99990).setAngle(-20);
  if (reducedMotion()) { p.setPosition(x, y).setScale(1 / RES).setAngle(-8).setDepth(y); return p; }
  sfx(scene, 'peek', 0.4);
  // 落葉的飄法：往下一段、往另一邊擺一下，三次
  const legs = 4, dy = (y - top) / legs;
  for (let k = 0; k < legs; k++) {
    const side = k % 2 ? -1 : 1;
    await tween(scene, { targets: p, x: x + side * (k === legs - 1 ? 0 : 50), y: top + dy * (k + 1), angle: side * 22, duration: 620, ease: 'Sine.inOut' });
  }
  await tween(scene, { targets: p, angle: -8, scale: 1 / RES, duration: 200, ease: 'Quad.out' });
  p.setDepth(y);
  return p;
}

/**
 * 隊伍裡最常上場的那隻：昨晚跟著風雨回家了，早上從畫面左邊跑回來，在阿橘旁邊蹭兩下。
 * key：島獸圖；cat：阿橘的圖。回傳跑回來的那隻（留在畫面上，換地圖時跟著清掉）。
 */
export async function partnerBack(scene: Phaser.Scene, key: string, cat: Phaser.GameObjects.Image, T: number) {
  const cam = scene.cameras.main;
  const h = T * 0.95;
  const m = scene.add.image(cam.worldView.x - T, cat.y, key).setOrigin(0.5, 1);
  m.setScale(h / m.height).setDepth(cat.y);
  const at = cat.x - T * 0.85;
  if (reducedMotion()) { m.setX(at); return m; }
  // 一蹦一蹦跑過來
  const run = scene.tweens.add({ targets: m, y: cat.y - 10, duration: 140, yoyo: true, repeat: -1, ease: 'Sine.out' });
  await tween(scene, { targets: m, x: at, duration: Math.min(1600, Math.abs(at - m.x) * 3), ease: 'Sine.out' });
  run.stop(); m.setY(cat.y);
  // 蹭兩下：往阿橘靠、身體歪一下
  for (let k = 0; k < 2; k++) {
    await tween(scene, { targets: m, x: at + T * 0.22, angle: 10, duration: 200, yoyo: true, ease: 'Sine.inOut' });
  }
  m.setAngle(0);
  return m;
}
