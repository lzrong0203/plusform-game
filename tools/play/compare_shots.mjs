// 修之前／修之後對照：手機橫放（844×390、3 倍）在固定位置各拍一張，前後版本用同一支腳本、同樣的位置。
// 用法：node tools/play/compare_shots.mjs <網址> <輸出資料夾> [網址參數，例如 &look=c]
// 位置跟 for_video/ep1/05_看不清楚的特寫 一樣（seed=3、開場對話翻完後傳送）。
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import { launchQuiet } from './quiet.mjs'; // 不出聲（12/09 Steve）

const [url = 'http://localhost:5189/', out = 'compare', extra = ''] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const b = await launchQuiet(chromium);
const errors = [];
const pf = (p, f, ...a) => p.evaluate(([f, a]) => window.__pf?.[f]?.(...a), [f, a]);
const snap = (p) => pf(p, 'snapshot');
async function tap(p, k) { await pf(p, 'press', k); await p.waitForTimeout(60); await pf(p, 'release', k); await p.waitForTimeout(100); }
async function until(p, fn, ms = 20000) { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return; await p.waitForTimeout(50); } throw new Error('等太久'); }

async function page() {
  const ctx = await b.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(`${url}?new=1&skiptitle=1&seed=3${extra}`);
  await p.locator('#start button').click().catch(() => {});
  await until(p, async () => (await pf(p, 'scene')) === 'overworld' && (await snap(p))?.dialog);
  return { ctx, p };
}
async function clearDialog(p) { for (let i = 0; i < 40 && (await snap(p))?.dialog; i++) await tap(p, 'confirm'); await p.waitForTimeout(500); }

const shots = [
  { name: '1_黃雨衣在廟埕石板上', map: 'temple_square', x: 8, y: 11 },
  { name: '2_小石獅跟地磚', map: 'temple_square', x: 12, y: 12 },
  { name: '3_竹林小路', map: 'bamboo_path', x: 10, y: 6 },
];
for (const s of shots) {
  const { ctx, p } = await page();
  await clearDialog(p);
  await pf(p, 'warp', s.map, s.x, s.y);
  await until(p, async () => { const n = await snap(p); return n?.map === s.map && n.x === s.x && n.y === s.y && !n.busy; });
  await p.waitForTimeout(1500);
  await p.screenshot({ path: `${out}/${s.name}.png` });
  await ctx.close();
}
// 開場第一句對話（看字的大小）
{
  const { ctx, p } = await page();
  await p.waitForTimeout(1200);
  await p.screenshot({ path: `${out}/4_對話.png` });
  // 草叢遭遇 → 戰鬥指令、招式選單（看小字和按鈕）
  await clearDialog(p);
  await pf(p, 'warp', 'village_road', 12, 8);
  await until(p, async () => { const n = await snap(p); return n?.x === 12 && n.y === 8 && !n.busy; });
  await pf(p, 'forceEncounter');
  await tap(p, 'down');
  await until(p, async () => (await pf(p, 'scene')) === 'battle');
  await until(p, async () => (await snap(p))?.phase === 'command', 30000).catch(async () => { for (let i = 0; i < 6; i++) await tap(p, 'confirm'); });
  await until(p, async () => (await snap(p))?.phase === 'command', 30000);
  await p.waitForTimeout(800);
  await p.screenshot({ path: `${out}/5_戰鬥指令.png` });
  await tap(p, 'confirm'); await p.waitForTimeout(800);
  await p.screenshot({ path: `${out}/6_招式選單.png` });
  await ctx.close();
}
await b.close();
fs.writeFileSync(`${out}/info.json`, JSON.stringify({ url, extra, viewport: '844x390@3', seed: 3, shots, errors, at: new Date().toISOString() }, null, 1));
console.log('COMPARE_OK', out, errors.length ? errors : '');
