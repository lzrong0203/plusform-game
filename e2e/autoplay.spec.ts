// 自動試玩（v0.1）：標題 → 開場 → 阿嬤補血 → 柑仔店 → 草叢收服 → 存檔；換地圖、訓練師阿明、廟埕頭目石獅仔、結尾；
// 打輸回休息點；暫停選單；減少動態；畫風實測的四套還畫得出來；手機橫放、小手機、拿直的。
import { expect, test, type Page } from '@playwright/test';

type Snap = {
  map?: string; x: number; y: number; dialog: string | null; busy?: boolean; menu?: number | null; money?: number;
  npcs?: { id: string; x: number; y: number }[];
  phase?: string; result?: string | null; enemy?: { hp: number; species: string };
};
type Game = { map: string; x: number; y: number; money: number; flags: Record<string, boolean>; bag: Record<string, number>; party: { species: string; hp: number; level: number }[]; lastHeal?: { map: string; x: number; y: number } };

const pf = <T = unknown>(page: Page, fn: string, ...args: unknown[]) =>
  page.evaluate(([f, a]) => { const h = (window as any).__pf; return h ? h[f as string](...(a as unknown[])) : null; }, [fn, args] as const) as Promise<T>;
const snap = (page: Page) => pf<Snap>(page, 'snapshot');
const game = (page: Page) => pf<Game>(page, 'game');

async function waitScene(page: Page, name: string, timeout = 20000) {
  await expect.poll(() => pf(page, 'scene'), { timeout }).toBe(name);
}

async function tap(page: Page, key: string) {
  await pf(page, 'press', key);
  await page.waitForTimeout(40);
  await pf(page, 'release', key);
  await page.waitForTimeout(40);
}

async function waitDialog(page: Page, text: string, timeout = 10000) {
  await expect.poll(async () => (await snap(page))?.dialog ?? '', { timeout }).toContain(text);
}

/** 一直按確認直到對話框關掉（還在同一個場景時） */
async function clearDialog(page: Page, max = 40) {
  for (let i = 0; i < max; i++) {
    const s = await snap(page);
    if (!s?.dialog) return;
    await tap(page, 'confirm');
    await page.waitForTimeout(110);
  }
  throw new Error('對話一直關不掉');
}

/** 等地圖畫面可以動（沒有對話、沒有選單、沒在忙） */
async function waitFree(page: Page, timeout = 10000) {
  await expect.poll(async () => {
    if ((await pf(page, 'scene')) !== 'overworld') return 'not-overworld';
    const s = await snap(page);
    return !s.dialog && s.menu === null && !s.busy && !(s as { moving?: boolean }).moving ? 'free' : 'busy';
  }, { timeout }).toBe('free');
}

async function walk(page: Page, dir: string, n = 1) {
  for (let i = 0; i < n; i++) {
    await tap(page, dir);
    await expect.poll(async () => (await pf<{ moving: boolean }>(page, 'snapshot'))?.moving ?? false, { timeout: 2000 }).toBe(false);
    await page.waitForTimeout(20);
  }
}

/** 照最短路徑走到 (x,y)（避開村民） */
async function goTo(page: Page, x: number, y: number) {
  const path = await pf<string[] | null>(page, 'pathTo', x, y);
  expect(path, `走得到 (${x},${y})`).not.toBeNull();
  for (const d of path!) await walk(page, d);
  const s = await snap(page);
  expect([s.x, s.y]).toEqual([x, y]);
}

/** 戰鬥：等到輪到玩家下指令、要學新招、或打完 */
async function battleTurn(page: Page) {
  await expect.poll(async () => {
    if ((await pf(page, 'scene')) !== 'battle') return 'left';
    const s = await snap(page);
    return s?.phase === 'command' || s?.phase === 'learn' || s?.phase === 'done' ? s.phase : 'busy';
  }, { timeout: 30000 }).not.toBe('busy');
  return (await pf(page, 'scene')) === 'battle' ? (await snap(page)).phase! : 'left';
}

/** 一直用第一招打到戰鬥結束，回到地圖 */
async function fightToEnd(page: Page, maxTurns = 30) {
  for (let t = 0; t < maxTurns; t++) {
    const ph = await battleTurn(page);
    if (ph === 'left') return;
    if (ph === 'learn') { await tap(page, 'cancel'); continue; }
    if (ph === 'done') { await tap(page, 'confirm'); await page.waitForTimeout(150); continue; }
    await tap(page, 'confirm'); // 招式
    await page.waitForTimeout(80);
    await tap(page, 'confirm'); // 第一招
  }
  throw new Error('戰鬥一直打不完');
}

async function runAway(page: Page) {
  for (let i = 0; i < 10; i++) {
    const ph = await battleTurn(page);
    if (ph === 'left') return;
    if (ph !== 'command') { await tap(page, 'confirm'); continue; }
    await tap(page, 'down'); await tap(page, 'right'); await tap(page, 'confirm');
  }
  throw new Error('逃不掉');
}

/** 村子草叢（第 9–11 列、第 12–16 行）：從 (12,8) 往下踏進去，之後在 (12,9)、(13,9) 之間左右走，每一步都踩在草叢上 */
async function stepIntoGrass(page: Page) {
  const s = await snap(page);
  await walk(page, s.y === 8 ? 'down' : s.x === 12 ? 'right' : 'left');
}

/** 傳送（測試掛鉤），等到新地圖真的開好 */
async function warp(page: Page, map: string, x: number, y: number) {
  await pf(page, 'warp', map, x, y);
  await expect.poll(async () => { const t = await snap(page); return [t?.map, t?.x, t?.y]; }).toEqual([map, x, y]);
  await waitFree(page);
}

/** 開新遊戲直接進地圖、翻完開場 */
async function newGame(page: Page, seed: number, extra = '') {
  await page.goto(`/?new=1&skiptitle=1&seed=${seed}${extra}`);
  await waitScene(page, 'overworld');
  await waitDialog(page, '颱風');
  await clearDialog(page);
  await waitFree(page);
}

const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
});
test.afterEach(() => expect(errors, '頁面不能有錯誤').toEqual([]));

test('村子：標題、開場、阿嬤補血、柑仔店、草叢收服、存檔', async ({ page }) => {
  await page.goto('/?seed=20261204');
  await page.evaluate(() => localStorage.clear());
  await page.goto('/?seed=20261204');
  await waitScene(page, 'title');
  await tap(page, 'confirm'); // 開始
  await waitScene(page, 'overworld');
  await waitDialog(page, '颱風');
  await clearDialog(page);
  let g = await game(page);
  expect(g.bag.paper_umbrella, '阿嬤給了紙傘').toBe(5);
  expect(g.flags.introSeen).toBe(true);
  await waitFree(page);

  // 阿嬤在右邊：轉過去說話，補體力、記下休息點
  await pf(page, 'weaken');
  await walk(page, 'right'); // 被阿嬤擋住，只轉向
  let s = await snap(page);
  expect([s.x, s.y]).toEqual([23, 6]);
  await tap(page, 'confirm');
  await waitDialog(page, '鹹粥');
  await clearDialog(page);
  g = await game(page);
  expect(g.party[0].hp).toBeGreaterThan(1);
  expect(g.lastHeal).toMatchObject({ map: 'village_road', x: 23, y: 6 });

  // 柑仔店：買一杯青草茶
  await waitFree(page);
  await goTo(page, 6, 6);
  await walk(page, 'up'); // 面向店門
  await tap(page, 'confirm');
  await waitDialog(page, '頭家娘');
  await clearDialog(page);
  await expect.poll(async () => (await snap(page)).menu).toBe(0);
  const money0 = (await game(page)).money;
  const tea0 = (await game(page)).bag.herb_tea ?? 0;
  await tap(page, 'down'); // 青草茶
  await tap(page, 'confirm');
  await waitDialog(page, '買了');
  await clearDialog(page);
  await tap(page, 'cancel'); // 不買了
  await waitDialog(page, '路上小心');
  await clearDialog(page);
  g = await game(page);
  expect(g.bag.herb_tea).toBe(tea0 + 1);
  expect(g.money).toBeLessThan(money0);

  // 走到草叢邊、遇到野生島獸、削一點血後撐紙傘（太弱打倒了就再找一隻）
  await waitFree(page);
  await goTo(page, 12, 8);
  let caught = false;
  for (let tries = 0; tries < 3 && !caught; tries++) {
    await pf(page, 'forceEncounter');
    await stepIntoGrass(page);
    await waitScene(page, 'battle');
    for (let turn = 0; turn < 14; turn++) {
      const ph = await battleTurn(page);
      if (ph === 'left') break;
      if (ph === 'done') { await tap(page, 'confirm'); continue; }
      if (ph === 'learn') { await tap(page, 'cancel'); continue; }
      if (turn < 1) {
        await tap(page, 'confirm'); await page.waitForTimeout(80); await tap(page, 'confirm');
      } else {
        // 道具 → 小紙傘（選單順序跟背包一樣，照名字找第幾項）
        const bag = (await game(page)).bag;
        const idx = Object.keys(bag).filter((k) => bag[k] > 0).indexOf('paper_umbrella');
        await tap(page, 'right'); await tap(page, 'confirm'); await page.waitForTimeout(80);
        for (let k = 0; k < idx; k++) await tap(page, 'down');
        await tap(page, 'confirm');
      }
    }
    await waitScene(page, 'overworld');
    await page.waitForTimeout(400);
    caught = ((await snap(page)).dialog ?? '').includes('加入隊伍');
    await clearDialog(page);
    await waitFree(page);
  }
  expect(caught, '撐紙傘收服成功').toBe(true);
  g = await game(page);
  expect(g.party).toHaveLength(2);

  // 重新整理：標題畫面有「繼續」，按下去回到原本的位置
  await waitFree(page);
  const before = await snap(page);
  await page.goto('/?seed=1');
  await waitScene(page, 'title');
  await expect.poll(async () => (await snap(page)).menu).toBe(0);
  await tap(page, 'confirm'); // 繼續
  await waitScene(page, 'overworld');
  const after = await snap(page);
  expect([after.map, after.x, after.y]).toEqual([before.map, before.x, before.y]);
  expect((await game(page)).party).toHaveLength(2);
});

test('竹林小路：走出村子、阿明看到你就來挑戰、打贏才讓路', async ({ page }) => {
  await newGame(page, 7);
  await pf(page, 'boost', 14);
  // 從村子東邊的路走出去
  await goTo(page, 26, 7);
  await walk(page, 'right');
  await expect.poll(async () => { const t = await snap(page); return [t.map, t.x, t.y]; }).toEqual(['bamboo_path', 0, 6]);
  await waitFree(page);
  let s = await snap(page);

  // 往橋走：走到 (12,4) 還看不到，再往上一格就被阿明看到
  await goTo(page, 12, 4);
  await walk(page, 'up');
  await waitDialog(page, '阿明');
  s = await snap(page);
  expect(s.npcs!.find((n) => n.id === 'ming')!.x, '阿明走到主角面前').toBe(13);
  await clearDialog(page);
  await waitScene(page, 'battle');
  // 訓練師的島獸不能收服、不能逃
  await battleTurn(page);
  await tap(page, 'down'); await tap(page, 'right'); await tap(page, 'confirm');
  await waitDialog(page, '不能逃跑');
  const money0 = (await game(page)).money;
  await fightToEnd(page);
  await waitScene(page, 'overworld');
  await waitDialog(page, '下次一定贏你');
  await clearDialog(page);
  const g = await game(page);
  expect(g.flags.beat_ming).toBe(true);
  expect(g.money).toBe(money0 + 150);
  s = await snap(page);
  expect(s.npcs!.find((n) => n.id === 'ming'), '阿明讓開了').toMatchObject({ x: 16, y: 2 });

  // 過橋、走到廟埕
  await waitFree(page);
  await goTo(page, 26, 3);
  await walk(page, 'right');
  await expect.poll(async () => { const t = await snap(page); return [t.map, t.x, t.y]; }).toEqual(['temple_square', 0, 3]);
});

test('廟埕：廟公補血、石獅仔頭目戰、v0.1 結尾', async ({ page }) => {
  await newGame(page, 8);
  await pf(page, 'boost', 16);
  await warp(page, 'temple_square', 1, 3);
  // 廟公
  await goTo(page, 12, 7);
  await walk(page, 'up');
  await tap(page, 'confirm');
  await waitDialog(page, '廟公');
  await clearDialog(page);
  expect((await game(page)).lastHeal).toMatchObject({ map: 'temple_square' });
  // 石獅仔
  await waitFree(page);
  await goTo(page, 13, 8);
  await walk(page, 'down');
  await tap(page, 'confirm');
  await waitDialog(page, '石獅仔');
  await clearDialog(page);
  await waitScene(page, 'battle');
  await battleTurn(page);
  await tap(page, 'down'); await tap(page, 'right'); await tap(page, 'confirm');
  await waitDialog(page, '逃不掉');
  await fightToEnd(page);
  await waitScene(page, 'overworld');
  await waitDialog(page, '跳回右邊的石座');
  // 獎勵還沒拿完就重新整理：重開後照樣接著發獎、演結局，也不會多拿（Codex 審查 12/04 第 1 點）
  await page.goto('/?skiptitle=1');
  await waitScene(page, 'overworld');
  await waitDialog(page, '跳回右邊的石座');
  for (let i = 0; i < 30 && !((await snap(page)).dialog ?? '').includes('v0.1'); i++) { await tap(page, 'confirm'); await page.waitForTimeout(110); }
  await waitDialog(page, 'v0.1');
  await clearDialog(page);
  const g = await game(page);
  expect(g.flags.beat_lion && g.flags.demoEnd).toBe(true);
  expect(g.bag.good_umbrella).toBe(3);
  const s = await snap(page);
  expect(s.npcs!.find((n) => n.id === 'lion'), '石獅仔回到石座').toMatchObject({ x: 16, y: 5 });
  // 打完再找牠只會說話
  await waitFree(page);
  await goTo(page, 16, 6);
  await walk(page, 'up');
  await tap(page, 'confirm');
  await expect.poll(async () => (await snap(page)).dialog ?? '').not.toBe('');
  await clearDialog(page);
  expect(await pf(page, 'scene')).toBe('overworld');
});

test('從阿明背後挑戰：打完不會跟主角站在同一格，主角走開他才讓路', async ({ page }) => {
  await newGame(page, 9);
  await pf(page, 'boost', 14);
  await warp(page, 'bamboo_path', 14, 2);
  await walk(page, 'right');
  await walk(page, 'right');
  expect([(await snap(page)).x, (await snap(page)).y]).toEqual([16, 2]);
  await walk(page, 'down'); // 阿明站在下面：只會轉身
  await tap(page, 'confirm');
  await waitDialog(page, '阿明');
  await clearDialog(page);
  await waitScene(page, 'battle');
  await fightToEnd(page);
  await waitScene(page, 'overworld');
  await waitDialog(page, '下次一定贏你');
  await clearDialog(page);
  let s = await snap(page);
  expect([s.x, s.y]).toEqual([16, 2]);
  expect(s.npcs!.find((n) => n.id === 'ming'), '主角站在他要去的位置：先留在原地').toMatchObject({ x: 16, y: 3 });
  await waitFree(page);
  await walk(page, 'left');
  await expect.poll(async () => (await snap(page)).npcs!.find((n) => n.id === 'ming')).toMatchObject({ x: 16, y: 2 });
  s = await snap(page);
  expect([s.x, s.y]).toEqual([15, 2]);
});

test('螢幕閱讀器：標題選單與對話會唸出來', async ({ page }) => {
  await page.goto('/?new=1&seed=3');
  await waitScene(page, 'title');
  const status = page.locator('[role="status"].sr-only');
  await expect(status).toContainText('選單');
  await expect(status).toContainText('開始');
  await tap(page, 'confirm');
  await waitScene(page, 'overworld');
  await expect(status).toContainText('阿嬤');
});

test('打輸了：回到上次休息的地方，體力恢復', async ({ page }) => {
  await newGame(page, 21);
  await walk(page, 'right');
  await tap(page, 'confirm'); // 阿嬤：記下休息點
  await waitDialog(page, '鹹粥');
  await clearDialog(page);
  await waitFree(page);
  await goTo(page, 12, 8);
  let lost = false;
  for (let tries = 0; tries < 4 && !lost; tries++) {
    await pf(page, 'weaken');
    await pf(page, 'forceEncounter');
    await stepIntoGrass(page);
    await waitScene(page, 'battle');
    await fightToEnd(page);
    await waitScene(page, 'overworld');
    lost = ((await snap(page)).dialog ?? '').includes('眼前一片黑');
    if (!lost) { await clearDialog(page); await waitFree(page); }
  }
  expect(lost, '體力 1 一定會輸').toBe(true);
  await clearDialog(page);
  const g = await game(page);
  expect([g.map, g.x, g.y]).toEqual(['village_road', 23, 6]);
  expect(g.party.every((m) => m.hp > 1)).toBe(true);
});

test('暫停選單：隊伍、背包、存檔、關閉', async ({ page }) => {
  await newGame(page, 3);
  await tap(page, 'cancel');
  await expect.poll(async () => (await snap(page)).menu).toBe(0);
  await tap(page, 'confirm'); // 隊伍
  await expect.poll(async () => (await snap(page)).menu).toBe(0);
  await tap(page, 'confirm'); // 橘貓
  await tap(page, 'confirm'); // 看介紹
  await waitDialog(page, '橘貓');
  await clearDialog(page); // 看完介紹回到隊伍列表
  await tap(page, 'cancel'); // 回主選單
  await tap(page, 'down'); // 背包
  await tap(page, 'confirm');
  await expect.poll(async () => (await snap(page)).menu).toBe(0);
  await tap(page, 'cancel');
  await tap(page, 'down'); // 存檔
  await tap(page, 'confirm');
  await waitDialog(page, '存好了');
  await clearDialog(page);
  await tap(page, 'cancel'); // 關掉選單
  await waitFree(page);
});

test('減少動態：關掉彈跳與閃爍也能正常玩', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await newGame(page, 9);
  await goTo(page, 12, 8);
  await pf(page, 'forceEncounter');
  await walk(page, 'down');
  await waitScene(page, 'battle');
  await runAway(page);
  await waitScene(page, 'overworld');
});

for (const set of ['ehon-gemini', 'ehon-codex', 'pixel-gemini', 'pixel-codex']) {
  test(`畫風實測 ${set}：還畫得出來（?styletest=1）`, async ({ page }) => {
    await newGame(page, 5, `&styletest=1&set=${set}`);
    expect(await pf(page, 'set')).toBe(set);
    await goTo(page, 12, 8);
    await pf(page, 'forceEncounter');
    await walk(page, 'down');
    await waitScene(page, 'battle');
    await runAway(page);
    await waitScene(page, 'overworld');
  });
}

test('畫風實測的切換鈕：鍵盤可以操作、焦點看得到', async ({ page }) => {
  await newGame(page, 3, '&styletest=1&set=ehon-gemini');
  await page.keyboard.press('Tab');
  await expect(page.locator('.sets button:focus-visible')).toHaveCount(1);
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => pf(page, 'set')).toBe('ehon-codex');
});

test('正式版沒有畫風切換鈕', async ({ page }) => {
  await newGame(page, 3);
  await expect(page.locator('#sets')).toBeHidden();
  expect(await pf(page, 'set')).toBe('game');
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

  test('對話：點地圖（不是對話框）也能翻下一句', async ({ page }) => {
    await page.goto('/?new=1&skiptitle=1&seed=3');
    await waitScene(page, 'overworld');
    await page.locator('.start button').click().catch(() => {}); // 「開始玩」遮罩（有的話）
    await waitDialog(page, '颱風');
    const first = (await snap(page)).dialog;
    for (let i = 0; i < 3 && (await snap(page)).dialog === first; i++) {
      await page.touchscreen.tap(420, 90); // 畫面上方的地圖
      await page.waitForTimeout(250);
    }
    expect((await snap(page)).dialog, '換到下一句').not.toBe(first);
  });

  test('撐滿螢幕、控制鍵半透明、用螢幕上的按鍵從標題玩到走路', async ({ page }) => {
    await page.goto('/?new=1&seed=11');
    await expect(page.locator('#start')).toBeVisible();
    await page.locator('#startBtn').click();
    await expect(page.locator('#start')).toBeHidden();
    await waitScene(page, 'title');

    const cv = (await page.locator('#game canvas').boundingBox())!;
    expect(cv.x).toBe(0); expect(cv.y).toBe(0);
    expect(Math.round(cv.width)).toBe(844); expect(Math.round(cv.height)).toBe(390);
    await expect(page.locator('#bar')).toBeHidden();
    await expect(page.locator('#help')).toBeHidden();
    for (const sel of ['#dpad', '.ab .a', '.ab .b']) {
      const b = (await page.locator(sel).boundingBox())!;
      expect(b.x >= 0 && b.y >= 0 && b.x + b.width <= 844 && b.y + b.height <= 390, `${sel} 在畫面內`).toBe(true);
    }
    expect(alphaOf(await page.locator('.ab .a').evaluate((el) => getComputedStyle(el).backgroundColor))).toBeLessThan(0.5);

    // 標題按 A 開始，A 翻開場對話
    await holdPad(page, '.ab .a', 0.5, 0.5, 60);
    await waitScene(page, 'overworld');
    await waitDialog(page, '颱風');
    for (let i = 0; i < 14 && (await snap(page)).dialog; i++) { await holdPad(page, '.ab .a', 0.5, 0.5, 60); await page.waitForTimeout(120); }
    await waitFree(page);

    // 按住方向鍵下：走好幾格
    const before = await snap(page);
    await holdPad(page, '#dpad', 0.5, 0.88, 520);
    await expect.poll(async () => (await pf<{ moving: boolean }>(page, 'snapshot')).moving).toBe(false);
    const after = await snap(page);
    expect(after.y).toBeGreaterThanOrEqual(before.y + 2);

    // B 打開暫停選單、再按 B 關掉
    await holdPad(page, '.ab .b', 0.5, 0.5, 60);
    await expect.poll(async () => (await snap(page)).menu).toBe(0);
    await holdPad(page, '.ab .b', 0.5, 0.5, 60);
    await waitFree(page);

    // 右上角選單：只有全螢幕鈕（正式版沒有畫風切換）
    await page.locator('#menuBtn').click();
    await expect(page.locator('#bar')).toBeVisible();
    await expect(page.locator('#sets')).toBeHidden();
    await page.locator('#closeMenu').click();
    await expect(page.locator('#bar')).toBeHidden();
  });

  test('戰鬥：寬畫面的戰鬥能打、能逃', async ({ page }) => {
    await newGame(page, 12, '&nostart=1');
    await goTo(page, 12, 8);
    await pf(page, 'forceEncounter');
    await walk(page, 'down');
    await waitScene(page, 'battle');
    await runAway(page);
    await waitScene(page, 'overworld');
  });
});

test.describe('小手機橫放（667×375）', () => {
  test.use({ viewport: { width: 667, height: 375 }, isMobile: true, hasTouch: true });
  test('對話框避開兩邊的按鈕', async ({ page }) => {
    await page.goto('/?new=1&seed=13&nostart=1&skiptitle=1');
    await waitScene(page, 'overworld');
    await waitDialog(page, '颱風');
    const box = await page.evaluate(() => (window as any).__pf.dialogRect());
    const cv = (await page.locator('#game canvas').boundingBox())!;
    const k = cv.width / box.canvasW;
    const d = (await page.locator('#dpad').boundingBox())!;
    const b = (await page.locator('.ab .b').boundingBox())!;
    expect(box.x * k, '對話框左邊在方向鍵右邊').toBeGreaterThan(d.x + d.width);
    expect((box.x + box.w) * k, '對話框右邊在 B 鍵左邊').toBeLessThan(b.x);
  });

  test('最長的幾句對話放大字以後還排得進對話框', async ({ page }) => {
    await page.goto('/?new=1&seed=13&nostart=1&skiptitle=1');
    await waitScene(page, 'overworld');
    await waitDialog(page, '颱風');
    await clearDialog(page);
    const longest = [
      '廟公：「聽說海邊和山上也有守護小獸被吹走……颱風來之前，還有很多地方要跑喔。」',
      '這個瀏覽器不讓網頁存資料（可能是無痕模式，或儲存空間滿了）。可以繼續玩，但關掉網頁進度就不見了。',
    ];
    for (const line of longest) {
      await pf(page, 'say', [line]);
      await waitDialog(page, line.slice(0, 4));
      await tap(page, 'confirm'); // 先顯示完整句子
      await page.waitForTimeout(200);
      const r = await page.evaluate(() => (window as any).__pf.dialogRect());
      expect(r.text.y + r.text.h, `「${line.slice(0, 8)}…」沒有超出對話框下緣`).toBeLessThanOrEqual(r.y + r.h - 8);
      expect(r.text.x + r.text.w, `「${line.slice(0, 8)}…」沒有超出對話框右緣`).toBeLessThanOrEqual(r.x + r.w);
      await clearDialog(page);
    }
  });
});

test.describe('手機拿直的（390×844）', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test('提示轉成橫的', async ({ page }) => {
    await page.goto('/?new=1&seed=14&nostart=1');
    await waitScene(page, 'title');
    await expect(page.locator('#rotate')).toBeVisible();
    await expect(page.locator('#rotate')).toContainText('轉成橫的');
  });
});

// 12/04：Retina 螢幕上畫布 2 倍大，把網頁上的遊戲框撐高，排成直的（Steve 用電腦打開「只有手機版面」）
for (const [w, h, dpr] of [[1440, 900, 2], [1280, 720, 2], [1920, 1080, 1]] as const) {
  test.describe(`電腦螢幕（${w}×${h}、${dpr} 倍）`, () => {
    test.use({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
    test('遊戲畫面是橫的 3:2，整個在視窗裡', async ({ page }) => {
      await page.goto('/?new=1&seed=1');
      await waitScene(page, 'title');
      await page.waitForTimeout(500);
      const r = (await page.locator('#game canvas').boundingBox())!;
      expect(r.width / r.height, '寬高比 3:2').toBeCloseTo(1.5, 1);
      expect(r.y + r.height, '下緣在視窗裡').toBeLessThanOrEqual(h);
      expect(r.x + r.width, '右緣在視窗裡').toBeLessThanOrEqual(w);
      const px = await page.evaluate(() => { const c = document.querySelector('#game canvas') as HTMLCanvasElement; return [c.width, c.height]; });
      expect(px[0] / px[1], '畫布像素也是 3:2').toBeCloseTo(1.5, 1);
    });
  });
}

// 研究第五節：四種畫法用網址 ?look= 切換，讓 Steve 在手機上比
test.describe('畫法切換（手機橫放）', () => {
  test.use({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
  for (const look of ['a', 'b', 'c', 'd']) {
    test(`?look=${look} 進得了地圖、換對圖`, async ({ page }) => {
      await page.goto(`/?new=1&seed=5&skiptitle=1&nostart=1&look=${look}`);
      await waitScene(page, 'overworld');
      await waitDialog(page, '颱風');
      await clearDialog(page);
      const s = await pf<{ heroTex: string; mapTex: string }>(page, 'snapshot');
      expect(s.heroTex.includes('@ol'), '描邊版的主角').toBe(look === 'c' || look === 'd');
      expect(s.mapTex.endsWith('@dim'), '調淡的地圖').toBe(look === 'd');
      const w = await page.evaluate(() => (document.querySelector('#game canvas') as HTMLCanvasElement).width);
      // a 是 v0.1 的 1 倍畫布（844×390 的畫面約 1385 寬）；其他照像素密度放大 2 倍
      if (look === 'a') expect(w).toBeLessThan(1500); else expect(w).toBeGreaterThan(2500);
      await walk(page, 'left', 2);
    });
  }
});
