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

  initTouchPad();
}

/** 觸控：方向鍵是一整塊，看手指在中心的哪一邊；按著滑動會換方向。A、B 各自一顆。可以一手按方向、一手按 A。 */
function initTouchPad() {
  const buzz = () => navigator.vibrate?.(6);
  const dpad = document.getElementById('dpad');
  if (dpad) {
    const arms = new Map([...dpad.querySelectorAll<SVGElement>('.hl')].map((el) => [el.dataset.dir as Dir, el]));
    let pointer: number | null = null;
    let cur: Dir | null = null;
    const set = (d: Dir | null) => {
      if (d === cur) return;
      if (cur) release(cur);
      cur = d;
      if (d) { press(d); buzz(); }
      for (const [k, el] of arms) el.classList.toggle('on', k === d);
    };
    const dirAt = (e: PointerEvent): Dir | null => {
      const r = dpad.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      if (Math.hypot(dx, dy) < r.width * 0.12) return cur; // 中間一小塊不動，免得抖來抖去
      return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
    };
    dpad.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (pointer !== null) return;
      pointer = e.pointerId;
      try { dpad.setPointerCapture(e.pointerId); } catch { /* 模擬事件沒有真的指標 */ }
      set(dirAt(e));
    });
    dpad.addEventListener('pointermove', (e) => { if (e.pointerId === pointer) set(dirAt(e)); });
    const end = (e: PointerEvent) => { if (e.pointerId !== pointer) return; pointer = null; set(null); };
    dpad.addEventListener('pointerup', end);
    dpad.addEventListener('pointercancel', end);
    dpad.addEventListener('lostpointercapture', end);
  }
  for (const b of document.querySelectorAll<HTMLButtonElement>('#pad button')) {
    const k = b.dataset.key as Key;
    const down = (e: PointerEvent) => {
      e.preventDefault();
      try { b.setPointerCapture(e.pointerId); } catch { /* 同上 */ }
      b.classList.add('pressed'); press(k); buzz();
    };
    const up = () => { b.classList.remove('pressed'); release(k); };
    b.addEventListener('pointerdown', down);
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
    b.addEventListener('lostpointercapture', up);
  }
  // 長按不要跳出選字、放大鏡
  document.getElementById('pad')?.addEventListener('contextmenu', (e) => e.preventDefault());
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

/** 手指操作的裝置（手機、平板）：顯示螢幕上的方向鍵，提示文字也跟著換 */
export const isTouch = () => window.matchMedia('(pointer: coarse)').matches;

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
