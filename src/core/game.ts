// 整個遊戲的進度（存檔的內容）：隊伍、背包、在哪張地圖哪一格、錢、旗標。存在瀏覽器的 localStorage。
import { createMon, type Mon } from './monster';
import { makeRng, type Rng } from './rng';
import type { Dir, EncounterEntry, MapDef } from './map';

export const SAVE_VERSION = 1;
export const MAX_PARTY = 4;

export interface GameState {
  version: number;
  party: Mon[];
  /** 島獸之家：隊伍滿了收服的放這裡；暫停選單的隊伍裡可以換（v1.7） */
  storage: Mon[];
  bag: Record<string, number>;
  money: number;
  map: string;
  x: number;
  y: number;
  facing: Dir;
  flags: Record<string, boolean>;
  /** 遊玩秒數 */
  playSeconds: number;
  /** 手上有的隨身小物（v1.8）；誰帶著記在 Mon.charm */
  charms: string[];
  /** 圖鑑：見過、收服過 */
  seen: string[];
  caught: string[];
  /** 最後休息的地方：打輸了回到這裡 */
  lastHeal?: { map: string; x: number; y: number; facing: Dir };
  /** 打贏訓練師後要接的腳本（例：發獎、結局）。跟勝利旗標一起存檔，跑完才清掉，中途重新整理也不會漏掉。 */
  pending?: string;
}

export function newGame(startMap: MapDef, rng: Rng = makeRng(Date.now())): GameState {
  const cat = createMon('orange_cat', 5, rng);
  return {
    version: SAVE_VERSION,
    party: [cat],
    storage: [],
    bag: { herb_tea: 3 },
    charms: [],
    money: 500,
    map: startMap.id,
    x: startMap.spawn.x,
    y: startMap.spawn.y,
    facing: startMap.spawn.facing,
    flags: {},
    playSeconds: 0,
    seen: ['orange_cat'],
    caught: ['orange_cat'],
  };
}

/** 收服的島獸放進隊伍，滿了放進島獸之家。回傳放到哪裡。 */
export function addCaught(g: GameState, m: Mon): 'party' | 'storage' {
  if (!g.caught.includes(m.species)) g.caught.push(m.species);
  if (g.party.length < MAX_PARTY) { g.party.push(m); return 'party'; }
  g.storage.push(m);
  return 'storage';
}

/** 阿橘是家裡的貓，不是島獸：一直待在隊伍裡，不送去島獸之家 */
export const STAYS_IN_PARTY = 'orange_cat';

/** 隊伍滿了又收服（v1.7 收服時問）：隊伍第 partyIndex 隻去島獸之家，新收服的補進那個位置。阿橘不去。 */
export function addCaughtSwap(g: GameState, m: Mon, partyIndex: number): boolean {
  const out = g.party[partyIndex];
  if (!out || out.species === STAYS_IN_PARTY) return false;
  if (!g.caught.includes(m.species)) g.caught.push(m.species);
  g.storage.push(out);
  g.party[partyIndex] = m;
  return true;
}

/** 隊伍第 partyIndex 隻跟島獸之家第 storageIndex 隻交換（v1.7，Steve：隊伍隨時可以換）。阿橘不換。 */
export function swapWithStorage(g: GameState, partyIndex: number, storageIndex: number): boolean {
  const p = g.party[partyIndex], s = g.storage[storageIndex];
  if (!p || !s || p.species === STAYS_IN_PARTY) return false;
  g.party[partyIndex] = s;
  g.storage[storageIndex] = p;
  return true;
}

/** 隊伍第 partyIndex 隻送去島獸之家（隊伍至少留一隻；阿橘不送） */
export function sendToStorage(g: GameState, partyIndex: number): boolean {
  const p = g.party[partyIndex];
  if (!p || g.party.length <= 1 || p.species === STAYS_IN_PARTY) return false;
  g.party.splice(partyIndex, 1);
  g.storage.push(p);
  return true;
}

/** 島獸之家第 storageIndex 隻帶回隊伍（隊伍沒滿才行） */
export function takeFromStorage(g: GameState, storageIndex: number): boolean {
  const s = g.storage[storageIndex];
  if (!s || g.party.length >= MAX_PARTY) return false;
  g.storage.splice(storageIndex, 1);
  g.party.push(s);
  return true;
}

export function markSeen(g: GameState, species: string) {
  if (!g.seen.includes(species)) g.seen.push(species);
}

/** 照權重抽一隻野生島獸，等級在範圍內隨機 */
export function rollEncounter(table: EncounterEntry[], rng: Rng): Mon {
  const total = table.reduce((s, e) => s + e.weight, 0);
  let r = rng.next() * total;
  for (const e of table) {
    r -= e.weight;
    if (r < 0) return createMon(e.monster, rng.int(e.minLevel, e.maxLevel), rng);
  }
  const e = table[table.length - 1];
  return createMon(e.monster, e.minLevel, rng);
}

export interface Storage { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }

export const SAVE_KEY = 'plusform-game-save';

export function save(g: GameState, store: Storage): void {
  store.setItem(SAVE_KEY, JSON.stringify(g));
}

/** 讀檔：格式不對或版本太新就當成沒有存檔（不讓壞掉的存檔卡死遊戲）。 */
export function load(store: Storage): GameState | null {
  const raw = store.getItem(SAVE_KEY);
  if (!raw) return null;
  try {
    const g = JSON.parse(raw) as GameState;
    if (typeof g !== 'object' || !g || g.version > SAVE_VERSION || !Array.isArray(g.party) || !g.party.length) return null;
    return migrate(g);
  } catch {
    return null;
  }
}

function migrate(g: GameState): GameState {
  // 之後存檔格式改了在這裡升級舊存檔
  g.storage ??= [];
  g.charms ??= [];
  g.flags ??= {};
  g.seen ??= [];
  g.caught ??= [];
  // v0.2 起第三張作業是石獅仔打完的腳本給的；v0.1 已經打完的存檔不會再跑那段，直接補上（12/04 Codex review）
  if (g.flags.beat_lion && !g.flags.page3) g.flags.page3 = true;
  // v1.0 開發中的存檔：進片尾時待辦還留著隔天早上，看完片尾一換地圖就重演（v1.0 Codex review）
  if (g.flags.finished && g.pending === 'last_morning') delete g.pending;
  return g;
}

/** 拿到小物（謝禮、撿到、買到）：已經有了就不會變兩個。回傳是不是新拿到的 */
export function gainCharm(g: GameState, id: string): boolean {
  if (g.charms.includes(id)) return false;
  g.charms.push(id);
  return true;
}

/** 隊伍或島獸之家裡，誰帶著這樣小物 */
export function charmHolder(g: GameState, id: string): Mon | undefined {
  return [...g.party, ...g.storage].find((m) => m.charm === id);
}

/** 讓 m 帶上小物（別隻帶著就先拿下來）；id 是 null 就是拿下來 */
export function equipCharm(g: GameState, m: Mon, id: string | null): void {
  if (id !== null) {
    if (!g.charms.includes(id)) throw new Error(`還沒有這樣小物：${id}`);
    const h = charmHolder(g, id);
    if (h) delete h.charm;
    m.charm = id;
  } else delete m.charm;
}
