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

/**
 * 片尾之後的最後一個畫面：鏡頭移到榕樹梢，一小團落葉逆時針轉一圈、散開（不講破，跟作業上的漩渦同一個方向）。
 * (x, y)：樹梢的位置（設計座標）。結束時鏡頭回到原本跟著的人。
 */
export async function leafSwirl(scene: Phaser.Scene, x: number, y: number, T: number) {
  const cam = scene.cameras.main;
  const follow = (cam as unknown as { _follow?: Phaser.GameObjects.GameObject })._follow;
  const rm = reducedMotion();
  cam.stopFollow();
  cam.pan(x, y + T * 1.2, rm ? 1 : 900, 'Sine.easeInOut');
  await new Promise<void>((r) => scene.time.delayedCall(rm ? 30 : 1100, r));
  const c = scene.add.container(x, y).setDepth(99990);
  const COLORS = [0x6f9a4a, 0x8db35a, 0xc9b04a, 0x5d8a3c, 0xa8c46a, 0xd4a84a, 0x7fa650, 0xb8c85a, 0x93b04e];
  const n = COLORS.length;
  for (let i = 0; i < n; i++) {
    // 螺線排：越外圈越遠，看得出是一團在轉的風
    const a = (i / n) * Math.PI * 2 * 1.6, r = T * (0.3 + (i / n) * 0.75);
    const leaf = scene.add.ellipse(Math.cos(a) * r, Math.sin(a) * r, T * 0.3, T * 0.15, COLORS[i]).setAngle((a * 180) / Math.PI + 90);
    leaf.setStrokeStyle(1, 0x3d5a2a, 0.6);
    c.add(leaf);
  }
  if (rm) {
    await new Promise<void>((r) => scene.time.delayedCall(1800, r));
    c.destroy();
  } else {
    sfx(scene, 'gust', 0.25);
    c.setScale(0.6).setAlpha(0);
    await tween(scene, { targets: c, alpha: 1, scale: 1, duration: 400, ease: 'Sine.out' });
    // 逆時針轉一圈
    await tween(scene, { targets: c, angle: -360, duration: 2200, ease: 'Sine.inOut' });
    // 散開、飄走
    await tween(scene, { targets: c, scale: 1.8, alpha: 0, x: x + T * 1.2, y: y - T * 0.6, duration: 900, ease: 'Quad.in' });
    c.destroy();
  }
  await new Promise<void>((r) => scene.time.delayedCall(rm ? 30 : 500, r));
  if (follow) {
    const f = follow as unknown as { x: number; y: number };
    cam.pan(f.x, f.y - 30, rm ? 1 : 700, 'Sine.easeInOut');
    await new Promise<void>((r) => scene.time.delayedCall(rm ? 30 : 720, r));
    cam.startFollow(follow, true, 0.2, 0.2, 0, 30);
  }
}

/**
 * 旺來仔回到阿伯身邊（v1.1.11 盲測 Codex：標題說「把島獸找回家」，片尾看不到島獸回到主人身邊）。
 * m：已經跑回來的那隻（partner_back 剛好是旺來仔），沒有就從主角身上的傘冒出來。
 * 鏡頭先移到兩個人中間（阿伯在榕樹下，離阿嬤家有一段），旺來仔一蹦一蹦跑到阿伯腳邊、蹭兩下。回傳那隻，留在阿伯旁邊。
 */
export async function runToOwner(scene: Phaser.Scene, key: string, m: Phaser.GameObjects.Image | null, hero: { x: number; y: number }, owner: { x: number; y: number }, T: number,
  onImage?: (m: Phaser.GameObjects.Image) => void) {
  const rm = reducedMotion();
  const cam = scene.cameras.main;
  cam.stopFollow();
  cam.pan((hero.x + owner.x) / 2, (hero.y + owner.y) / 2 - 30, rm ? 1 : 800, 'Sine.easeInOut');
  if (!m) {
    m = scene.add.image(hero.x, hero.y, key).setOrigin(0.5, 1);
    const s = (T * 0.95) / m.height;
    m.setScale(rm ? s : 0).setDepth(hero.y + 1);
    onImage?.(m);
    if (!rm) { sfx(scene, 'open', 0.6); await tween(scene, { targets: m, scale: s, y: hero.y + 4, duration: 320, ease: 'Back.out' }); }
  }
  if (m) onImage?.(m);
  const side = owner.x < hero.x ? 1 : -1; // 停在阿伯靠主角那一邊
  const at = { x: owner.x + side * T * 0.8, y: owner.y };
  if (rm) { m.setPosition(at.x, at.y).setDepth(at.y); await new Promise<void>((r) => scene.time.delayedCall(30, r)); return m; }
  await new Promise<void>((r) => scene.time.delayedCall(500, r));
  m.setFlipX(side > 0); // 圖是朝右的：往左跑就翻過來
  const baseY = m.y;
  const dist = Math.hypot(at.x - m.x, at.y - baseY);
  const run = scene.tweens.add({ targets: m, scaleY: m.scaleY * 0.9, duration: 140, yoyo: true, repeat: -1, ease: 'Sine.out' });
  await tween(scene, { targets: m, x: at.x, y: at.y, duration: Math.min(2400, dist * 3), ease: 'Sine.inOut', onUpdate: () => m!.setDepth(m!.y) });
  run.stop(); m.setScale(Math.abs(m.scaleX), Math.abs(m.scaleX));
  // 蹭兩下：往阿伯靠、身體歪一下
  for (let k = 0; k < 2; k++) await tween(scene, { targets: m, x: at.x - side * T * 0.22, angle: -side * 10, duration: 200, yoyo: true, ease: 'Sine.inOut' });
  m.setAngle(0);
  return m;
}

/** 講完：旺來仔跑回主角身邊（阿伯讓牠繼續跟著你），鏡頭回到主角、接著跟 */
export async function runBack(scene: Phaser.Scene, m: Phaser.GameObjects.Image, to: { x: number; y: number }, follow: Phaser.GameObjects.Sprite | Phaser.GameObjects.Image) {
  const rm = reducedMotion();
  const cam = scene.cameras.main;
  if (rm) m.setPosition(to.x, to.y).setDepth(to.y);
  else {
    m.setFlipX(to.x < m.x);
    const dist = Math.hypot(to.x - m.x, to.y - m.y);
    cam.pan(follow.x, follow.y - 30, Math.min(2400, dist * 3), 'Sine.easeInOut');
    const run = scene.tweens.add({ targets: m, scaleY: m.scaleY * 0.9, duration: 140, yoyo: true, repeat: -1, ease: 'Sine.out' });
    await tween(scene, { targets: m, x: to.x, y: to.y, duration: Math.min(2400, dist * 3), ease: 'Sine.inOut', onUpdate: () => m.setDepth(m.y) });
    run.stop(); m.setScale(Math.abs(m.scaleX), Math.abs(m.scaleX)).setFlipX(false);
  }
  cam.startFollow(follow, true, 0.2, 0.2, 0, 30);
}
