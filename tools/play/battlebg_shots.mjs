// 戰鬥背景候選圖放進實機截圖：把每張候選圖當成戰鬥背景（攔下 battlebg_*.webp 的請求換成候選圖），
// 在村子草叢遇到同一隻野生島獸（seed 固定），輪到下指令時用手機橫放（844×390、3 倍）拍一張。
// 用法：node tools/play/battlebg_shots.mjs <網址> <輸出資料夾> <候選圖 1.webp> [候選圖 2.webp ...]
// 輸出：<輸出資料夾>/<候選圖檔名>.png；不給候選圖時拍現在的版本（current.png）。
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { launchQuiet } from './quiet.mjs'; // 不出聲（12/09 Steve）

const [url = 'http://localhost:5189/', out = 'battlebg_shots', ...cands] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const b = await launchQuiet(chromium);
const errors = [];
const pf = (p, f, ...a) => p.evaluate(([f, a]) => window.__pf?.[f]?.(...a), [f, a]);
const snap = (p) => pf(p, 'snapshot');
async function tap(p, k) { await pf(p, 'press', k); await p.waitForTimeout(60); await pf(p, 'release', k); await p.waitForTimeout(100); }
async function until(p, fn, ms = 20000) { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return; await p.waitForTimeout(50); } throw new Error('等太久'); }

async function shoot(cand) {
  const ctx = await b.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  if (cand) await p.route(/battlebg_[a-z]+\.webp/, (r) => r.fulfill({ path: cand, contentType: 'image/webp' }));
  await p.goto(`${url}?new=1&skiptitle=1&seed=21`);
  await p.locator('#start button').click().catch(() => {});
  await until(p, async () => (await pf(p, 'scene')) === 'overworld' && (await snap(p))?.dialog);
  for (let i = 0; i < 40 && (await snap(p))?.dialog; i++) await tap(p, 'confirm');
  await until(p, async () => !(await snap(p)).busy);
  await pf(p, 'warp', 'village_road', 12, 8);
  await until(p, async () => { const n = await snap(p); return n?.x === 12 && n.y === 8 && !n.busy; });
  await pf(p, 'forceEncounter');
  await tap(p, 'down');
  await until(p, async () => (await pf(p, 'scene')) === 'battle');
  // 開場的字翻完、輪到下指令（野生島獸在發抖：等一下讓牠停在中間）
  await until(p, async () => { const s = await snap(p); if (s?.dialog) await tap(p, 'confirm'); return s?.phase === 'command'; });
  await p.waitForTimeout(700);
  const name = cand ? path.basename(cand).replace(/\.webp$/, '') : 'current';
  await p.screenshot({ path: `${out}/${name}.png` });
  await ctx.close();
  console.log('SHOT', name);
}

for (const c of cands.length ? cands : [null]) await shoot(c);
console.log('ERRORS', JSON.stringify(errors));
await b.close();
