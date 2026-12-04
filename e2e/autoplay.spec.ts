// 自動試玩：開新遊戲 → 撞牆 → 跟招牌說話 → 走進草叢 → 戰鬥 → 撐紙傘收服 → 重新整理後存檔還在。四套畫風都跑一次開場與戰鬥。
import { expect, test, type Page } from '@playwright/test';

type Snap = { x: number; y: number; dialog: string | null; phase?: string; result?: string | null; enemy?: { hp: number } };

const pf = <T = unknown>(page: Page, fn: string, ...args: unknown[]) =>
  page.evaluate(([f, a]) => { const h = (window as any).__pf; return h ? h[f as string](...(a as unknown[])) : null; }, [fn, args] as const) as Promise<T>;

async function waitScene(page: Page, name: string, timeout = 20000) {
  await expect.poll(() => pf(page, 'scene'), { timeout }).toBe(name);
}

async function tap(page: Page, key: string) {
  await pf(page, 'press', key);
  await page.waitForTimeout(40);
  await pf(page, 'release', key);
}

async function clearDialog(page: Page) {
  for (let i = 0; i < 30; i++) {
    const s = await pf<Snap | null>(page, 'snapshot');
    if (!s?.dialog) return;
    await tap(page, 'confirm');
    await page.waitForTimeout(120);
  }
  throw new Error('對話一直關不掉');
}

async function walk(page: Page, dir: string, n: number) {
  for (let i = 0; i < n; i++) {
    await tap(page, dir);
    await expect.poll(async () => (await pf<{ moving: boolean }>(page, 'snapshot')).moving, { timeout: 2000 }).toBe(false);
    await page.waitForTimeout(30);
  }
}

async function battleUntilCommand(page: Page) {
  await expect.poll(async () => {
    if ((await pf(page, 'scene')) !== 'battle') return 'left';
    const s = await pf<Snap>(page, 'snapshot');
    return s?.phase === 'command' || s?.phase === 'done' ? s.phase : 'busy';
  }, { timeout: 30000 }).not.toBe('busy');
}

const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
});
test.afterEach(() => expect(errors, '頁面不能有錯誤').toEqual([]));

test('主線：走路、說話、遇敵、收服、存檔', async ({ page }) => {
  await page.goto('/?new=1&seed=20261204&set=ehon-gemini');
  await waitScene(page, 'overworld');
  // 開場對話
  await expect.poll(async () => (await pf<Snap>(page, 'snapshot')).dialog ?? '').toContain('颱風');
  await clearDialog(page);
  const start = await pf<Snap>(page, 'snapshot');
  expect([start.x, start.y]).toEqual([7, 7]);

  // 往上走兩步會撞到柑仔店（只轉向、不移動）
  await walk(page, 'up', 1); // (7,6)
  await walk(page, 'up', 1); // (7,5) 是房子 → 不動
  let s = await pf<Snap>(page, 'snapshot');
  expect([s.x, s.y]).toEqual([7, 6]);

  // 往左一格、面向上 → 對著柑仔店的門說話
  await walk(page, 'left', 1);
  await walk(page, 'up', 1);
  await tap(page, 'confirm');
  await expect.poll(async () => (await pf<Snap>(page, 'snapshot')).dialog ?? '').toContain('柑仔店');
  await clearDialog(page);

  // 走到草叢旁：(6,6) → 右 7 → (13,6)、下 2 → (13,8)
  await walk(page, 'right', 7);
  await walk(page, 'down', 2);
  s = await pf<Snap>(page, 'snapshot');
  expect([s.x, s.y]).toEqual([13, 8]);
  await pf(page, 'forceEncounter');
  await tap(page, 'down');
  await waitScene(page, 'battle');
  await battleUntilCommand(page);

  // 先打兩下削血，再撐紙傘，收到為止
  for (let turn = 0; turn < 12; turn++) {
    if ((await pf(page, 'scene')) !== 'battle') break;
    const b = await pf<Snap>(page, 'snapshot');
    if (b.phase === 'done') break;
    if (turn < 2) {
      await tap(page, 'confirm'); // 招式
      await page.waitForTimeout(100);
      await tap(page, 'confirm'); // 第一招
    } else {
      await tap(page, 'right'); // 道具
      await tap(page, 'confirm');
      await page.waitForTimeout(100);
      await tap(page, 'confirm'); // 小紙傘
    }
    await battleUntilCommand(page);
  }
  await waitScene(page, 'overworld');
  await expect.poll(async () => (await pf<Snap>(page, 'snapshot')).dialog ?? '').toContain('加入隊伍');
  await clearDialog(page);
  const g = await pf<{ party: { species: string }[]; caught: string[] }>(page, 'game');
  expect(g.party.map((m) => m.species)).toEqual(['orange_cat', 'wanglai']);

  // 重新整理：存檔還在（位置、隊伍）
  const before = await pf<Snap>(page, 'snapshot');
  await page.goto('/?seed=1&set=ehon-gemini');
  await waitScene(page, 'overworld');
  const after = await pf<Snap>(page, 'snapshot');
  expect([after.x, after.y]).toEqual([before.x, before.y]);
  const g2 = await pf<{ party: { species: string }[] }>(page, 'game');
  expect(g2.party).toHaveLength(2);
});

for (const set of ['ehon-gemini', 'ehon-codex', 'pixel-gemini', 'pixel-codex']) {
  test(`畫風 ${set}：地圖與戰鬥都畫得出來`, async ({ page }) => {
    await page.goto(`/?new=1&seed=5&set=${set}`);
    await waitScene(page, 'overworld');
    await clearDialog(page);
    await walk(page, 'right', 6);
    await walk(page, 'down', 2);
    await pf(page, 'forceEncounter');
    await tap(page, 'down');
    await waitScene(page, 'battle');
    await battleUntilCommand(page);
    expect(await pf(page, 'set')).toBe(set);
    // 逃跑（等級差不多，幾回合內一定逃得掉）
    for (let i = 0; i < 8; i++) {
      if ((await pf(page, 'scene')) !== 'battle' || (await pf<Snap>(page, 'snapshot')).phase === 'done') break;
      await tap(page, 'down'); await tap(page, 'right'); await tap(page, 'confirm');
      await battleUntilCommand(page);
    }
    await waitScene(page, 'overworld');
  });
}

test('減少動態：關掉彈跳與閃爍也能正常玩', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?new=1&seed=9&set=pixel-gemini');
  await waitScene(page, 'overworld');
  await clearDialog(page);
  await walk(page, 'right', 6);
  await walk(page, 'down', 2);
  await pf(page, 'forceEncounter');
  await tap(page, 'down');
  await waitScene(page, 'battle');
  await battleUntilCommand(page);
});

test('畫風切換按鈕：鍵盤可以操作、焦點看得到', async ({ page }) => {
  await page.goto('/?new=1&seed=3&set=ehon-gemini');
  await waitScene(page, 'overworld');
  await page.keyboard.press('Tab');
  const focused = page.locator('.sets button:focus-visible');
  await expect(focused).toHaveCount(1);
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => pf(page, 'set')).toBe('ehon-codex');
  await expect(page.locator('.sets button[aria-checked="true"]')).toHaveText('繪本風・Codex 畫');
});

// ── 手機：橫向全畫面、半透明控制鍵疊在畫面上 ──
async function holdPad(page: Page, sel: string, fx: number, fy: number, ms: number) {
  const r = (await page.locator(sel).boundingBox())!;
  const at = { clientX: r.x + r.width * fx, clientY: r.y + r.height * fy, pointerId: 11, pointerType: 'touch', isPrimary: true };
  await page.locator(sel).dispatchEvent('pointerdown', at);
  await page.waitForTimeout(ms);
  await page.locator(sel).dispatchEvent('pointerup', at);
}

const alphaOf = (c: string) => { const m = c.match(/rgba?\(([^)]+)\)/); const v = m ? m[1].split(/[ ,/]+/).filter(Boolean) : []; return v.length > 3 ? Number(v[3]) : 1; };

test.describe('手機橫放（844×390）', () => {
  test.use({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });

  test('撐滿螢幕、控制鍵半透明、螢幕方向鍵與 A 鍵能玩、選單能換畫風', async ({ page }) => {
    await page.goto('/?new=1&seed=11&set=ehon-gemini');
    // 開始畫面
    await expect(page.locator('#start')).toBeVisible();
    await page.locator('#startBtn').click();
    await expect(page.locator('#start')).toBeHidden();
    await waitScene(page, 'overworld');

    // 遊戲撐滿整個螢幕，沒有上面的按鈕列、沒有下面的說明字
    const cv = (await page.locator('#game canvas').boundingBox())!;
    expect(cv.x).toBe(0); expect(cv.y).toBe(0);
    expect(Math.round(cv.width)).toBe(844); expect(Math.round(cv.height)).toBe(390);
    await expect(page.locator('#bar')).toBeHidden();
    await expect(page.locator('#help')).toBeHidden();
    await expect(page.locator('#menuBtn')).toBeVisible();

    // 控制鍵疊在畫面上、半透明
    for (const sel of ['#dpad', '.ab .a', '.ab .b']) {
      const b = (await page.locator(sel).boundingBox())!;
      expect(b.x >= 0 && b.y >= 0 && b.x + b.width <= 844 && b.y + b.height <= 390, `${sel} 在畫面內`).toBe(true);
    }
    const aBg = await page.locator('.ab .a').evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(alphaOf(aBg)).toBeLessThan(0.5);

    // 按螢幕上的 A 鍵翻開場對話
    await expect.poll(async () => (await pf<Snap>(page, 'snapshot')).dialog ?? '').toContain('颱風');
    for (let i = 0; i < 12 && (await pf<Snap>(page, 'snapshot')).dialog; i++) { await holdPad(page, '.ab .a', 0.5, 0.5, 60); await page.waitForTimeout(120); }
    expect((await pf<Snap>(page, 'snapshot')).dialog).toBeNull();

    // 按住螢幕方向鍵右邊：主角往右走好幾格
    const before = await pf<Snap>(page, 'snapshot');
    await holdPad(page, '#dpad', 0.88, 0.5, 700);
    await expect.poll(async () => (await pf<{ moving: boolean }>(page, 'snapshot')).moving).toBe(false);
    const after = await pf<Snap>(page, 'snapshot');
    expect(after.y).toBe(before.y);
    expect(after.x).toBeGreaterThanOrEqual(before.x + 2);

    // 右上角選單：換畫風、關掉
    await page.locator('#menuBtn').click();
    await expect(page.locator('#bar')).toBeVisible();
    await page.getByRole('radio', { name: '像素風・Codex 畫' }).click();
    await expect.poll(() => pf(page, 'set')).toBe('pixel-codex');
    await page.locator('#closeMenu').click();
    await expect(page.locator('#bar')).toBeHidden();
  });

  test('戰鬥：寬畫面的戰鬥能打、能逃', async ({ page }) => {
    await page.goto('/?new=1&seed=12&set=pixel-gemini&nostart=1');
    await waitScene(page, 'overworld');
    await clearDialog(page);
    await walk(page, 'right', 6);
    await walk(page, 'down', 2);
    await pf(page, 'forceEncounter');
    await tap(page, 'down');
    await waitScene(page, 'battle');
    await battleUntilCommand(page);
    // 逃跑（選單右下那格）直到逃掉
    for (let i = 0; i < 8; i++) {
      if ((await pf(page, 'scene')) !== 'battle' || (await pf<Snap>(page, 'snapshot')).phase === 'done') break;
      await tap(page, 'down'); await tap(page, 'right'); await tap(page, 'confirm');
      await battleUntilCommand(page);
    }
    await waitScene(page, 'overworld');
  });
});

test.describe('小手機橫放（667×375）', () => {
  test.use({ viewport: { width: 667, height: 375 }, isMobile: true, hasTouch: true });
  test('對話框避開兩邊的按鈕', async ({ page }) => {
    await page.goto('/?new=1&seed=13&set=ehon-codex&nostart=1');
    await waitScene(page, 'overworld');
    await expect.poll(async () => (await pf<Snap>(page, 'snapshot')).dialog ?? '').toContain('颱風');
    const box = await page.evaluate(() => (window as any).__pf.dialogRect());
    const cv = (await page.locator('#game canvas').boundingBox())!;
    const k = cv.width / box.canvasW;
    const d = (await page.locator('#dpad').boundingBox())!;
    const b = (await page.locator('.ab .b').boundingBox())!;
    expect(box.x * k, '對話框左邊在方向鍵右邊').toBeGreaterThan(d.x + d.width);
    expect((box.x + box.w) * k, '對話框右邊在 B 鍵左邊').toBeLessThan(b.x);
  });
});

test.describe('手機拿直的（390×844）', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test('提示轉成橫的', async ({ page }) => {
    await page.goto('/?new=1&seed=14&set=ehon-gemini&nostart=1');
    await waitScene(page, 'overworld');
    await expect(page.locator('#rotate')).toBeVisible();
    await expect(page.locator('#rotate')).toContainText('轉成橫的');
  });
});
