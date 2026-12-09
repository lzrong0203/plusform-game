// 12/06 Steve 的 iPhone：「轉了幾次之後好像畫面放大縮不回來」。Phaser 3.90 收到 orientationchange 先用舊外框尺寸重排、
// 再把外框記成新的，之後就不再重排，畫布一直停在上一個方向的大小（修法在 src/main.ts：每 0.3 秒比畫布和外框）。
// 用 WebKit（iPhone 的引擎，改視窗大小時會發 orientationchange）來回轉。browserName 要放在檔案最上層，所以獨立一個檔。
import { expect, test } from '@playwright/test';

test.use({ browserName: 'webkit', viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, launchOptions: { args: [] } });
// 不出聲：WebKit 沒有 --mute-audio（playwright.config.ts 那個是給 Chromium 的，上面清掉），每一頁開頭跑 tools/play/mute_audio.js
test.beforeEach(async ({ context }) => { await context.addInitScript({ path: 'tools/play/mute_audio.js' }); });

test('iPhone 來回轉向：每次轉完畫布都跟螢幕一樣大，直拿時不是直條', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?new=1&seed=14&nostart=1');
  await expect.poll(() => page.evaluate(() => (window as unknown as { __pf?: { scene: () => string } }).__pf?.scene()), { timeout: 45000 }).toBe('title');
  const fit = () => page.evaluate(() => {
    const c = (document.querySelector('#game canvas') as HTMLCanvasElement).getBoundingClientRect();
    const g = document.getElementById('game')!.getBoundingClientRect();
    return { c: [Math.round(c.width), Math.round(c.height), Math.round(c.left), Math.round(c.top)], g: [Math.round(g.width), Math.round(g.height)], vw: innerWidth };
  });
  for (const [w, h] of [[844, 390], [390, 844], [844, 390], [390, 844], [844, 390]]) {
    await page.setViewportSize({ width: w, height: h });
    await expect.poll(async () => { const f = await fit(); return f.vw === w && f.c[0] === f.g[0] && f.c[1] === f.g[1] && f.c[2] === 0 && f.c[3] === 0; }, { timeout: 4000, message: `轉成 ${w}×${h}` }).toBe(true);
    const f = await fit();
    if (w > h) expect(f.c.slice(0, 2), `橫拿 ${w}×${h}`).toEqual([w, h]);
    else expect(f.c[1], `直拿畫布 ${f.c[0]}×${f.c[1]}`).toBeLessThanOrEqual(f.c[0]);
  }
  expect(errors).toEqual([]);
});

// 12/07 Steve 的 iPhone：商店裡方向鍵快按兩下，整頁「突然變大」（Safari 的點兩下放大；CSS 的 touch-action 沒擋住）。
// WebKit 上手指按方向鍵、A：touchstart 的預設動作要取消（src/zoomGuard.ts），viewport 不准縮放
test('iPhone：手指按方向鍵、A 不會觸發瀏覽器的點兩下放大', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto('/?new=1&skiptitle=1&seed=3&nostart=1');
  await expect.poll(() => page.evaluate(() => (window as unknown as { __pf?: { scene: () => string } }).__pf?.scene()), { timeout: 45000 }).toBe('overworld');
  expect(await page.evaluate(() => document.querySelector('meta[name="viewport"]')!.getAttribute('content'))).toMatch(/user-scalable=no/);
  await page.evaluate(() => {
    const w = window as unknown as { __ts: [string, boolean][] };
    w.__ts = [];
    window.addEventListener('touchstart', (e) => w.__ts.push([(e.target as Element).closest('#dpad') ? 'dpad' : (e.target as Element).closest('.a') ? 'A' : 'other', e.defaultPrevented]));
  });
  for (const sel of ['#dpad', '.ab .a']) {
    const b = (await page.locator(sel).boundingBox())!;
    for (let i = 0; i < 2; i++) { await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height * 0.85); await page.waitForTimeout(120); }
  }
  const ts = await page.evaluate(() => (window as unknown as { __ts: [string, boolean][] }).__ts);
  expect(ts.filter(([t]) => t === 'dpad').length).toBe(2);
  expect(ts.filter(([t]) => t === 'A').length).toBe(2);
  expect(ts.filter(([t, p]) => t !== 'other' && !p)).toEqual([]);
});
