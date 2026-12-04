// 雲影：大片、邊緣很軟的深色橢圓，在地圖上慢慢往右飄（颱風倒數，資料在 src/core/weather.ts）。
// 放在地圖圖片上面、人物下面（depth 1；人物的 depth 是腳的 y），只暗地面。
import Phaser from 'phaser';
import type { Weather } from '../core/weather';
import { reducedMotion } from '../input';

const KEY = 'cloudShadow';
const SIZE = 256;

/** 軟邊的圓：中心不透明、往外漸淡到 0。第一次用到時在 canvas 上畫一次。 */
function shadowTexture(scene: Phaser.Scene) {
  if (scene.textures.exists(KEY)) return KEY;
  const tex = scene.textures.createCanvas(KEY, SIZE, SIZE)!;
  const ctx = tex.getContext();
  const g = ctx.createRadialGradient(SIZE / 2, SIZE / 2, 0, SIZE / 2, SIZE / 2, SIZE / 2);
  g.addColorStop(0, 'rgba(20,28,40,1)');
  g.addColorStop(0.45, 'rgba(20,28,40,0.75)');
  g.addColorStop(1, 'rgba(20,28,40,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, SIZE, SIZE);
  tex.refresh();
  return KEY;
}

export class CloudShadows {
  private blobs: { img: Phaser.GameObjects.Image; speed: number }[] = [];
  private span: { x0: number; x1: number };

  /** mapW、mapH：地圖大小（設計單位）。rand：0–1 的亂數（用遊戲的亂數，自動試玩才重現得了） */
  constructor(scene: Phaser.Scene, readonly weather: Weather, mapW: number, mapH: number, rand: () => number) {
    // 地圖四邊有鏡像補邊，雲在地圖左右各多半張的範圍裡飄，飄出去從另一邊回來
    this.span = { x0: -mapW * 0.5, x1: mapW * 1.5 };
    if (weather.dim > 0) {
      scene.add.rectangle(-mapW, -mapH, mapW * 3, mapH * 3, 0x1c2430, weather.dim).setOrigin(0).setDepth(1);
    }
    const key = shadowTexture(scene);
    for (let i = 0; i < weather.clouds; i++) {
      const w = mapW * (0.45 + rand() * 0.25);
      const x = this.span.x0 + ((i + rand() * 0.6) / weather.clouds) * (this.span.x1 - this.span.x0);
      const y = mapH * (0.15 + rand() * 0.7);
      const img = scene.add.image(x, y, key).setDepth(1).setAlpha(weather.cloudAlpha)
        .setDisplaySize(w, w * (0.5 + rand() * 0.2));
      this.blobs.push({ img, speed: weather.wind * (0.8 + rand() * 0.4) });
    }
  }

  /** 每一格畫面往右飄；減少動態：不動 */
  update(dt: number) {
    if (reducedMotion()) return;
    const { x0, x1 } = this.span;
    for (const b of this.blobs) {
      b.img.x += (b.speed * dt) / 1000;
      if (b.img.x - b.img.displayWidth / 2 > x1) b.img.x = x0 - b.img.displayWidth / 2;
    }
  }
}
