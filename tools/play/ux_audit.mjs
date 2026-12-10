// 遊戲 UX 檢查（docs/research/game_ux_guidelines_2026-12-06.md 第三節「每次必查」6 條）。
// 用手機橫放的尺寸走過地圖、對話、暫停選單、隊伍、背包、戰鬥，收集每個畫面的：截圖、看得到的字（螢幕上的 pt）、
// 虛擬按鍵範圍、選單和對話框範圍；再測對話會不會自己消失、減少動態時鏡頭晃不晃、切到背景會不會存檔。
// 量完交給 tools/play/ux_report.py 算對比、閃爍，寫成報告。
// 用法：node tools/play/ux_audit.mjs <網址> <輸出資料夾> [寬x高，預設 844x390]
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import { launchQuiet } from './quiet.mjs'; // 不出聲（12/09 Steve）

const [url, out, size = '844x390'] = process.argv.slice(2);
if (!url || !out) { console.error('用法：node tools/play/ux_audit.mjs <網址> <輸出資料夾> [寬x高]'); process.exit(2); }
const [W, H] = size.split('x').map(Number);
fs.mkdirSync(out, { recursive: true });
const result = { url, size, when: new Date().toISOString(), states: [], checks: {} };
const browser = await launchQuiet(chromium);

async function open({ reduce = false, video = false } = {}) {
  const ctx = await browser.newContext({
    viewport: { width: W, height: H }, isMobile: true, hasTouch: true, deviceScaleFactor: 3,
    reducedMotion: reduce ? 'reduce' : 'no-preference',
    ...(video ? { recordVideo: { dir: `${out}/video`, size: { width: W, height: H } } } : {}),
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const pf = (fn, ...args) => page.evaluate(([f, a]) => { const h = window.__pf; return h ? h[f](...a) : null; }, [fn, args]);
  const until = async (cond, ms = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await cond()) return true; } catch {} await page.waitForTimeout(150); } return false; };
  const tap = async (k) => { await pf('press', k); await page.waitForTimeout(40); await pf('release', k); await page.waitForTimeout(140); };
  const snap = () => pf('snapshot');
  return { ctx, page, errors, pf, until, tap, snap };
}

/** 開新遊戲、翻完開場對話 */
async function start(s, seed = 3) {
  await s.page.goto(`${url}?new=1&skiptitle=1&seed=${seed}`);
  await s.until(async () => (await s.pf('scene')) === 'overworld');
  const btn = s.page.locator('#startBtn'); if (await btn.isVisible().catch(() => false)) await btn.click().catch(() => {});
  await s.until(async () => (await s.snap())?.dialog?.includes('暑假作業'), 45000);
}
async function clearDialogs(s) {
  await s.until(async () => { const v = await s.snap(); if (v?.dialog) { await s.tap('confirm'); return false; } return v && !v.busy && v.menu === null; }, 40000);
}

/**
 * 虛擬按鍵（DOM）：方向鍵、A、B、右上的選單鈕。target 是實際的點擊範圍短邊（pt）：
 * 方向鍵整塊都收（src/input.ts 照手指離中心的方向判斷），每個方向是半個方向鍵那麼深；opacity 是現在的不透明度（講話時方向鍵會淡下去）。
 */
async function controls(page) {
  return page.evaluate(() => {
    const vis = (el) => el && getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden' && el.getBoundingClientRect().width > 0;
    const op = (el) => { let o = 1; for (let e = el; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity); return Math.round(o * 100) / 100; };
    // 實際吃觸控的範圍＝外觀＋::before 那一圈看不見的範圍（src/style.css 的 --hit-*）
    const hit = (el) => {
      const r = el.getBoundingClientRect(), b = getComputedStyle(el, '::before');
      if (b.content === 'none' || b.position !== 'absolute') return { w: r.width, h: r.height };
      // ::before 的 inset 從框線內側算：往外超出框線的部分才是多出來的點擊範圍
      const cs = getComputedStyle(el), out = (side) => Math.max(0, -(parseFloat(b[side]) || 0) - (parseFloat(cs[`border-${side}-width`]) || 0));
      return { w: r.width + out('left') + out('right'), h: r.height + out('top') + out('bottom') };
    };
    const item = (el, name, kind, target) => { const r = el.getBoundingClientRect(), t = hit(el); return { name, kind, x: r.left, y: r.top, w: r.width, h: r.height, hitW: t.w, hitH: t.h, target: target ?? Math.min(t.w, t.h), opacity: op(el) }; };
    const outv = [];
    const dpad = document.getElementById('dpad');
    if (vis(dpad)) { const t = hit(dpad); outv.push(item(dpad, '方向鍵（每個方向）', 'pad', Math.min(t.w, t.h) / 2)); }
    for (const b of document.querySelectorAll('#pad button[data-key]')) if (vis(b)) outv.push(item(b, `${b.textContent} 鍵`, 'pad'));
    const m = document.getElementById('menuBtn');
    if (vis(m)) outv.push(item(m, '選單鈕', 'button'));
    return outv;
  });
}

/** 記下現在這個畫面 */
async function capture(s, name) {
  await s.page.waitForTimeout(450);
  const file = `${name}.png`;
  await s.page.screenshot({ path: `${out}/${file}` });
  const v = await s.snap();
  const st = {
    name, file,
    texts: (await s.pf('uxTexts')) ?? [],
    controls: await controls(s.page),
    menu: v?.menu ?? null, menuLabels: (v?.menuItems ?? []).map((m) => m.label),
    menuRect: await s.pf('menuRect'), dialog: v?.dialog ?? null,
    canvas: await s.page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }),
    scale: await s.page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return r.height / 640; }),
  };
  result.states.push(st);
  console.log('STATE', name, st.texts.length, '段字');
}

// ---------- 1. 走過主要畫面 ----------
{
  const s = await open();
  await start(s);
  await capture(s, '01_對話');
  await clearDialogs(s);
  await s.pf('boost', 10);
  await capture(s, '02_地圖');
  await s.tap('cancel');
  await s.until(async () => (await s.snap())?.menu === 0);
  await capture(s, '03_暫停選單');
  await s.tap('confirm');
  await s.until(async () => ((await s.snap())?.menuItems ?? []).some((m) => m.label === '島獸之家'));
  await capture(s, '04_隊伍');
  await s.tap('confirm');
  await s.page.waitForTimeout(300);
  await capture(s, '05_隊伍子選單');
  await s.tap('down'); await s.tap('confirm');
  await s.page.waitForTimeout(300);
  await capture(s, '06_換招');
  for (let k = 0; k < 6 && (await s.snap())?.menu !== 0; k++) await s.tap('cancel');
  await s.until(async () => (await s.snap())?.menu === 0);
  await s.tap('down'); await s.tap('confirm');
  await s.page.waitForTimeout(300);
  await capture(s, '07_背包');
  for (let k = 0; k < 6 && (await s.snap())?.menu !== null; k++) await s.tap('cancel');
  await clearDialogs(s);
  // 戰鬥
  await s.pf('warp', 'village_road', 12, 8);
  await s.until(async () => { const v = await s.snap(); return v?.map === 'village_road' && v.x === 12 && v.y === 8 && !v.busy; });
  await s.pf('forceEncounter', 'peanut', 6);
  await s.tap('down');
  await s.until(async () => (await s.pf('scene')) === 'battle', 20000);
  await s.until(async () => !!(await s.snap())?.dialog, 15000);
  await capture(s, '08_戰鬥開場');
  await s.until(async () => { const v = await s.snap(); if (v?.dialog) await s.tap('confirm'); return v?.phase === 'command' && !v.dialog; });
  await capture(s, '09_戰鬥指令');
  await s.tap('confirm');
  await s.page.waitForTimeout(400);
  await capture(s, '10_招式');
  await s.tap('confirm');
  await s.until(async () => !!(await s.snap())?.dialog, 10000);
  await capture(s, '11_戰鬥訊息');
  result.errors1 = s.errors;
  await s.ctx.close();
}

// ---------- 2. 對話不會自己消失（T2）：地圖對話 30 秒不按鍵；戰鬥訊息量多久自己往下 ----------
{
  const s = await open();
  await start(s);
  const before = (await s.snap())?.dialog;
  await s.page.waitForTimeout(30000);
  const after = (await s.snap())?.dialog;
  result.checks.dialogStays = { before, after, ok: !!before && before === after };
  await clearDialogs(s);
  await s.pf('warp', 'village_road', 12, 8);
  await s.until(async () => { const v = await s.snap(); return v?.map === 'village_road' && v.x === 12 && v.y === 8 && !v.busy; });
  await s.pf('forceEncounter', 'peanut', 6);
  await s.tap('down');
  await s.until(async () => (await s.pf('scene')) === 'battle', 20000);
  await s.until(async () => { const v = await s.snap(); if (v?.dialog) await s.tap('confirm'); return v?.phase === 'command' && !v.dialog; });
  await s.tap('confirm'); await s.page.waitForTimeout(300); await s.tap('confirm');
  // 戰鬥訊息：每一句停多久就自己換（不按鍵）
  const seen = [];
  let last = null, t0 = Date.now();
  for (const end = Date.now() + 15000; Date.now() < end;) {
    const v = await s.snap();
    if (v?.phase === 'command') break;
    const d = v?.dialog ?? null;
    if (d !== last) { if (last) seen.push({ text: last, ms: Date.now() - t0 }); last = d; t0 = Date.now(); }
    await s.page.waitForTimeout(50);
  }
  // 遊戲自己記的停留時間（v1.1.33 起）比輪詢準：按下去到開始輪詢有約 180 毫秒，訊息一按就出來的話會少算。舊版沒有 autoLog 就用輪詢的
  const log = (await s.snap())?.autoLog;
  result.checks.battleAutoPolled = seen.filter((x) => x.text);
  result.checks.battleAuto = log?.length ? log : result.checks.battleAutoPolled;
  await s.ctx.close();
}
// 暫停選單「戰鬥訊息：等我按」打開時，戰鬥訊息 10 秒不按鍵還在（XAG 116：限時的東西要能關掉計時）
{
  const s = await open();
  await s.page.addInitScript(() => { try { localStorage.setItem('plusform-battle-manual', '1'); } catch {} });
  await start(s);
  await clearDialogs(s);
  await s.pf('warp', 'village_road', 12, 8);
  await s.until(async () => { const v = await s.snap(); return v?.map === 'village_road' && v.x === 12 && v.y === 8 && !v.busy; });
  await s.pf('forceEncounter', 'peanut', 6);
  await s.tap('down');
  await s.until(async () => (await s.pf('scene')) === 'battle', 20000);
  await s.until(async () => { const v = await s.snap(); if (v?.dialog) await s.tap('confirm'); return v?.phase === 'command' && !v.dialog; });
  await s.tap('confirm'); await s.page.waitForTimeout(300); await s.tap('confirm');
  await s.until(async () => !!(await s.snap())?.dialog, 10000);
  await s.page.waitForTimeout(1500); // 等字打完
  const before = (await s.snap())?.dialog;
  await s.page.waitForTimeout(10000);
  const after = (await s.snap())?.dialog;
  result.checks.battleManual = { before, after, ok: !!before && before === after };
  await s.ctx.close();
}

// ---------- 3. 減少動態（MO2）：一場戰鬥裡鏡頭有沒有晃；閃爍（MO1）：錄一段戰鬥給 ux_report.py 算 ----------
for (const reduce of [true, false]) {
  const s = await open({ reduce, video: !reduce });
  await start(s);
  await clearDialogs(s);
  await s.pf('boost', 12);
  await s.pf('setMoves', ['cat_punch', 'zoomies', 'pounce', 'bump']);
  await s.pf('warp', 'village_road', 12, 8);
  await s.until(async () => { const v = await s.snap(); return v?.map === 'village_road' && v.x === 12 && v.y === 8 && !v.busy; });
  await s.pf('forceEncounter', 'stone_lion', 14);
  await s.tap('down');
  await s.until(async () => (await s.pf('scene')) === 'battle', 20000);
  let shakes = 0, samples = 0;
  for (let turn = 0; turn < 3; turn++) {
    await s.until(async () => { const v = await s.snap(); if ((await s.pf('scene')) !== 'battle') return true; if (v?.dialog && v.phase !== 'anim') await s.tap('confirm'); return v?.phase === 'command' && !v.dialog; }, 30000);
    if ((await s.pf('scene')) !== 'battle') break;
    await s.tap('confirm'); await s.page.waitForTimeout(300);
    if (turn === 1) await s.tap('right');
    await s.tap('confirm');
    for (const end = Date.now() + 6000; Date.now() < end;) {
      const cams = (await s.pf('uxCam')) ?? [];
      samples++; if (cams.some((c) => c.shake)) shakes++;
      const v = await s.snap(); if (v?.phase === 'command') break;
      await s.page.waitForTimeout(40);
    }
  }
  if (reduce) result.checks.reducedMotion = { samples, shakeSamples: shakes, ok: shakes === 0 };
  else result.checks.normalMotion = { samples, shakeSamples: shakes };
  const vid = s.page.video();
  await s.ctx.close();
  if (vid) result.checks.flashVideo = await vid.path();
}

// ---------- 4. 切到背景再回來（SV2）：走幾步、切到背景、重新整理，看位置還在不在 ----------
{
  const s = await open();
  await start(s);
  await clearDialogs(s);
  const at0 = await s.snap();
  for (const k of ['left', 'left', 'left']) { await s.pf('press', k); await s.page.waitForTimeout(260); await s.pf('release', k); await s.page.waitForTimeout(120); }
  await s.until(async () => !(await s.snap())?.busy);
  const moved = await s.snap();
  await s.page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('pagehide'));
  });
  await s.page.waitForTimeout(300);
  await s.page.goto(`${url}?seed=3`);
  await s.until(async () => (await s.pf('scene')) === 'title');
  await s.until(async () => (await s.snap())?.menu === 0);
  await s.tap('confirm');
  await s.until(async () => (await s.pf('scene')) === 'overworld');
  await s.page.waitForTimeout(800);
  const back = await s.snap();
  result.checks.resume = { start: [at0?.x, at0?.y], moved: [moved?.x, moved?.y], back: [back?.x, back?.y], ok: back?.x === moved?.x && back?.y === moved?.y && (moved?.x !== at0?.x || moved?.y !== at0?.y) };
  await s.ctx.close();
}

await browser.close();
fs.writeFileSync(`${out}/audit.json`, JSON.stringify(result, null, 1));
console.log('AUDIT_DONE', `${out}/audit.json`);
