// 大張的圖（地圖、戰鬥背景、插畫卡、作業頁、前景遮罩）用到才載入，換場景時放掉用不到的。
// 12/05 Steve 用 iPhone Safari 打開「一直閃，還沒按開始」：一開始就把 97 張圖全載進來，解開約 250 MB，
// 再加上傳到顯示卡那一份，Safari 會把分頁關掉自動重開，一直循環。現在開頭只載約 22 MB（人物、島獸、介面），
// 每個場景在 preload() 裡載自己要的那幾張（地圖一張最多 26 MB）。
// 只管正式版（session.sets 裡 key 是 game 的那套）；畫風實測（?styletest=1）照舊一開始全載。
import Phaser from 'phaser';
import { session } from '../session';
import { RES } from './view';
import { announce } from './announce';

// tv_：颱風前一晚的電視框，演到才載（12/05 Codex review：原本開機就載、一直留著，約 1.5 MB）
const LAZY = /^(map|battlebg|ill|diary|occ|tv)_/;

/** 這張圖是不是等用到才載 */
export const isLazy = (key: string) => LAZY.test(key);

function pathOf(key: string): string | undefined {
  return session.sets.find((s) => s.key === 'game')?.files[key];
}

/** 在 preload() 裡用：把還沒載的排進這個場景的載入器，Phaser 載完才跑 create() */
export function queueImages(scene: Phaser.Scene, keys: string[]) {
  for (const k of new Set(keys)) {
    const p = pathOf(k);
    if (p && !scene.textures.exists(k)) scene.load.image(k, p);
  }
}

/**
 * 場景已經在跑的時候用（插畫卡）：載完才回來；載不到也回來（呼叫的地方會跳過沒有的圖）。
 * 等整批的 complete：下載到了卻解不開的圖（壞掉的 webp、伺服器回了網頁），Phaser 不發 filecomplete 也不發 loaderror，
 * 只發 complete（v1.1.4 Codex review：只等單張的話送別會永遠卡住）。
 */
export function ensureImages(scene: Phaser.Scene, keys: string[]): Promise<void> {
  const need = [...new Set(keys)].filter((k) => pathOf(k) && !scene.textures.exists(k));
  if (!need.length) return Promise.resolve();
  return new Promise((resolve) => {
    for (const k of need) scene.load.image(k, pathOf(k)!);
    scene.load.once('complete', () => resolve());
    if (!scene.load.isLoading()) scene.load.start();
  });
}

/**
 * 放掉這個場景用不到的大圖（在 preload() 一開始呼叫：上一個場景的東西都已經拆掉了）。
 * 換場景一律是 scene.start／restart，同時只有一個場景在用這些圖。
 */
export function keepOnly(scene: Phaser.Scene, keep: string[]) {
  const k = new Set(keep);
  for (const key of scene.textures.getTextureKeys()) {
    if (isLazy(key) && !k.has(key)) scene.textures.remove(key);
  }
}


/**
 * 這一區（地圖場景和從這裡打的戰鬥）要的大圖：地圖、前景遮罩、戰鬥背景（燈塔頂的送別也用它）、作業頁（選單隨時能看），
 * 燈塔以後再加插畫卡。戰鬥跟地圖留同一組，打完回地圖不用重載。最多約 90 MB（燈塔）。
 */
export function areaImages(): string[] {
  const m = session.map, f = session.game.flags;
  const files = session.sets.find((s) => s.key === 'game')?.files ?? {};
  const keys = [m.art.map, m.art.battlebg, ...(m.occluders ?? []).map((o) => o.art), ...Object.keys(files).filter((k) => k.startsWith('diary_'))];
  // 燈塔、送走風颱仔到看完片尾之間（颱風夜、隔天早上）先載插畫卡；破關後就不留（v1.1.4 Codex review：多 25 MB）
  if (m.art.map === 'map_lighthouse' || (f.sent_off && !f.finished)) keys.push(...Object.keys(files).filter((k) => k.startsWith('ill_')));
  return keys.map((k) => session.tex(k));
}

/** 載超過幾秒改說網路慢 */
export const SLOW_LOAD_MS = 6000;

/**
 * 在 preload() 一開始用：放掉別的、排好要的；載超過半秒（慢的手機、網路）中間寫「載入中……」，不要只剩一片空白。
 * 下面加一條進度（v1.1.33 盲測 Gemini：錄影那晚 Pages 很慢，換地圖要等 12–25 秒，只有一行小字，「會以為當機」）；
 * 超過 6 秒改寫「網路比較慢，還在下載……」。進度照檔案算：已經載完的檔案＋正在載的那幾個各載到幾成
 */
export function loadOnly(scene: Phaser.Scene, keys: string[]) {
  keepOnly(scene, keys);
  queueImages(scene, keys);
  const total = scene.load.list.size;
  if (!total) return;
  // 載入中的場景還沒開始跑：場景的計時器不走、鏡頭還沒設好，用瀏覽器的計時器、直接用畫布像素排
  const label = scene.add.text(0, 0, '載入中……', {
    // 22 → 26：手機上一個字約 12 點，太小（v1.1.34 截圖）
    fontFamily: 'Huninn, sans-serif', fontSize: `${Math.round(26 * RES)}px`, color: '#f3ecdc',
  }).setOrigin(0.5).setScrollFactor(0).setAlpha(0);
  const bar = scene.add.graphics().setScrollFactor(0).setAlpha(0);
  const part = new Map<string, number>();
  let done = 0;
  const bw = 320 * RES, bh = 10 * RES;
  const paint = () => {
    const p = Math.min(1, (done + [...part.values()].reduce((a, b) => a + b, 0)) / total);
    const x = scene.scale.width / 2 - bw / 2, y = scene.scale.height / 2 + 30 * RES;
    label.setPosition(scene.scale.width / 2, scene.scale.height / 2);
    bar.clear().fillStyle(0x3d4b43).fillRoundedRect(x, y, bw, bh, bh / 2)
      .fillStyle(0xd99a2b).fillRoundedRect(x, y, Math.max(bh, bw * p), bh, bh / 2);
  };
  const onProgress = (f: { key: string }, pct: number) => { part.set(f.key, pct); paint(); };
  const onDone = (key: string | { key: string }) => { part.delete(typeof key === 'string' ? key : key.key); done++; paint(); };
  scene.load.on('fileprogress', onProgress);
  scene.load.on('filecomplete', onDone);
  scene.load.on('loaderror', onDone);
  scene.scale.on('resize', paint);
  paint();
  const t = window.setTimeout(() => { label.setAlpha(0.85); bar.setAlpha(0.9); announce('載入中'); }, 500);
  const slow = window.setTimeout(() => { label.setText('網路比較慢，還在下載……'); announce('網路比較慢，還在下載'); }, SLOW_LOAD_MS);
  scene.load.once('complete', () => {
    window.clearTimeout(t); window.clearTimeout(slow);
    scene.load.off('fileprogress', onProgress); scene.load.off('filecomplete', onDone); scene.load.off('loaderror', onDone);
    scene.scale.off('resize', paint);
    label.destroy(); bar.destroy();
  });
}

/** 開頭要載的正式版圖（扣掉等用到才載的） */
export const bootFiles = (files: Record<string, string>) => Object.entries(files).filter(([k]) => !isLazy(k));
