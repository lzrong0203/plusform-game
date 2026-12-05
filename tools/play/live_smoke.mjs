// 線上版手機冒煙測試：上線後用 iPhone（WebKit）和 Android（Chromium）模擬打開，像真的玩家一樣從標題玩到村子。
// 12/08 遊戲第一集 Short 上架，結尾寫「遊戲用瀏覽器就能玩」：那幾天每次上線後都跑一次（長片短片製作中心 12/05 提醒）。
// 檢查：分頁沒有自己重開（12/05 iPhone「一直閃」就是記憶體太多、Safari 一直重開）、沒有程式錯誤、標題出得來、
// 點「開始玩」和 A 鍵進得了遊戲、開場對話出得來、圖的記憶體在上限內。
// 用法：node tools/play/live_smoke.mjs [網址，預設線上版] [截圖資料夾，預設不存]
import { chromium, webkit, devices } from 'playwright';

const url = process.argv[2] ?? 'https://lzrong0203.github.io/plusform-game/';
const out = process.argv[3];
const TEXTURE_LIMIT_MB = 120; // 村子約 64 MB（v1.1.5 量），iPhone 出事時是 250 MB
let failed = false;

for (const [name, engine, dev] of [['iphone', webkit, devices['iPhone 13 landscape']], ['android', chromium, devices['Pixel 7 landscape']]]) {
  const b = await engine.launch();
  const ctx = await b.newContext({ ...dev });
  const p = await ctx.newPage();
  let navs = 0;
  const errs = [];
  p.on('framenavigated', (f) => { if (f === p.mainFrame()) navs++; });
  p.on('pageerror', (e) => errs.push('程式錯誤 ' + String(e).slice(0, 200)));
  const pf = (n, ...a) => p.evaluate(([n, a]) => window.__pf?.[n]?.(...a), [n, a]).catch(() => null);
  const until = async (fn, ms) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await p.waitForTimeout(200); } return false; };
  const problems = [];
  const t0 = Date.now();
  await p.goto(url, { waitUntil: 'load' }).catch((e) => problems.push('打不開 ' + e));
  // 手機上先有「開始玩」（切全螢幕）；有就點，沒有就算了
  await p.locator('.start button').first().tap({ timeout: 8000 }).catch(() => {});
  if (!(await until(async () => (await pf('scene')) === 'title', 45000))) problems.push('45 秒內沒出現標題');
  const tTitle = ((Date.now() - t0) / 1000).toFixed(1);
  if (out) await p.screenshot({ path: `${out}/smoke_${name}_title.png` });
  // 標題按 A（點畫面上的 A 鍵，跟玩家一樣）
  // 點不到就算失敗（按鍵被藏住、被蓋住），再用測試掛鉤按下去，後面的檢查照樣跑
  await p.locator('.ab .a').tap({ timeout: 5000 }).catch(async () => { problems.push('標題畫面點不到 A 鍵'); await pf('tap', 'confirm'); });
  if (!(await until(async () => (await pf('scene')) === 'overworld', 30000))) problems.push('按 A 以後 30 秒沒進村子');
  if (!(await until(async () => !!(await pf('snapshot'))?.dialog, 60000))) problems.push('60 秒沒出現開場對話');
  await p.waitForTimeout(3000); // 多停一下，看分頁會不會自己重開
  const mb = (await pf('textureMB'))?.mb;
  if (out) await p.screenshot({ path: `${out}/smoke_${name}_village.png` });
  if (navs > 1) problems.push(`分頁重新載入了 ${navs - 1} 次`);
  if (typeof mb === 'number' && mb > TEXTURE_LIMIT_MB) problems.push(`圖的記憶體 ${mb.toFixed(0)} MB，超過 ${TEXTURE_LIMIT_MB}`);
  problems.push(...errs);
  const ver = await p.evaluate(() => document.title).catch(() => '');
  console.log(problems.length ? 'SMOKE_FAIL' : 'SMOKE_OK', name, `標題 ${tTitle} 秒`, `圖 ${typeof mb === 'number' ? mb.toFixed(0) : '?'} MB`, ver, problems.length ? '\n  ' + problems.join('\n  ') : '');
  if (problems.length) failed = true;
  await b.close();
}
process.exit(failed ? 1 : 0);
