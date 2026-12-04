// 螢幕閱讀器：遊戲的字都畫在 canvas 上，VoiceOver／NVDA 讀不到。
// 對話的每一句、選單的選項與目前選到哪一項，同步寫進一個看不見的 live region，讓螢幕閱讀器唸出來（Codex 審查 12/04 第 8 點）。
let el: HTMLElement | null = null;
let last = '';
let timer = 0;

export function announce(text: string) {
  if (typeof document === 'undefined') return;
  if (!el) {
    el = document.createElement('div');
    el.className = 'sr-only';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.setAttribute('aria-atomic', 'true');
    document.body.appendChild(el);
  }
  // 一樣的句子連續出現也要唸：先清空、下一個畫面再放進去
  window.clearTimeout(timer);
  const node = el;
  if (text === last) node.textContent = '';
  last = text;
  timer = window.setTimeout(() => { node.textContent = text; }, 30);
}

/** 給測試看現在唸到哪 */
export const announced = () => last;
