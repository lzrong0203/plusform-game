// 頭上的小符號：驚訝（！）、疑問（？）、冒汗、愛心。阿橘不講話，靠這些表現個性（docs/research/story_research.md 第 4 節）。
// 腳本也能用：{"emote": "cat", "icon": "sweat"}（who 是 cat、hero 或村民的 id）。
import Phaser from 'phaser';
import { reducedMotion } from '../input';
import type { Theme } from '../theme';
import { RES } from './view';

export const EMOTES = ['surprise', 'question', 'sweat', 'heart'] as const;
export type Emote = (typeof EMOTES)[number];

const BW = 34, BH = 30, TAIL = 6;

function draw(scene: Phaser.Scene, theme: Theme, icon: Emote) {
  const c = scene.add.container(0, 0);
  const g = scene.add.graphics();
  const top = -TAIL - BH;
  g.fillStyle(0x000000, 0.18).fillRoundedRect(-BW / 2 + 1, top + 2, BW, BH, 10);
  g.fillStyle(theme.panel, 0.97).fillRoundedRect(-BW / 2, top, BW, BH, 10);
  g.fillTriangle(-5, -TAIL - 1, 5, -TAIL - 1, 0, 0);
  g.lineStyle(2, theme.border, 0.9).strokeRoundedRect(-BW / 2, top, BW, BH, 10);
  g.lineBetween(-5, -TAIL, 0, 0).lineBetween(0, 0, 5, -TAIL);
  c.add(g);
  const cy = top + BH / 2;
  if (icon === 'surprise' || icon === 'question') {
    const t = scene.add.text(0, cy + 1, icon === 'surprise' ? '！' : '？', {
      fontFamily: `${theme.font}, sans-serif`, fontSize: '24px', fontStyle: 'bold',
      color: icon === 'surprise' ? '#d2553f' : theme.text, resolution: RES * 1.6,
    }).setOrigin(0.5);
    c.add(t);
  } else if (icon === 'sweat') {
    // 水滴：上尖下圓，淡藍
    const d = scene.add.graphics();
    d.fillStyle(0x6fb3e0, 1).fillCircle(0, cy + 4, 7).fillTriangle(-6, cy + 1, 6, cy + 1, 0, cy - 11);
    d.fillStyle(0xffffff, 0.8).fillCircle(-2.5, cy + 2.5, 2);
    c.add(d);
  } else {
    // 愛心：兩個圓＋一個三角形
    const h = scene.add.graphics();
    h.fillStyle(0xe0605a, 1).fillCircle(-5, cy - 2, 6).fillCircle(5, cy - 2, 6).fillTriangle(-10.5, cy, 10.5, cy, 0, cy + 11);
    c.add(h);
  }
  return c;
}

/**
 * 在 at 的頭上冒一個符號，彈出來、停一下、淡掉；人在走的話符號跟著走。回傳 Promise，演完才 resolve。
 * at：有 x、y（腳底）和 displayHeight 的圖
 */
/** size：戰鬥畫面的島獸比地圖上的人大很多，符號跟著放大（1 = 地圖上的大小） */
export function showEmote(scene: Phaser.Scene, theme: Theme, at: { x: number; y: number; displayHeight: number }, icon: Emote, ms = 900, size = 1): Promise<void> {
  const place = () => c.setPosition(at.x, at.y - at.displayHeight - 4);
  const c = draw(scene, theme, icon).setDepth(9500);
  place();
  scene.events.on(Phaser.Scenes.Events.UPDATE, place);
  return new Promise((done) => {
    // 正常演完和換場景（遇敵、換地圖）都走這裡，只清一次（12/04 Codex review：換場景後還在更新已刪掉的符號、Promise 不會結束）
    let ended = false;
    const end = () => {
      if (ended) return;
      ended = true;
      scene.events.off(Phaser.Scenes.Events.UPDATE, place);
      scene.events.off(Phaser.Scenes.Events.SHUTDOWN, end);
      if (c.active) c.destroy();
      done();
    };
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, end);
    c.setScale(size);
    if (reducedMotion()) { scene.time.delayedCall(ms, end); return; }
    c.setScale(0.3 * size).setAlpha(0);
    scene.tweens.add({ targets: c, scale: size, alpha: 1, duration: 170, ease: 'Back.out' });
    scene.tweens.add({ targets: c, alpha: 0, delay: ms - 160, duration: 160, onComplete: end });
  });
}
