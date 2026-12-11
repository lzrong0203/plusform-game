// iPhone「突然變大」的模擬檢查（12/07 Steve：商店裡方向鍵快按兩下，整頁被放大；v1.1.25 修，src/zoomGuard.ts）
// 用 Playwright 的 WebKit 加 iPhone 裝置模擬，在商店裡用手指快速連點方向鍵、點兩下畫布，量 visualViewport.scale。
// 先跑對照組：一頁完全沒防的網頁，同樣點兩下。對照組也不會放大，就表示這個模擬做不出 Safari 的點兩下放大，
// 遊戲那邊「沒放大」不算數，能驗的只剩防護有沒有作用（每一下 touchstart 都取消了預設動作、兩指縮放事件被擋）。
// 用法：node tools/play/zoom_check.mjs [網址，預設線上版] [截圖資料夾，可省略]
import { webkit, devices } from 'playwright';
import { launchQuiet } from './quiet.mjs'; // 不出聲（12/09 Steve）

const url = process.argv[2] ?? 'https://lzrong0203.github.io/plusform-game/';
const out = process.argv[3];
const b = await launchQuiet(webkit);
const ctx = await b.newContext({ ...devices['iPhone 13 landscape'] });
const report = {};

// 對照組 1：viewport 寫初始放大 1.5 倍，量得到 1.5 才表示這個模擬看得到縮放、量法有效
// 對照組 2：沒有任何防護的網頁，點兩下按鈕、點兩下文字，看會不會被放大
{
  const p = await ctx.newPage();
  await p.setContent('<meta name="viewport" content="width=device-width, initial-scale=1.5"><p>放大 1.5 倍的網頁</p>');
  report.control_initialScale = await p.evaluate(() => visualViewport.scale);
  await p.setContent(`<meta name="viewport" content="width=device-width, initial-scale=1">
    <style>body{margin:0;font:16px sans-serif} button{width:120px;height:80px;margin:40px}</style>
    <button>沒防的按鈕</button><p style="margin:20px">一段沒防的文字，點兩下看看會不會被放大。</p>`);
  const tapTwice = async (x, y) => { for (let i = 0; i < 2; i++) { await p.touchscreen.tap(x, y); await p.waitForTimeout(90); } await p.waitForTimeout(600); };
  const btn = await p.locator('button').boundingBox();
  await tapTwice(btn.x + btn.width / 2, btn.y + btn.height / 2);
  const afterButton = await p.evaluate(() => visualViewport.scale);
  const txt = await p.locator('p').boundingBox();
  await tapTwice(txt.x + 30, txt.y + txt.height / 2);
  report.control_unguarded = { afterButton, afterText: await p.evaluate(() => visualViewport.scale) };
  await p.close();
}

// 遊戲：開新遊戲 → 柑仔店的購買選單 → 用手指（真的 touch 事件）快速連點方向鍵
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
const pf = (n, ...a) => p.evaluate(([n, a]) => window.__pf?.[n]?.(...a), [n, a]).catch(() => null);
const snap = () => pf('snapshot');
const until = async (fn, ms, what) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return; await p.waitForTimeout(150); } throw new Error('等不到：' + what); };
const key = async (k) => { await pf('press', k); await p.waitForTimeout(40); await pf('release', k); await p.waitForTimeout(60); };
const clearDialog = async () => { for (let i = 0; i < 40 && (await snap())?.dialog; i++) { await key('confirm'); await p.waitForTimeout(120); } };

await p.goto(`${url}?new=1&skiptitle=1&seed=4&nostart=1`);
await until(async () => (await pf('scene')) === 'overworld', 60000, '進村子');
await until(async () => ((await snap())?.dialog ?? '').includes('暑假作業'), 45000, '開場對話');
await clearDialog();
await until(async () => { const s = await snap(); return s && !s.dialog && s.menu === null && !s.busy && !s.moving; }, 15000, '開場結束');
await pf('flag', 'introSeen');
await pf('warp', 'village_road', 6, 6);
await until(async () => { const s = await snap(); return s?.map === 'village_road' && s.x === 6 && s.y === 6 && !s.busy; }, 20000, '傳送到店門口');
await p.waitForTimeout(400);
await key('up'); // 面向店門
await key('confirm');
await until(async () => ((await snap())?.dialog ?? '').includes('頭家娘'), 10000, '頭家娘');
await clearDialog();
await until(async () => (await snap())?.menuItems?.length > 1, 10000, '購買選單');
const items = (await snap()).menuItems.length;

await p.evaluate(() => {
  window.__ts = [];
  // 掛在 window：按鍵自己的處理跑完才記，看得到有沒有取消預設動作
  window.addEventListener('touchstart', (e) => window.__ts.push([e.target.closest('#dpad') ? 'dpad' : e.target.closest('canvas') ? 'canvas' : 'other', e.defaultPrevented]));
});
const box = await p.locator('#dpad').boundingBox();
const down = [box.x + box.width / 2, box.y + box.height * 0.85];
const upB = [box.x + box.width / 2, box.y + box.height * 0.15];
const scales = [];
const cursor = [];
// 快按兩下往下、再快按兩下往上，來回 6 輪；每下間隔 70–110 毫秒（比 Safari 判斷點兩下的 300 毫秒短很多）
for (let r = 0; r < 6; r++) {
  for (const [x, y] of [down, down, upB, upB]) { await p.touchscreen.tap(x, y); await p.waitForTimeout(70 + (r % 3) * 20); cursor.push((await snap())?.menu); }
  await p.waitForTimeout(350);
  scales.push(await p.evaluate(() => visualViewport.scale));
}
// 連點 6 下往下（一口氣往下移到底）
for (let i = 0; i < 6; i++) { await p.touchscreen.tap(...down); await p.waitForTimeout(80); }
cursor.push((await snap())?.menu);
await p.waitForTimeout(400);
scales.push(await p.evaluate(() => visualViewport.scale));
// 畫布上點兩下（選單外面的地方）
for (let i = 0; i < 2; i++) { await p.touchscreen.tap(420, 120); await p.waitForTimeout(90); }
await p.waitForTimeout(400);
scales.push(await p.evaluate(() => visualViewport.scale));
if (out) await p.screenshot({ path: `${out}/zoom_shop.png` });

const ts = await p.evaluate(() => window.__ts);
// Safari 的兩指縮放事件：沒放大時要被擋（遊戲掛在 document 上）
const gesture = await p.evaluate(() => ['gesturestart', 'gesturechange'].map((t) => { const e = new Event(t, { cancelable: true, bubbles: true }); document.body.dispatchEvent(e); return [t, e.defaultPrevented]; }));
const meta = await p.evaluate(() => document.querySelector('meta[name="viewport"]').content);
report.game = {
  version: await p.evaluate(() => document.title),
  shopItems: items,
  touches: ts.length,
  touchesByTarget: ts.reduce((m, [t]) => ((m[t] = (m[t] ?? 0) + 1), m), {}),
  notPrevented: ts.filter(([, d]) => !d).length,
  cursorPath: cursor.join(','),
  maxScale: Math.max(...scales),
  scales,
  gesture,
  meta,
  errors: errs,
};
console.log(JSON.stringify(report, null, 1));
const controlCanZoom = report.control_initialScale > 1.4 && (report.control_unguarded.afterButton > 1.01 || report.control_unguarded.afterText > 1.01);
const ok = report.game.notPrevented === 0 && report.game.maxScale < 1.01 && gesture.every(([, d]) => d) && /user-scalable=no/.test(meta) && !errs.length && new Set(cursor).size > 1;
console.log(ok ? 'ZOOM_OK' : 'ZOOM_FAIL', controlCanZoom ? '對照組會被放大：這個模擬做得出點兩下放大，遊戲沒放大算數' : '對照組也沒被放大：模擬做不出 Safari 的點兩下放大，只驗得到防護有作用');
await b.close();
process.exit(ok ? 0 : 1);
