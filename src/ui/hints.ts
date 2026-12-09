// 看懂度提示（docs/research/mobile_readability.md 第三節第 4 項）：
// - 2 步內有可以說話的人、容易錯過的門，頭上浮「…」泡泡
// - 手機上 A 鍵旁邊寫按了會做什麼（找阿嬤／看看／買東西；人的寫在地圖 JSON 的 verb）
// 平常畫面保持乾淨，只在靠近時出現。
import Phaser from 'phaser';
import type { Theme } from '../theme';
import { reducedMotion } from '../input';
import { announce } from './announce';

/** 泡泡大小（設計單位）：34×22，下面一個小尾巴指著人 */
const BW = 34, BH = 22, TAIL = 6;

/** 一個「…」泡泡。底邊尾巴的尖端在 (x, y)。用圓點畫，不用字：拉近、放大都清楚，也不用字型。 */
export function makeBubble(scene: Phaser.Scene, theme: Theme, x: number, y: number) {
  const g = scene.add.graphics();
  const top = -TAIL - BH;
  g.fillStyle(0x000000, 0.18).fillRoundedRect(-BW / 2 + 1, top + 2, BW, BH, 9);
  g.fillStyle(theme.panel, 0.96).fillRoundedRect(-BW / 2, top, BW, BH, 9);
  g.fillTriangle(-5, -TAIL - 1, 5, -TAIL - 1, 0, 0);
  g.lineStyle(2, theme.border, 0.9).strokeRoundedRect(-BW / 2, top, BW, BH, 9);
  g.lineBetween(-5, -TAIL, 0, 0).lineBetween(0, 0, 5, -TAIL);
  const ink = Phaser.Display.Color.HexStringToColor(theme.text).color;
  for (const dx of [-8, 0, 8]) g.fillStyle(ink, 1).fillCircle(dx, top + BH / 2, 2.6);
  return g.setPosition(x, y).setAlpha(0).setVisible(false);
}

/** 顯示或藏起泡泡。出現時 150 ms 淡入（減少動態：直接出現）；藏起來不用動畫，畫面馬上乾淨。 */
export function showBubble(scene: Phaser.Scene, g: Phaser.GameObjects.Graphics, on: boolean) {
  if (on === g.visible) return;
  scene.tweens.killTweensOf(g);
  if (!on) { g.setVisible(false).setAlpha(0); return; }
  g.setVisible(true);
  if (reducedMotion()) g.setAlpha(1);
  else scene.tweens.add({ targets: g, alpha: 1, duration: 150 });
}

/** 手機 A 鍵旁的字。null 就藏起來。電腦沒有觸控鍵，這個元素也不會顯示。 */
let lastLabel: string | null = null;
export function setActionLabel(text: string | null) {
  // 觸控鍵整塊是 aria-hidden，螢幕閱讀器看不到 A 鍵旁的字：換了才唸一次，走動時不重複（12/04 Codex review）
  if (text && text !== lastLabel) announce(`可以按確認：${text}`);
  lastLabel = text;
  const el = document.getElementById('actLabel');
  if (!el) return;
  if (text) { el.textContent = text; el.hidden = false; }
  else { el.hidden = true; }
}

/** 手機 B 鍵上面的「返回」：清單、子選單打開時 true。換了才動 DOM（每格都會叫） */
let backShown = false;
export function setBackLabel(on: boolean) {
  if (on === backShown) return;
  backShown = on;
  const el = document.getElementById('backLabel');
  if (el) el.hidden = !on;
}

/** 全螢幕的大圖（插畫卡、送它回去）：方向鍵、B、選單鈕先收起來，只留 A（翻對話、放線）。
 *  v1.0 盲測：最想專心看人物的兩幕被介面占去空間。用計數：插畫卡和送它回去可能疊在一起 */
let cinema = 0;
export function setCinema(on: boolean) {
  cinema = Math.max(0, cinema + (on ? 1 : -1));
  document.documentElement.classList.toggle('cinema', cinema > 0);
}
