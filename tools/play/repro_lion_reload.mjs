// 重現 Codex 審查 12/04 第 1 點：打贏石獅仔、發獎對話出現時重新整理，再打開背包看好紙傘有沒有拿到。
// 舊版（a41eb4a）：重新整理後獎勵和結局都不見；修好後（v0.1 tag 之後）：重開會接著發獎、演結局。
// 用法：node tools/play/repro_lion_reload.mjs <網址> <輸出資料夾>   → raw.webm＋log.json（每一步的秒數）
// 為了快，開打前用測試捷徑把等級拉到 16、直接傳送到石獅仔前面（log 裡有記）。
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { launchQuiet } from './quiet.mjs'; // 不出聲（12/09 Steve）

const [url = 'http://localhost:5189/', out = 'repro'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const b = await launchQuiet(chromium);
const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir: out, size: { width: 1280, height: 720 } } });
const p = await ctx.newPage();
const errors = [];
p.on('pageerror', (e) => errors.push(e.message));
const t0 = Date.now();
const log = [];
const mark = (what) => { log.push({ t: +((Date.now() - t0) / 1000).toFixed(1), what }); console.log(log.at(-1).t, what); };
const pf = (f, ...a) => p.evaluate(([f, a]) => window.__pf?.[f]?.(...a), [f, a]);
const snap = () => pf('snapshot');
const wait = (ms) => p.waitForTimeout(ms);
async function until(fn, ms = 20000) { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await wait(50); } throw new Error('等太久'); }
async function tap(k) { await pf('press', k); await wait(60); await pf('release', k); await wait(80); }
async function read(pause = 700, stopAt) {
  for (let i = 0; i < 40; i++) {
    const s = await snap();
    if (!s?.dialog) return;
    if (stopAt && s.dialog.includes(stopAt)) return;
    await wait(pause + Math.min(1200, s.dialog.length * 30));
    await tap('confirm');
    await wait(120);
  }
}

await p.goto(`${url}?new=1&skiptitle=1&seed=8`);
await until(async () => (await pf('scene')) === 'overworld' && (await snap())?.dialog);
await read(200);
await pf('boost', 16);
await pf('warp', 'temple_square', 13, 8);
await until(async () => { const s = await snap(); return s?.map === 'temple_square' && s.x === 13 && s.y === 8 && !s.busy; });
mark('（測試捷徑：等級 16、傳送到石獅仔前面）');
await wait(800);
await tap('down'); await wait(400);
await tap('confirm');
await until(async () => (await snap())?.dialog);
await read(500);
await until(async () => (await pf('scene')) === 'battle');
mark('石獅仔頭目戰');
for (let turn = 0; turn < 30; turn++) {
  await until(async () => (await pf('scene')) !== 'battle' || ['command', 'learn', 'done'].includes((await snap())?.phase), 40000);
  if ((await pf('scene')) !== 'battle') break;
  const ph = (await snap()).phase;
  if (ph === 'learn') { await tap('cancel'); continue; }
  if (ph === 'done') { await tap('confirm'); await wait(200); continue; }
  await wait(300); await tap('confirm'); await wait(300); await tap('confirm');
}
await until(async () => (await pf('scene')) === 'overworld');
await until(async () => ((await snap())?.dialog ?? '').includes('跳回右邊的石座'), 10000);
mark('打贏了：發獎對話出現');
await wait(2500);
mark('重新整理（獎勵還沒拿）');
await p.goto(`${url}?skiptitle=1`);
await until(async () => (await pf('scene')) === 'overworld');
mark('重開了');
await wait(2500);
const s1 = await snap();
if (s1?.dialog) {
  mark(`重開後的對話：${s1.dialog.slice(0, 24)}`);
  await read(900);
  mark('對話結束');
}
await wait(800);
await until(async () => !(await snap())?.busy && !(await snap())?.dialog, 30000).catch(() => {});
await tap('cancel'); await wait(700);
await tap('down'); await wait(300); await tap('confirm');
mark('打開背包');
await wait(3500);
const g = await pf('game');
mark(`背包：好紙傘 ${g.bag.good_umbrella ?? 0} 把；beat_lion=${!!g.flags.beat_lion}；demoEnd=${!!g.flags.demoEnd}`);
await wait(1000);
const video = p.video();
await ctx.close();
await b.close();
fs.renameSync(await video.path(), path.join(out, 'raw.webm'));
fs.writeFileSync(path.join(out, 'log.json'), JSON.stringify({ url, errors, log }, null, 1));
console.log('REPRO_OK', out);
