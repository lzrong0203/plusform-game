// 線上版手機冒煙測試：上線後用 iPhone（WebKit）和 Android（Chromium）模擬打開，像真的玩家一樣從標題玩到村子。
// 12/08 遊戲第一集 Short 上架，結尾寫「遊戲用瀏覽器就能玩」：那幾天每次上線後都跑一次（長片短片製作中心 12/05 提醒）。
// 檢查：分頁沒有自己重開（12/05 iPhone「一直閃」就是記憶體太多、Safari 一直重開）、沒有程式錯誤、標題出得來、
// 點「開始玩」和 A 鍵進得了遊戲、開場對話出得來、圖的記憶體在上限內。
// 用法：node tools/play/live_smoke.mjs [網址，預設線上版] [截圖資料夾，預設不存]
import { chromium, webkit, devices } from 'playwright';
import { execSync } from 'node:child_process';
import { launchQuiet } from './quiet.mjs'; // 不出聲（12/09 Steve）

const url = process.argv[2] ?? 'https://lzrong0203.github.io/plusform-game/';
const out = process.argv[3];
const TEXTURE_LIMIT_MB = 120; // 村子約 64 MB（v1.1.5 量），iPhone 出事時是 250 MB。這是圖解開放進記憶體的大小，不是下載量
// 下載量另外印：12/11 量過一輪約 26 MB（iPhone 11.5、直拿 6.5、Android 7.6），整個遊戲 45 MB；
// 12/10 晚上曾把「圖 64 MB」誤當成下載量，所以兩個數字分開寫
// 12/06 Steve 的 iPhone 還是「無法開啟這個網頁」：圖只有 64 MB，但 Phaser 替特效先開的備用畫布讓 WebKit 的顯示記憶體到 1.2 GB，
// 上面那個數字量不到。iPhone 這組直接量 WebKit 程序的實際記憶體（macOS footprint，iOS 砍分頁看的同一種數字）。
// 修好後（v1.1.23）電腦上的 WebKit：顯示 470–670 MB（空白 WebGL 畫布本身就約 320）、網頁 170–230 MB。
const GPU_LIMIT_MB = 850;
const WEB_LIMIT_MB = 450;
const footprint = (pid) => { try { const m = execSync(`footprint ${pid} 2>/dev/null`).toString().match(/Footprint:\s*([\d.]+)\s*(KB|MB|GB)/); return m ? +m[1] * (m[2] === 'GB' ? 1024 : m[2] === 'KB' ? 1 / 1024 : 1) : 0; } catch { return 0; } };
const webkitProcs = () => execSync('ps -axo pid=,command=').toString().split('\n').filter((l) => /ms-playwright\/webkit/.test(l) && /WebKit\.(GPU|WebContent)/.test(l)).map((l) => { const [pid, ...c] = l.trim().split(/\s+/); return { pid: +pid, kind: /GPU/.test(c.join(' ')) ? 'gpu' : 'web' }; });
let failed = false;

// iphone-直拿：12/06 Steve 直拿著打開就當掉（直拿時畫布被撐成直條，記憶體比橫拿多一倍）；只開到標題、量記憶體
for (const [name, engine, dev] of [['iphone', webkit, devices['iPhone 13 landscape']], ['iphone-直拿', webkit, devices['iPhone 13']], ['android', chromium, devices['Pixel 7 landscape']]]) {
  const portrait = name.endsWith('直拿');
  const b = await launchQuiet(engine);
  const ctx = await b.newContext({ ...dev });
  const p = await ctx.newPage();
  let navs = 0;
  const errs = [];
  p.on('framenavigated', (f) => { if (f === p.mainFrame()) navs++; });
  p.on('pageerror', (e) => errs.push('程式錯誤 ' + String(e).slice(0, 200)));
  const done = [];
  p.on('requestfinished', (r) => done.push(r));
  const pf = (n, ...a) => p.evaluate(([n, a]) => window.__pf?.[n]?.(...a), [n, a]).catch(() => null);
  const until = async (fn, ms) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await p.waitForTimeout(200); } return false; };
  const problems = [];
  const peak = { gpu: 0, web: 0 };
  const sampler = engine === webkit ? setInterval(() => { for (const { pid, kind } of webkitProcs()) peak[kind] = Math.max(peak[kind], footprint(pid)); }, 500) : null;
  const t0 = Date.now();
  await p.goto(url, { waitUntil: 'load' }).catch((e) => problems.push('打不開 ' + e));
  // 手機上先有「開始玩」（切全螢幕）；有就點，沒有就算了
  await p.locator('.start button').first().tap({ timeout: 8000 }).catch(() => {});
  if (!(await until(async () => (await pf('scene')) === 'title', 45000))) problems.push('45 秒內沒出現標題');
  const tTitle = ((Date.now() - t0) / 1000).toFixed(1);
  if (out) await p.screenshot({ path: `${out}/smoke_${name}_title.png` });
  if (portrait) await p.waitForTimeout(4000); // 直拿：停在「轉成橫的」看分頁會不會自己重開，不往下玩
  if (!portrait) {
    // 標題按 A（點畫面上的 A 鍵，跟玩家一樣）
    // 點不到就算失敗（按鍵被藏住、被蓋住），再用測試掛鉤按下去，後面的檢查照樣跑
    await p.locator('.ab .a').tap({ timeout: 5000 }).catch(async () => { problems.push('標題畫面點不到 A 鍵'); await pf('tap', 'confirm'); });
    if (!(await until(async () => (await pf('scene')) === 'overworld', 30000))) problems.push('按 A 以後 30 秒沒進村子');
    if (!(await until(async () => !!(await pf('snapshot'))?.dialog, 60000))) problems.push('60 秒沒出現開場對話');
    await p.waitForTimeout(3000); // 多停一下，看分頁會不會自己重開
  }
  const mb = (await pf('textureMB'))?.mb;
  if (out) await p.screenshot({ path: `${out}/smoke_${name}_village.png` });
  if (sampler) {
    clearInterval(sampler);
    if (!peak.gpu && !peak.web) problems.push('量不到 WebKit 程序的記憶體（footprint 指令或程序名稱變了？）');
    if (peak.gpu > GPU_LIMIT_MB) problems.push(`WebKit 顯示記憶體最高 ${peak.gpu.toFixed(0)} MB，超過 ${GPU_LIMIT_MB}`);
    if (peak.web > WEB_LIMIT_MB) problems.push(`WebKit 網頁記憶體最高 ${peak.web.toFixed(0)} MB，超過 ${WEB_LIMIT_MB}`);
  }
  if (navs > 1) problems.push(`分頁重新載入了 ${navs - 1} 次`);
  if (typeof mb === 'number' && mb > TEXTURE_LIMIT_MB) problems.push(`圖的記憶體 ${mb.toFixed(0)} MB，超過 ${TEXTURE_LIMIT_MB}`);
  problems.push(...errs);
  const ver = await p.evaluate(() => document.title).catch(() => '');
  let bytes = 0;
  for (const r of done) { const z = await r.sizes().catch(() => null); if (z) bytes += z.responseBodySize + z.responseHeadersSize; }
  console.log(problems.length ? 'SMOKE_FAIL' : 'SMOKE_OK', name, `標題 ${tTitle} 秒`, `下載 ${(bytes / 1048576).toFixed(1)} MB`, `圖的記憶體 ${typeof mb === 'number' ? mb.toFixed(0) : '?'} MB`, ...(sampler ? [`WebKit 顯示 ${peak.gpu.toFixed(0)} MB、網頁 ${peak.web.toFixed(0)} MB`] : []), ver, problems.length ? '\n  ' + problems.join('\n  ') : '');
  if (problems.length) failed = true;
  await b.close();
}
process.exit(failed ? 1 : 0);
