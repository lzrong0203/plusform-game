// 山頂：阿明第二場打完以後（v0.5，docs/design/v05_設計.md 第 5 節「轉」）。字在 scripts.json 的 ming2_story，這裡只演畫面：
// look 鏡頭移到山頂、一團小風在轉 → catch 阿明衝過去把打開的好紙傘罩下去，小風哭、打雷 → release 阿明自己把傘拿起來放走 → back 鏡頭回主角。
// 「減少動態」時不轉、不閃、不飛，直接擺到結果。
import Phaser from 'phaser';
import { reducedMotion } from '../input';
import { session } from '../session';
import { sfx } from '../sfx';
import { drawSwirl } from './page';

const tween = (scene: Phaser.Scene, cfg: Phaser.Types.Tweens.TweenBuilderConfig) =>
  new Promise<void>((r) => scene.tweens.add({ ...cfg, onComplete: () => r() }));
const wait = (scene: Phaser.Scene, ms: number) => new Promise<void>((r) => scene.time.delayedCall(ms, r));

/**
 * 海邊（v0.5 結尾）：燈塔門口，警鐘的繩子上纏著一小團風，一下一下拉繩子。bell：鐘那一格。
 * 回傳的物件留在畫面上（v0.5 停在這裡），換地圖時跟著場景清掉。
 */
export async function bellWind(scene: Phaser.Scene, T: number, bell: [number, number]) {
  const x = bell[0] * T + T / 2, y = bell[1] * T + T * 0.35;
  const c = scene.add.container(x - T * 0.1, y).setDepth(y + T);
  const g = scene.add.graphics();
  drawSwirl(g, 2, 1.6, { color: 0xdfe9f5 });
  c.add(g);
  const cam = scene.cameras.main;
  cam.stopFollow();
  cam.pan(x, y + cam.worldView.height * 0.12, reducedMotion() ? 1 : 700, 'Sine.easeInOut');
  if (reducedMotion()) { await wait(scene, 50); return c; }
  scene.tweens.add({ targets: c, angle: -360, duration: 2600, repeat: -1 });
  c.setScale(0);
  await wait(scene, 500);
  await tween(scene, { targets: c, scale: 1, duration: 360, ease: 'Back.out' });
  // 拉繩子：往下一拉、鐘響一聲，兩次
  for (let k = 0; k < 2; k++) {
    await tween(scene, { targets: c, y: y + T * 0.35, duration: 220, ease: 'Quad.in' });
    sfx(scene, 'alarm');
    await tween(scene, { targets: c, y, duration: 320, ease: 'Sine.out' });
  }
  return c;
}

/**
 * v1.0：推不開門以後，那團小風鬆開繩子，繞燈塔往上飛、不見了；門被它帶起來的風吹開一條縫（門口晃一下）。
 * c：bellWind 留在畫面上的那團（讀檔進來沒有的話，在鐘那邊重畫一團）。
 */
export async function bellWindGo(scene: Phaser.Scene, T: number, bell: [number, number], c?: Phaser.GameObjects.Container) {
  const x = bell[0] * T + T / 2, y = bell[1] * T + T * 0.35;
  if (!c || !c.active) {
    c = scene.add.container(x - T * 0.1, y).setDepth(y + T);
    const g = scene.add.graphics();
    drawSwirl(g, 2, 1.6, { color: 0xdfe9f5 });
    c.add(g);
  }
  sfx(scene, 'gust', 0.6);
  if (reducedMotion()) { c.destroy(); await wait(scene, 50); return; }
  scene.tweens.add({ targets: c, angle: c.angle - 720, duration: 1400 });
  // 繞到燈塔左邊、往上，越飛越小
  await tween(scene, { targets: c, x: x - T * 2.2, y: y - T * 1.2, duration: 520, ease: 'Sine.inOut' });
  await tween(scene, { targets: c, x: x - T * 1.4, y: y - T * 4, scale: 0.3, alpha: 0, duration: 700, ease: 'Quad.in' });
  c.destroy();
  scene.cameras.main.shake(220, 0.004);
  sfx(scene, 'creak');
  await wait(scene, 380);
}

export class SummitScene {
  private wind?: Phaser.GameObjects.Container;
  private umbrella?: Phaser.GameObjects.Image;
  private shake?: Phaser.Tweens.Tween;

  constructor(private scene: Phaser.Scene, private T: number) {}

  /** 過場要看的東西（小風、罩著牠的傘）在世界座標的範圍：對話框不要蓋住（v1.1.7 盲測 Codex：「小風在傘下哇一聲哭了」只露出一雙鞋） */
  focus(): Phaser.Geom.Rectangle | undefined {
    const w = this.wind;
    if (!w?.active || !w.visible) return undefined;
    // 漩渦是程式畫的（Graphics 沒有大小），自己算：drawSwirl 第 2 級半徑 18，放大 1.7 倍，再留一點邊
    const R = 18 * 1.7 * Math.max(0.55, w.scale) + 10;
    const r = new Phaser.Geom.Rectangle(w.x - R, w.y - R, R * 2, R * 2);
    if (this.umbrella?.active) Phaser.Geom.Rectangle.Union(r, this.umbrella.getBounds(), r);
    return r;
  }

  /** 鏡頭移到山頂那團小風（at：格子座標），小風冒出來在轉。
   *  frameY：給了就把鏡頭中心放在這個高度（主角和小風都要在下方對話框上面，v1.1.15 盲測 Codex 圖 22） */
  async look(at: [number, number], frameY?: number) {
    const s = this.scene, T = this.T, cam = s.cameras.main;
    const x = at[0] * T, y = at[1] * T;
    cam.stopFollow();
    cam.pan(x, frameY ?? y + cam.worldView.height * 0.15, reducedMotion() ? 1 : 800, 'Sine.easeInOut');
    const c = s.add.container(x, y).setDepth(y + T);
    const g = s.add.graphics();
    drawSwirl(g, 2, 1.7, { color: 0xdfe9f5 });
    c.add(g);
    this.wind = c;
    if (reducedMotion()) { await wait(s, 50); return; }
    s.tweens.add({ targets: c, angle: -360, duration: 2600, repeat: -1 });
    c.setScale(0);
    await wait(s, 650);
    await tween(s, { targets: c, scale: 1, duration: 380, ease: 'Back.out' });
  }

  /** 一陣風把小風往阿明那邊吹過去（v1.1.13 盲測 Codex 圖 22～24：第二場輸了才說「讓你先」，下一段卻是他自己衝去罩住；
   *  他說過「它要是自己飛過來，我就不客氣了」，讓小風先飄過去，他接下來出手才說得通） */
  async drift(ming: Phaser.GameObjects.Image) {
    const s = this.scene, w = this.wind;
    if (!w) return;
    const x = w.x + (ming.x - w.x) * 0.55, y = w.y + (ming.y - this.T - w.y) * 0.55;
    if (reducedMotion()) { w.setPosition(x, y).setDepth(y + this.T); return; }
    sfx(s, 'gust');
    await tween(s, { targets: w, x, y, duration: 900, ease: 'Sine.inOut', onUpdate: () => w.setDepth(w.y + this.T) });
  }

  /** 阿明衝過去，把打開的好紙傘從上面罩下去；小風在傘下發抖、哭，天上打雷
   *（第一版用收起來的傘，掉下來只是立在小風旁邊，看不出「罩住」） */
  async catch(ming: Phaser.GameObjects.Image) {
    const s = this.scene, T = this.T, w = this.wind;
    if (!w) return;
    await tween(s, { targets: ming, x: w.x - T * 1.1, y: w.y + T * 0.9, duration: reducedMotion() ? 1 : 520, ease: 'Quad.in',
      onUpdate: () => ming.setDepth(ming.y) });
    const key = session.tex('umbrella_open');
    const u = s.add.image(w.x, w.y - T * 2.5, s.textures.exists(key) ? key : '__WHITE').setOrigin(0.5, 0.72).setDepth(w.depth + 2);
    u.setScale((T * 2.2) / u.width);
    this.umbrella = u;
    sfx(s, 'throw');
    // 傘面蓋到小風上：傘面的下緣差不多到小風底下
    await tween(s, { targets: u, y: w.y, duration: reducedMotion() ? 1 : 340, ease: 'Quad.in' });
    await tween(s, { targets: w, scale: 0.55, duration: reducedMotion() ? 1 : 200 });
    if (reducedMotion()) return;
    this.shake = s.tweens.add({ targets: [w, u], x: '+=3', duration: 60, yoyo: true, repeat: -1 });
    // 打雷：畫面一白、晃一下，兩次
    for (let k = 0; k < 2; k++) {
      await wait(s, 260);
      s.cameras.main.flash(140, 255, 255, 255);
      s.cameras.main.shake(220, 0.006);
      sfx(s, 'hitStrong');
    }
  }

  /** 阿明把傘拿起來：小風一溜煙往上飛走 */
  async release() {
    const s = this.scene, T = this.T, w = this.wind, u = this.umbrella;
    this.shake?.stop();
    if (!w || !u) return;
    sfx(s, 'calm');
    if (reducedMotion()) { w.destroy(); u.destroy(); this.wind = this.umbrella = undefined; return; }
    await tween(s, { targets: u, y: u.y - T * 1.2, x: u.x - T * 0.5, angle: -18, duration: 300, ease: 'Back.out' });
    await tween(s, { targets: w, scale: 1.1, duration: 180, ease: 'Back.out' });
    void tween(s, { targets: w, x: w.x + T * 3, y: w.y - T * 4, alpha: 0, duration: 900, ease: 'Sine.in', onComplete: () => w.destroy() });
    await wait(s, 700);
    await tween(s, { targets: u, alpha: 0, duration: 300, onComplete: () => u.destroy() });
    this.wind = this.umbrella = undefined;
  }

  /** 阿明走回小平台（home：格子），鏡頭回主角 */
  async back(ming: Phaser.GameObjects.Image, home: [number, number], hero: Phaser.GameObjects.Image) {
    const s = this.scene, T = this.T, cam = s.cameras.main;
    const ms = reducedMotion() ? 1 : 520;
    await tween(s, { targets: ming, x: home[0] * T + T / 2, y: home[1] * T + T - 4, duration: ms, onUpdate: () => ming.setDepth(ming.y) });
    cam.pan(hero.x, hero.y - 30, reducedMotion() ? 1 : 700, 'Sine.easeInOut');
    await wait(s, reducedMotion() ? 20 : 720);
    cam.startFollow(hero, true, 0.2, 0.2, 0, 30);
  }
}
