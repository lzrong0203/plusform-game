// 截圖：每套畫風各拍地圖、對話框、戰鬥、選單。用法：node tools/play/shots.mjs <網址> <輸出資料夾>
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import { launchQuiet } from './quiet.mjs'; // 不出聲（12/09 Steve）
const [url, out] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const browser = await launchQuiet(chromium);
const page = await browser.newPage({ viewport: { width: 1280, height: 920 }, deviceScaleFactor: 2 });
const logs = [];
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
const wait = (ms) => page.waitForTimeout(ms);
const pf = (fn, ...a) => page.evaluate(([f, a]) => window.__pf[f](...a), [fn, a]);
async function until(cond, ms = 15000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (await page.evaluate(cond)) return true; await wait(100); }
  throw new Error('timeout: ' + cond);
}
async function clearDialogs() {
  for (let i = 0; i < 20; i++) {
    const s = await pf('snapshot');
    if (!s || !s.dialog) return;
    await pf('tap', 'confirm'); await wait(250);
  }
}
async function walk(dir, n) {
  for (let i = 0; i < n; i++) { await pf('press', dir); await wait(60); await pf('release', dir); await wait(200); }
}
const sets = ['ehon-gemini', 'ehon-codex', 'pixel-gemini', 'pixel-codex'];
for (const set of sets) {
  await page.goto(`${url}?set=${set}&new=1&seed=7&x=1`);
  await until(() => window.__pf && window.__pf.scene() === 'overworld', 20000);
  await wait(900);
  await page.locator('#game').screenshot({ path: `${out}/${set}_1_intro.png` });
  await clearDialogs();
  await walk('right', 4); await walk('down', 1);
  await wait(300);
  await page.locator('#game').screenshot({ path: `${out}/${set}_2_walk.png` });
  // 走到草叢邊、強制遇敵
  await walk('right', 4); await walk('down', 2);
  await pf('forceEncounter');
  await page.evaluate(() => { const u = new URL(location.href); });
  await walk('down', 1);
  await until(() => window.__pf.scene() === 'battle', 8000).catch(() => {});
  // 遇敵被關掉時（x=1）forceEncounter 不會觸發：改開遇敵
  if (await pf('scene') !== 'battle') { logs.push('no battle for ' + set); continue; }
  await wait(1200);
  await page.locator('#game').screenshot({ path: `${out}/${set}_3_battle_intro.png` });
  await until(() => window.__pf.snapshot()?.phase === 'command', 15000);
  await wait(300);
  await page.locator('#game').screenshot({ path: `${out}/${set}_4_command.png` });
  await pf('tap', 'confirm'); await wait(400);
  await page.locator('#game').screenshot({ path: `${out}/${set}_5_moves.png` });
}
fs.writeFileSync(`${out}/console.log`, logs.join('\n'));
console.log('SHOTS_DONE', out, logs.filter((l) => l.includes('error')).length, 'errors');
await browser.close();
