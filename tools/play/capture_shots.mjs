// 拍戰鬥與收服過程。用法：node tools/play/capture_shots.mjs <網址> <輸出資料夾> <set...>
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import { launchQuiet } from './quiet.mjs'; // 不出聲（12/09 Steve）
const [url, out, ...sets] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const browser = await launchQuiet(chromium);
const page = await browser.newPage({ viewport: { width: 1280, height: 920 }, deviceScaleFactor: 2 });
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
const wait = (ms) => page.waitForTimeout(ms);
const pf = (fn, ...a) => page.evaluate(([f, a]) => window.__pf[f](...a), [fn, a]);
async function until(fn, ms = 15000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await page.evaluate(fn)) return; await wait(80); } throw new Error('timeout ' + fn); }
const shot = (n) => page.locator('#game').screenshot({ path: `${out}/${n}.png` });
for (const set of sets) {
  await page.goto(`${url}?set=${set}&new=1&seed=11`);
  await until(() => window.__pf?.scene() === 'overworld', 20000);
  await wait(500);
  for (let i = 0; i < 6 && (await pf('snapshot'))?.dialog; i++) { await pf('tap', 'confirm'); await wait(200); }
  for (const [d, n] of [['right', 6], ['down', 2]]) for (let i = 0; i < n; i++) { await pf('press', d); await wait(50); await pf('release', d); await wait(190); }
  await pf('forceEncounter');
  await pf('press', 'down'); await wait(50); await pf('release', 'down');
  await until(() => window.__pf.scene() === 'battle', 8000);
  await until(() => window.__pf.snapshot()?.phase === 'command', 15000);
  await wait(200); await shot(`${set}_b1_command`);
  // 先打一下
  await pf('tap', 'confirm'); await wait(250); await pf('tap', 'confirm');
  await wait(900); await shot(`${set}_b2_attack`);
  await until(() => window.__pf.snapshot()?.phase === 'command', 20000);
  // 道具 → 小紙傘
  await pf('tap', 'right'); await wait(100); await pf('tap', 'confirm'); await wait(300);
  await shot(`${set}_b3_items`);
  await pf('tap', 'confirm');
  await wait(1700); await shot(`${set}_b4_throw`);
  await until(() => ['command', 'done'].includes(window.__pf.snapshot()?.phase), 20000);
  await wait(200); await shot(`${set}_b5_after`);
  console.log(set, JSON.stringify(await pf('snapshot')));
}
console.log('ERRORS', errs.length, errs.slice(0, 5).join(' | '));
await browser.close();
