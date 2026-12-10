// 里程碑錄影：自動玩一輪（v0.2：標題 → 開場怪風 → 阿嬤 → 撿第一張作業 → 柑仔店 → 草叢收服 → 竹林粉筆字、被阿明攔、撿第二張作業 → 廟埕粉筆字 → 石獅仔、第三張作業；
// v0.5 接著：颱風前一晚 → 第二天的村子 → 阿伯載上山 → 坍方、山泉、茶米仔 → 阿明第二場、山頂、第四張作業 → 下山、阿伯問要去哪 → 漁港：警鐘、竹竿、燈塔門口；
// v1.0 接著：燈塔裡 → 最後一場 → 送它回去 → 颱風夜 → 隔天早上 → 片尾 → 片尾之後 → 選單看作業 5/5），
// 用一般人看得懂的速度（對話停留讀得完、走路按住方向鍵連續走）。
// 用法：node tools/play/record.mjs <網址，例 http://localhost:5189/> <輸出資料夾> [寬 高] [phone]
//   加 phone：照手機橫拿錄（例 844 390 phone），有觸控鍵、手機版面的字，給 AI 試玩員評手機清晰度用（v0.2 盲測：電腦版面縮小會誤判字太小）
// 輸出 <輸出資料夾>/raw.webm（Playwright 錄的畫面，沒有聲音）與 log.json（每一段開始的秒數，剪片用；bgm 是每首配樂開始的秒數）。
// 接著跑 tools/play/finish_recording.py 合上配樂、轉成 16:9 與直式 mp4。
// v1.1 起也記每個音效、說話聲放的時間（log.json 的 audio），音效另外合成成 sfx/<名字>.wav，finish_recording.py 一起合進去。
// 環境變數：REC_QUERY 加在網址後面（例 voice=1）；REC_STOP 錄到名字含這幾個字的那一段開頭就收（例 撿第一張作業），試錄一小段用。
// 為了讓影片不要太長，打阿明和石獅仔之前用測試掛鉤把隊伍等級拉高（boost），log 裡會記下來。
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { launchQuiet } from './quiet.mjs'; // 不出聲（12/09 Steve）

const [url = 'http://localhost:5189/', out = 'rec', W = '1280', H = '720', mode = ''] = process.argv.slice(2);
const phone = mode === 'phone';
const EXTRA = process.env.REC_QUERY ?? '';
const STOP = process.env.REC_STOP ?? '';
let stopping = false;
fs.mkdirSync(out, { recursive: true });
const browser = await launchQuiet(chromium);
const ctx = await browser.newContext({
  viewport: { width: +W, height: +H }, recordVideo: { dir: out, size: { width: +W, height: +H } },
  ...(phone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}),
});
const p = await ctx.newPage();
const errors = [];
p.on('pageerror', (e) => errors.push(e.message));
p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const t0 = Date.now();
const log = [];
// REC_MEM=1：每一段記一次記憶體（圖、配樂快取、JS heap），查 iPhone 玩到一半當掉（12/06 Steve 手機「無法開啟這個網頁」）
const MEM = process.env.REC_MEM === '1';
const memLog = [];
const mark = (what) => {
  log.push({ t: +((Date.now() - t0) / 1000).toFixed(1), what }); console.log(log.at(-1).t, what);
  if (MEM) p.evaluate(() => ({ tex: window.__pf?.textureMB?.(), tracks: window.__pf?.tracks?.(), heap: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null, canvases: document.querySelectorAll('canvas').length }))
    .then((m) => { memLog.push({ t: log.at(-1).t, what, ...m }); console.log('MEM', what.slice(0, 20), JSON.stringify(m)); }).catch(() => {});
  // 試錄一小段：到這裡就收，後面的步驟全部停住（pf、wait 不再回來）
  if (STOP && !stopping && what.includes(STOP)) { stopping = true; finish().then(() => process.exit(0)); }
};
// 每 0.1 秒記一次現在放哪首配樂（Playwright 錄影沒有聲音，錄完照這份時間表把配樂合進去：tools/play/finish_recording.py）
const bgm = [];
// 音效、說話聲（遊戲裡 src/audiolog.ts 記的）：t 是錄影的秒數
const audio = [];
let audioLog = false;
let polling = true;
// 長劇情裡的過場一開始就記一筆（讀對話的迴圈會一路讀過去，在迴圈外面標記會標晚）
const CUTS = { night: '　過場：天黑，阿嬤家', tv: '　過場：電視的颱風路徑', swirl: '　過場：窗外的小風', chase: '　過場：阿橘追出去',
  summit_look: '　過場：山頂的小風', ming_catch: '　過場：阿明用傘罩住小風', ming_release: '　過場：阿明把小風放走', bell_wind: '　過場：纏在警鐘上的小風',
  card_sendoff: '　插畫：送它回去', card_night: '　插畫：颱風夜', radio: '　過場：收音機', phone: '　過場：阿明打電話來', page_fall: '　過場：紙從天上飄下來', partner_back: '　過場：夥伴跑回來', card_morning: '　插畫：去鎮上吃剉冰', leaves: '　過場：榕樹梢的落葉' };
const poller = (async () => {
  let last = null, lastCut = null;
  while (polling) {
    try {
      const k = await p.evaluate(() => window.__pf?.bgm?.() ?? '');
      if (k !== last) { bgm.push({ t: +((Date.now() - t0) / 1000).toFixed(2), key: k }); last = k; }
      const ev = await p.evaluate(() => window.__pf?.audioEvents?.() ?? null);
      if (ev) { audioLog = true; const now = (Date.now() - t0) / 1000; for (const e of ev) audio.push({ t: +(now - e.ago).toFixed(3), k: e.k, v: e.v }); }
      const c = await p.evaluate(() => window.__pf?.snapshot?.()?.cutscene ?? null);
      if (c !== lastCut) { if (c && CUTS[c]) mark(CUTS[c]); lastCut = c; }
    } catch { /* 換頁中 */ }
    await new Promise((r) => setTimeout(r, 100));
  }
})();

// phone 模式另外每 5 秒存一張原尺寸截圖（錄影只有 844×390，看不出手機上字清不清楚；給試玩員評清晰度用）
const shots = [];
const shooter = phone ? (async () => {
  while (polling) {
    await new Promise((r) => setTimeout(r, 5000));
    if (!polling) break;
    const t = +((Date.now() - t0) / 1000).toFixed(1);
    const file = `shot_${String(shots.length).padStart(3, '0')}.png`;
    try { await p.screenshot({ path: path.join(out, file) }); shots.push({ t, file }); } catch { /* 換頁中 */ }
  }
})() : Promise.resolve();
// 每 5 秒一張的截圖會漏掉停 2 秒多的畫面（v1.1.29 盲測 Codex 沒看到「瞪你喔」的說明）：要給試玩員看的畫面另外拍一張
const extraShot = async (tag) => {
  if (!phone) return;
  const file = `extra_${String(shots.length).padStart(3, '0')}_${tag}.png`;
  try { await p.screenshot({ path: path.join(out, file) }); shots.push({ t: +((Date.now() - t0) / 1000).toFixed(1), file }); } catch { /* 換頁中 */ }
};

const pf = (f, ...a) => (stopping ? new Promise(() => {}) : p.evaluate(([f, a]) => window.__pf?.[f]?.(...a), [f, a]));
// 換場景時大圖用到才載（src/ui/lazy.ts），載入的那一下沒有場景在跑、拿到 null：等它載完（最多 15 秒）
const snap = async () => {
  for (let i = 0; i < 150; i++) {
    const s = await pf('snapshot');
    // 地圖、戰鬥場景還在載圖（preload）時 snapshot 是 null：等它好（12/05 錄線上版，換地圖從網路載圖比較久，這裡拿到 null 就斷了）
    if (s !== null) return s;
    const sc = await pf('scene');
    if (sc && sc !== 'overworld' && sc !== 'battle') return s;
    await wait(100);
  }
  return null;
};
const wait = (ms) => (stopping ? new Promise(() => {}) : p.waitForTimeout(ms));
async function until(fn, ms = 20000) { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await wait(40); } throw new Error('等太久：' + fn); }
async function tap(k, hold = 60) { await pf('press', k); await wait(hold); await pf('release', k); await wait(60); }

/**
 * 對話：等字打完、停一下讓人讀，再按確認。
 * 劇情中間會有沒有對話的空檔（阿橘頭上冒符號、開場過場）：地圖還在忙、也沒開選單時就等一下，不要當成講完了
 * （12/04：阿嬤補完體力冒愛心那 0.9 秒被當成講完，「隊伍的體力都恢復了！」卡在畫面上、主角走不動）。
 */
/**
 * 說話聲開著（REC_QUERY=voice=1）：像聽完再翻的玩家，等這句念完再停一下；說話聲關著時馬上回來。
 * 試錄時照讀字的速度翻，阿嬤 8.5 秒的話只念了 2.9 秒；第一次錄全程時颱風夜那段的迴圈沒等，4 句被切掉。
 */
async function voiceWait() {
  if (!(await pf('voice'))) return;
  await until(async () => !(await pf('voice')), 15000).catch(() => {});
  await wait(400);
}

async function read(pause = 1100, inBattle = false) {
  const end = Date.now() + 90000;
  for (let i = 0; i < 40 && Date.now() < end;) {
    // 戰鬥裡讀的：打完換到地圖就交給下一段。不然最後一場接著放線，地圖忙著等按 A、又沒有對話，
    // 下面「地圖在忙就等」會白等到 90 秒上限（v1.1.25 盲測兩位都說放線卡一分鐘以上）
    if (inBattle && (await pf('scene')) !== 'battle') return;
    const s = await snap();
    if (!s?.dialog) {
      if (s?.busy && s.menu === null && (await pf('scene')) === 'overworld') { await wait(120); continue; }
      return;
    }
    i++;
    await wait(pause + Math.min(1600, s.dialog.length * 35));
    await voiceWait();
    await tap('confirm');
    await wait(150);
  }
}

/** 戰鬥結束回到地圖：等對話框出現再讀（換場景後對話要過一下才出來） */
async function readNext(pause) {
  await until(async () => (await snap())?.dialog, 8000).catch(() => {});
  const s = await snap();
  if (s?.dialog) log.push({ t: +((Date.now() - t0) / 1000).toFixed(1), what: `　對話：${s.dialog.slice(0, 30)}` });
  await read(pause);
}

const D = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
/** 按住方向鍵連續走 n 格 */
async function hold(dir, n) {
  const s0 = await snap();
  const tx = s0.x + D[dir][0] * n, ty = s0.y + D[dir][1] * n;
  await pf('press', dir);
  // 走不到（被陣風推回、被人擋住）不要整支錄影停掉：放開鍵回去，goTo 看位置不對會重新找路（v1.1.2 錄影在燈塔頂樓走道停過）
  try { await until(async () => { const s = await snap(); return (s.x === tx && s.y === ty) || s.busy || s.dialog; }, 15000).catch(() => {}); } finally { await pf('release', dir); }
  await until(async () => !(await snap())?.moving);
}
/** 走到 (x,y)。路上踩到草叢遇到野生島獸（v0.5 山上、海邊的路會經過草叢）：打完再重新找路 */
/** 走進草叢遇到野生島獸：主角頭上冒「！」、轉場約 0.8 秒（這段 busy）才換到戰鬥。等轉場跑完再看是不是進戰鬥了，是就打完回來。
 *  12/05 v1.1.7 錄影：最後一步踩進草叢遇到蓮霧仔，goTo 已經回去了，接著「面向泉眼按 A」按在戰鬥裡，卡 60 秒 */
async function wildBattle() {
  // 轉場還在跑（busy）就繼續等；不忙了就馬上回去。原本最多等 2.5 秒：12/06 v1.1.15 錄影時機器忙（負載 25），
  // 轉場超過 2.5 秒，當成沒遇到，接著把這場野生戰當成阿明第二場打，等不到 ming2_told 卡 2 分鐘停掉
  const end = Date.now() + 10000;
  while (Date.now() < end) {
    if ((await pf('scene')) === 'battle') break;
    const s = await snap();
    if (!s?.busy || s.dialog) return false;
    await wait(80);
  }
  if ((await pf('scene')) !== 'battle') return false;
  log.push({ t: +((Date.now() - t0) / 1000).toFixed(1), what: '　路上遇到野生島獸' });
  await fight(async () => useMove(0));
  await scene('overworld');
  await readNext();
  return true;
}
async function goTo(x, y, tries = 0) {
  const route = await pf('pathTo', x, y);
  if (!route) throw new Error(`走不到 (${x},${y})`);
  const s0 = await snap();
  for (let i = 0; i < route.length;) {
    let j = i; while (j < route.length && route[j] === route[i]) j++;
    await hold(route[i], j - i);
    if (tries < 6 && await wildBattle()) return goTo(x, y, tries + 1);
    i = j;
    // 負載高、畫格慢時放開方向鍵會晚一格（v1.0 手機版錄影兩次卡在柑仔店前）：沒走到這一段的終點就重新找路
    const s = await snap();
    // 目的地在出口那格、多走一步就出了地圖邊：已經換到下一張地圖，當作走到了（v1.1.6 錄影在竹林小路 (26,3) 停過）
    if (s.map !== s0.map) return;
    let ex = s0.x, ey = s0.y;
    for (const d of route.slice(0, i)) { ex += D[d][0]; ey += D[d][1]; }
    if ((s.x !== ex || s.y !== ey) && !s.busy && !s.dialog && tries < 6) return goTo(x, y, tries + 1);
  }
}
/** 一直讀對話、等過場，直到 pred 成立而且地圖空下來（中場、山頂這種一長串的劇情） */
async function readAll(pred, ms = 180000, pause = 1300) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    await read(pause);
    const s = await snap();
    if ((await pf('scene')) === 'overworld' && s && !s.dialog && !s.busy && s.menu === null && (await pred())) return;
    await wait(150);
  }
  throw new Error('等太久：' + pred);
}
const flag = async (k) => !!(await pf('game')).flags[k];
/** 一句一句讀，讀到 pred 成立就停（不等地圖空下來）：用來在長劇情中間標記「現在演到哪一段」 */
async function readUntil(pred, ms = 90000, pause = 1300) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await pred()) return;
    const s = await snap();
    if (s?.dialog) { await wait(pause + Math.min(1600, s.dialog.length * 35)); await voiceWait(); await tap('confirm'); await wait(150); }
    else await wait(120);
  }
}
async function face(dir) { await tap(dir); await until(async () => !(await snap())?.moving); }
async function scene(name, ms = 20000) { await until(async () => (await pf('scene')) === name, ms); }

async function battleTurn() {
  await until(async () => {
    if ((await pf('scene')) !== 'battle') return true;
    const s = await snap();
    return ['command', 'learn', 'home', 'done'].includes(s?.phase);
  }, 40000);
  return (await pf('scene')) === 'battle' ? (await snap())?.phase : 'left';
}
/** 選招式：第 i 招（0 開始，兩欄） */
async function useMove(i) {
  await tap('confirm'); await wait(500);
  if (i % 2) await tap('right');
  if (i >= 2) await tap('down');
  await wait(350); await tap('confirm');
}
/**
 * 打開招式選單，游標一招一招停一下再出第一招：看錄影的人才讀得到每一招的說明和相剋
 * （v1.1.25 盲測：錄影從沒打開招式選單，D1、D2 問不了，Gemini 也因此以為沒教相剋）。
 * 招式兩欄：先左右再上下（只有 3 招時，從右上往下沒有格子）；4 招照 0→1→3→2 走一圈。
 */
async function browseMoves() {
  await tap('confirm'); await wait(900);
  const n = (await snap())?.menuItems?.length ?? 1;
  mark('　招式選單：每一招的說明和相剋');
  let cur = 0;
  const go = async (i) => {
    if ((i & 1) !== (cur & 1)) { await tap(i & 1 ? 'right' : 'left'); await wait(120); }
    if ((i >> 1) !== (cur >> 1)) { await tap((i >> 1) > (cur >> 1) ? 'down' : 'up'); await wait(120); }
    cur = i;
  };
  await extraShot('招式0');
  for (const i of n >= 4 ? [1, 3, 2] : [...Array(Math.max(0, n - 1)).keys()].map((k) => k + 1)) { await wait(2400); await go(i); await wait(500); await extraShot(`招式${i}`); }
  await wait(1900); await go(0); await wait(600); await tap('confirm');
}
/** 道具選單的順序跟背包一樣（數量 > 0 的）：照名字找第幾項 */
async function itemIndex(id) {
  const bag = (await pf('game')).bag;
  return Object.keys(bag).filter((k) => bag[k] > 0).indexOf(id);
}
/** 道具選單是兩欄：往下一列是 +2、往右是 +1（12/04：只按「下」會一直選到左欄的青草茶）。游標可能不在第一項，先回到左上角 */
async function useItem(i) {
  await tap('right'); await wait(250); await tap('confirm'); await wait(600);
  for (let k = 0; k < 4; k++) { await tap('up'); await tap('left'); }
  for (let k = 0; k < Math.floor(i / 2); k++) { await tap('down'); await wait(200); }
  if (i % 2) { await tap('right'); await wait(200); }
  await wait(300); await tap('confirm');
}
async function fight(plan) {
  for (let turn = 0; turn < 40; turn++) {
    const ph = await battleTurn();
    if (ph === 'left') return;
    if (ph === 'learn' || ph === 'home') { await wait(800); await tap('cancel'); continue; }
    if (ph === 'done') { await read(900, true); continue; }
    await wait(700);
    // 等的這 0.7 秒戰鬥可能已經結束（收服成功、換場景）：回去重新看階段，不要拿地圖的狀態去出招（v1.1.13 錄影在茶米仔那場斷掉）
    if ((await pf('scene')) !== 'battle') continue;
    const s = await snap();
    // 同一份快照要是指令階段、有敵人，才交給 plan（Codex review v1.1.14：plan 再讀一次可能已經回到地圖）
    if (!s?.enemy || (s.phase !== 'command' && s.prompt !== '換哪一隻上場？')) continue;
    if (s.prompt === '換哪一隻上場？') { // 被打倒：選還能打的（v1.1.7 起遊戲會自己把游標放好；舊版要往下移）
      for (let k = 0; k < 6 && (await snap())?.menuItems?.[(await snap())?.menu ?? 0]?.disabled; k++) await tap('down');
      await tap('confirm'); continue;
    }
    await plan(turn, s);
  }
}

// 電腦版：record=1 只留遊戲畫面；手機版：留觸控鍵，nostart 跳過「開始玩」（錄影不能切全螢幕）
await p.goto(`${url}?new=1&seed=20261204&${phone ? 'nostart=1' : 'record=1'}${EXTRA ? `&${EXTRA}` : ''}`);
await scene('title');
mark('標題畫面');
await wait(3500);
await tap('confirm');
await scene('overworld');
mark('開場：怪風吹走作業（沒有字的小過場）');
// 電腦很忙時過場會拖長（負載 36 時超過 20 秒，v1.1 手機版第一次錄在這裡斷掉）
await until(async () => (await snap())?.dialog, 60000);
mark('「我的暑假作業！」、阿嬤');
await read(1400);

mark('跟阿嬤說話（補體力）');
await wait(600); await face('right'); await wait(300); await tap('confirm'); await read();

mark('撿第一張作業（角落淡淡的小漩渦）');
await goTo(18, 9);
await until(async () => (await snap())?.page, 8000);
await read(1600);
await wait(800);

mark('柑仔店');
await goTo(6, 6); await face('up'); await wait(300); await tap('confirm'); await read();
await until(async () => (await snap())?.menu !== null);
await wait(1200); await tap('confirm'); await read(); // 買一把小紙傘
// v1.8 隨身小物：再買一個蚊香（第四項），到選單裡讓阿橘帶上
await wait(600); for (let k = 0; k < 3; k++) { await tap('down'); await wait(250); }
await wait(1200); await tap('confirm'); await read(); // 買蚊香
await wait(600); await tap('cancel'); await read();

mark('隨身小物：讓阿橘帶上蚊香');
await until(async () => { const s = await snap(); return s && !s.dialog && s.menu === null && !s.busy; }, 8000);
await tap('cancel'); await until(async () => (await snap())?.menu === 0); await wait(800);
await tap('confirm'); await wait(800); // 隊伍
await tap('confirm'); await wait(800); // 橘貓
for (let k = 0; k < 4; k++) { await tap('down'); await wait(250); } // 帶小物
await wait(600); await tap('confirm'); await wait(2000); // 小物清單，上面寫說明
await tap('confirm'); await read(); // 帶上了蚊香
for (let k = 0; k < 6 && (await snap())?.menu !== null; k++) { await tap('cancel'); await wait(300); }

mark('草叢：遇到野生島獸、撐紙傘');
await goTo(12, 8);
await pf('forceEncounter');
await hold('down', 1);
await scene('battle');
await fight(async (turn) => (turn === 0 ? browseMoves() : useItem(await itemIndex('paper_umbrella')))); // 先撞一下削血（出招前每一招停一下），再撐小紙傘
await scene('overworld');
await readNext();

mark('走出村子，到竹林小路');
await goTo(26, 7);
if ((await snap())?.map === 'village_road') await hold('right', 1); // 走過頭已經到下一張地圖就不用再走
await until(async () => (await snap())?.map === 'bamboo_path' && !(await snap())?.busy, 8000);
await wait(1500);
await pf('boost', 12);
log.push({ t: +((Date.now() - t0) / 1000).toFixed(1), what: '（測試捷徑：隊伍等級拉到 12）' });

mark('竹林入口的粉筆字「阿明到此一遊」');
await hold('right', 2); await wait(400); await tap('confirm'); await read(1400);

mark('阿明看到你了');
await goTo(12, 4);
await hold('up', 1);
await until(async () => (await snap())?.dialog);
await read();
await scene('battle');
mark('對戰阿明');
await fight(async () => useMove(0));
await scene('overworld');
await readNext();

mark('撿第二張作業（漩渦多了兩個點）');
await goTo(22, 2);
await until(async () => (await snap())?.page, 8000);
await read(1600);

mark('過橋到廟埕');
await goTo(26, 3);
if ((await snap())?.map === 'bamboo_path') await hold('right', 1); // 走過頭已經到下一張地圖就不用再走
await until(async () => (await snap())?.map === 'temple_square' && !(await snap())?.busy, 8000);
await wait(1500);

mark('廟埕：風吹仔從大榕樹那邊飛過');
await goTo(1, 3); await read(1400);

mark('廟埕入口的粉筆字');
await goTo(5, 3); await face('down'); await wait(300); await tap('confirm'); await read(1200);

mark('廟公');
await goTo(12, 7); await face('up'); await wait(300); await tap('confirm'); await read();
await pf('boost', 16);
log.push({ t: +((Date.now() - t0) / 1000).toFixed(1), what: '（測試捷徑：隊伍等級拉到 16）' });

mark('石獅仔頭目戰');
await goTo(13, 8); await face('down'); await wait(300); await tap('confirm'); await read();
await scene('battle');
await fight(async () => useMove(0));
await scene('overworld');
mark('石獅仔吐出第三張作業、三張作業並排');
await until(async () => (await snap())?.dialog, 8000).catch(() => {});
await readUntil(async () => (await snap())?.cutscene === 'night', 90000, 1500);
mark('中場：颱風前一晚（鹹粥、電視、窗外的小風）');
await readAll(async () => (await flag('day2')) && (await snap())?.map === 'village_road');
await wait(1500);

mark('第二天：村子在準備颱風（阿嬤釘窗戶、長椅綁繩子）');
await goTo(21, 6); await face('left'); await wait(300); await tap('confirm'); await read(1500);
await goTo(13, 6); await wait(600); await face('up'); await wait(300); await tap('confirm');
mark('坐阿伯的小貨車上山');
await readAll(async () => (await snap())?.map === 'mountain_tea', 30000);
await wait(1500);
await pf('boost', 14);
log.push({ t: +((Date.now() - t0) / 1000).toFixed(1), what: '（測試捷徑：隊伍等級拉到 14）' });

mark('山上茶園：坍方');
await goTo(11, 23); await face('up'); await wait(300); await tap('confirm'); await read(1300);
if (!(await flag('rockfall_cleared'))) {
  mark('工寮的土豆仔借我們幫忙');
  await goTo(7, 27); await face('left'); await wait(300); await tap('confirm'); await read(1300);
  await goTo(11, 23); await face('up'); await wait(300); await tap('confirm');
}
mark('地圖上幫忙：推開坍方');
await readAll(() => flag('rockfall_cleared'), 60000);
await wait(800);

mark('山泉乾了');
await goTo(3, 8); await face('up'); await wait(300); await tap('confirm');
await readAll(() => flag('spring_on'), 60000);
await wait(800);

mark('泉水流出來，茶米仔出來了（睡著的時候撐傘）');
await goTo(3, 9);
await pf('forceEncounter', 'tea_bud', 11);
await hold('down', 1);
await scene('battle');
// 第一回合趁睡著撐傘；沒成功就打一下（牠醒了，先削血）再撐；傘用完了就一直打
let teaFull = 0;
await fight(async (turn, s) => {
  const bag = (await pf('game')).bag;
  const id = bag.paper_umbrella > 0 ? 'paper_umbrella' : bag.good_umbrella > 0 ? 'good_umbrella' : null;
  // 先打到剩一半再撐傘（12/05：一直撐傘沒中，兩隻都被打倒，錄影輸掉回村子）
  // v1.1.6 以前的狀態沒有 max：野生的一開始是滿的，拿看過最高的體力當最大值
  const e = s.enemy;
  teaFull = Math.max(teaFull, e.hp);
  if (!id || (turn >= 1 && e.hp * 2 > (e.max ?? teaFull))) return useMove(0);
  return useItem(await itemIndex(id));
});
await scene('overworld');
await readNext();
await pf('boost', 18);
log.push({ t: +((Date.now() - t0) / 1000).toFixed(1), what: '（測試捷徑：隊伍等級拉到 18）' });

mark('山頂前的窄路：阿明第二場');
// 打完要真的是阿明那場（beat_ming2）：路上的野生戰被誤認成阿明，就再走一次（12/06 v1.1.15 錄影）
// 橘貓倒了、換上有屬性的島獸：第一次出招前也打開招式選單停一下（v1.1.30 盲測兩位 D4：錄影只看過橘貓的招式，三招都是「平」，看不到相剋那行）
let typedBrowsed = false;
for (let k = 0; k < 3 && !(await flag('beat_ming2')); k++) {
  await goTo(11, 9); // 阿明在 (11,5) 往下看 3 格：走到 (11,8) 才會被看到
  await hold('up', 1);
  await until(async () => (await pf('scene')) === 'battle' || (await snap())?.dialog, 10000);
  await read();
  await scene('battle');
  await fight(async (_turn, s) => {
    if (!typedBrowsed && s.player?.species && s.player.species !== 'orange_cat') { typedBrowsed = true; return browseMoves(); }
    return useMove(0);
  });
  await scene('overworld');
  if (!(await flag('beat_ming2'))) { log.push({ t: +((Date.now() - t0) / 1000).toFixed(1), what: '　剛剛那場不是阿明（路上的野生島獸），再走一次' }); await readNext(); }
}
// 山頂的過場由上面的 poller 標記（打完那一刻 fight 就會一路讀下去）
await readAll(() => flag('ming2_told'), 120000, 1500);
await wait(800);

mark('山頂：第四張作業（一大一小兩個漩渦）');
await goTo(14, 2);
await readAll(() => flag('page4'), 90000, 1600);
await wait(1200);

mark('下山，阿伯問要去哪');
await goTo(11, 28); await face('down'); await wait(300); await tap('confirm');
await readAll(async () => (await snap())?.map === 'village_road', 30000);
await wait(800);
await goTo(13, 6); await face('up'); await wait(300); await tap('confirm');
await until(async () => { const s = await snap(); if (s?.menuItems) return true; if (s?.dialog) { await wait(1400); await tap('confirm'); } return false; }, 30000);
await wait(1500); await tap('confirm');
await readAll(async () => (await snap())?.map === 'sea_harbor', 30000);

mark('海邊漁港：警鐘自己一直響');
await wait(2500);
await goTo(6, 8); await face('left'); await wait(300); await tap('confirm'); await read(1400);
await pf('boost', 18);
mark('堤防上倒下的竹竿');
await goTo(24, 13); await face('up'); await wait(300); await tap('confirm');
await readAll(() => flag('poles_up'), 60000);
await wait(800);

mark('燈塔門口：纏在警鐘上的小風往上飛、門被吹開');
await goTo(26, 4); await face('up'); await wait(300); await tap('confirm');
await readAll(async () => (await snap())?.map === 'lighthouse', 90000, 1700);
await wait(1200);

// v1.0：燈塔裡（docs/design/v10_設計.md 第 3、4 節）
const tower = async () => (await snap())?.tower;
mark('燈塔裡：小風帶路往上飛');
await goTo(13, 22); await wait(1600);
await goTo(6, 12); await wait(1600);
mark('三樓：紙片飛過去、阿明追上來');
await goTo(5, 8); await tap('up');
await readAll(() => flag('tower_ming'), 40000);
await wait(900);
mark('頂樓走道：陣風把人往回推（不扣血）');
await goTo(10, 7);
// 走進走道三格、站著等風（一路按著上會直接走到門口那格，那裡吹不到）
await hold('up', 3);
await until(async () => (await tower()).pushes > 0, 20000);
await until(async () => { const s = await snap(); return !s.busy && !s.moving; }, 8000).catch(() => {});
await wait(900);
mark('　等這陣風過去，衝到門口');
// 走到一半被下一陣風推回走道的話，等風過去再走一次（試跑時遇過）
for (let k = 0; ; k++) {
  await until(async () => (await tower()).warning, 12000);
  await until(async () => !(await tower()).warning, 8000);
  await goTo(10, 2);
  await until(async () => { const s = await snap(); return !s.busy && !s.moving; }, 8000).catch(() => {});
  const s = await snap();
  if (s.x === 10 && s.y === 2) break;
  if (k >= 3) throw new Error('走不到陽台門口：' + JSON.stringify({ x: s.x, y: s.y, busy: s.busy, moving: s.moving, dialog: s.dialog, tower: s.tower }));
}
await wait(1500);

mark('最後一場：風颱仔（用傘擋風，再讓牠躲）');
await face('up'); await wait(300); await tap('confirm');
await readUntil(async () => (await pf('scene')) === 'battle', 30000);
await scene('battle');
// 主指令右下那格是傘（擋風 → 讓牠躲）
await fight(async () => { await tap('up'); await tap('left'); await tap('down'); await tap('right'); await wait(450); await tap('confirm'); });
await scene('overworld');

// 送它回去：按 A 一下放一段線。手機版每一步都存原尺寸截圖（長片短片製作中心要的，檔名帶「送它回去」）
let sendN = 0;
const sendShot = async (tag) => {
  if (!phone) return;
  const file = `送它回去_${String(sendN++).padStart(2, '0')}_${tag}.png`;
  try { await p.screenshot({ path: path.join(out, file) }); shots.push({ t: +((Date.now() - t0) / 1000).toFixed(1), file }); } catch { /* 換頁中 */ }
};
let sendMarked = false, lastStage = '', lastSendShot = 0;
await until(async () => {
  const s = await snap(), so = s?.sendoff;
  if (so && !sendMarked) { sendMarked = true; mark('送它回去：阿明跑過來一起抓線，按 A 放線'); }
  if (so && so.stage !== lastStage) { lastStage = so.stage; await sendShot(so.stage); lastSendShot = Date.now(); }
  if (so?.waiting) { await wait(1500); await sendShot(`放第${so.pulls + 1}段之前`); await tap('confirm'); await wait(400); return false; }
  if (so && so.stage !== 'done' && Date.now() - lastSendShot > 900) { lastSendShot = Date.now(); await sendShot('畫面'); }
  if (s?.dialog) {
    if (so) await sendShot('對話');
    await wait(1300 + Math.min(1600, s.dialog.length * 35)); await voiceWait(); await tap('confirm'); await wait(150);
    return false;
  }
  return flag('sent_off');
}, 180000);

mark('颱風夜：停電、鹹粥、收音機、電話');
await readUntil(() => flag('storm_night'), 120000);
mark('隔天早上：最後一張作業從天上飄下來');
await readUntil(async () => (await pf('scene')) === 'credits', 120000);

mark('片尾：名單往上捲（不按，照原本的速度）');
await scene('overworld', 180000);
mark('片尾之後：榕樹梢的落葉，可以繼續逛');
await readNext(1400);
await wait(1500);

mark('選單：作業 5/5');
await tap('cancel'); await until(async () => (await snap())?.menu === 0); await wait(900);
await tap('down'); await wait(250); await tap('down'); await wait(500); await tap('confirm');
await until(async () => (await snap())?.menu !== null); await wait(900);
for (let k = 0; k < 4; k++) { await tap('down'); await wait(250); }
await wait(500); await tap('confirm');
await until(async () => (await snap())?.page, 8000);
await read(2200);
await wait(400); await tap('cancel'); await wait(400); await tap('cancel');
await wait(2500);

// v1.1.32：片尾後「島獸 3/11」像漏了結局（Codex 兩輪）、Gemini 想要各地區進度 → 選單多「島獸」，錄一段給盲測看
mark('選單：島獸（各地方收服了幾種、還沒遇過的在哪裡）');
await until(async () => (await snap())?.menuItems?.some((m) => m.label === '設定'), 4000)
  .catch(async () => { await tap('cancel'); await until(async () => (await snap())?.menuItems?.some((m) => m.label === '設定')); });
const dexAt = (await snap()).menuItems.findIndex((m) => m.label.startsWith('島獸'));
for (let k = 0; k < 8 && ((await snap())?.menu ?? 0) !== dexAt; k++) { await tap(((await snap())?.menu ?? 0) < dexAt ? 'down' : 'up'); await wait(300); }
await wait(500); await tap('confirm');
await until(async () => (await snap())?.menuItems?.some((m) => m.label.startsWith('海邊漁港')), 8000); await wait(3500);
// 選最後一個（漁港：錄影只走主線，那邊沒收服過），看「還沒遇過的在哪裡」
for (let k = 0; k < 3; k++) { await tap('down'); await wait(450); }
await wait(600); await tap('confirm');
await readNext(1600);
await wait(800); await tap('cancel'); await wait(600); await tap('cancel');
await wait(2000);
mark('結束');

await finish();

async function finish() {
  polling = false;
  await poller;
  await shooter;
  // 用到的音效各合成一個 wav（遊戲的音效是即時合成的，沒有檔案）
  const used = [...new Set(audio.map((e) => e.k).filter((k) => !k.startsWith('vo_') && !k.startsWith('stop:') && !k.startsWith('amb:')))];
  if (used.length) fs.mkdirSync(path.join(out, 'sfx'), { recursive: true });
  for (const n of used) {
    try { fs.writeFileSync(path.join(out, 'sfx', `${n}.wav`), Buffer.from(await p.evaluate((n) => window.__pf.sfxWav(n), n), 'base64')); }
    catch (e) { errors.push(`sfxWav ${n}: ${e.message}`); }
  }
  // 風雨的環境音（v1.1.12）：用到的強度各合成 40 秒，finish_recording.py 循環接起來
  const amb = [...new Set(audio.map((e) => e.k).filter((k) => k.startsWith('amb:') && k !== 'amb:none').map((k) => k.slice(4)))];
  if (amb.length) fs.mkdirSync(path.join(out, 'sfx'), { recursive: true });
  for (const n of amb) {
    try { fs.writeFileSync(path.join(out, 'sfx', `amb_${n}.wav`), Buffer.from(await p.evaluate((n) => window.__pf.ambWav(n), n), 'base64')); }
    catch (e) { errors.push(`ambWav ${n}: ${e.message}`); }
  }
  const video = p.video();
  await ctx.close();
  await browser.close();
  fs.renameSync(await video.path(), path.join(out, 'raw.webm'));
  fs.writeFileSync(path.join(out, 'log.json'), JSON.stringify({ url, query: EXTRA, size: [+W, +H], errors, log, bgm, audioLog, audio, shots, ...(MEM ? { memLog } : {}) }, null, 1));
  console.log('RECORD_OK', path.join(out, 'raw.webm'), 'errors', errors.length, 'audio', audio.length, STOP && stopping ? `（試錄到「${STOP}」）` : '');
}
