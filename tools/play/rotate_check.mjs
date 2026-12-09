// 手機來回轉向幾次，每次轉完量遊戲畫布跟螢幕一不一樣大（12/06 Steve iPhone：轉了幾次之後畫面放大縮不回來）
import { webkit, chromium, devices } from 'playwright';
import { launchQuiet } from './quiet.mjs'; // 不出聲（12/09 Steve）
const url = process.argv[2] ?? 'https://lzrong0203.github.io/plusform-game/';
const out = process.argv[3];
const engine = process.env.ENGINE === 'chromium' ? chromium : webkit;
const b = await launchQuiet(engine);
const ctx = await b.newContext({ ...devices['iPhone 13'] });
const p = await ctx.newPage();
const pf = (n, ...a) => p.evaluate(([n, a]) => window.__pf?.[n]?.(...a), [n, a]).catch(() => null);
const until = async (fn, ms) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await p.waitForTimeout(150); } return false; };
const measure = () => p.evaluate(() => { const c = document.querySelector('#game canvas'); const r = c.getBoundingClientRect(); const g = document.getElementById('game').getBoundingClientRect(); return { vw: innerWidth, vh: innerHeight, game: `${Math.round(g.width)}x${Math.round(g.height)}`, canvasCss: `${Math.round(r.width)}x${Math.round(r.height)}@${Math.round(r.left)},${Math.round(r.top)}`, canvasPx: `${c.width}x${c.height}`, portrait: matchMedia('(orientation: portrait)').matches }; });
await p.goto(url, { waitUntil: 'load' });
await p.locator('.start button').first().tap({ timeout: 8000 }).catch(() => {});
await until(async () => (await pf('scene')) === 'title', 45000);
// STAGE=village：先轉橫進村子、讀完開場、打開選單，再來回轉（Steve 錄影的情況）
if (process.env.STAGE === 'village') {
  await p.setViewportSize({ width: 844, height: 390 });
  await p.waitForTimeout(800);
  await pf('tap', 'confirm');
  await until(async () => (await pf('scene')) === 'overworld', 30000);
  for (let i = 0; i < 80 && !(await pf('snapshot'))?.dialog; i++) await p.waitForTimeout(250);
  for (let i = 0; i < 80 && (await pf('snapshot'))?.dialog; i++) { await pf('tap', 'confirm'); await p.waitForTimeout(250); }
  await p.waitForTimeout(800); await pf('tap', 'cancel'); await p.waitForTimeout(800);
}
const sizes = [[844, 390], [390, 844], [844, 390], [390, 844], [844, 390], [390, 844], [844, 390]];
let bad = 0;
for (const [i, [w, h]] of sizes.entries()) {
  await p.setViewportSize({ width: w, height: h });
  await p.evaluate(() => { window.dispatchEvent(new Event('orientationchange')); });
  await p.waitForTimeout(1500);
  const m = await measure();
  const ok = w < h || m.canvasCss.startsWith(`${w}x${h}@0,0`);
  if (!ok) bad++;
  console.log(ok ? 'OK ' : 'BAD', i, `${w}x${h}`, JSON.stringify(m));
  if (out && w > h) await p.screenshot({ path: `${out}/rot_${i}.png` });
}
console.log(bad ? `ROTATE_BAD ${bad}` : 'ROTATE_OK');
await b.close();
