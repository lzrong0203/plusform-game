// 人物描邊、背景調淡（研究：docs/research/mobile_readability.md 第三節第 3、5 項；網址 ?look=c、?look=d 才用）。
// 兩個都只在第一次用到那張圖時，在 canvas 上處理一次，存成新的圖；不是每一格畫面都跑的濾鏡。
import Phaser from 'phaser';

type Src = CanvasImageSource & { width: number; height: number };

/** 描邊：深棕、不透明度 90%。對亮地面（土路、廟埕石板）約 9:1。 */
const OUTLINE_COLOR = '#2b1d12';
const OUTLINE_ALPHA = 0.9;

/**
 * 回傳描邊版的圖（key 後面加 @ol 和邊寬）。r 是邊寬，單位是原圖像素。
 * 做法：把原圖剪影塗成深棕，往 24 個方向各挪 r 和 r/2 畫一次，疊成一圈，再把原圖畫在上面。
 * 新圖四邊各多 r 像素，用的地方要把原點往下挪（見 Overworld.setArt）。
 */
export function outlinedKey(scene: Phaser.Scene, key: string, r: number): string {
  r = Math.max(1, Math.round(r));
  const k = `${key}@ol${r}`;
  if (scene.textures.exists(k)) return k;
  const src = scene.textures.get(key).getSourceImage() as Src;
  const w = src.width + 2 * r, h = src.height + 2 * r;
  const sil = document.createElement('canvas');
  sil.width = src.width; sil.height = src.height;
  const s = sil.getContext('2d')!;
  s.drawImage(src, 0, 0);
  s.globalCompositeOperation = 'source-in';
  s.fillStyle = OUTLINE_COLOR;
  s.fillRect(0, 0, sil.width, sil.height);
  const ring = document.createElement('canvas');
  ring.width = w; ring.height = h;
  const g = ring.getContext('2d')!;
  for (const rr of [r, r / 2]) {
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      g.drawImage(sil, r + Math.cos(a) * rr, r + Math.sin(a) * rr);
    }
  }
  const tex = scene.textures.createCanvas(k, w, h)!;
  const ctx = tex.getContext();
  ctx.globalAlpha = OUTLINE_ALPHA;
  ctx.drawImage(ring, 0, 0);
  ctx.globalAlpha = 1;
  ctx.drawImage(src, r, r);
  tex.refresh();
  return k;
}

/**
 * 背景調淡：飽和度 −25%、亮度 −8%（量到的效果：廟埕石板彩度 30 → 21，人物的顏色相對跳出來）。
 * 不用 ctx.filter（舊一點的 iPhone Safari 不支援），直接改像素。地圖 1296×864，處理一次約幾十毫秒。
 */
export function dimmedKey(scene: Phaser.Scene, key: string, sat = 0.75, bright = 0.92): string {
  const k = `${key}@dim`;
  if (scene.textures.exists(k)) return k;
  const src = scene.textures.get(key).getSourceImage() as Src;
  const tex = scene.textures.createCanvas(k, src.width, src.height)!;
  const ctx = tex.getContext();
  ctx.drawImage(src, 0, 0);
  const img = ctx.getImageData(0, 0, src.width, src.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], gg = d[i + 1], b = d[i + 2];
    const l = 0.2126 * r + 0.7152 * gg + 0.0722 * b;
    d[i] = (l + (r - l) * sat) * bright;
    d[i + 1] = (l + (gg - l) * sat) * bright;
    d[i + 2] = (l + (b - l) * sat) * bright;
  }
  ctx.putImageData(img, 0, 0);
  tex.refresh();
  return k;
}
