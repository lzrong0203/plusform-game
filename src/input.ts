// 輸入：鍵盤、觸控方向鍵、搖桿都轉成同一組按鍵狀態，場景只看這裡。
import type { Dir } from './core/map';

export type Key = Dir | 'confirm' | 'cancel';

const held = new Set<Key>();
const pressedQueue: Key[] = [];

const KEYMAP: Record<string, Key> = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right',
  KeyZ: 'confirm', Space: 'confirm', Enter: 'confirm',
  KeyX: 'cancel', Escape: 'cancel', Backspace: 'cancel',
};

function press(k: Key) {
  if (!held.has(k)) pressedQueue.push(k);
  held.add(k);
}
function release(k: Key) {
  held.delete(k);
}

export function initInput(gameEl: HTMLElement) {
  window.addEventListener('keydown', (e) => {
    const k = KEYMAP[e.code];
    if (!k) return;
    // 焦點在上面的按鈕列時，方向鍵與確認鍵留給按鈕用
    if (document.activeElement && document.activeElement !== document.body && !gameEl.contains(document.activeElement)) return;
    e.preventDefault();
    if (!e.repeat) press(k);
  });
  window.addEventListener('keyup', (e) => {
    const k = KEYMAP[e.code];
    if (k) release(k);
  });
  window.addEventListener('blur', () => held.clear());

  // 觸控方向鍵
  for (const b of document.querySelectorAll<HTMLButtonElement>('#pad button')) {
    const k = b.dataset.key as Key;
    const down = (e: PointerEvent) => { e.preventDefault(); b.setPointerCapture(e.pointerId); b.classList.add('pressed'); press(k); };
    const up = () => { b.classList.remove('pressed'); release(k); };
    b.addEventListener('pointerdown', down);
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
    b.addEventListener('lostpointercapture', up);
  }
}

// 搖桿：每格輪詢一次
const padPrev = new Set<Key>();
function pollGamepad() {
  const gp = navigator.getGamepads?.().find((g) => g);
  if (!gp) return;
  const now = new Set<Key>();
  const ax = gp.axes[0] ?? 0, ay = gp.axes[1] ?? 0;
  if (gp.buttons[12]?.pressed || ay < -0.5) now.add('up');
  if (gp.buttons[13]?.pressed || ay > 0.5) now.add('down');
  if (gp.buttons[14]?.pressed || ax < -0.5) now.add('left');
  if (gp.buttons[15]?.pressed || ax > 0.5) now.add('right');
  if (gp.buttons[0]?.pressed) now.add('confirm');
  if (gp.buttons[1]?.pressed) now.add('cancel');
  for (const k of now) if (!padPrev.has(k)) press(k);
  for (const k of padPrev) if (!now.has(k)) release(k);
  padPrev.clear();
  for (const k of now) padPrev.add(k);
}

/** 這一格新按下的鍵（取了就清掉） */
export function takePressed(): Key[] {
  pollGamepad();
  return pressedQueue.splice(0);
}

/** 目前按住的方向（最後按的優先） */
export function heldDir(): Dir | null {
  pollGamepad();
  const dirs: Dir[] = ['up', 'down', 'left', 'right'];
  for (const d of dirs) if (held.has(d)) return d;
  return null;
}

/** 自動試玩用：模擬按下、放開 */
export const testInput = { press, release, clear: () => { held.clear(); pressedQueue.length = 0; } };

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
