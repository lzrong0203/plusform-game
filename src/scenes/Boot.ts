// 載入素材：正式版的圖和音樂；有開畫風實測（?styletest=1）才多載另外三套。
import Phaser from 'phaser';
import { session } from '../session';
import { flatCamera, RES, viewSize } from '../ui/view';
import { bootFiles } from '../ui/lazy';
import { drawSwirl } from '../ui/page';
import { reducedMotion } from '../input';
import { GAME_NAME } from '../version';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('boot');
  }

  preload() {
    flatCamera(this);
    document.documentElement.classList.add('booting');
    const { width, height } = viewSize(this);
    // 作業紙的米色底＋遊戲名＋作業角落那種鉛筆小漩渦在轉
    // （v1.1.7 盲測 Gemini：載入畫面是生硬的純黑底加小字；12/08 Short 上架後，觀眾點進來第一眼就是這個）
    const cx = width / 2, cy = height / 2;
    this.add.rectangle(0, 0, width, height, 0xf1e6cc).setOrigin(0);
    this.add.text(cx, cy - 96, GAME_NAME, { fontFamily: 'Huninn, sans-serif', fontSize: '52px', color: '#4a3a26', resolution: RES }).setOrigin(0.5);
    const sw = this.add.graphics().setPosition(cx, cy - 8);
    drawSwirl(sw, 3, 1.1, { color: 0x5f7590 });
    if (!reducedMotion()) this.tweens.add({ targets: sw, angle: -360, duration: 2400, repeat: -1 });
    const label = this.add.text(cx, cy + 82, '載入中……', { fontFamily: 'Huninn, sans-serif', fontSize: '22px', color: '#6b5a3e', resolution: RES }).setOrigin(0.5);
    const bar = this.add.graphics();
    const bw = 320, by = cy + 44;
    const paint = (p: number) => bar.clear().fillStyle(0xe0d0a8).fillRoundedRect(cx - bw / 2, by, bw, 12, 6)
      .fillStyle(0xd99a2b).fillRoundedRect(cx - bw / 2, by, Math.max(12, bw * p), 12, 6);
    paint(0);
    // 上面這些畫進第一格以後才讓畫布出現（之前是一整片黑，見 style.css 的 prepaint）
    this.game.events.once(Phaser.Core.Events.POST_RENDER, () => document.documentElement.classList.remove('prepaint'));
    this.load.on('progress', paint);
    this.load.on('complete', () => label.destroy());
    // 正式版的大圖（地圖、戰鬥背景、插畫、作業頁、前景）等用到才載（src/ui/lazy.ts：iPhone 一次全載會被 Safari 關掉重開）
    for (const s of session.sets) {
      for (const [name, path] of s.key === 'game' ? bootFiles(s.files) : Object.entries(s.files)) this.load.image(s.key === 'game' ? name : `${s.key}:${name}`, path);
    }
    // 音樂用到才下載（src/audio.ts）；標題那首先載，一進來就有聲音
    if (session.audio.bgm_title) this.load.audio('bgm_title', session.audio.bgm_title);
    this.load.on('loaderror', (f: { key: string }) => console.warn('素材載入失敗', f.key));
  }

  create() {
    for (const s of session.sets) {
      if (!s.pixelArt) continue;
      for (const name of Object.keys(s.files)) this.textures.get(`${s.key}:${name}`).setFilter(Phaser.Textures.FilterMode.NEAREST);
    }
    makeUmbrella(this);
    document.documentElement.classList.remove('booting');
    this.scene.start(new URLSearchParams(location.search).has('skiptitle') ? 'overworld' : 'title');
  }
}

/** 收服用的小紙傘：用程式畫（兩種畫風各一張），不用現成圖。 */
function makeUmbrella(scene: Phaser.Scene) {
  // 繪本：圓滑；像素：先畫 16×16 再放大
  const g = scene.add.graphics();
  const draw = (s: number, px: boolean) => {
    g.clear();
    const canopy = 0xd2553f, rib = 0x8a2f22, handle = 0xb98a4a;
    g.fillStyle(canopy);
    if (px) {
      g.fillRect(2 * s, 4 * s, 12 * s, 2 * s);
      g.fillRect(1 * s, 6 * s, 14 * s, 2 * s);
      g.fillRect(4 * s, 2 * s, 8 * s, 2 * s);
      g.fillStyle(rib);
      for (const x of [1, 5, 10, 14]) g.fillRect(x * s, 7 * s, s, s);
      g.fillStyle(handle);
      g.fillRect(7.5 * s, 8 * s, s, 6 * s);
      g.fillRect(6.5 * s, 13 * s, s, s);
      g.fillStyle(0x3b2a1c);
      g.fillRect(7.5 * s, 1 * s, s, s);
    } else {
      g.fillEllipse(8 * s, 6 * s, 15 * s, 9 * s);
      g.fillStyle(0xfbf3e2, 0.35);
      g.fillEllipse(6 * s, 4.5 * s, 6 * s, 3 * s);
      g.lineStyle(0.4 * s, rib);
      for (const x of [2, 5, 8, 11, 14]) g.lineBetween(8 * s, 1.8 * s, x * s, 9.5 * s);
      g.fillStyle(handle);
      g.fillRect(7.6 * s, 6 * s, 0.8 * s, 9 * s);
      g.lineStyle(0.8 * s, handle);
      g.beginPath(); g.arc(7 * s, 15 * s, 0.9 * s, 0, Math.PI, false); g.strokePath();
    }
  };
  draw(6, false);
  g.generateTexture('umbrella:ehon', 16 * 6, 17 * 6);
  draw(1, true);
  g.generateTexture('umbrella:pixel', 16, 16);
  scene.textures.get('umbrella:pixel').setFilter(Phaser.Textures.FilterMode.NEAREST);
  g.destroy();
}
