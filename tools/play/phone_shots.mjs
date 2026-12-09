// 手機橫放（844×390、3 倍像素）時 v0.1 的實際畫面：標題、開場對話、村子、竹林、廟埕、戰鬥。研究手機上清不清楚用。
// 用法：node tools/play/phone_shots.mjs <網址> <輸出資料夾>
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import { launchQuiet } from './quiet.mjs'; // 不出聲（12/09 Steve）
const [url = 'http://localhost:5189/', out = 'shots'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const b = await launchQuiet(chromium);
const ctx = await b.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
const p = await ctx.newPage();
const pf = (f, ...a) => p.evaluate(([f, a]) => window.__pf?.[f]?.(...a), [f, a]);
const wait = (ms) => p.waitForTimeout(ms);
const tap = async (k) => { await pf('press', k); await wait(60); await pf('release', k); await wait(80); };
const shot = (n) => p.screenshot({ path: `${out}/${n}.png` });
await p.goto(`${url}?new=1&seed=7`); await wait(2500);
await p.locator('#start button').click().catch(() => {}); await wait(800);
await shot('01_title');
await tap('confirm'); await wait(2500);
await shot('02_intro_dialog');
for (let i = 0; i < 12; i++) { await tap('confirm'); await wait(120); }
await wait(800); await shot('03_village');
await pf('warp', 'village_road', 12, 8); await wait(1500); await shot('04_village_grass');
await pf('warp', 'bamboo_path', 10, 6); await wait(1500); await shot('05_bamboo');
await pf('warp', 'temple_square', 12, 10); await wait(1500); await shot('06_temple');
await pf('warp', 'village_road', 12, 8); await wait(1200);
await pf('forceEncounter'); await pf('press', 'down'); await wait(400); await pf('release', 'down'); await wait(3500);
await shot('07_battle_intro'); await wait(2500); await shot('08_battle_command');
await tap('confirm'); await wait(600); await shot('09_battle_moves');
await b.close();
console.log('PHONE_SHOTS_OK', out);
