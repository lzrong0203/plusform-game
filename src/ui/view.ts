// 畫面解析度與鏡頭。
// 畫布照裝置像素比放大（RES 倍），鏡頭再縮回來：遊戲裡的排版一律用設計座標（960×640 那套），
// 跟以前一樣；只是手機上不再是「畫小張、再被瀏覽器放大」，字和人物邊緣才會清楚。
// 研究與量測：docs/research/mobile_readability.md 第一節第 3 項、第三節第 2 項。
import Phaser from 'phaser';

const q = new URLSearchParams(location.search);

/**
 * 畫法，網址 ?look= 切換，讓 Steve 在同一支手機上比較（研究第五節）：
 * - a：v0.1 的樣子（1 倍畫布、地圖不拉近、介面字不放大）
 * - b：拉近＋畫清楚＋介面字放大（預設）
 * - c：b 再幫人物描一圈深色邊、影子加深
 * - d：c 再把背景調淡、調暗一點
 */
export const LOOK: 'a' | 'b' | 'c' | 'd' = (() => {
  const v = q.get('look');
  return v === 'a' || v === 'c' || v === 'd' ? v : 'b';
})();
export const OUTLINE = LOOK === 'c' || LOOK === 'd';
export const DIM_BG = LOOK === 'd';

/**
 * 畫布倍率：裝置像素比，最多 2。3 倍的手機用 2 倍畫，畫布已經跟螢幕像素差不多大；用 3 倍像素量多一倍，不划算。
 * 網址 ?res=1 可以回到舊的畫法（前後對照、測試用）。
 */
export const RES = (() => {
  const v = Number(q.get('res'));
  if (v >= 1 && v <= 3) return v;
  if (LOOK === 'a') return 1;
  return Math.min(2, Math.max(1, window.devicePixelRatio || 1));
})();

/**
 * 手機（螢幕短邊不到 500 點）：介面字放大一級、選單每一列至少 76（手機上約 46 點，過 Apple 建議的 44 點）。
 * 照螢幕大小決定，轉螢幕不會變。網址 ?compact=1／0 可以強制開關。
 */
export const COMPACT = (() => {
  const v = q.get('compact');
  if (v === '1' || v === '0') return v === '1';
  if (LOOK === 'a') return false;
  return Math.min(screen.width, screen.height) < 500;
})();

/** 畫面大小（設計座標單位）。排版一律用這個，不要直接讀 scale.width：那是畫布像素，是這個的 RES 倍。 */
export function viewSize(scene: Phaser.Scene) {
  return { width: scene.scale.width / RES, height: scene.scale.height / RES };
}

/** 不捲動的場景（載入、標題、戰鬥）：一台鏡頭，原點在左上角，放大 RES 倍。 */
export function flatCamera(scene: Phaser.Scene) {
  scene.cameras.main.setOrigin(0, 0).setZoom(RES);
}

/**
 * 地圖場景：兩台鏡頭。
 * - 地圖鏡頭（cameras.main）跟著主角捲動，可以拉近（mapZoom），只拍會跟著地圖捲的東西。
 * - 介面鏡頭不捲動、不拉近，只拍 scrollFactor 0 的東西（對話框、選單、地名）。
 * 用 scrollFactor 分：介面元件本來就都設成 0，新加的東西不用另外登記。
 */
export function splitCameras(scene: Phaser.Scene) {
  const world = scene.cameras.main;
  const ui = scene.cameras.add(0, 0, scene.scale.width, scene.scale.height, false, 'ui').setOrigin(0, 0).setZoom(RES);
  const sort = () => {
    for (const go of scene.children.list) {
      const o = go as Phaser.GameObjects.GameObject & { scrollFactorX?: number };
      o.cameraFilter = o.scrollFactorX === 0 ? world.id : ui.id;
    }
  };
  sort();
  scene.events.on(Phaser.Scenes.Events.PRE_RENDER, sort);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.events.off(Phaser.Scenes.Events.PRE_RENDER, sort));
  return { world, ui };
}

/**
 * 地圖鏡頭拉近多少倍。手機橫放時一格只有 29 點（約 4.9 mm），主角不到 1 公分；拉近到一格約 40 點。
 * 平板和電腦一格本來就夠大，不拉近。網址 ?zoom=1 可以關掉（前後對照、測試用）。
 */
export function mapZoom(scene: Phaser.Scene, tile: number) {
  const v = Number(q.get('zoom'));
  if (v >= 1 && v <= 2) return v;
  if (LOOK === 'a') return 1;
  const cssH = scene.game.canvas.getBoundingClientRect().height;
  const { height } = viewSize(scene);
  if (!cssH || !height) return 1;
  const tileCss = (tile * cssH) / height;
  return Math.min(1.6, Math.max(1, 40 / tileCss));
}
