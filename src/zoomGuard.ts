/**
 * 手機上不讓瀏覽器把整頁放大（只在觸控裝置用）。
 *
 * 12/07 Steve 的 iPhone（Safari）：商店裡「突然變大，轉直再橫才復原」。截圖裡連半透明方向鍵（網頁元件、不在畫布裡）都大了約 1.5 倍，
 * 看得到的範圍停在左下角 → 是瀏覽器把整頁放大（點兩下放大），不是畫布尺寸算錯。商店選單用方向鍵快按兩下往下移，就是一個「點兩下」。
 * 方向鍵的 CSS 有 touch-action: none，iPhone 上沒擋住；畫布本身沒事，因為 Phaser 在畫布的 touchstart 取消了預設動作。
 */
export function setupZoomGuard(onZoomChange?: (zoomed: boolean) => void): void {
  const vv = window.visualViewport;
  const scale = () => vv?.scale ?? 1;
  const zoomedNow = () => scale() >= 1.01;

  // 1. viewport 不准縮放：iPhone 的 Chrome、Android 照做；iPhone 的 Safari 為了無障礙不理，所以還有下面幾層。
  //    只在觸控裝置加（電腦的瀏覽器本來就不看這行）；遊戲的字照遊戲 UX 檢查「字讀得到」排過，不靠放大來看
  const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (meta && !/user-scalable/.test(meta.content)) meta.content += ', maximum-scale=1, user-scalable=no';

  // 2. 方向鍵、A/B：touchstart 取消預設動作（跟 Phaser 對畫布做的一樣），點兩下、兩指都不會從按鍵開始放大。
  //    按鍵用 pointer 事件（input.ts），不受影響；Phaser 也就不會把按鍵上的手指當成點到按鍵底下的地圖或選單
  //    已經放大了就不擋，讓玩家從按鍵上也捏得回來（12/11 Codex：放大後到處都擋著，提示叫人捏卻捏不回來）
  document.getElementById('pad')?.addEventListener('touchstart', (e) => { if (e.cancelable && !zoomedNow()) e.preventDefault(); }, { passive: false });

  // 3. Safari 的兩指縮放（gesture 事件只有 Safari 有）：沒放大時擋掉；已經放大了就放行，讓玩家捏回來
  for (const t of ['gesturestart', 'gesturechange']) {
    document.addEventListener(t, (e) => { if (!zoomedNow()) e.preventDefault(); }, { passive: false });
  }
  // 不在 document 的 touchend 擋連點：Phaser 看到 touchstart 卻收不到 touchend，那根手指會一直算按著，之後點畫布都沒反應

  // 4. 萬一還是放大了：在看得到的範圍上方提示怎麼縮回來（提示本身照正常大小顯示）。
  //    放大的時候整頁不擋手勢：html 加 pagezoom（CSS 把畫布、按鍵的 touch-action 放開），
  //    畫布那層由 onZoomChange 叫 Phaser 暫時不取消觸控的預設動作（main.ts），兩指在哪裡捏都縮得回來
  const hint = document.getElementById('zoomed');
  if (!vv || !hint) return;
  let was = false;
  const place = () => {
    const s = scale();
    const z = zoomedNow();
    if (z !== was) { was = z; document.documentElement.classList.toggle('pagezoom', z); onZoomChange?.(z); }
    hint.hidden = s < 1.05;
    if (!hint.hidden) hint.style.transform = `translate(${vv.offsetLeft + vv.width / 2}px, ${vv.offsetTop + 12 / s}px) scale(${1 / s}) translateX(-50%)`;
  };
  vv.addEventListener('resize', place);
  vv.addEventListener('scroll', place);
  place();
}
