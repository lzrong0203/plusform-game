// 12/06 Steve 的 iPhone：「轉了幾次之後好像畫面放大縮不回來」。Phaser 3.90 收到 orientationchange 先用舊外框尺寸重排、
// 再把外框記成新的，之後就不再重排，畫布一直停在上一個方向的大小（修法在 src/main.ts：每 0.3 秒比畫布和外框）。
// 用 WebKit（iPhone 的引擎，改視窗大小時會發 orientationchange）來回轉。browserName 要放在檔案最上層，所以獨立一個檔。
import { expect, test } from '@playwright/test';

test.use({ browserName: 'webkit', viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });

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
