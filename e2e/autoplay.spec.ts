// 自動試玩（v0.1）：標題 → 開場 → 阿嬤補血 → 柑仔店 → 草叢收服 → 存檔；換地圖、訓練師阿明、廟埕頭目石獅仔、結尾；
// 打輸回休息點；暫停選單；減少動態；畫風實測的四套還畫得出來；手機橫放、小手機、拿直的。
import { expect, test, type Page } from '@playwright/test';

type Snap = {
  map?: string; x: number; y: number; dialog: string | null; busy?: boolean; menu?: number | null; money?: number; resumeNote?: string | null;
  npcs?: { id: string; x: number; y: number }[];
  phase?: string; result?: string | null; enemy?: { hp: number; max?: number; species: string }; player?: { hp: number; max?: number; species: string }; sfx?: string[]; daze?: boolean; enemyShown?: boolean; rustles?: number; habit?: string | null; habitShown?: string | null; floats?: string[]; obstacles?: Record<string, boolean>; act?: string | null;
  /** 最近冒過的頭上符號，例 'cat:heart'（v0.2 阿橘的反應） */
  emotes?: string[];
  /** 地上還沒撿的作業（'page1@18,9'）、現在攤開的作業 */
  pickups?: string[];
  page?: string | null;
  cutscene?: string | null;
  /** 演過的過場（最近 20 個） */
  cutscenes?: string[];
  menuItems?: { label: string; sub: string; disabled: boolean }[] | null;
  /** 戰鬥左邊提示框的字（看不到就是 null） */
  prompt?: string | null;
  /** 說明框往上長了多少、字超出框多少（0 以下＝在框裡）（v1.1.27） */
  promptGrow?: number; promptOver?: number | null;
  /** 腳下的影子、升降的小牌子（v1.1.34） */
  shadowShown?: { player: boolean; enemy: boolean }; stagesShown?: { player: string | null; enemy: string | null };
};
type Game = { map: string; x: number; y: number; money: number; pending?: string; flags: Record<string, boolean>; bag: Record<string, number>; charms?: string[]; caught?: string[]; party: { species: string; hp: number; level: number }[]; lastHeal?: { map: string; x: number; y: number } };

const pf = <T = unknown>(page: Page, fn: string, ...args: unknown[]) =>
  page.evaluate(([f, a]) => { const h = (window as any).__pf; return h ? h[f as string](...(a as unknown[])) : null; }, [fn, args] as const) as Promise<T>;
/**
 * 遊戲畫面的狀態。換場景時大圖用到才載（src/ui/lazy.ts，12/05 iPhone 記憶體），載入的那一下沒有場景在跑、拿到 null：
 * 等它載完（最多 15 秒：完整試玩負載高時，廟埕那張地圖載超過 5 秒過）。有場景在跑但沒有 snapshot（標題、片尾）就直接回 null。
 */
const snap = async (page: Page): Promise<Snap> => {
  for (let i = 0; i < 150; i++) {
    const s = await pf<Snap>(page, 'snapshot');
    if (s !== null || (await pf(page, 'scene'))) return s;
    await page.waitForTimeout(100);
  }
  return null as unknown as Snap;
};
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

/** 開場：先演怪風吹走作業（約 5 秒，沒有字），第一句是「我的暑假作業！」 */
/** 開場的怪風過場：平常 10–15 秒；電腦很忙時 Phaser 會限制每格前進的時間，過場跟著變長（12/05 負載 25 時超過 25 秒） */
async function waitIntro(page: Page) {
  await waitDialog(page, '暑假作業', 45000);
}

/**
 * 一直按確認直到對話框關掉（還在同一個場景時）。
 * 劇情中間會有沒有對話的空檔（例：阿橘頭上冒符號），地圖還在忙、也沒開選單時就等一下，像真的玩家一樣。
 */
async function clearDialog(page: Page, max = 40) {
  const end = Date.now() + 20000;
  for (let i = 0; i < max && Date.now() < end;) {
    const s = await snap(page);
    if (!s?.dialog) {
      const busyScript = s && (s as { busy?: boolean }).busy && s.menu === null && (await pf(page, 'scene')) === 'overworld';
      if (!busyScript) return;
      await page.waitForTimeout(120);
      continue;
    }
    await tap(page, 'confirm');
    await page.waitForTimeout(110);
    i++;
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
    // home：收服時隊伍滿了問誰去島獸之家（v1.7）；按取消＝新來的去，跟以前一樣
    return s?.phase === 'command' || s?.phase === 'learn' || s?.phase === 'home' || s?.phase === 'done' ? s.phase : 'busy';
  }, { timeout: 30000 }).not.toBe('busy');
  return (await pf(page, 'scene')) === 'battle' ? (await snap(page)).phase! : 'left';
}

/** 一直用第一招打到戰鬥結束，回到地圖 */
async function fightToEnd(page: Page, maxTurns = 30) {
  for (let t = 0; t < maxTurns; t++) {
    const ph = await battleTurn(page);
    if (ph === 'left') return;
    if (ph === 'learn' || ph === 'home') { await tap(page, 'cancel'); continue; }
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
  await expect.poll(async () => { const t = await snap(page); return [t?.map, t?.x, t?.y]; }, { timeout: 20000 }).toEqual([map, x, y]);
  await waitFree(page);
  // 剛換地圖的 250 毫秒不收按鍵（Overworld 的 inputGraceUntil），接著按的鍵會被吃掉
  await page.waitForTimeout(300);
}

/** 開新遊戲直接進地圖、翻完開場 */
async function newGame(page: Page, seed: number, extra = '') {
  await page.goto(`/?new=1&skiptitle=1&seed=${seed}${extra}`);
  await waitScene(page, 'overworld');
  await waitIntro(page);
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
  // 整條村子流程很長；v0.2 的收服演出（傘飄過去、打開、探頭）又多了幾秒，收服失敗還要重來，給兩分鐘
  test.setTimeout(120_000);
  await page.goto('/?seed=20261204');
  await page.evaluate(() => localStorage.clear());
  await page.goto('/?seed=20261204');
  await waitScene(page, 'title');
  await tap(page, 'confirm'); // 開始
  await waitScene(page, 'overworld');
  await waitIntro(page);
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
  expect((await snap(page)).emotes, '阿嬤補完體力，阿橘冒愛心').toContain('cat:heart');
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
  expect((await snap(page)).emotes, '第一次走到高草叢旁邊，阿橘冒問號').toContain('cat:question');
  let caught = false;
  for (let tries = 0; tries < 3 && !caught; tries++) {
    await pf(page, 'forceEncounter');
    await stepIntoGrass(page);
    await waitScene(page, 'battle');
    // v0.2 安撫：開場寫野生島獸害怕的樣子，不是「跳出來了」
    await expect.poll(async () => (await snap(page)).dialog ?? '').toMatch(/^野生的.+(發抖|滴水|團團轉|滾來滾去)！$/);
    for (let turn = 0; turn < 14; turn++) {
      const ph = await battleTurn(page);
      if (ph === 'left') break;
      if (ph === 'done') { await tap(page, 'confirm'); continue; }
      if (ph === 'learn' || ph === 'home') { await tap(page, 'cancel'); continue; }
      // 第一次收服：對手體力掉到一半以下，名字框下面提示撐傘（v1.1.13 盲測 Codex 圖 4）
      const sb = await snap(page);
      if (sb.enemy?.max && sb.enemy.hp > 0 && sb.enemy.hp * 2 <= sb.enemy.max) expect(sb.habit, '對手累了：提示從道具撐傘').toContain('牠累了');
      if (turn < 1) {
        await tap(page, 'confirm'); await page.waitForTimeout(80); await tap(page, 'confirm');
      } else {
        // 道具 → 小紙傘（選單順序跟背包一樣，照名字找第幾項）
        const bag = (await game(page)).bag;
        const idx = Object.keys(bag).filter((k) => bag[k] > 0).indexOf('paper_umbrella');
        await tap(page, 'right'); await tap(page, 'confirm'); await page.waitForTimeout(80);
        // 游標不一定在第一項（提示過撐傘會放在傘上），先回到左上角
        for (let k = 0; k < 4; k++) { await tap(page, 'up'); await tap(page, 'left'); }
        // 道具選單是兩欄：往下一列是 +2、往右是 +1
        for (let k = 0; k < Math.floor(idx / 2); k++) await tap(page, 'down');
        if (idx % 2) await tap(page, 'right');
        await tap(page, 'confirm');
      }
    }
    await waitScene(page, 'overworld');
    // v0.6：第一次收服先演牠靠著阿橘（約 3 秒），演完才說「加入隊伍」
    let said = '';
    for (const end = Date.now() + 9000; Date.now() < end;) {
      const o = await snap(page);
      said = o.dialog ?? '';
      if (said || !o.busy) break;
      await page.waitForTimeout(100);
    }
    caught = said.includes('加入隊伍');
    if (caught) expect((await snap(page)).cutscenes, '第一次收服：先演牠靠著阿橘').toContain('rescued');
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
  // 「繼續」進來：左上角顯示「接下來」（v1.1.13 盲測 Codex：放下手機回來想不起要去哪），打開選單就收掉
  expect(after.resumeNote, '繼續進來顯示接下來').toBeTruthy();
  // 剛進地圖有一小段不收按鍵（防誤觸），機器忙的時候會拉長：選單沒開就再按一次（12/06 完整試玩：按鍵被吃掉，提示等到 5 秒自己收）
  await expect.poll(async () => {
    const s = await snap(page);
    if (s.resumeNote && s.menu === null) await tap(page, 'cancel');
    return s.resumeNote;
  }, { timeout: 10000, intervals: [400] }).toBeNull();
  expect((await snap(page)).menu, '是打開選單收掉的').not.toBeNull();
  // 再繼續一次、提示還在的時候換地圖：新地圖不帶舊的「接下來」（Codex review v1.1.14）
  await page.goto('/?seed=1');
  await waitScene(page, 'title');
  await expect.poll(async () => (await snap(page)).menu).toBe(0);
  await tap(page, 'confirm');
  await waitScene(page, 'overworld');
  expect((await snap(page)).resumeNote).toBeTruthy();
  // 用 warp()：等到新場景真的開好（主角站到新座標）才讀。存檔的 map 在傳送那一刻就改了，
  // 機器忙時新地圖的圖還在載、create() 還沒跑，讀到的是舊場景的提示（12/06 單項重跑第二次就是這樣）
  await warp(page, 'bamboo_path', 2, 5);
  expect((await snap(page)).resumeNote, '換地圖後不留舊提示').toBeNull();
});

test('竹林小路：走出村子、阿明看到你就來挑戰、打贏才讓路', async ({ page }) => {
  test.setTimeout(120_000); // 走出村子、看粉筆字、被阿明看到、打一場、走過橋：單獨跑也要 58 秒
  await newGame(page, 7);
  await pf(page, 'boost', 14);
  // 從村子東邊的路走出去
  await goTo(page, 26, 7);
  await walk(page, 'right');
  await expect.poll(async () => { const t = await snap(page); return [t?.map, t?.x, t?.y]; }, { timeout: 20000 }).toEqual(['bamboo_path', 0, 6]);
  await waitFree(page);
  let s = await snap(page);

  // 竹林入口地上的粉筆字（故事 A：阿明到哪裡都比你早一步）
  await walk(page, 'right', 2);
  await tap(page, 'confirm');
  await waitDialog(page, '阿明到此一遊');
  await clearDialog(page);
  await waitFree(page);

  // 往橋走：走到 (12,4) 還看不到，再往上一格就被阿明看到
  await goTo(page, 12, 4);
  await walk(page, 'up');
  await waitDialog(page, '阿明');
  s = await snap(page);
  expect(s.npcs!.find((n) => n.id === 'ming')!.x, '阿明走到主角面前').toBe(13);
  expect(s.emotes, '被看到：阿明「！」，阿橘也嚇一跳').toEqual(expect.arrayContaining(['ming:surprise', 'cat:surprise']));
  await clearDialog(page);
  await waitScene(page, 'battle');
  // 訓練師的島獸不能收服、不能逃
  await battleTurn(page);
  expect((await snap(page)).menuItems?.[1]?.sub ?? '', '訓練師的島獸：「道具」下面不寫撐傘機會').toBe('');
  await tap(page, 'down'); await tap(page, 'right'); await tap(page, 'confirm');
  await waitDialog(page, '不能逃跑');
  const money0 = (await game(page)).money;
  await fightToEnd(page);
  await waitScene(page, 'overworld');
  await waitDialog(page, '上了電視');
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
  await expect.poll(async () => { const t = await snap(page); return [t?.map, t?.x, t?.y]; }, { timeout: 20000 }).toEqual(['temple_square', 0, 3]);
});

test('廟埕：廟公補血、石獅仔頭目戰、第三張作業、天黑回阿嬤家（中場）、天亮', async ({ page }) => {
  test.setTimeout(150000); // v0.3 多了三張作業並排、v0.5 多了中場
  await newGame(page, 8);
  await pf(page, 'boost', 16);
  // 前兩張作業當作已經撿了（結尾前要三張並排）
  await pf(page, 'flag', 'page1'); await pf(page, 'flag', 'page2');
  await warp(page, 'temple_square', 1, 3);
  // v1.1.29：走上橋第一步，風吹仔從大榕樹那邊飛過（只演一次）
  await walk(page, 'right');
  await waitDialog(page, '斷掉的線', 15000);
  expect((await snap(page)).cutscenes, '風吹仔飛過的過場有演').toContain('kite');
  await clearDialog(page); await waitFree(page);
  expect((await game(page)).flags.kite_flyby).toBe(true);
  await walk(page, 'left'); await walk(page, 'right');
  await page.waitForTimeout(300);
  expect((await snap(page)).dialog ?? '', '再走過去不再演').toBe('');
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
  // v0.3 盲測：頭上要有轉圈的漩渦（「被怪風吹得暈頭轉向」）；「慢慢冷靜下來了」的時候牠要還在場上，不能像一般島獸那樣倒下消失
  expect((await snap(page)).daze, '石獅仔頭上有漩渦').toBe(true);
  let calmShown: boolean | undefined;
  for (let turn = 0; turn < 60 && (await pf(page, 'scene')) === 'battle'; turn++) {
    const s = await snap(page);
    if ((s.dialog ?? '').includes('冷靜下來') && calmShown === undefined) calmShown = s.enemyShown;
    if (s.phase === 'command') { await tap(page, 'confirm'); await page.waitForTimeout(80); await tap(page, 'confirm'); }
    else if (s.dialog || s.phase === 'done') await tap(page, 'confirm');
    await page.waitForTimeout(120);
  }
  expect(calmShown, '「冷靜下來了」時石獅仔還在場上').toBe(true);
  await waitScene(page, 'overworld');
  await waitDialog(page, '跳回右邊的石座');
  // 獎勵還沒拿完就重新整理：重開後照樣接著發獎、演結局，也不會多拿（Codex 審查 12/04 第 1 點）
  await page.goto('/?skiptitle=1');
  await waitScene(page, 'overworld');
  await waitDialog(page, '跳回右邊的石座');
  // 第三張作業之後：三張作業並排（v0.3），漩渦一張一張浮出來，再講一句
  // v0.5：接著天黑回阿嬤家（中場）：天黑、電視、窗邊的小風、阿橘追過去，然後天亮
  let sawRow = false;
  let nightAudio: { bgm: unknown; amb: unknown } | null = null;
  // 換地圖時下一張地圖用到才載（src/ui/lazy.ts），載入的那一下 snap 是 null
  for (let i = 0; i < 200 && !((await snap(page))?.dialog ?? '').includes('天亮了'); i++) {
    const sn = await snap(page);
    const c = sn?.cutscene;
    if (c === 'pages') sawRow = true;
    // 電視出來的動畫很短，負載高時兩次取樣之間就播完了（12/09 完整試玩漏抓一次）：電視那句對白也算
    if ((c === 'tv' || (sn?.dialog ?? '').includes('電視')) && !nightAudio) nightAudio = { bgm: await pf(page, 'bgm'), amb: await pf(page, 'ambience') };
    await tap(page, 'confirm'); await page.waitForTimeout(110);
  }
  await waitDialog(page, '天亮了');
  expect(sawRow, '天黑前三張作業並排').toBe(true);
  expect((await snap(page)).cutscenes!.filter((b) => ['night', 'tv', 'swirl', 'chase'].includes(b)), '中場四段都有演、照順序').toEqual(['night', 'tv', 'swirl', 'chase']);
  // v1.1.26：中場配樂收掉、只剩起風的聲音（v1.1.25 盲測：吃鹹粥、看颱風新聞還在放白天的村子配樂）
  expect(nightAudio, '看電視那段：配樂停了、只有風聲').toEqual({ bgm: '', amb: 'breeze' });
  await clearDialog(page);
  expect(await pf(page, 'bgm'), '天亮回村子：配樂回來').toBe('bgm_village');
  expect(await pf(page, 'ambience'), '天亮的村子：配樂之外還有風聲（v1.1.29 盲測 Gemini：寫風比昨天大，卻聽不到風）').toBe('breeze');
  const g = await game(page);
  expect(g.flags.beat_lion && g.flags.day2).toBe(true);
  expect(g.map, '天亮在村子').toBe('village_road');
  expect(g.flags.page3, '石獅仔吐出第三張作業').toBe(true);
  expect(g.bag.good_umbrella).toBe(3);
  await waitFree(page);
  await warp(page, 'temple_square', 16, 8);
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
  test.setTimeout(120_000); // 要打完一整場：平常 51 秒，電腦忙的時候會超過預設的 60 秒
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
  await waitDialog(page, '上了電視');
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
  // 開場過場沒有字，先唸發生什麼事；接著才是第一句話
  await expect(status).toContainText('怪風');
  await expect(status).toContainText('「我的暑假作業', { timeout: 25000 });
});

// v1.1.33 盲測 Gemini：錄影那晚 Pages 很慢，換地圖要等 12–25 秒，只有一行小字「載入中……」，會以為當機。
// 現在有進度條，超過 6 秒改說網路慢（src/ui/lazy.ts）。這裡把竹林的地圖圖故意拖 7.5 秒
test('網路慢：換地圖載超過 6 秒，改說「網路比較慢，還在下載」，載完照常進地圖', async ({ page }) => {
  await newGame(page, 3);
  await page.route('**/map_bamboo*.webp', async (route) => { await new Promise((r) => setTimeout(r, 7500)); await route.continue(); });
  const status = page.locator('[role="status"].sr-only');
  const t0 = Date.now();
  await pf(page, 'warp', 'bamboo_path', 2, 5);
  await expect(status).toContainText('載入中', { timeout: 3000 });
  await expect(status).toContainText('網路比較慢', { timeout: 8000 });
  expect(Date.now() - t0, '6 秒以後才改說網路慢').toBeGreaterThan(5500);
  await expect.poll(async () => { const t = await snap(page); return [t?.map, t?.x, t?.y]; }, { timeout: 20000 }).toEqual(['bamboo_path', 2, 5]);
  await page.unroute('**/map_bamboo*.webp');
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

// v0.5 地圖上幫忙（docs/design/v05_設計.md 第 4 節）：坍方擋路、借工寮的土豆仔清掉；山泉乾了，提水讓它流出來，茶米仔才會出現。
// 沒有收服對的島獸也過得去（就地的辦法），不用回頭碰運氣。
test('山上：坍方借土豆仔推開、山泉提水，茶米仔出來了', async ({ page }) => {
  test.setTimeout(150_000); // 兩段動畫＋最多十幾場遇敵
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await newGame(page, 11);
  await pf(page, 'boost', 14); // 山上的野生島獸 10–13 級（第一版沒加：逃跑失敗被打倒，回到村子）
  await warp(page, 'mountain_tea', 11, 23);
  await tap(page, 'up');
  expect((await snap(page)).y).toBe(23);
  await expect.poll(async () => (await snap(page)).act).toBe('看坍方');
  await tap(page, 'confirm');
  await expect.poll(async () => (await snap(page)).dialog ?? '').toContain('石頭滑下來');
  await clearDialog(page); await waitFree(page);
  expect((await snap(page)).obstacles).toEqual({ rockfall_cleared: false, spring_on: false });
  // 工寮的土豆仔
  await warp(page, 'mountain_tea', 7, 27);
  await tap(page, 'left');
  await expect.poll(async () => (await snap(page)).act).toBe('找土豆仔');
  await tap(page, 'confirm');
  await clearDialog(page); await waitFree(page);
  // 回去推開
  await warp(page, 'mountain_tea', 11, 23);
  await tap(page, 'up');
  await tap(page, 'confirm');
  await expect.poll(async () => { const s = await snap(page); if (s.dialog) await tap(page, 'confirm'); return s.cutscene; }, { timeout: 15000 }).toBe('help:rockfall');
  await clearDialog(page); await waitFree(page, 20000);
  expect((await snap(page)).obstacles!.rockfall_cleared).toBe(true);
  await tap(page, 'up');
  await expect.poll(async () => (await snap(page)).y).toBe(22);
  // 山泉：還沒流以前，草叢只遇得到別的島獸
  await warp(page, 'mountain_tea', 3, 8);
  await tap(page, 'up');
  await expect.poll(async () => (await snap(page)).act).toBe('看泉眼');
  await tap(page, 'confirm');
  await clearDialog(page); await waitFree(page, 20000);
  expect((await snap(page)).obstacles!.spring_on).toBe(true);
  await expect.poll(async () => (await snap(page)).act).toBe('看看');
  // 泉水流出來以後，左邊的草叢遇得到茶米仔（多試幾次）
  let sawTea = false;
  for (let i = 0; i < 12 && !sawTea; i++) {
    await warp(page, 'mountain_tea', 3, 9);
    await pf(page, 'forceEncounter');
    await tap(page, 'down');
    await waitScene(page, 'battle');
    sawTea = (await battleTurn(page)) === 'command' && (await snap(page)).enemy?.species === 'tea_bud';
    await runAway(page);
    await waitScene(page, 'overworld');
    await waitFree(page);
  }
  expect(sawTea).toBe(true);
  expect(errors).toEqual([]);
});

// 坐阿伯的小貨車：颱風前一晚以後（day2）阿伯載你上山；山腳的車載你回村子
test('阿伯的小貨車：上山、下山', async ({ page }) => {
  await newGame(page, 11);
  await pf(page, 'flag', 'day2', true);
  await warp(page, 'village_road', 13, 6);
  await tap(page, 'up');
  await tap(page, 'confirm');
  await expect.poll(async () => { const s = await snap(page); if (s?.dialog) await tap(page, 'confirm'); return s?.map; }, { timeout: 15000 }).toBe('mountain_tea');
  await waitFree(page);
  // 下車站在車子右上（v1.1.30 盲測 Codex：以前站在車子正上方一格，看起來像站在車頂上）
  expect([(await snap(page)).x, (await snap(page)).y]).toEqual([13, 28]);
  await goTo(page, 12, 28);
  await tap(page, 'down');
  await expect.poll(async () => (await snap(page)).act).toBe('坐車下山');
  await tap(page, 'confirm');
  await expect.poll(async () => { const s = await snap(page); if (s?.dialog) await tap(page, 'confirm'); return s?.map; }, { timeout: 15000 }).toBe('village_road');
});

// v0.5「轉」：山頂前面的窄路，阿明第二場；打完阿明用好紙傘罩住小風、又自己放走，之後站到旁邊的小平台讓路
test('山頂：阿明第二場、傘罩住小風又放走、讓路', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await newGame(page, 11);
  await pf(page, 'boost', 18);
  for (const f of ['beat_ming', 'beat_lion', 'day2', 'rockfall_cleared']) await pf(page, 'flag', f, true);
  await warp(page, 'mountain_tea', 11, 9);
  // 往上走一步就被看到
  await tap(page, 'up');
  await expect.poll(async () => { const s = await snap(page); if (s?.dialog) await tap(page, 'confirm'); return pf(page, 'scene'); }, { timeout: 20000 }).toBe('battle');
  await fightToEnd(page);
  await waitScene(page, 'overworld');
  // 山頂的小風在畫面上方：講它的那幾句，對話框放下方，不要蓋住小風（v1.1.7 盲測 Codex 圖 22：只露出一雙鞋）
  const boxY: Record<string, number> = {};
  await expect.poll(async () => {
    const s = await snap(page);
    for (const k of ['是它', '哇一聲哭了', '看了很久']) if (s?.dialog?.includes(k) && boxY[k] === undefined) boxY[k] = ((await pf(page, 'dialogRect')) as { y: number }).y;
    if (s?.dialog) await tap(page, 'confirm');
    return (await game(page)).flags.ming2_told ?? false;
  }, { timeout: 40000, intervals: [120] }).toBe(true);
  expect(Object.keys(boxY).sort(), '三句都有看到').toEqual(['哇一聲哭了', '是它', '看了很久'].sort());
  for (const [k, y] of Object.entries(boxY)) expect(y, `「${k}」的對話框在下方`).toBeGreaterThan(300);
  // v1.1.13 盲測 Codex：小風先自己飄向阿明（wind_drift），他「不客氣」出手才說得通
  expect((await snap(page)).cutscenes!.filter((b) => b.startsWith('summit') || b.startsWith('ming') || b === 'wind_drift'), '山頂五段都有演、照順序').toEqual(['summit_look', 'wind_drift', 'ming_catch', 'ming_release', 'summit_back']);
  await clearDialog(page); await waitFree(page);
  expect((await game(page)).flags.beat_ming2).toBe(true);
  expect((await snap(page)).npcs!.find((n) => n.id === 'ming'), '阿明站到旁邊的小平台').toMatchObject({ x: 12, y: 5 });
  // 窄路通了，走得到山頂
  await goTo(page, 11, 3);
  expect([(await snap(page)).x, (await snap(page)).y]).toEqual([11, 3]);
  // 再找阿明只說一句
  await goTo(page, 11, 5);
  await walk(page, 'right');
  await tap(page, 'confirm');
  await waitDialog(page, '海邊');
  expect(errors).toEqual([]);
});

// v0.5 海邊：拿到第四張以後阿伯會問要去哪；竹竿用繩子拉（沒有風吹仔）；燈塔門口看到纏在警鐘上的小風（v1.0：它往上飛、門開了，走進燈塔）
test('海邊：阿伯問要去哪、警鐘自己響、拉繩子扶竹竿、燈塔的門被小風吹開', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await newGame(page, 11);
  for (const f of ['beat_ming', 'beat_lion', 'day2', 'page1', 'page2', 'page3', 'page4']) await pf(page, 'flag', f, true);
  await warp(page, 'village_road', 13, 6);
  await tap(page, 'up');
  await tap(page, 'confirm');
  // 對話翻完會跳出選單：第一個是海邊漁港
  let labels: string[] = [];
  await expect.poll(async () => {
    const s = await snap(page);
    if (s?.menuItems) { labels = s.menuItems.map((m) => m.label); return 'menu'; }
    if (s?.dialog) await tap(page, 'confirm');
    return 'wait';
  }, { timeout: 15000 }).toBe('menu');
  expect(labels).toEqual(['海邊漁港', '山上茶園']);
  await tap(page, 'confirm');
  await expect.poll(async () => { const s = await snap(page); if (s?.dialog) await tap(page, 'confirm'); return s?.map; }, { timeout: 15000 }).toBe('sea_harbor');
  await waitFree(page);
  // 警鐘自己響（每 7 秒）
  await expect.poll(async () => (await snap(page)).sfx ?? [], { timeout: 12000 }).toContain('alarm');
  // 竹竿擋住堤防
  await warp(page, 'sea_harbor', 24, 13);
  await tap(page, 'up');
  expect((await snap(page)).y, '竹竿擋路').toBe(13);
  await expect.poll(async () => (await snap(page)).act).toBe('看竹竿');
  await tap(page, 'confirm');
  await expect.poll(async () => { const s = await snap(page); if (s.dialog) await tap(page, 'confirm'); return s.cutscene; }, { timeout: 15000 }).toBe('help:pole');
  await clearDialog(page); await waitFree(page, 20000);
  expect((await snap(page)).obstacles).toEqual({ poles_up: true });
  // 一路走到燈塔門口
  await goTo(page, 26, 4);
  await walk(page, 'up');
  await expect.poll(async () => (await snap(page)).act).toBe('看燈塔的門');
  await tap(page, 'confirm');
  // v1.0：小風鬆開繩子往上飛，門被吹開一條縫，走進燈塔裡
  const seen: string[] = [];
  await expect.poll(async () => {
    const s = await snap(page);
    seen.push(...(s?.cutscenes ?? []));
    if (s?.map === 'lighthouse' && !s.busy && !s.dialog) return 'in';
    if (s?.dialog) await tap(page, 'confirm');
    return 'wait';
  }, { timeout: 40000, intervals: [120] }).toBe('in');
  expect(seen).toContain('bell_wind');
  expect(seen).toContain('bell_wind_go');
  const g = await game(page);
  expect(g.flags.sea_door).toBe(true);
  expect(errors).toEqual([]);
});

// v1.0 燈塔裡（docs/design/v10_設計.md 第 3、4 節）：小風帶路、三樓阿明追上來、陣風把站在走道上的人往回推、陽台的門後面是最後一場
test('燈塔裡：小風帶路、阿明追上來、陣風往回推、陽台上的風颱仔用傘擋風再讓牠躲、按 A 放線送它回去、颱風夜、隔天早上最後一張作業（v1.0）', async ({ page }) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await newGame(page, 11);
  for (const f of ['beat_ming', 'beat_lion', 'day2', 'sea_door']) await pf(page, 'flag', f, true);
  await pf(page, 'addMon', 'wanglai', 15);
  await pf(page, 'boost', 16);
  await warp(page, 'lighthouse', 10, 29);
  type Tower = { guide: number | null; guideGone: boolean | null; gusts: number; pushes: number; warning: boolean };
  const tower = async () => ((await snap(page)) as unknown as { tower: Tower | null }).tower!;
  expect((await tower()).guide, '小風在一樓樓梯口').toBe(0);
  expect(await pf(page, 'ambience'), '燈塔裡：隔著牆的風雨聲').toBe('indoor');
  // 一樓 → 二樓：小風往上飛一段
  await goTo(page, 13, 22);
  await expect.poll(async () => (await tower()).guide).toBe(1);
  await goTo(page, 6, 12);
  await expect.poll(async () => (await tower()).guide).toBe(2);
  // 三樓：踩上來就看到紙片飛、阿明追上來
  await goTo(page, 5, 8);
  await tap(page, 'up');
  await expect.poll(async () => { const s = await snap(page); if (s?.dialog) await tap(page, 'confirm'); return (await game(page)).flags.tower_ming ?? false; }, { timeout: 20000 }).toBe(true);
  await clearDialog(page); await waitFree(page);
  expect((await snap(page)).npcs?.map((n) => n.id), '阿明站在樓梯口').toContain('ming');
  expect((await snap(page)).cutscenes).toContain('tower_gust');
  // 站在走道上：預告以後被推回去，不扣血
  const hp0 = (await game(page)).party.map((m: { hp: number }) => m.hp);
  // 走道前面那格（還吹不到）再往上走進走道：走的途中就可能被吹，不檢查走到哪
  await goTo(page, 10, 7);
  await walk(page, 'up', 3);
  await expect.poll(async () => (await tower()).pushes, { timeout: 12000 }).toBeGreaterThan(0);
  // 風到的時候剛好還在走最後一步：遊戲等這步走完才推，所以等位置變了再看
  await expect.poll(async () => (await snap(page)).y, { message: '被往下推' }).toBeGreaterThanOrEqual(7);
  await waitFree(page);
  expect((await game(page)).party.map((m: { hp: number }) => m.hp), '陣風不傷人').toEqual(hp0);
  // 等這陣過去、衝到門口（貼著門那格吹不到）
  await expect.poll(async () => (await tower()).warning, { timeout: 8000 }).toBe(true);
  await expect.poll(async () => (await tower()).warning, { timeout: 4000 }).toBe(false);
  await goTo(page, 10, 2);
  await page.waitForTimeout(4500);
  expect((await snap(page)).y, '門口吹不到').toBe(2);
  await tap(page, 'up');
  await expect.poll(async () => (await snap(page)).act).toBe('推開陽台的門');
  await tap(page, 'confirm');
  // 「那團小風縮在欄杆角落」在戰鬥裡講：地圖上看不到陽台外的小風（v1.1.7 盲測 Codex 圖 29）
  const said: string[] = [];
  await expect.poll(async () => {
    const s = await snap(page), sc = await pf(page, 'scene');
    if (s?.dialog && said.at(-1) !== `${sc}:${s.dialog}`) said.push(`${sc}:${s.dialog}`);
    if (s?.dialog && sc !== 'battle') await tap(page, 'confirm');
    return sc === 'battle' && s?.phase === 'command';
  }, { timeout: 30000, intervals: [100] }).toBe(true);
  expect(said.some((x) => x.startsWith('battle:') && x.includes('欄杆角落')), '小風縮在角落那句在戰鬥裡講').toBe(true);
  expect(await pf(page, 'ambience'), '燈塔頂：狂風暴雨的聲音').toBe('storm');
  expect(said.some((x) => x.startsWith('overworld:') && x.includes('欄杆角落')), '地圖上不先講').toBe(false);
  // 最後一場：每回合都按傘鍵（主指令右下那格）。擋三陣就放心，再按一次讓牠躲
  const labels: string[] = [];
  for (let turn = 0; turn < 12; turn++) {
    const ph = await battleTurn(page);
    if (ph !== 'command') break;
    const s = await snap(page);
    labels.push(s.menuItems?.[3]?.label ?? '');
    await tap(page, 'up'); await tap(page, 'left'); await tap(page, 'down'); await tap(page, 'right');
    await tap(page, 'confirm');
  }
  expect(labels[0]).toBe('替風颱仔擋風');
  expect(labels).toContain('讓牠躲');
  await expect.poll(async () => { const s = await snap(page); if (s?.dialog) await tap(page, 'confirm'); return (await game(page)).flags.calm_fengtai ?? false; }, { timeout: 30000 }).toBe(true);
  await expect.poll(async () => { const s = await snap(page); if (s?.dialog?.includes('傘撐在陽台上')) return 'sendoff'; if (s?.dialog) await tap(page, 'confirm'); return 'wait'; }, { timeout: 30000 }).toBe('sendoff');
  expect(await pf(page, 'ambience'), '陽台上送它回去：還是最大的風雨（Codex review v1.1.12：戰後回到燈塔地圖變成隔牆的）').toBe('storm');
  // 送它回去（設計第 5 節）：阿明跑過來一起抓線，按 A 一下放一段，五下放完，傘飛進颱風眼
  type Send = { stage: string; pulls: number; waiting: boolean };
  const send = async () => ((await snap(page)) as unknown as { sendoff: Send | null }).sendoff;
  const pulls: number[] = [], morning: string[] = [];
  const landed: { page: number[]; cat: number[] }[] = [];
  let reunion = false;
  await expect.poll(async () => {
    const s = await snap(page), so = await send();
    if (so?.waiting) { pulls.push(so.pulls); await tap(page, 'confirm'); return 'pulling'; }
    if ((await pf(page, 'scene')) === 'credits') return 'end';
    if (s?.dialog?.includes('有空帶牠回來田裡看看')) reunion = true;
    if (s?.dialog?.includes('你沒有畫過') && !morning.length) morning.push((s as unknown as { morning: { fallen: boolean } }).morning?.fallen ? 'paper' : 'opened');
    { const mo = (s as unknown as { morning?: { fallen: boolean; pageAt: { x: number; y: number } | null; cat: [number, number] } } | null)?.morning;
      // 紙落地到攤開只有一下子（fallen 只亮一兩格），看落點：落下以後一直記著
      if (mo?.pageAt && !landed.length) landed.push({ page: [mo.pageAt.x, mo.pageAt.y], cat: mo.cat }); }
    if (s?.dialog) await tap(page, 'confirm');
    return 'wait';
  }, { timeout: 120000, intervals: [150] }).toBe('end');
  expect(pulls, '一下一段，按了五下').toEqual([0, 1, 2, 3, 4]);
  expect((await send())?.stage ?? 'done', '回到阿嬤家以後送別的畫面收掉了').toBe('done');
  expect(morning[0], '攤開最後一張作業時，地上的紙已經收掉').toBe('opened');
  expect(await pf(page, 'ambience'), '片尾：風雨聲收掉').toBe('none');
  // 最後一張作業不落在阿橘那一格（v1.1.11 盲測 Codex 圖 36：紙蓋住阿橘的臉）
  // 隊伍裡有旺來仔：隔天早上跑回阿伯身邊，阿伯讓牠繼續跟著你（v1.1.11 盲測 Codex：看不到島獸回到主人身邊）
  expect(reunion, '旺來仔跑回阿伯身邊').toBe(true);
  expect((await game(page)).party.some((m: { species: string }) => m.species === 'wanglai'), '旺來仔還在隊伍裡').toBe(true);
  expect(landed.length, '看到紙落在地上').toBe(1);
  expect(landed[0].page, '紙跟阿橘不同格').not.toEqual(landed[0].cat);
  // 片尾：一段一段往上捲（按 A 捲快一點），捲完回到村子
  type Cred = { credits: boolean; from: string; index: number; of: number; text: string };
  const seen = new Set<string>();
  let gameOf = 0;
  await expect.poll(async () => {
    if ((await pf(page, 'scene')) !== 'credits') return 'left';
    const c = (await snap(page)) as unknown as Cred | null;
    // 兩次查詢之間片尾剛好結束、換回村子：拿到的是地圖的快照（負載高時遇過）
    if (!c?.credits) return 'left';
    gameOf = c.of;
    for (const part of c.text.split('／')) seen.add(part);
    await tap(page, 'confirm');
    return 'rolling';
  }, { timeout: 90000, intervals: [400] }).toBe('left');
  expect([...seen], '名單上有四個人').toEqual(expect.arrayContaining(['Steve', 'Claude', 'Gemini', 'Codex', '謝謝你玩到最後。']));
  // 這次收服的島獸各一行家在哪裡（v1.1.15 盲測 Codex：答不出自己幫了哪幾隻、牠們後來在哪裡）
  expect([...seen], '片尾交代島獸的家').toEqual(expect.arrayContaining(['颱風過後，每一隻都有家可以回', '旺來仔', '家在阿伯的鳳梨田', '石獅仔', '家在廟口的石座上']));
  await waitScene(page, 'overworld');
  await waitDialog(page, '島獸都還在', 20000);
  const g = await game(page);
  expect(g.flags.sent_off && g.flags.storm_night && g.flags.page5 && g.flags.page5_drawn && g.flags.finished, '颱風夜、最後一張作業、片尾都走過').toBe(true);
  expect(g.map).toBe('village_road');
  expect(g.party.length, '片尾之後島獸都還在').toBeGreaterThan(1);
  // 颱風夜：停電、收音機、電話；隔天早上：紙從天上飄下來；片尾之後：榕樹梢的落葉
  expect((await snap(page)).cutscenes).toEqual(expect.arrayContaining(['storm', 'radio', 'phone', 'page_fall', 'partner_back', 'leaves']));
  await clearDialog(page); await waitFree(page);
  await walk(page, 'down', 2);
  expect((await snap(page)).y, '片尾之後可以繼續走').toBeGreaterThan(6);
  // 標題畫面多一個「看片尾」（第三項）
  await page.goto('/');
  await waitScene(page, 'title');
  await tap(page, 'down'); await tap(page, 'down'); await tap(page, 'confirm');
  await waitScene(page, 'credits');
  expect(((await snap(page)) as unknown as Cred).from).toBe('title');
  // 從標題看片尾：不列島獸（那是這一輪玩過的交代），少一段
  expect((await snap(page) as unknown as Cred).of, '從標題看片尾少島獸那一段').toBe(gameOf - 1);
  expect(errors).toEqual([]);
});

// v1.1.15 盲測 Codex 圖 31：牌子寫「慢慢轉：先撐傘等大風」，下面同時寫「越轉越快……下一回合會捲起大風！」。牌子要跟著播到的那一句換
test('最後一場：預告大風那一句出來時，牌子已經換成「大風要來了」', async ({ page }) => {
  await newGame(page, 11);
  for (const f of ['beat_ming', 'beat_lion', 'day2', 'sea_door', 'tower_ming']) await pf(page, 'flag', f, true);
  await warp(page, 'lighthouse', 10, 2);
  await pf(page, 'boost', 17);
  await pf(page, 'fight', 'fengtai');
  await waitScene(page, 'battle');
  expect(await battleTurn(page)).toBe('command');
  expect((await snap(page)).habit).toContain('還在怕'); // v1.1.33 以前是「慢慢轉」
  await tap(page, 'confirm'); await expect.poll(async () => (await snap(page)).menuItems?.length ?? 0).toBeGreaterThan(0);
  await tap(page, 'confirm'); // 第一招（不撐傘）：回合結束預告大風
  await expect.poll(async () => {
    const s = await snap(page);
    if (s?.dialog?.includes('下一回合會捲起大風')) return s.habit ?? '';
    if (s?.dialog) await tap(page, 'confirm');
    return 'wait';
  }, { timeout: 30000, intervals: [150] }).toContain('大風要來了');
  // 回到指令：還是同一句
  expect(await battleTurn(page)).toBe('command');
  expect((await snap(page)).habit).toContain('大風要來了');
  // 這場對方是擋風格、不是體力：打中也不跳數字（v1.1.27）
  expect(((await snap(page)).floats ?? []).filter((f) => f.startsWith('enemy:')), '風颱仔不跳數字').toEqual([]);
});

// v1.0 設計第 6 節：最後一場打輸，不回休息的地方，回到陽台門口，阿明「再一次！」
test('最後一場打輸：回到燈塔頂樓門口再來一次', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await newGame(page, 11);
  for (const f of ['beat_ming', 'beat_lion', 'day2', 'sea_door', 'tower_ming']) await pf(page, 'flag', f, true);
  await warp(page, 'lighthouse', 10, 2);
  await pf(page, 'weaken');
  await pf(page, 'fight', 'fengtai');
  await waitScene(page, 'battle');
  await fightToEnd(page);
  await waitScene(page, 'overworld');
  await waitDialog(page, '吹回門裡', 15000);
  // 字還在打的時候按確認只會把字打完：一直按到下一句出來（負載高時遇過）
  await expect.poll(async () => { const d = (await snap(page)).dialog ?? ''; if (!d.includes('再一次')) await tap(page, 'confirm'); return d; }, { timeout: 10000, intervals: [300] }).toContain('再一次');
  const g = await game(page);
  expect([g.map, g.x, g.y]).toEqual(['lighthouse', 10, 2]);
  expect(g.flags.calm_fengtai ?? false).toBe(false);
  expect(g.party.every((m) => m.hp > 1), '體力恢復了').toBe(true);
  await clearDialog(page); await waitFree(page);
  await tap(page, 'up');
  await expect.poll(async () => (await snap(page)).act, { message: '可以再推門一次' }).toBe('推開陽台的門');
  expect(errors).toEqual([]);
});

// v0.5 習性：狀態一直寫在對方體力框下面。連打兩場（第一版的牌子第二場會當掉：場景物件重用，留著上一場被清掉的參照）
test('習性：對方體力框下面寫狀態，連續兩場都進得了戰鬥', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await newGame(page, 11);
  await pf(page, 'boost', 14);
  for (const [sp, want] of [['tung', '回合飄走'], ['tetrapod', '傷害減半']] as const) {
    await warp(page, 'village_road', 12, 8);
    await pf(page, 'forceEncounter', sp, 12);
    await tap(page, 'down');
    await waitScene(page, 'battle');
    expect(await battleTurn(page)).toBe('command');
    expect((await snap(page)).habit).toContain(want);
    await tap(page, 'down'); await tap(page, 'right'); await tap(page, 'confirm'); // 逃跑
    for (let i = 0; i < 6 && (await pf(page, 'scene')) === 'battle'; i++) {
      if ((await battleTurn(page)) === 'command') { await tap(page, 'down'); await tap(page, 'right'); await tap(page, 'confirm'); }
    }
    await waitScene(page, 'overworld');
    await waitFree(page);
  }
  expect(errors).toEqual([]);
});

// v1.1.5 盲測 Gemini：招式打牠有沒有效要直接看得到（手機上點一下就出招，左邊的說明只看得到游標那一招）
test('招式選單：每一招下面寫打牠很有效／不太有效', async ({ page }) => {
  await newGame(page, 11);
  await pf(page, 'boost', 12);
  await pf(page, 'addMon', 'kite', 12);
  await pf(page, 'fight', 'ming2'); // 第一隻是蓮霧（雨）：風剋雨
  await waitScene(page, 'battle');
  expect(await battleTurn(page)).toBe('command');
  await tap(page, 'down'); await tap(page, 'confirm'); // 隊伍
  await expect.poll(async () => (await snap(page)).menuItems?.map((m) => m.label).join() ?? '').toContain('風吹仔');
  await tap(page, 'right'); await tap(page, 'confirm'); // 換風吹仔
  expect(await battleTurn(page)).toBe('command');
  await tap(page, 'confirm'); // 招式
  await expect.poll(async () => (await snap(page)).menuItems?.[0]?.label ?? '').toBe('撞一下');
  const items = (await snap(page)).menuItems!;
  for (const m of items) {
    if (m.label === '一陣風' || m.label === '落山風') expect(m.sub, m.label).toBe('風　很有效');
    if (m.label === '撞一下') expect(m.sub).toMatch(/^平　\d+\/\d+ 次$/);
    if (m.label === '纏線') expect(m.sub, '不會造成傷害的招式不標').toMatch(/^風　\d+\/\d+ 次$/);
  }
});

// 招式滿四個又要學新招：選單只列舊的四招，看不到新招多強（12/06 補上）
test('招式滿了要學新招：寫出新招的屬性和威力，選一招換下就帶上（v1.7：換下的招不會忘）', async ({ page }) => {
  await newGame(page, 11);
  await pf(page, 'nearLevel', 11); // 橘貓 11 級學「一陣風」（12/06 從 12 級往前），這時已經帶了四招（6 級自己學會撲過去）
  await goTo(page, 12, 8);
  await pf(page, 'forceEncounter', 'peanut', 3);
  await stepIntoGrass(page);
  await waitScene(page, 'battle');
  let seen = '';
  for (let t = 0; t < 200; t++) {
    if ((await pf(page, 'scene')) !== 'battle') throw new Error('沒有跳出學新招的選單');
    const st = await snap(page);
    if (st?.phase === 'learn') break;
    const d = st?.dialog ?? '';
    if (d.includes('想學')) { seen = d; await tap(page, 'confirm'); continue; } // 這兩句等玩家按 A
    if (d.includes('要換掉')) { await tap(page, 'confirm'); continue; }
    if (st?.phase === 'command') { await tap(page, 'confirm'); await page.waitForTimeout(80); await tap(page, 'confirm'); continue; }
    if (st?.phase === 'done') { await tap(page, 'confirm'); continue; }
    await page.waitForTimeout(150);
  }
  expect((await snap(page)).phase).toBe('learn');
  expect(seen, '先講要學的新招多強').toContain('想學一陣風（風　威力 40）');
  const items = (await snap(page)).menuItems!;
  expect(items.map((m) => m.label)).toEqual(['撞一下', '瞪你喔', '貓貓拳', '撲過去', '先不帶一陣風']);
  expect(items[4].sub, '最後一項寫新招的屬性和威力').toBe('風　威力 40');
  expect(items[1].sub, '舊招照樣寫屬性和威力').toBe('平　威力 —');
  expect(items[2].sub, '連打寫每一下的威力和幾下').toBe('平　威力 15×2–3');
  await tap(page, 'down'); // 撲過去（三欄：第二排第一個）
  const box = (await pf(page, 'menuRect')) as { y: number } | null;
  if (box) expect(box.y, '選單沒有往上長').toBeGreaterThanOrEqual(440);
  await tap(page, 'confirm');
  await expect.poll(async () => (await snap(page)).dialog ?? '', { timeout: 10000 }).toContain('換下撲過去，帶上了一陣風');
  await fightToEnd(page);
  const moves = ((await pf(page, 'game')) as { party: { moves: { id: string }[] }[] }).party[0].moves.map((m) => m.id);
  expect(moves).toEqual(['bump', 'glare', 'cat_punch', 'gust']);
});

// 12/05 v1.1.6 錄影卡住：上場的被打倒、跳出「換哪一隻上場？」，游標停在倒下那隻上，按 A 沒反應
test('上場的被打倒：游標直接在還能打的那隻上，按 A 就換上去', async ({ page }) => {
  await newGame(page, 11);
  await pf(page, 'weaken'); // 橘貓剩 1
  await pf(page, 'addMon', 'kite', 12); // 風吹仔是滿的
  await goTo(page, 12, 8);
  await pf(page, 'forceEncounter', 'wanglai', 10);
  await stepIntoGrass(page);
  await waitScene(page, 'battle');
  expect(await battleTurn(page)).toBe('command');
  await tap(page, 'confirm'); await tap(page, 'confirm'); // 隨便出一招，被打一下就倒
  await expect.poll(async () => (await snap(page)).prompt ?? '', { timeout: 30_000 }).toBe('換哪一隻上場？');
  const s = await snap(page);
  expect(s.menuItems![s.menu!].label).toContain('風吹仔');
  await tap(page, 'confirm');
  await expect.poll(async () => (await snap(page)).player?.species, { timeout: 15_000 }).toBe('kite');
});

// v0.3 盲測：新夥伴要有用、要看得出來 → 戰鬥換島獸的選單寫「對牠有利／不利」
test('戰鬥隊伍選單：每隻旁邊寫對上現在這隻有利還是不利', async ({ page }) => {
  await newGame(page, 11);
  await pf(page, 'addMon', 'kite', 6);
  await pf(page, 'addMon', 'wax_apple', 6);
  await goTo(page, 12, 8);
  await pf(page, 'forceEncounter');
  await stepIntoGrass(page);
  await waitScene(page, 'battle');
  expect(await battleTurn(page)).toBe('command');
  const foe = (await snap(page)).enemy!.species;
  await tap(page, 'down'); await tap(page, 'confirm'); // 隊伍
  await expect.poll(async () => (await snap(page)).menuItems?.length ?? 0).toBe(3);
  const subs = (await snap(page)).menuItems!.map((m) => m.sub);
  // 村子的草叢：旺來仔（晴）或土豆仔（平）
  if (foe === 'wanglai') expect(subs.slice(1)).toEqual([expect.stringContaining('對牠不利'), expect.stringContaining('對牠有利')]);
  else expect(subs.join('')).not.toMatch(/有利|不利/);
});

// v0.3 盲測：走進草叢沒有反應，新手不知道可以進去找島獸 → 每走進一格高草叢，草晃一下
test('走進高草叢：草會晃（同一格只晃一次，走在路上不晃）', async ({ page }) => {
  await newGame(page, 12);
  await goTo(page, 12, 8);
  const before = (await snap(page)).rustles ?? 0;
  await walk(page, 'right'); // 路邊，不是草叢
  expect((await snap(page)).rustles, '走在草地上不晃').toBe(before);
  await walk(page, 'left');
  await walk(page, 'down'); // (12,9) 高草叢
  await expect.poll(async () => (await snap(page)).rustles ?? 0).toBeGreaterThan(before);
});

// v0.5 盲測（Codex）：遇敵的高草叢跟林子邊緣都是深綠，分不出來 → 主角附近的高草叢每隔幾秒自己晃一下
test('高草叢自己會晃：站著不動也看得出哪叢有島獸；減少動態時不晃', async ({ page }) => {
  await newGame(page, 12);
  await goTo(page, 12, 8);
  const a0 = ((await snap(page)) as { ambient?: number }).ambient ?? 0;
  await expect.poll(async () => ((await snap(page)) as { ambient?: number }).ambient ?? 0, { timeout: 8000 }).toBeGreaterThan(a0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const a1 = ((await snap(page)) as { ambient?: number }).ambient ?? 0;
  await page.waitForTimeout(5500);
  expect(((await snap(page)) as { ambient?: number }).ambient, '減少動態：不晃').toBe(a1);
});

// 12/04 v0.2.1 錄影：體力滿的時候也能喝青草茶（「恢復了 0 點體力」），白白浪費一回合和一瓶
// v1.1.25 盲測 Gemini 505 秒：講了「茶米仔被吵醒了」，體力框下面的牌子還寫「睡著了」，要等那回合打完才換（v1.1.26）
test('睡著的茶米仔被打醒：講「被打醒了」的時候，牌子已經不寫睡著了', async ({ page }) => {
  await newGame(page, 11);
  await goTo(page, 12, 8);
  await pf(page, 'forceEncounter', 'tea_bud', 8);
  await stepIntoGrass(page);
  await waitScene(page, 'battle');
  expect(await battleTurn(page)).toBe('command');
  expect((await snap(page)).habitShown, '一開始睡著').toContain('睡著了');
  await tap(page, 'confirm'); await page.waitForTimeout(400); await tap(page, 'confirm'); // 戰鬥 → 第一招
  let seen: unknown = undefined;
  for (let i = 0; i < 120 && seen === undefined; i++) {
    const s = await snap(page);
    if (s.dialog?.includes('醒了')) { seen = s.habitShown; await page.screenshot({ path: test.info().outputPath('wake.png') }); }
    else await page.waitForTimeout(80);
  }
  expect(seen, '看到「被打醒了」那句').not.toBeUndefined();
  expect(String(seen ?? ''), '那時候的牌子').not.toContain('睡著了');
});

// v1.1.25 盲測：相剋只有阿伯講過一次、「平」看不懂（兩位）；打中沒有手感，看不出打掉多少（Gemini）（v1.1.27）
test('選招時寫出這一招的相剋；打中、喝青草茶頭上跳數字', async ({ page }) => {
  await newGame(page, 11);
  await goTo(page, 12, 8);
  await pf(page, 'forceEncounter', 'peanut', 5);
  await stepIntoGrass(page);
  await waitScene(page, 'battle');
  expect(await battleTurn(page)).toBe('command');
  await tap(page, 'confirm'); // 招式
  await expect.poll(async () => (await snap(page)).prompt ?? '').toContain('平：打誰都一樣');
  const before = (await snap(page)).enemy!.hp;
  await tap(page, 'confirm'); // 第一招
  let hit = '';
  for (let i = 0; i < 150 && !hit; i++) {
    hit = ((await snap(page)).floats ?? []).find((f) => f.startsWith('enemy:')) ?? '';
    if (hit) await page.screenshot({ path: test.info().outputPath('float.png') });
    else await page.waitForTimeout(40);
  }
  expect(hit, '打中對方跳數字（會心一擊時下面多一行小字）').toMatch(/^enemy:\d+(:(要害！|很有效|不太有效))?$/);
  expect(await battleTurn(page)).toBe('command');
  expect(Number(hit.split(':')[1]), '跳的數字＝體力少掉的').toBe(before - (await snap(page)).enemy!.hp);
  // 被打到了就喝青草茶：跳 +N（土豆仔一回合沒打到就再打一下）
  for (let t = 0; t < 3; t++) {
    const s = await snap(page);
    if (s.player!.hp < s.player!.max!) break;
    await tap(page, 'confirm'); await page.waitForTimeout(200); await tap(page, 'confirm');
    expect(await battleTurn(page)).toBe('command');
  }
  const hurt = (await snap(page)).player!;
  expect(hurt.hp, '被打到了').toBeLessThan(hurt.max!);
  await tap(page, 'right'); await tap(page, 'confirm'); // 道具
  await expect.poll(async () => (await snap(page)).menuItems?.length ?? 0).toBeGreaterThan(1);
  const tea = (await snap(page)).menuItems!.findIndex((x) => x.label === '青草茶');
  for (let k = 0; k < 4; k++) { await tap(page, 'up'); await tap(page, 'left'); }
  for (let k = 0; k < Math.floor(tea / 2); k++) await tap(page, 'down');
  if (tea % 2) await tap(page, 'right');
  await tap(page, 'confirm');
  await expect.poll(async () => ((await snap(page)).floats ?? []).filter((f) => f.startsWith('player:+')).length, { timeout: 10000 }).toBe(1);
});

test('戰鬥道具：體力滿的時候青草茶反灰，游標直接在小紙傘上', async ({ page }) => {
  await newGame(page, 11);
  await goTo(page, 12, 8);
  await pf(page, 'forceEncounter');
  await stepIntoGrass(page);
  await waitScene(page, 'battle');
  expect(await battleTurn(page)).toBe('command');
  // v0.3 盲測：撐傘的機會直接寫在主指令的「道具」下面，不用進到下一層才知道
  await expect.poll(async () => (await snap(page)).menuItems?.[1]?.sub ?? '').toMatch(/^撐傘約 \d+%$/);
  await tap(page, 'right'); await tap(page, 'confirm'); // 道具
  await expect.poll(async () => (await snap(page)).menuItems?.length ?? 0).toBeGreaterThan(1);
  const s = await snap(page);
  const tea = s.menuItems!.findIndex((x) => x.label === '青草茶');
  const umb = s.menuItems!.findIndex((x) => x.label === '小紙傘');
  expect(s.menuItems![tea].disabled, '青草茶反灰').toBe(true);
  expect(s.menuItems![tea].sub).toContain('體力是滿的');
  expect(s.menu, '游標在小紙傘').toBe(umb);
  // 硬要選青草茶：沒反應，還在選單裡
  for (let k = 0; k < 4; k++) { await tap(page, 'up'); await tap(page, 'left'); }
  for (let k = 0; k < Math.floor(tea / 2); k++) await tap(page, 'down');
  if (tea % 2) await tap(page, 'right');
  await tap(page, 'confirm');
  await page.waitForTimeout(300);
  const after = await snap(page);
  expect(after.phase).toBe('command');
  expect(after.dialog ?? '').not.toContain('恢復了');
  expect((await game(page)).bag.herb_tea, '青草茶沒有少').toBeGreaterThan(0);
});

// v0.5 盲測（Codex）：招式只有名字、屬性、次數，看不出做什麼 → 游標停在哪一招，左邊就寫那招做什麼、威力、打牠效果好不好
test('戰鬥招式：游標停的那一招，左邊寫它做什麼', async ({ page }) => {
  await newGame(page, 11);
  await goTo(page, 12, 8);
  await pf(page, 'forceEncounter');
  await stepIntoGrass(page);
  await waitScene(page, 'battle');
  expect(await battleTurn(page)).toBe('command');
  await tap(page, 'confirm'); // 招式
  await expect.poll(async () => (await snap(page)).prompt ?? '').toContain('用身體撞過去');
  expect((await snap(page)).prompt).toMatch(/威力 \d+/);
  await tap(page, 'right'); // 瞪你喔：不造成傷害
  await expect.poll(async () => (await snap(page)).prompt ?? '').toContain('不會造成傷害');
  await tap(page, 'cancel'); // 回主指令：提示換回「要做什麼？」
  await expect.poll(async () => (await snap(page)).prompt ?? '').toContain('要做什麼');
});

// v1.1.33 盲測 Codex：「命中下降」只在當下的訊息裡，翻過去就看不到（P5）；島獸倒下以後腳下的影子還留著（P6）
test('戰鬥：瞪你喔以後對方體力框下面留著「攻擊↓」；打倒以後影子跟著收掉', async ({ page }) => {
  await newGame(page, 11);
  await goTo(page, 12, 8);
  await pf(page, 'forceEncounter');
  await stepIntoGrass(page);
  await waitScene(page, 'battle');
  expect(await battleTurn(page)).toBe('command');
  expect((await snap(page)).shadowShown).toEqual({ player: true, enemy: true });
  expect((await snap(page)).stagesShown).toEqual({ player: null, enemy: null });
  await tap(page, 'confirm'); // 招式
  await expect.poll(async () => (await snap(page)).prompt ?? '').toContain('用身體撞過去');
  await tap(page, 'right'); // 瞪你喔
  await tap(page, 'confirm');
  // 「攻擊下降了」那句一出來牌子就在；翻過去、回到指令還在
  await expect.poll(async () => {
    const t = await snap(page);
    if (t?.dialog?.includes('攻擊下降')) return t.stagesShown?.enemy ?? 'none';
    if (t?.dialog) await tap(page, 'confirm');
    return 'wait';
  }, { timeout: 20000, intervals: [100] }).toBe('攻擊↓');
  expect(await battleTurn(page)).toBe('command');
  expect((await snap(page)).stagesShown?.enemy).toBe('攻擊↓');
  // 打倒：「累壞了，一溜煙跑回草叢裡」（野生的倒下）那句出來時，影子已經收掉、牌子也收掉（自己的影子還在）
  await pf(page, 'boost', 30);
  let seen = '';
  for (let t = 0; t < 10 && !seen; t++) {
    if ((await battleTurn(page)) !== 'command') break;
    await tap(page, 'confirm'); await page.waitForTimeout(80);
    await tap(page, 'left'); await page.waitForTimeout(80); // 回到第一招（撞一下）
    await tap(page, 'confirm');
    await expect.poll(async () => {
      if ((await pf(page, 'scene')) !== 'battle') return 'left';
      const x = await snap(page);
      if (/倒下了|累壞了/.test(x?.dialog ?? '')) { seen = JSON.stringify([x.shadowShown, x.stagesShown?.enemy ?? null]); return 'fainted'; }
      if (x?.phase === 'command' && !x.dialog) return 'command';
      if (x?.dialog) await tap(page, 'confirm');
      return 'wait';
    }, { timeout: 20000, intervals: [100] }).not.toBe('wait');
  }
  expect(seen, '倒下那一刻').toBe(JSON.stringify([{ player: true, enemy: false }, null]));
});

// 12/04：剛進地圖大圖上傳到顯示卡會卡一下，過場的時鐘直接用 scene.time.now 相減，卡住的那幾秒就「演完了」；
// v0.2 錄影裡整段怪風都沒錄到，進地圖 1.9 秒就跳出第一句話。過場要真的演完（約 4 秒）才講話。
test('開場怪風真的有演：剛進地圖卡一下也不會跳過', async ({ page }) => {
  await page.goto('/?new=1&skiptitle=1&seed=5');
  await waitScene(page, 'overworld');
  await expect.poll(async () => (await snap(page)).cutscene, { timeout: 5000 }).toBe('wind');
  await page.waitForTimeout(300);
  // 故意讓網頁卡 3 秒（像慢手機剛進地圖那樣）；卡完過場要接著演，不能直接跳到結束
  await page.evaluate(() => { const end = performance.now() + 3000; while (performance.now() < end) { /* 卡住 */ } });
  const t0 = Date.now();
  await expect.poll(async () => (await snap(page)).cutscene, { timeout: 10000, intervals: [50] }).toBeNull();
  expect((Date.now() - t0) / 1000, '卡完之後怪風還演了幾秒').toBeGreaterThan(2);
  await waitIntro(page);
  const s = await snap(page);
  expect(s.pickups, '第一張作業落在地上了').toContain('page1@18,9');
});

test('作業：開場被怪風吹走，第一張落在草叢旁邊，走過去撿起來，選單裡看得到', async ({ page }) => {
  await newGame(page, 3);
  let s = await snap(page);
  // v1.1 起村子地上還有阿伯被風吹走的斗笠（零用錢），只看作業
  expect(s.pickups, '地上有第一張作業').toContain('page1@18,9');
  expect(s.emotes, '怪風來的時候阿橘、主角都嚇一跳').toEqual(expect.arrayContaining(['cat:surprise', 'hero:surprise']));
  await goTo(page, 18, 9);
  await waitDialog(page, '第一張作業');
  expect((await snap(page)).page, '攤開作業').toBe('page1');
  // 撿完：旁邊的高草叢露出島獸的葉子和眼睛又縮回去（v0.3 盲測：新手不知道草叢可以進去找島獸）
  let sawPeek = false;
  for (let i = 0; i < 100; i++) {
    const t = await snap(page);
    if (t.cutscene === 'peek') sawPeek = true;
    if (!t.dialog && !t.busy && !t.cutscene && i > 3) break;
    if (t.dialog) await tap(page, 'confirm');
    await page.waitForTimeout(80);
  }
  expect(sawPeek, '草叢裡露出葉子').toBe(true);
  await waitFree(page);
  s = await snap(page);
  expect(s.page).toBeNull();
  expect(s.pickups, '撿走了').not.toContain('page1@18,9');
  expect(s.emotes).toEqual(expect.arrayContaining(['cat:question', 'cat:surprise']));
  expect((await game(page)).flags.page1).toBe(true);
  // 選單 → 作業 → 第一張
  await tap(page, 'cancel');
  await expect.poll(async () => (await snap(page)).menu).toBe(0);
  await tap(page, 'down'); await tap(page, 'down'); await tap(page, 'confirm');
  await expect.poll(async () => (await snap(page)).menu).toBe(0);
  await tap(page, 'confirm');
  await waitDialog(page, '淡淡的小漩渦');
  expect((await snap(page)).page).toBe('page1');
  await clearDialog(page);
  await tap(page, 'cancel'); await tap(page, 'cancel');
  await waitFree(page);
});

test('暫停選單：隊伍、背包、作業、島獸、存檔、關閉', async ({ page }) => {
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
  await tap(page, 'down'); // 作業：還沒撿到
  await tap(page, 'confirm');
  await waitDialog(page, '還沒撿到');
  await clearDialog(page);
  await expect.poll(async () => (await snap(page)).menu).toBe(2);
  // v1.1.32 島獸：各地方收服了幾種；第一天只列村子和竹林小路，還沒遇過的寫在哪裡
  await tap(page, 'down');
  await tap(page, 'confirm');
  await expect.poll(async () => (await snap(page)).menuItems?.map((m) => m.label.split('　')[0]).join('|')).toBe('溪埔村|竹林小路');
  await tap(page, 'confirm');
  await waitDialog(page, '草叢走走看');
  await clearDialog(page);
  await tap(page, 'cancel'); // 回主選單
  await expect.poll(async () => (await snap(page)).menu).toBe(3);
  await tap(page, 'down'); // 存檔
  await tap(page, 'confirm');
  await waitDialog(page, '存好了');
  await clearDialog(page);
  await tap(page, 'cancel'); // 關掉選單
  await waitFree(page);
});

// 遊戲 UX 檢查 T2（12/06）：戰鬥訊息可以改成等我按（XAG 116：限時的東西要能關掉計時）；記在這支手機上
test('暫停選單：戰鬥訊息改成等我按，開戰後訊息等玩家按', async ({ page }) => {
  await newGame(page, 3);
  await tap(page, 'cancel');
  await expect.poll(async () => (await snap(page)).menu).toBe(0);
  // v1.1.32 起收在「設定」裡面（選單多了「島獸」，手機上第八項會超出畫面）
  const top = (await snap(page)).menuItems!.map((m) => m.label);
  const set = top.indexOf('設定');
  expect(set, top.join('|')).toBeGreaterThan(0);
  for (let i = 0; i < set; i++) await tap(page, 'down');
  await tap(page, 'confirm');
  await expect.poll(async () => (await snap(page)).menuItems?.some((m) => m.label === '戰鬥訊息：自動')).toBe(true);
  const items = (await snap(page)).menuItems!.map((m) => m.label);
  const at = items.indexOf('戰鬥訊息：自動');
  for (let i = 0; i < at; i++) await tap(page, 'down');
  await tap(page, 'confirm');
  await expect.poll(async () => (await snap(page)).menuItems?.[at]?.label).toBe('戰鬥訊息：等我按');
  expect(await page.evaluate(() => localStorage.getItem('plusform-battle-manual'))).toBe('1');
  await tap(page, 'cancel'); // 回主選單
  await expect.poll(async () => (await snap(page)).menu).toBe(set);
  await tap(page, 'cancel');
  await waitFree(page);
  await pf(page, 'warp', 'village_road', 12, 8);
  await expect.poll(async () => { const v = await snap(page); return v.x === 12 && v.y === 8 && !v.busy; }).toBe(true);
  await pf(page, 'forceEncounter', 'peanut', 6);
  await tap(page, 'down');
  await expect.poll(() => pf(page, 'scene'), { timeout: 20000 }).toBe('battle');
  // 開場訊息：字打完以後 4 秒不按還在
  await expect.poll(async () => (await snap(page)).dialog ?? '', { timeout: 10000 }).not.toBe('');
  await page.waitForTimeout(1500);
  const first = (await snap(page)).dialog;
  await page.waitForTimeout(4000);
  expect((await snap(page)).dialog).toBe(first);
});

// ---------- v1.7（12/06）Steve：「隊伍可以換嗎？不然收滿就不能收新人了？」「招數是可以更多，且可以換」 ----------
type Full = { party: { species: string; moves: { id: string }[]; charm?: string }[]; storage: { species: string }[] };
const full = (page: Page) => pf<Full>(page, 'game');
/** 等最上面的選單出現這一項 */
async function menuHas(page: Page, label: string) {
  await expect.poll(async () => (await snap(page))?.menuItems?.map((m) => m.label).join('|') ?? '', { timeout: 10000 }).toContain(label);
  return (await snap(page)).menuItems!;
}
/** 一欄的選單：游標移到第 i 項 */
async function menuTo(page: Page, i: number) {
  const now = (await snap(page)).menu ?? 0;
  for (let k = now; k < i; k++) await tap(page, 'down');
  for (let k = now; k > i; k--) await tap(page, 'up');
  await expect.poll(async () => (await snap(page)).menu).toBe(i);
}
async function closeMenus(page: Page) {
  for (let k = 0; k < 8 && (await snap(page)).menu !== null; k++) { await tap(page, 'cancel'); await page.waitForTimeout(150); }
  await waitFree(page);
}

test('隊伍：換招，換下的招之後換得回來', async ({ page }) => {
  await newGame(page, 3);
  await pf(page, 'boost', 10); // 6 級自己學會撲過去；8 級理毛、10 級伸懶腰時招式滿了，沒帶
  await tap(page, 'cancel');
  await expect.poll(async () => (await snap(page)).menu).toBe(0);
  await tap(page, 'confirm'); // 隊伍
  await menuHas(page, '島獸之家');
  await tap(page, 'confirm'); // 橘貓
  await menuHas(page, '換招');
  await menuTo(page, 1);
  await tap(page, 'confirm');
  expect((await menuHas(page, '撲過去')).map((m) => m.label)).toEqual(['撞一下', '瞪你喔', '貓貓拳', '撲過去']);
  await tap(page, 'confirm'); // 換下撞一下
  const spare = await menuHas(page, '伸懶腰');
  expect(spare.map((m) => m.label)).toEqual(['理毛', '伸懶腰']);
  expect(spare[1].sub).toBe('平　威力 —');
  await tap(page, 'down'); await tap(page, 'confirm');
  await waitDialog(page, '換下撞一下，帶上了伸懶腰');
  await clearDialog(page);
  expect((await full(page)).party[0].moves.map((m) => m.id)).toEqual(['stretch', 'glare', 'cat_punch', 'pounce']);
  // 換下來的撞一下還在學過的招裡
  await menuHas(page, '伸懶腰');
  await tap(page, 'confirm');
  expect((await menuHas(page, '撞一下')).map((m) => m.label)).toEqual(['撞一下', '理毛']);
  await closeMenus(page);
});

test('島獸之家：隊伍裡的跟島獸之家換、從島獸之家換回來；阿橘不去', async ({ page }) => {
  await newGame(page, 3);
  for (const sp of ['wanglai', 'kite', 'tung']) await pf(page, 'addMon', sp, 5);
  await pf(page, 'addStored', 'tea_bud', 6);
  await tap(page, 'cancel');
  await expect.poll(async () => (await snap(page)).menu).toBe(0);
  await tap(page, 'confirm'); // 隊伍
  const list = await menuHas(page, '島獸之家');
  expect(list[4].sub).toContain('住了 1 隻');
  await tap(page, 'confirm'); // 橘貓
  await menuHas(page, '跟島獸之家換');
  await menuTo(page, 3);
  await tap(page, 'confirm');
  await waitDialog(page, '家裡的貓');
  await clearDialog(page);
  // 旺來仔跟茶米仔換
  await menuHas(page, '島獸之家');
  await menuTo(page, 1);
  await tap(page, 'confirm');
  await menuHas(page, '跟島獸之家換');
  await menuTo(page, 3);
  await tap(page, 'confirm');
  await menuHas(page, '茶米仔');
  await tap(page, 'confirm');
  await waitDialog(page, '旺來仔去島獸之家休息，茶米仔回到隊伍了');
  await clearDialog(page);
  let g = await full(page);
  expect(g.party.map((m) => m.species)).toEqual(['orange_cat', 'tea_bud', 'kite', 'tung']);
  expect(g.storage.map((m) => m.species)).toEqual(['wanglai']);
  // 從「島獸之家」那一項：隊伍滿了，選隊伍裡的一隻換；阿橘不能選，游標一開始就不在牠身上
  await menuHas(page, '島獸之家');
  await menuTo(page, 4);
  await tap(page, 'confirm');
  await menuHas(page, '旺來仔');
  await tap(page, 'confirm');
  await menuHas(page, '跟隊伍裡的換');
  await tap(page, 'confirm');
  const who = await menuHas(page, '茶米仔');
  expect(who[0].disabled, '阿橘不能選').toBe(true);
  expect((await snap(page)).menu).toBe(1);
  await tap(page, 'confirm');
  await waitDialog(page, '茶米仔去島獸之家休息，旺來仔回到隊伍了');
  await clearDialog(page);
  g = await full(page);
  expect(g.party.map((m) => m.species)).toEqual(['orange_cat', 'wanglai', 'kite', 'tung']);
  expect(g.storage.map((m) => m.species)).toEqual(['tea_bud']);
  await closeMenus(page);
});

// v1.1.25 盲測 Gemini D9、D14：撐傘收服的動畫偏長，失敗也要看完（v1.1.28）
test('撐傘動畫：第一次照原本的速度；收服過以後快 1.5 倍；播的時候按 A 快轉', async ({ page }) => {
  test.setTimeout(180_000); // 連收三隻，每隻都要看完整段動畫
  await newGame(page, 3);
  await pf(page, 'give', 'paper_umbrella', 5);
  await goTo(page, 12, 8);
  type Throw = { ms: number; speed: number; skipped: boolean };
  const catchOne = async (pressA: boolean) => {
    await pf(page, 'forceEncounter', 'peanut', 3);
    await stepIntoGrass(page);
    await waitScene(page, 'battle');
    await pf(page, 'lucky', true); // 一定收服：每次都是同樣的探頭次數，才比得了時間
    expect(await battleTurn(page)).toBe('command');
    const bag = (await game(page)).bag;
    const idx = Object.keys(bag).filter((k) => bag[k] > 0).indexOf('paper_umbrella');
    await tap(page, 'right'); await tap(page, 'confirm'); await page.waitForTimeout(80);
    for (let k = 0; k < 4; k++) { await tap(page, 'up'); await tap(page, 'left'); }
    for (let k = 0; k < Math.floor(idx / 2); k++) await tap(page, 'down');
    if (idx % 2) await tap(page, 'right');
    await tap(page, 'confirm');
    if (pressA) {
      await expect.poll(async () => ((await snap(page)) as unknown as { throwing: boolean }).throwing, { timeout: 15000, intervals: [50] }).toBe(true);
      await tap(page, 'confirm');
    }
    let t: Throw | null = null;
    await expect.poll(async () => {
      const s = (await snap(page)) as unknown as { throwing: boolean; lastThrow: Throw | null } | null;
      if (s && !s.throwing && s.lastThrow?.ms) t = s.lastThrow;
      return !!t;
    }, { timeout: 20000, intervals: [100] }).toBe(true);
    await pf(page, 'lucky', false);
    // 收服之後的訊息（加入隊伍、經驗值）按確認；要學新招就不學
    for (let k = 0; k < 80 && (await pf(page, 'scene')) === 'battle'; k++) {
      await tap(page, (await snap(page))?.phase === 'learn' ? 'cancel' : 'confirm');
      await page.waitForTimeout(120);
    }
    await waitScene(page, 'overworld');
    await clearDialog(page); await waitFree(page);
    return t!;
  };
  const first = await catchOne(false);
  const second = await catchOne(false);
  const third = await catchOne(true);
  console.log(`撐傘動畫：第一次 ${first.ms} 毫秒、第二次 ${second.ms} 毫秒、按 A 快轉 ${third.ms} 毫秒`);
  expect(first.speed, '第一次收服：原本的速度').toBe(1);
  expect(second.speed, '收服過以後：快 1.5 倍').toBe(1.5);
  expect(second.ms, `第二次（${second.ms} 毫秒）比第一次（${first.ms} 毫秒）短`).toBeLessThan(first.ms * 0.85);
  expect(third.skipped, '按 A 快轉').toBe(true);
  expect(third.ms, `按 A 快轉（${third.ms} 毫秒）不到第一次的一半`).toBeLessThan(first.ms * 0.5);
  expect((await game(page)).party.length, '三隻都收到了').toBe(4);
});

test('收服時隊伍滿了：問誰去島獸之家，選了就換進隊伍；阿橘不能選', async ({ page }) => {
  await newGame(page, 3);
  for (const sp of ['wanglai', 'kite', 'tung']) await pf(page, 'addMon', sp, 5);
  await pf(page, 'give', 'paper_umbrella', 5);
  await goTo(page, 12, 8);
  await pf(page, 'forceEncounter', 'peanut', 3);
  await stepIntoGrass(page);
  await waitScene(page, 'battle');
  await pf(page, 'lucky', true); // 一定收服（測的是收服之後）
  let ph = '';
  for (let turn = 0; turn < 10; turn++) {
    ph = await battleTurn(page);
    if (ph === 'home' || ph === 'left') break;
    if (ph === 'done' || ph === 'learn') { await tap(page, 'cancel'); continue; }
    const bag = (await game(page)).bag;
    const idx = Object.keys(bag).filter((k) => bag[k] > 0).indexOf('paper_umbrella');
    await tap(page, 'right'); await tap(page, 'confirm'); await page.waitForTimeout(80);
    for (let k = 0; k < 4; k++) { await tap(page, 'up'); await tap(page, 'left'); }
    for (let k = 0; k < Math.floor(idx / 2); k++) await tap(page, 'down');
    if (idx % 2) await tap(page, 'right');
    await tap(page, 'confirm');
  }
  expect(ph, '隊伍滿了收服：問誰去島獸之家').toBe('home');
  const items = (await snap(page)).menuItems!;
  expect(items.map((m) => m.label.split('　')[0])).toEqual(['橘貓', '旺來仔', '風吹仔', '油桐仔', '土豆仔（新來的）']);
  expect(items[0].disabled, '阿橘不能選').toBe(true);
  expect((await snap(page)).menu, '游標一開始在新來的（按取消也是新來的去）').toBe(4);
  await tap(page, 'up'); await tap(page, 'right'); // 三欄：第一列第三個＝風吹仔
  await expect.poll(async () => (await snap(page)).menu).toBe(2);
  await tap(page, 'confirm');
  await pf(page, 'lucky', false);
  await waitScene(page, 'overworld');
  await waitDialog(page, '土豆仔加入隊伍了！風吹仔去島獸之家休息。', 15000);
  await clearDialog(page);
  const g = await full(page);
  expect(g.party.map((m) => m.species)).toEqual(['orange_cat', 'wanglai', 'peanut', 'tung']);
  expect(g.storage.map((m) => m.species)).toEqual(['kite']);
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
    await waitIntro(page);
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
    // 標題：選單直接點，方向鍵和 B 收起來（v1.1.5 盲測：B 擋到標題圖）；A 留著
    await expect(page.locator('#dpad')).toBeHidden();
    await expect(page.locator('.ab .b')).toBeHidden();
    await expect(page.locator('#menuBtn'), '右上角「選單」留著：全螢幕、加入主畫面的說明在裡面').toBeVisible();
    // 載入用的 class 都拿掉了：畫布看得到、按鍵出來了（index.html 一開始帶 booting、prepaint）
    expect(await page.evaluate(() => document.documentElement.className)).not.toMatch(/booting|prepaint/);
    expect(await page.locator('#game canvas').evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
    expect(alphaOf(await page.locator('.ab .a').evaluate((el) => getComputedStyle(el).backgroundColor))).toBeLessThan(0.5);

    // 標題按 A 開始，A 翻開場對話
    await holdPad(page, '.ab .a', 0.5, 0.5, 60);
    await waitScene(page, 'overworld');
    await waitIntro(page);
    for (let i = 0; i < 24 && (await snap(page)).dialog; i++) { await holdPad(page, '.ab .a', 0.5, 0.5, 60); await page.waitForTimeout(120); }
    await waitFree(page);
    for (const sel of ['#dpad', '.ab .a', '.ab .b']) {
      const b = (await page.locator(sel).boundingBox())!;
      expect(b.x >= 0 && b.y >= 0 && b.x + b.width <= 844 && b.y + b.height <= 390, `${sel} 在畫面內`).toBe(true);
    }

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

  // 12/07 Steve 的 iPhone：商店裡方向鍵快按兩下，整頁「突然變大」（瀏覽器的點兩下放大），轉直再橫才復原（src/zoomGuard.ts）
  test('不會被整頁放大：按鍵的 touchstart 取消預設動作、真的手指按也照樣能玩、兩指捏不放大', async ({ page }) => {
    await page.goto('/?new=1&seed=11&nostart=1');
    await waitScene(page, 'title');
    expect(await page.evaluate(() => document.querySelector('meta[name="viewport"]')!.getAttribute('content'))).toMatch(/maximum-scale=1, user-scalable=no/);
    await page.evaluate(() => {
      const w = window as unknown as { __ts: [string, boolean][] };
      w.__ts = [];
      // 掛在 window：按鍵自己的處理跑完才記，看得到有沒有取消預設動作
      window.addEventListener('touchstart', (e) => w.__ts.push([(e.target as Element).closest('#dpad, .a, .b, canvas')?.matches('canvas') ? 'canvas' : (e.target as Element).closest('#dpad') ? 'dpad' : (e.target as Element).closest('.a') ? 'A' : 'B', e.defaultPrevented]));
    });
    const center = async (sel: string, fy = 0.5) => { const b = (await page.locator(sel).boundingBox())!; return [b.x + b.width / 2, b.y + b.height * fy] as const; };
    // 真的手指（touch 事件，不是只有 pointer）按 A：標題開始、翻完開場對話
    const [ax, ay] = await center('.ab .a');
    await page.touchscreen.tap(ax, ay);
    await waitScene(page, 'overworld');
    await waitIntro(page);
    for (let i = 0; i < 24 && (await snap(page)).dialog; i++) { await page.touchscreen.tap(ax, ay); await page.waitForTimeout(150); }
    await waitFree(page);
    // 手指按住方向鍵下（真的 touch 事件）：走得動
    const cdp = await page.context().newCDPSession(page);
    const before = await snap(page);
    const [dx, dy] = await center('#dpad', 0.88);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: dx, y: dy, id: 5 }] });
    await page.waitForTimeout(520);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(async () => (await pf<{ moving: boolean }>(page, 'snapshot')).moving).toBe(false);
    expect((await snap(page)).y, '方向鍵用手指按得動').toBeGreaterThan(before.y);
    // 方向鍵快點兩下（商店裡往下移兩格的按法）
    for (let i = 0; i < 2; i++) { await page.touchscreen.tap(dx, dy); await page.waitForTimeout(120); }
    await page.touchscreen.tap(420, 90); // 畫布：Phaser 自己取消
    const ts = await page.evaluate(() => (window as unknown as { __ts: [string, boolean][] }).__ts);
    for (const k of ['A', 'dpad', 'canvas']) expect(ts.some(([t]) => t === k), `有點到 ${k}`).toBe(true);
    expect(ts.filter(([, p]) => !p), '每一下的預設動作都取消了（不會被當成點兩下放大）').toEqual([]);
    expect(await page.evaluate(() => visualViewport!.scale)).toBe(1);

    // 兩指捏（瀏覽器的縮放手勢）：方向鍵上、A 上、地圖上都不放大
    for (const [x, y] of [[dx, dy], [ax, ay], [420, 120]]) {
      await cdp.send('Input.synthesizePinchGesture', { x, y, scaleFactor: 2, gestureSourceType: 'touch' });
      await page.waitForTimeout(300);
      expect(await page.evaluate(() => visualViewport!.scale), `在 ${Math.round(x)},${Math.round(y)} 捏`).toBe(1);
    }

  });

  test('萬一還是被放大了：上方出現怎麼縮回來的提示，照正常大小、在看得到的範圍裡', async ({ page }) => {
    // iPhone 的 Safari 不理 viewport 的「不准縮放」：讓這行改不動，才模擬得出放大
    await page.addInitScript(() => {
      const d = Object.getOwnPropertyDescriptor(HTMLMetaElement.prototype, 'content')!;
      Object.defineProperty(HTMLMetaElement.prototype, 'content', { configurable: true, get: d.get, set(v: string) { if ((this as HTMLMetaElement).name !== 'viewport') d.set!.call(this, v); } });
    });
    await page.goto('/?new=1&seed=11&nostart=1');
    await waitScene(page, 'title');
    await expect(page.locator('#zoomed')).toBeHidden();
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1.6 });
    await expect(page.locator('#zoomed')).toBeVisible();
    const z = await page.evaluate(() => {
      const r = document.getElementById('zoomed')!.getBoundingClientRect(), v = visualViewport!;
      return { left: r.left - v.offsetLeft, right: v.offsetLeft + v.width - r.right, top: r.top - v.offsetTop, screenH: r.height * v.scale, scale: v.scale };
    });
    expect(z.scale).toBeCloseTo(1.6, 2);
    expect(z.left, '提示在看得到的範圍裡（左）').toBeGreaterThan(0);
    expect(z.right, '提示在看得到的範圍裡（右）').toBeGreaterThan(0);
    expect(z.top).toBeGreaterThanOrEqual(0);
    expect(z.screenH, '螢幕上看起來是正常大小（約 40 px 高）').toBeLessThan(48);
    await page.screenshot({ path: test.info().outputPath('zoomed_hint.png') });
    expect(await page.evaluate(() => document.documentElement.classList.contains('pagezoom'))).toBe(true);
    await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1 });
    await expect(page.locator('#zoomed')).toBeHidden();

    // 放大以後要捏得回來（12/11 Codex：以前放大後畫布、按鍵還是擋著手勢，提示叫人捏卻可能捏不回來）。
    // 上面那種放大是模擬器硬設的，捏不動；這裡先暫時拿掉畫布的防護、真的用兩指放大（等於 Safari 沒擋住），再看捏不捏得回來
    type Hooks = { __pf: { touchCapture: () => boolean | null; setTouchCapture: (on: boolean) => void } };
    const capture = () => page.evaluate(() => (window as unknown as Hooks).__pf.touchCapture());
    expect(await capture(), '平常 Phaser 取消畫布上的觸控').toBe(true);
    const [cx, cy] = await page.evaluate(() => [innerWidth / 2, innerHeight / 2]);
    await page.evaluate(() => { (window as unknown as Hooks).__pf.setTouchCapture(false); document.getElementById('game')!.style.touchAction = 'auto'; });
    await cdp.send('Input.synthesizePinchGesture', { x: cx, y: cy, scaleFactor: 1.8, gestureSourceType: 'touch' });
    await expect.poll(() => page.evaluate(() => visualViewport!.scale)).toBeGreaterThan(1.5);
    await page.evaluate(() => { document.getElementById('game')!.style.touchAction = ''; }); // 防護放回去，接下來靠「放大了就不擋」
    await expect(page.locator('#zoomed')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.classList.contains('pagezoom'))).toBe(true);
    expect(await capture(), '放大時 Phaser 不取消畫布上的觸控').toBe(false);
    // 對照：照舊擋著（v1.1.33 以前的樣子）就捏不回來，證明這個測試抓得到
    await page.evaluate(() => { (window as unknown as Hooks).__pf.setTouchCapture(true); document.getElementById('game')!.style.touchAction = 'none'; });
    await cdp.send('Input.synthesizePinchGesture', { x: 150, y: 80, scaleFactor: 0.5, gestureSourceType: 'touch' });
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => visualViewport!.scale), '舊的樣子捏不回來').toBeGreaterThan(1.5);
    await page.evaluate(() => { (window as unknown as Hooks).__pf.setTouchCapture(false); document.getElementById('game')!.style.touchAction = ''; });
    // 捏的位置在左上的畫布：Chromium 模擬的往內捏放在畫面正中間會失敗（沒防的普通網頁也一樣），150,80 普通網頁捏得回來
    await cdp.send('Input.synthesizePinchGesture', { x: 150, y: 80, scaleFactor: 0.5, gestureSourceType: 'touch' });
    await expect.poll(() => page.evaluate(() => visualViewport!.scale), { message: '兩指在畫布上捏得回來' }).toBeLessThan(1.05);
    await expect(page.locator('#zoomed')).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.classList.contains('pagezoom'))).toBe(false);
    expect(await capture(), '縮回來以後照舊取消').toBe(true);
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

/** 最長的幾句對話：字打完以後沒有超出對話框 */
async function longLinesFit(page: Page) {
  await page.goto('/?new=1&seed=13&nostart=1&skiptitle=1');
  await waitScene(page, 'overworld');
  await waitIntro(page);
  await clearDialog(page);
  const longest = [
    // v1.1 Codex review：640×360 上這句排成三行剛好滿寬，畫面又換一次行，多一行空白、「衝」掉到框外
    '阿明：「風是一陣一陣的。看到紙片飛起來就是要來了，先躲到旁邊，等它過了再衝！」',
    '廟公：「說不定就是早上那陣怪風。海邊和山上也有小獸被吹走，這些帶著路上用。」',
    '廟公：「這個漩渦……老一輩的人說，大風颱來之前，會先掉一陣『風颱仔』下來。」',
    '謝謝你試玩！颱風還沒到，海邊和山上的島獸還在等你。下一版見！',
    '這個瀏覽器不讓網頁存資料（可能是無痕模式，或儲存空間滿了）。可以繼續玩，但關掉網頁進度就不見了。',
    // v1.1.32 選單「島獸」：山上茶園什麼都還沒遇過、山泉還沒流出來的時候最長
    '還沒遇過 6 種：到高草叢、油桐樹下的草叢、曬柿場邊的草叢走走看。另外 1 種現在還沒出來。',
  ];
  for (const line of longest) {
    // say 只在地圖空著的時候才接（劇情中插話會卡住劇情），接到為止
    await expect.poll(() => pf(page, 'say', [line])).toBe(true);
    await waitDialog(page, line.slice(0, 4));
    await tap(page, 'confirm'); // 先顯示完整句子
    await page.waitForTimeout(200);
    const r = await page.evaluate(() => (window as any).__pf.dialogRect());
    expect(r.text.y + r.text.h, `「${line.slice(0, 8)}…」沒有超出對話框下緣`).toBeLessThanOrEqual(r.y + r.h - 8);
    expect(r.text.x + r.text.w, `「${line.slice(0, 8)}…」沒有超出對話框右緣`).toBeLessThanOrEqual(r.x + r.w);
    await clearDialog(page);
  }
}

test.describe('小手機橫放（667×375）', () => {
  test.use({ viewport: { width: 667, height: 375 }, isMobile: true, hasTouch: true });
  test('對話框避開兩邊的按鈕', async ({ page }) => {
    await page.goto('/?new=1&seed=13&nostart=1&skiptitle=1');
    await waitScene(page, 'overworld');
    await waitIntro(page);
    const box = await page.evaluate(() => (window as any).__pf.dialogRect());
    const cv = (await page.locator('#game canvas').boundingBox())!;
    const k = cv.width / box.canvasW;
    const d = (await page.locator('#dpad').boundingBox())!;
    const b = (await page.locator('.ab .b').boundingBox())!;
    expect(box.x * k, '對話框左邊在方向鍵右邊').toBeGreaterThan(d.x + d.width);
    expect((box.x + box.w) * k, '對話框右邊在 B 鍵左邊').toBeLessThan(b.x);
  });

  test('最長的幾句對話放大字以後還排得進對話框', async ({ page }) => { await longLinesFit(page); });

  // v1.1.27 招式說明多了相剋那行，小手機要 7 行：縮到 70% 也掉到框外。現在放不下時說明框往上長；回到指令就縮回來
  test('招式說明整段在說明框裡（最長的說明、相剋分兩段）', async ({ page }) => {
    await newGame(page, 11);
    await pf(page, 'setMoves', ['zoomies', 'tea_mist', 'groom', 'tangle']);
    await goTo(page, 12, 8);
    await pf(page, 'forceEncounter', 'peanut', 5);
    await stepIntoGrass(page);
    await waitScene(page, 'battle');
    expect(await battleTurn(page)).toBe('command');
    await tap(page, 'confirm'); // 招式
    // 招式格子：0 左上、1 右上、2 左下、3 右下
    for (const [key, want] of [[null, '平：打誰都一樣'], ['right', '打風、雨減半'], ['down', '不會造成傷害'], ['left', '不會造成傷害']] as const) {
      if (key) await tap(page, key);
      await expect.poll(async () => (await snap(page)).prompt ?? '').toContain(want);
      const s = await snap(page);
      expect(s.promptOver!, `「${s.prompt}」超出框`).toBeLessThanOrEqual(0);
    }
    await tap(page, 'up'); await tap(page, 'right'); // 回到茶園起霧
    await expect.poll(async () => (await snap(page)).prompt ?? '').toContain('打風、雨減半');
    expect((await snap(page)).promptGrow, '茶園起霧要 7 行：說明框往上長').toBeGreaterThan(0);
    await tap(page, 'cancel');
    await expect.poll(async () => (await snap(page)).prompt ?? '').toContain('要做什麼');
    expect((await snap(page)).promptGrow, '回到指令：說明框縮回來').toBe(0);
  });
});

test.describe('最小的手機橫放（640×360）', () => {
  test.use({ viewport: { width: 640, height: 360 }, isMobile: true, hasTouch: true });
  test('最長的幾句對話排得進對話框', async ({ page }) => { await longLinesFit(page); });
});

test.describe('手機拿直的（390×844）', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test('提示轉成橫的', async ({ page }) => {
    await page.goto('/?new=1&seed=14&nostart=1');
    await waitScene(page, 'title');
    await expect(page.locator('#rotate')).toBeVisible();
    await expect(page.locator('#rotate')).toContainText('轉成橫的');
    // 12/06 iPhone 直拿就當掉：直拿時畫布照橫的排（不被撐成直條，省顯示記憶體）；轉成橫的以後撐滿整個螢幕，遊戲照常
    const canvas = () => page.evaluate(() => { const c = document.querySelector('#game canvas') as HTMLCanvasElement; return { w: c.width, h: c.height, cw: c.clientWidth, ch: c.clientHeight }; });
    const tall = await canvas();
    expect(tall.h, `直拿時畫布 ${tall.w}×${tall.h}`).toBeLessThanOrEqual(tall.w);
    await page.setViewportSize({ width: 844, height: 390 });
    await expect.poll(async () => (await canvas()).cw, { timeout: 5000 }).toBe(844);
    const wide = await canvas();
    expect(wide.ch).toBe(390);
    expect(wide.w / wide.h).toBeCloseTo(844 / 390, 1);
    await expect(page.locator('#rotate')).toBeHidden();
    expect(await page.evaluate(() => (window as unknown as { __pf: { scene: () => string } }).__pf.scene())).toBe('title');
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
  test.setTimeout(90_000); // 3 倍像素密度、2 倍畫布，開場最慢
  for (const look of ['a', 'b', 'c', 'd']) {
    test(`?look=${look} 進得了地圖、換對圖`, async ({ page }) => {
      await page.goto(`/?new=1&seed=5&skiptitle=1&nostart=1&look=${look}`);
      await waitScene(page, 'overworld');
      await waitIntro(page);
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

// v0.2 看懂度提示（研究第三節第 4 項）：「…」泡泡、A 鍵旁的字、高草叢蓋住腳
test.describe('看懂度提示（手機橫放）', () => {
  test.use({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
  type Snap = { x: number; y: number; dialog: string | null; act: string | null; spots: string[]; npcs: { id: string; bubble: boolean }[]; grass: { hero: boolean; cat: boolean } };
  const bubble = (s: Snap, id: string) => s.npcs.find((n) => n.id === id)?.bubble;

  test('靠近才浮「…」、A 鍵旁寫按了會做什麼、對話時全部藏起來', async ({ page }) => {
    // 平常約 38 秒（村子東走到西）；電腦忙的時候超過 60 秒（v1.1.5 完整試玩負載 26 時逾時）
    test.setTimeout(120_000);
    await page.goto('/?new=1&skiptitle=1&seed=5&encounters=0');
    await waitScene(page, 'overworld');
    await page.locator('.start button').click().catch(() => {});
    await waitIntro(page);
    let s = await snap(page) as unknown as Snap;
    expect(bubble(s, 'grandma'), '開場對話時不浮泡泡').toBe(false);
    expect(s.act).toBe(null);
    await clearDialog(page);
    await waitFree(page);
    // 出生點 (23,6)：阿嬤在右邊一格、阿嬤家門在上面一格
    s = await snap(page) as unknown as Snap;
    expect(bubble(s, 'grandma')).toBe(true);
    expect(s.spots).toContain('23,5');
    await tap(page, 'up');
    await expect.poll(async () => (await snap(page) as unknown as Snap).act).toBe('看看');
    await expect(page.locator('#actLabel')).toBeVisible();
    await expect(page.locator('#actLabel')).toHaveText('看看');
    await tap(page, 'right');
    await expect.poll(async () => (await snap(page) as unknown as Snap).act).toBe('找阿嬤');
    await expect(page.locator('#actLabel')).toHaveText('找阿嬤');
    // 字在 A 的正上方，不在 B 上面（v1.1.11 盲測 Codex：浮在 B 正上方，會猶豫按哪顆）
    const lab = (await page.locator('#actLabel').boundingBox())!, ka = (await page.locator('.ab .a').boundingBox())!, kb = (await page.locator('.ab .b').boundingBox())!;
    expect(lab.y + lab.height, '字在 A 上面').toBeLessThanOrEqual(ka.y);
    expect(lab.x < ka.x + ka.width / 2 && lab.x + lab.width > ka.x + ka.width / 2, '字在 A 正上方（蓋過 A 的中線）').toBe(true);
    expect(lab.x + lab.width <= kb.x || lab.x >= kb.x + kb.width || lab.y + lab.height <= kb.y - 4, '不疊在 B 的正上方').toBe(true);
    expect(lab.x + lab.width, '沒有超出畫面右邊').toBeLessThanOrEqual(page.viewportSize()!.width);
    // 走到商店門口：阿嬤太遠，泡泡收起來；商店門浮泡泡、A 鍵寫「買東西」
    await goTo(page, 6, 6);
    await tap(page, 'up');
    await expect.poll(async () => (await snap(page) as unknown as Snap).act).toBe('買東西');
    s = await snap(page) as unknown as Snap;
    expect(bubble(s, 'grandma')).toBe(false);
    expect(s.spots).toEqual(['6,5']);
    // 招牌：按 A 看，對話時泡泡和 A 鍵的字都藏起來
    await goTo(page, 9, 6);
    await tap(page, 'up');
    await expect.poll(async () => (await snap(page) as unknown as Snap).act).toBe('看看');
    // 柑仔店的泡泡四步內就浮（v0.6：從路上走過就看得出能買東西）
    expect((await snap(page) as unknown as Snap).spots).toContain('6,5');
    await tap(page, 'confirm');
    await waitDialog(page, '招牌');
    s = await snap(page) as unknown as Snap;
    expect([s.act, s.spots]).toEqual([null, []]);
    await expect(page.locator('#actLabel')).toBeHidden();
    await clearDialog(page);
    await waitFree(page);
    // 面對空地：不寫字
    await tap(page, 'down');
    await expect.poll(async () => (await snap(page) as unknown as Snap).act).toBe(null);
    await expect(page.locator('#actLabel')).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('高草叢：走進去腳被蓋住，貓跟進來也是，走出來恢復', async ({ page }) => {
    await page.goto('/?new=1&skiptitle=1&seed=5&encounters=0');
    await waitScene(page, 'overworld');
    await page.locator('.start button').click().catch(() => {});
    await waitIntro(page);
    await clearDialog(page);
    await waitFree(page);
    await goTo(page, 12, 8);
    let s = await snap(page) as unknown as Snap;
    expect(s.grass).toEqual({ hero: false, cat: false });
    await walk(page, 'down');
    s = await snap(page) as unknown as Snap;
    expect(s.grass, '主角在草叢、貓還在路上').toEqual({ hero: true, cat: false });
    await walk(page, 'right');
    s = await snap(page) as unknown as Snap;
    expect(s.grass, '貓也跟進草叢').toEqual({ hero: true, cat: true });
    await walk(page, 'up');
    s = await snap(page) as unknown as Snap;
    expect(s.grass.hero, '走出草叢').toBe(false);
    expect(errors).toEqual([]);
  });
});

test('颱風倒數：打贏阿明、石獅仔回座後，換地圖天色一段比一段陰', async ({ page }) => {
  await newGame(page, 4, '&encounters=0');
  expect((await snap(page) as unknown as { weather: number }).weather).toBe(0);
  await pf(page, 'flag', 'beat_ming');
  await warp(page, 'bamboo_path', 2, 8);
  expect((await snap(page) as unknown as { weather: number }).weather).toBe(1);
  await pf(page, 'flag', 'beat_lion');
  await warp(page, 'village_road', 15, 7);
  expect((await snap(page) as unknown as { weather: number }).weather).toBe(2);
  expect(errors).toEqual([]);
});

// v0.3：音效全部程式合成。每個都要真的有聲音、不爆音、不拖太長（不用耳朵也能抓到參數打錯）
test('音效：每個都有聲音、不爆音、不拖太長', async ({ page }) => {
  await newGame(page, 1);
  const r = (await pf(page, 'sfxCheck')) as Record<string, { peak: number; rms: number; seconds: number }>;
  expect(Object.keys(r).length).toBeGreaterThanOrEqual(14);
  for (const [n, m] of Object.entries(r)) {
    expect(m.peak, `${n} 要有聲音`).toBeGreaterThan(0.03);
    expect(m.peak, `${n} 不能爆音`).toBeLessThan(0.98);
    expect(m.seconds, `${n} 不拖太長（含餘音和殘響）`).toBeLessThan(2.5);
  }
});

// v1.1.12：風雨的環境音也是程式合成。要聽得到、不爆音；燈塔頂最大，其他依序小（實際比配樂小幾 dB 量在 src/ambience.ts）
test('風雨的環境音：每個強度都有聲音、不爆音，燈塔頂最大', async ({ page }) => {
  await newGame(page, 1);
  const r = (await pf(page, 'ambCheck')) as Record<string, { peak: number; rms: number }>;
  expect(Object.keys(r).sort()).toEqual(['breeze', 'drizzle', 'indoor', 'rain', 'storm']);
  for (const [n, m] of Object.entries(r)) {
    expect(m.rms, `${n} 要有聲音`).toBeGreaterThan(0.005);
    expect(m.peak, `${n} 不能爆音`).toBeLessThan(0.6);
  }
  // 只比最大的那個：雨是高頻，RMS 小但耳朵聽起來比較大（量 LUFS 才準，量法寫在 src/ambience.ts）
  for (const n of ['breeze', 'drizzle', 'indoor', 'rain']) expect(r.storm.rms, `燈塔頂比 ${n} 大`).toBeGreaterThan(r[n].rms);
});

test('打到的時候有音效（記錄下來的音效名稱）', async ({ page }) => {
  await newGame(page, 11);
  await goTo(page, 12, 8);
  await pf(page, 'forceEncounter');
  await stepIntoGrass(page);
  await waitScene(page, 'battle');
  expect(await battleTurn(page)).toBe('command');
  await tap(page, 'confirm'); // 戰鬥
  await tap(page, 'confirm'); // 第一招
  await expect.poll(async () => ((await snap(page)).sfx ?? []).filter((x) => x.startsWith('hit') || x === 'miss').length, { timeout: 15000 }).toBeGreaterThan(0);
});

// 12/04 全套試玩抓到：打完戰鬥連按確認，最後一下剛好落在回地圖的那一刻，回來的第一句話直接被跳掉
test('打完戰鬥連按確認：回地圖的第一句話不會被跳掉', async ({ page }) => {
  await newGame(page, 12);
  await goTo(page, 12, 8);
  await pf(page, 'weaken');
  await pf(page, 'forceEncounter');
  await stepIntoGrass(page);
  await waitScene(page, 'battle');
  expect(await battleTurn(page)).toBe('command');
  await tap(page, 'confirm'); await tap(page, 'confirm'); // 招式 → 第一招（體力 1，會輸）
  // 一直連按，直到回到地圖之後再多按 0.15 秒
  let back = 0;
  for (let i = 0; i < 400; i++) {
    await pf(page, 'tap', 'confirm');
    await page.waitForTimeout(50);
    if ((await pf(page, 'scene')) === 'overworld' && !back) back = Date.now();
    if (back && Date.now() - back > 150) break;
  }
  expect(back, '有回到地圖').toBeGreaterThan(0);
  await waitDialog(page, '眼前一片黑', 3000);
});

// v1.0 Codex review 第 1 條：片尾看到一半關掉網頁，讀檔要接回片尾；看完片尾換地圖，不能重演隔天早上
test('片尾看到一半重新整理：接回片尾；看完換地圖不會重演隔天早上', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await newGame(page, 21);
  for (const f of ['beat_ming', 'beat_lion', 'day2', 'sea_door', 'door_open', 'calm_fengtai', 'sent_off', 'storm_night', 'page5', 'page5_drawn']) await pf(page, 'flag', f, true);
  await warp(page, 'village_road', 22, 6);
  void pf(page, 'run', 'morning_end');
  await expect.poll(async () => { const s = await snap(page); if (s?.dialog) await tap(page, 'confirm'); return pf(page, 'scene'); }, { timeout: 20000 }).toBe('credits');
  await page.waitForTimeout(1500);
  // 看到一半：重新整理（存檔裡記著還欠一次片尾）
  await page.goto('/?skiptitle=1');
  await waitScene(page, 'credits');
  expect(((await snap(page)) as unknown as { from: string }).from, '讀檔接回片尾，看完回村子').toBe('game');
  await expect.poll(async () => { if ((await pf(page, 'scene')) !== 'credits') return 'left'; await tap(page, 'confirm'); return 'rolling'; }, { timeout: 60000, intervals: [400] }).toBe('left');
  await waitScene(page, 'overworld');
  await waitDialog(page, '島獸都還在', 20000);
  await clearDialog(page); await waitFree(page);
  let g = await game(page);
  expect(g.pending, '待辦清掉了').toBeUndefined();
  expect(g.flags.credits_owed ?? false).toBe(false);
  // 換地圖再回來：不會再演「天亮了」
  await warp(page, 'temple_square', 4, 8);
  await warp(page, 'village_road', 22, 7);
  await page.waitForTimeout(1500);
  expect((await snap(page)).dialog ?? '', '沒有重演隔天早上').not.toContain('天亮了');
  // 再重新整理：直接回村子，不會又進片尾
  await page.goto('/?skiptitle=1');
  await waitScene(page, 'overworld');
  await page.waitForTimeout(1200);
  expect(await pf(page, 'scene')).toBe('overworld');
  g = await game(page);
  expect(g.flags.finished).toBe(true);
  expect(errors).toEqual([]);
});

// v1.0 Codex review 第 2 條：「減少動態」的片尾一段一段換；按過 A 以後還是會自己往下換，換完回標題
test('減少動態的片尾：按一下 A 以後照樣自己往下換，最後回標題', async ({ page }) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await newGame(page, 22);
  await pf(page, 'flag', 'finished', true);
  await pf(page, 'save');
  await page.goto('/');
  await waitScene(page, 'title');
  await tap(page, 'down'); await tap(page, 'down'); await tap(page, 'confirm');
  await waitScene(page, 'credits');
  type Cred = { index: number; of: number; paged: boolean };
  const c0 = (await snap(page)) as unknown as Cred;
  expect(c0.paged).toBe(true);
  await tap(page, 'confirm');
  const i1 = ((await snap(page)) as unknown as Cred).index;
  expect(i1).toBe(c0.index + 1);
  // 不再按：3 秒內自己換到下一段
  await expect.poll(async () => ((await snap(page)) as unknown as Cred).index, { timeout: 5000 }).toBeGreaterThan(i1);
  await waitScene(page, 'title', 60000);
  expect(errors).toEqual([]);
});

// v1.1：走路動畫（Steve：「人物跟貓走路的時候感覺沒有走路的動作，只有貼圖晃動」）
/** 在頁面裡每一格畫面記一次主角、阿橘在走第幾格（從外面一直截圖太慢，會漏掉）。
 *  開始走以後記滿 frames 格才停：原本記 650 毫秒，機器忙（負載 25）的時候只記到 6–9 格，測試時過時不過（12/06） */
async function sampleWalk(page: Page, dir: string, frames: number) {
  await pf(page, 'press', dir);
  const rows = await page.evaluate(async (need) => {
    const out: { moving: boolean; hero: number; cat: number }[] = [];
    const end = performance.now() + 15000;
    let first = -1;
    while (performance.now() < end) {
      await new Promise((r) => requestAnimationFrame(r));
      const s = (window as unknown as { __pf: { snapshot(): { moving: boolean; heroFrame: number; catFrame: number } } }).__pf.snapshot();
      out.push({ moving: s.moving, hero: s.heroFrame, cat: s.catFrame });
      if (first < 0 && s.moving) first = out.length - 1;
      if (first >= 0 && out.length - first >= need) break;
    }
    return out;
  }, frames);
  await pf(page, 'release', dir);
  return rows;
}
for (const reduced of [false, true]) {
  test(`走路動畫：四格輪流換腳，連續走不會閃回站姿，停下來站好${reduced ? '（減少動態也照樣換腳）' : ''}`, async ({ page }) => {
    if (reduced) await page.emulateMedia({ reducedMotion: 'reduce' });
    await newGame(page, 4);
    await warp(page, 'temple_square', 8, 10);
    const rows = await sampleWalk(page, 'right', 36); // 一般速度 650 毫秒大約 36 格
    const start = rows.findIndex((r) => r.moving);
    expect(start, '有開始走').toBeGreaterThanOrEqual(0);
    // 第一次更新還沒換格，之後一路走到放開為止
    const walking = rows.slice(start + 2, rows.length - 3);
    expect(walking.length).toBeGreaterThan(10);
    expect(new Set(walking.map((r) => r.hero)), '主角四格都有出現（站姿以外的三格）').toEqual(new Set([1, 2, 3]));
    expect(walking.filter((r) => r.hero === 0).length, '連續走路時不會閃回站姿').toBe(0);
    expect(new Set(walking.map((r) => r.cat)).size, '阿橘也在換腳').toBeGreaterThan(1);
    await waitFree(page);
    await page.waitForTimeout(200);
    const s = await snap(page) as unknown as { heroFrame: number; catFrame: number; x: number };
    expect([s.heroFrame, s.catFrame], '停下來換回站姿').toEqual([0, 0]);
    expect(s.x).toBeGreaterThan(9);
  });
}

// v1.1：前景（Steve 12/05 截圖：主角站在電線桿上、貼在大樹上）
test('前景：走到電線桿北邊被電線桿擋住，走回前面就不擋；大榕樹旁邊被樹冠擋住', async ({ page }) => {
  await newGame(page, 4);
  const behind = async () => ((await snap(page)) as unknown as { heroBehind: string | null }).heroBehind;
  await warp(page, 'village_road', 1, 7);
  await expect.poll(behind).toBe(null);
  await walk(page, 'right'); // (2,7)：電線桿在第 8 列，主角在它北邊
  await waitFree(page);
  await expect.poll(behind).toBe('occ_village_road_pole_left');
  await walk(page, 'left');
  await walk(page, 'down'); // (1,8)：跟電線桿同一列，在前面
  await waitFree(page);
  await expect.poll(behind).toBe(null);
  await warp(page, 'village_road', 10, 2);
  await expect.poll(behind).toBe('occ_village_road_banyan');
});

// v1.1：零用錢（Steve 12/05「那金錢系統呢？」）：把風吹走的東西撿回來還給鄰居
test('零用錢：撿到阿伯的斗笠、還給阿伯拿 150 元，只拿一次', async ({ page }) => {
  await newGame(page, 4);
  await pf(page, 'flag', 'introSeen');
  await warp(page, 'village_road', 2, 12);
  await walk(page, 'left'); // (1,12) 田埂最左邊的斗笠
  await clearDialog(page); // 「撿到一頂斗笠，帶子上用麥克筆寫著『阿伯』。」說完才記下撿到了
  await waitFree(page);
  expect((await game(page)).flags.lost_hat).toBe(true);
  const money0 = (await game(page)).money;
  await goTo(page, 13, 6);
  await walk(page, 'up'); // 阿伯在 (13,5)：撞到就轉向他
  await tap(page, 'confirm');
  await clearDialog(page);
  await waitFree(page);
  let g = await game(page);
  expect(g.flags.lost_hat_back).toBe(true);
  expect(g.money - money0, '還斗笠拿到 150 元').toBe(150);
  await tap(page, 'confirm'); // 再跟阿伯說一次話：不會再給
  await clearDialog(page);
  await waitFree(page);
  g = await game(page);
  expect(g.money - money0, '只給一次').toBe(150);
});

// v1.8 隨身小物（docs/design/v18_隨身小物.md）
test('隨身小物：柑仔店買蚊香，在隊伍裡帶上；買過的寫「已經有了」', async ({ page }) => {
  await newGame(page, 4);
  await pf(page, 'flag', 'introSeen');
  await warp(page, 'village_road', 6, 6);
  await walk(page, 'up'); // 面向店門
  await tap(page, 'confirm');
  await waitDialog(page, '頭家娘');
  await clearDialog(page);
  let items = await menuHas(page, '蚊香');
  const ci = items.findIndex((m) => m.label.startsWith('蚊香'));
  expect(items[ci].label).toBe('蚊香（小物）　250 元');
  const money0 = (await game(page)).money;
  await menuTo(page, ci);
  await tap(page, 'confirm');
  await waitDialog(page, '買了蚊香');
  await clearDialog(page);
  items = await menuHas(page, '蚊香');
  expect(items[ci].sub, '小物只有一個').toBe('已經有了');
  await tap(page, 'cancel'); // 不買了
  await waitDialog(page, '路上小心');
  await clearDialog(page);
  await waitFree(page);
  expect((await game(page)).money).toBe(money0 - 250);
  // 選單 → 隊伍 → 橘貓 → 帶小物
  await tap(page, 'cancel');
  await expect.poll(async () => (await snap(page)).menu).toBe(0);
  await tap(page, 'confirm');
  await menuHas(page, '島獸之家');
  await tap(page, 'confirm');
  await menuHas(page, '帶小物');
  await menuTo(page, 4);
  await tap(page, 'confirm');
  items = await menuHas(page, '蚊香');
  expect(items[0].sub).toBe('沒有人帶');
  await tap(page, 'confirm');
  await waitDialog(page, '帶上了蚊香');
  await clearDialog(page);
  await closeMenus(page);
  expect((await full(page)).party[0].charm).toBe('coil');
});

/** 戰鬥裡用背包的某樣道具（道具選單兩欄，照背包順序找第幾項） */
async function useItem(page: Page, id: string) {
  const bag = (await game(page)).bag;
  const idx = Object.keys(bag).filter((k) => bag[k] > 0).indexOf(id);
  await tap(page, 'right'); await tap(page, 'confirm'); await page.waitForTimeout(80);
  for (let k = 0; k < 4; k++) { await tap(page, 'up'); await tap(page, 'left'); }
  for (let k = 0; k < Math.floor(idx / 2); k++) await tap(page, 'down');
  if (idx % 2) await tap(page, 'right');
  await tap(page, 'confirm');
}

/** 出一招，記下這回合跳出來的每一句，直到回到選指令或戰鬥結束 */
async function moveAndCollect(page: Page, stop: (t: string) => boolean) {
  const seen: string[] = [];
  await tap(page, 'confirm'); await page.waitForTimeout(80); await tap(page, 'confirm');
  for (const end = Date.now() + 20000; Date.now() < end;) {
    if ((await pf(page, 'scene')) !== 'battle') break;
    const s = await snap(page);
    if (s?.dialog && !seen.includes(s.dialog)) seen.push(s.dialog);
    if (s?.dialog && stop(s.dialog)) break;
    if (s?.phase === 'command' && !s.dialog && seen.length) break;
    await page.waitForTimeout(100);
  }
  return seen;
}

test('隨身小物：竹林死路撿到香包；帶著打野生的，最後一下留 1 點，撐傘收服', async ({ page }) => {
  await newGame(page, 5);
  await pf(page, 'flag', 'introSeen');
  await warp(page, 'bamboo_path', 5, 11);
  await walk(page, 'down'); // (5,12) 地上的小布包
  await waitDialog(page, '藍色的小布包');
  await clearDialog(page);
  await waitFree(page);
  let g = await game(page);
  expect(g.charms).toEqual(['sachet']);
  expect(g.flags.charm_sachet, '撿完從地上拿走').toBe(true);
  await pf(page, 'charm', 'sachet');
  await pf(page, 'boost', 25);
  await pf(page, 'give', 'paper_umbrella', 3);
  await warp(page, 'bamboo_path', 5, 11);
  await pf(page, 'forceEncounter', 'wanglai', 3);
  await walk(page, 'up'); // (5,10) 草叢
  await waitScene(page, 'battle');
  expect(await battleTurn(page)).toBe('command');
  const seen = await moveAndCollect(page, (t) => t.includes('香包'));
  expect(seen.join('|'), '香包發揮作用要講出來').toContain('聞到香包的味道');
  await expect.poll(async () => (await snap(page)).enemy?.hp).toBe(1);
  expect(await battleTurn(page)).toBe('command');
  await pf(page, 'lucky');
  await useItem(page, 'paper_umbrella');
  await waitScene(page, 'overworld');
  await clearDialog(page);
  await pf(page, 'lucky', false);
  g = await game(page);
  expect(g.caught).toContain('wanglai');
});

test('隨身小物：平安符在戰鬥裡撐住一次，講出來', async ({ page }) => {
  await newGame(page, 6);
  await pf(page, 'flag', 'introSeen');
  await pf(page, 'charm', 'amulet');
  await goTo(page, 12, 8);
  await pf(page, 'forceEncounter', 'kite', 30);
  await stepIntoGrass(page);
  await waitScene(page, 'battle');
  let seen: string[] = [];
  for (let t = 0; t < 4 && !seen.some((s) => s.includes('平安符')); t++) {
    if ((await battleTurn(page)) !== 'command') break;
    seen = seen.concat(await moveAndCollect(page, (s) => s.includes('平安符')));
  }
  expect(seen.join('|')).toContain('平安符亮了一下，橘貓撐住了！');
  expect((await snap(page)).player?.hp).toBe(1);
});

// v1.1 說話聲試做：?voice=1 開場依序念主角、阿嬤；?voice=taigi 颱風夜那句換成台語版；選單切換三種
test('說話聲：開場依序念、阿嬤台語版、選單切換', async ({ page }) => {
  await page.goto('/?new=1&seed=5&skiptitle=1&voice=1');
  await waitScene(page, 'overworld');
  await page.locator('.start button').click({ timeout: 3000 }).catch(() => {});
  await waitDialog(page, '暑假作業', 45000);
  await expect.poll(() => pf<string>(page, 'voice'), { timeout: 10000 }).toBe('vo_hero_01');
  await tap(page, 'confirm'); await tap(page, 'confirm');
  await waitDialog(page, '哎喲');
  await expect.poll(() => pf<string>(page, 'voice'), { timeout: 10000 }).toBe('vo_grandma_01');
  // 錄影要靠這份紀錄把聲音合回去（tools/play/record.mjs）
  const ev = await pf<{ k: string; ago: number }[]>(page, 'audioEvents');
  expect(ev.map((e) => e.k)).toEqual(expect.arrayContaining(['vo_hero_01', 'vo_grandma_01']));
  await clearDialog(page);
  await waitFree(page);
  // 選單：說話聲 開 → 開（阿嬤台語）。v1.1.32 起收在「設定」裡面
  await tap(page, 'cancel');
  await expect.poll(async () => (await snap(page)).menu).toBe(0);
  const top = (await snap(page)).menuItems!.map((m) => m.label);
  for (let i = 0; i < top.indexOf('設定'); i++) await tap(page, 'down');
  await tap(page, 'confirm');
  await expect.poll(async () => (await snap(page)).menuItems?.some((m) => m.label.startsWith('說話聲'))).toBe(true);
  const sub = (await snap(page)).menuItems!.map((m) => m.label);
  for (let i = 0; i < sub.findIndex((l) => l.startsWith('說話聲')); i++) await tap(page, 'down');
  await tap(page, 'confirm');
  await expect.poll(async () => (await snap(page)).menuItems?.some((m) => m.label === '說話聲：開（阿嬤台語）')).toBe(true);
  expect(await page.evaluate(() => localStorage.getItem('plusform-voice')), '12/05 起不記在瀏覽器').toBeNull();
  await tap(page, 'cancel'); // 回主選單
  await tap(page, 'cancel');
  await waitFree(page);
  expect(await pf(page, 'say', ['阿嬤把昨晚剩的鹹粥熱了：「累了吧？趁熱吃。」'])).toBe(true);
  await expect.poll(() => pf<string>(page, 'voice'), { timeout: 10000 }).toBe('vo_grandma_06_taigi');
});

// v1.1 Codex review：?voice=false、?voice=2 以前會被當成開；只認 1、taigi
// 12/05 試聽後收起來：v1.1–v1.1.1 記在瀏覽器的「開」不再算數，選單也沒有開關
test('說話聲：看不懂的網址參數、以前記的開關都當作沒寫；關著時旁白音效照樣響', async ({ page }) => {
  await page.addInitScript(() => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('plusform-voice', '1'); localStorage.setItem('plusform-voice-joined', '1'); sessionStorage.setItem('seeded', '1'); } });
  await page.goto('/?new=1&seed=5&skiptitle=1&voice=false');
  await waitScene(page, 'overworld');
  expect(await page.evaluate(() => localStorage.getItem('plusform-voice'))).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem('plusform-voice-joined'))).toBeNull();
  await page.locator('.start button').click({ timeout: 3000 }).catch(() => {});
  await waitIntro(page);
  await clearDialog(page);
  await waitFree(page);
  await tap(page, 'cancel');
  await expect.poll(async () => (await snap(page)).menu).toBe(0);
  const items = (await snap(page)).menuItems!.map((x) => x.label);
  expect(items.some((l) => l.startsWith('說話聲'))).toBe(false);
  // 說話聲關著，旁白音效照樣響（Steve 要的是旁白有音效；說話聲才是試做）
  await tap(page, 'cancel');
  await waitFree(page);
  await pf(page, 'audioEvents');
  expect(await pf(page, 'say', ['回到阿嬤家，停電了。', '阿嬤把昨晚剩的鹹粥熱了：「累了吧？趁熱吃。」'])).toBe(true);
  await expect.poll(async () => (await pf<{ k: string }[]>(page, 'audioEvents')).map((e) => e.k).join(','), { timeout: 10000 }).toContain('powerOut');
  await tap(page, 'confirm'); await tap(page, 'confirm');
  await page.waitForTimeout(1500);
  const ks = (await pf<{ k: string }[]>(page, 'audioEvents')).map((e) => e.k);
  expect(ks, '第二句的碗筷聲也響').toContain('bowl');
  expect(ks.some((k) => k.startsWith('vo_')), '說話聲關著不念').toBe(false);
});

// 12/05 Steve 用 iPhone Safari 打開「一直閃，還沒按開始」：一開始全載 97 張圖（解開約 250 MB），Safari 關掉分頁自動重開。
// 大圖改成用到才載（src/ui/lazy.ts）：標題畫面只有小圖；換地圖放掉上一張；打完仗回地圖不用重載
test('大圖用到才載：標題畫面只載小圖、換地圖放掉上一張、戰鬥跟地圖共用', async ({ page }) => {
  await page.goto('/?new=1&seed=5');
  await waitScene(page, 'title');
  const t0 = await pf<{ mb: number }>(page, 'textureMB');
  expect(t0.mb, '標題畫面').toBeLessThan(40);
  expect(await pf<string[]>(page, 'lazyLoaded')).toEqual([]);
  await page.goto('/?new=1&skiptitle=1&seed=5');
  await waitScene(page, 'overworld');
  await waitIntro(page);
  await clearDialog(page);
  await waitFree(page);
  let lazy = await pf<string[]>(page, 'lazyLoaded');
  expect(lazy).toContain('map_village');
  expect(lazy).toContain('battlebg_field');
  expect(lazy.some((k) => k.startsWith('map_') && k !== 'map_village'), '別張地圖還沒載').toBe(false);
  expect((await pf<{ mb: number }>(page, 'textureMB')).mb, '村子').toBeLessThan(90);
  // 戰鬥：背景已經在，地圖也留著
  await goTo(page, 12, 8);
  await pf(page, 'forceEncounter');
  await stepIntoGrass(page);
  await waitScene(page, 'battle');
  lazy = await pf<string[]>(page, 'lazyLoaded');
  expect(lazy).toEqual(expect.arrayContaining(['map_village', 'battlebg_field']));
  await runAway(page);
  await waitScene(page, 'overworld');
  await waitFree(page);
  // 換到山上：村子的地圖、戰鬥背景、前景放掉
  await warp(page, 'mountain_tea', 11, 28);
  lazy = await pf<string[]>(page, 'lazyLoaded');
  expect(lazy).toEqual(expect.arrayContaining(['map_mountain_tea', 'battlebg_mountain_tea']));
  expect(lazy.filter((k) => (k.includes('village') && !k.startsWith('diary_')) || k === 'battlebg_field'), '村子的地圖、前景、戰鬥背景放掉了（作業頁留著，選單隨時能看）').toEqual([]);
  expect((await pf<{ mb: number }>(page, 'textureMB')).mb, '山上').toBeLessThan(100);
  expect((await snap(page)).map).toBe('mountain_tea');
  // 配樂：解開一首 21–35 MB，快取最多留 3 首（村子、戰鬥、山上都放過了）
  await expect.poll(() => pf<string>(page, 'bgm'), { timeout: 15000 }).toBe('bgm_mountain');
  const tracks = await pf<string[]>(page, 'tracks');
  expect(tracks.length, `配樂快取：${tracks.join('、')}`).toBeLessThanOrEqual(3);
  expect(tracks).toContain('bgm_mountain');
});
