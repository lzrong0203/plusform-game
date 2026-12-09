// 遊戲資料：怪獸、招式、屬性、道具都從 JSON 讀進來，這裡只定義形狀與載入時的檢查。
import { HABITS, type HabitId } from './habit';
import { OBSTACLE_KINDS, type Dir, type ObstacleKind } from './map';
import typesJson from '../data/types.json';
import movesJson from '../data/moves.json';
import monstersJson from '../data/monsters.json';
import itemsJson from '../data/items.json';
import trainersJson from '../data/trainers.json';
import scriptsJson from '../data/scripts.json';
import pagesJson from '../data/pages.json';
import charmsJson from '../data/charms.json';

export type StatKey = 'hp' | 'atk' | 'def' | 'spd';
export type StageKey = 'atk' | 'def' | 'spd' | 'acc';
export type StatusId = 'burn' | 'soaked';

export interface TypeDef { id: string; name: string; color: string }

export type MoveEffect =
  | { kind: 'stat'; target: 'self' | 'foe'; stat: StageKey; delta: number; chance?: number }
  | { kind: 'status'; target: 'foe'; status: StatusId; chance?: number }
  | { kind: 'dizzy'; target: 'foe'; chance?: number }
  | { kind: 'heal'; target: 'self'; fraction: number }
  | { kind: 'recoil'; target: 'self'; fraction: number }
  /** 擋浪：擋下這一回合對方的招（要搭配 priority 先出手） */
  | { kind: 'protect'; target: 'self' }
  /** 滿滿汁液：之後每回合結束恢復最大體力的 fraction */
  | { kind: 'regen'; target: 'self'; fraction: number };

export interface MoveDef {
  id: string; name: string; type: string; power: number; accuracy: number; pp: number;
  effect?: MoveEffect; text: string;
  /** 蓄力大招（頭目用）：第一回合只說這句預告（{mon} 換成島獸名字），下一回合才打。打完下一回合不會馬上再用。 */
  charge?: string;
  /** 連打：[最少, 最多] 下，每一下各算一次傷害（v1.7 貓貓拳：Steve「貓貓拳是有不同動畫」） */
  hits?: [number, number];
  /** 先手：數字大的先出，一樣大才比速度（沒寫是 0） */
  priority?: number;
  /** 戰鬥動畫（src/ui/moveanim.ts）；沒寫照屬性選一種 */
  anim?: string;
}

/** 選單上寫的威力：不痛的招寫「—」、連打寫「15×2–3」 */
export function powerText(mv: MoveDef): string {
  if (!mv.power) return '—';
  return mv.hits ? `${mv.power}×${mv.hits[0]}–${mv.hits[1]}` : `${mv.power}`;
}

export interface SpeciesDef {
  id: string; name: string; type: string;
  base: Record<StatKey, number>;
  catchRate: number; baseExp: number;
  /** 野生遇到時害怕的樣子（「野生的旺來仔」後面接這句） */
  scared?: string;
  /** 第一次收服時說的一句：家在哪、誰在等牠（故事 A：最後要送牠們回家） */
  home?: string;
  /** 片尾「颱風過後，每一隻都有家可以回」：家在哪裡（v1.1.15 盲測 Codex：答不出自己幫了哪幾隻、牠們後來在哪裡） */
  homeAt?: string;
  learnset: [number, string][];
  evolve?: { level: number; into: string };
  /** 習性（v0.5）：當對方時的戰鬥小規則，見 src/core/habit.ts */
  habit?: HabitId;
  dex: string;
  art: { front: string; back: string };
}

export type ItemDef =
  | { id: string; name: string; kind: 'capture'; bonus: number; price: number; text: string }
  /** cure：順便治好曬傷、濕透（冬瓜茶；系統設計準則 EC4，12/06：80 點永遠補不滿，被青草茶取代） */
  | { id: string; name: string; kind: 'heal'; amount: number; cure?: boolean; price: number; text: string };

export interface TrainerDef {
  id: string; name: string;
  /** 劇情戰（守護獸）：不能收服、不能逃 */
  guardian?: boolean;
  /** moves：指定帶哪幾招（不照等級表）。12/06 新招往前移以後，阿明第二場的柿餅仔照等級表會多學曬太陽，平衡是照原本的招調的 */
  party: { species: string; level: number; moves?: string[] }[];
  money: number; flag: string;
  intro: string[]; lose: string[];
  /** intro 在戰鬥一開始才講（說的是地圖上看不到的東西；v1.1.7 盲測 Codex：燈塔頂「小風縮在欄杆角落」，小風在陽台外面看不到） */
  introInBattle?: boolean;
  bgm?: string;
  /** 戰鬥裡站在島獸後面的訓練師圖（v0.6：進場看得出是跟誰打） */
  art?: string;
  /** 打輸不回休息的地方，回到這裡再來一次（v1.0 最後一場：回頂樓門口，阿明「再一次！」） */
  retry?: { map: string; x: number; y: number; facing?: Dir; say: string[] };
}

/** 腳本步驟（見 src/data/scripts.json 的說明） */
/** wind 開場的怪風、pages 三張作業並排、peek 草叢探頭；v0.5 中場：night 天黑、tv 電視、swirl 窗邊的小風、chase 阿橘追過去 */
/** 山頂（阿明第二場之後）：summit_look 鏡頭移到山頂的小風、ming_catch 阿明用傘罩住它、ming_release 放走、summit_back 回主角 */
/** 海邊：bell_wind 燈塔門口，警鐘的繩子上纏著一小團風 */
export const CUTSCENES = ['wind', 'pages', 'peek', 'kite', 'night', 'tv', 'swirl', 'chase', 'summit_look', 'wind_drift', 'ming_catch', 'ming_release', 'summit_back', 'bell_wind', 'bell_wind_go', 'tower_gust', 'sendoff_open', 'sendoff_kite', 'sendoff_ming', 'sendoff_line', 'sendoff_far', 'storm', 'radio', 'phone', 'page_fall', 'partner_back', 'wanglai_home', 'wanglai_back', 'card_sendoff', 'card_night', 'card_morning', 'card_close'] as const;
export type Cutscene = (typeof CUTSCENES)[number];

export type ScriptStep =
  | { say: string[] }
  | { heal: true }
  | { shop: string[] }
  | { battle: string; win?: string }
  | { give: string; n?: number; quiet?: boolean }
  | { money: number }
  | { flag: string }
  | { if: string; then?: string; else?: string }
  /** 接著跑另一個腳本（if 分兩條講不同的話以後，接回同一段） */
  | { next: string }
  /** 頭上冒符號：who 是 cat、hero 或村民的 id；icon 見 src/ui/emote.ts */
  | { emote: string; icon: 'surprise' | 'question' | 'sweat' | 'heart' }
  /** 撿到一張作業：設旗標（page 就是旗標名），把那張圖攤開給玩家看，同時說 say 這幾句 */
  | { page: string; say: string[] }
  /** 用程式演的小過場（沒有字）：wind 是開場的怪風把作業吹走 */
  | { cutscene: Cutscene }
  /** 地圖上幫忙（v0.5）：kind 是哪一種障礙；by 是誰來幫：島獸 id，或 hero（主角和阿橘自己來，比較慢） */
  /** line：島獸冒出來以後才講的那句（講牠在做什麼，牠要先在畫面上；v1.1.11 盲測 Codex 圖 18） */
  | { help: ObstacleKind; by: string; line?: string }
  /** 換地圖（坐阿伯的小貨車上山、下山；天黑回阿嬤家）：腳本到這裡結束；then：到了以後接著跑的腳本 */
  | { goto: string; x: number; y: number; facing?: Dir; then?: string }
  /** 問玩家（v0.5，阿伯問要去哪）：choose 是問句（左上角小框裡一直看得到），選了就接著跑那個選項的腳本；按取消就結束 */
  | { choose: string; options: { label: string; then: string }[] }
  | { ending: true }
  /** 片尾：工作人員名單，看完回到村子（設 finished 旗標） */
  | { credits: true }
  /** 馬上存檔（演完一大段、後面還有一串對話時：關掉網頁再回來不用重做，v1.0 Codex review） */
  | { save: true };

/** 島獸的隨身小物（v1.8）：effect 是哪一種作用，程式照這個決定什麼時候發揮 */
export const CHARM_EFFECTS = ['spare', 'coil', 'thermos', 'megaphone', 'amulet', 'chime'] as const;
export type CharmEffect = (typeof CHARM_EFFECTS)[number];
export interface CharmDef { id: string; name: string; effect: CharmEffect; price: number; text: string }

export interface GameData {
  types: Map<string, TypeDef>;
  chart: Record<string, Record<string, number>>;
  moves: Map<string, MoveDef>;
  species: Map<string, SpeciesDef>;
  items: Map<string, ItemDef>;
  trainers: Map<string, TrainerDef>;
  scripts: Record<string, ScriptStep[]>;
  pages: Map<string, PageDef>;
  charms: Map<string, CharmDef>;
}

/** 撿回來的作業（src/data/pages.json） */
export interface PageDef {
  id: string;
  n: number;
  title: string;
  image: string;
  swirl: 1 | 2 | 3 | 4 | 5;
  note: string;
  /** 漩渦中心在圖上的位置（0–1） */
  swirlAt: [number, number];
}

function byId<T extends { id: string }>(list: T[], what: string): Map<string, T> {
  const m = new Map<string, T>();
  for (const x of list) {
    if (m.has(x.id)) throw new Error(`${what} 的 id 重複：${x.id}`);
    m.set(x.id, x);
  }
  return m;
}

/** 檢查資料互相對得上：招式的屬性存在、怪獸學的招存在、進化目標存在……錯了直接丟錯，開遊戲或跑測試就會發現。 */
/** battle.ts 的 applyEffect 認得的效果種類 */
const EFFECT_KINDS: string[] = ['stat', 'status', 'dizzy', 'heal', 'recoil', 'protect', 'regen'];

export function validate(d: GameData): string[] {
  const errs: string[] = [];
  for (const [a, row] of Object.entries(d.chart)) {
    if (!d.types.has(a)) errs.push(`相剋表的攻方屬性不存在：${a}`);
    for (const b of Object.keys(row)) if (!d.types.has(b)) errs.push(`相剋表的守方屬性不存在：${a}→${b}`);
  }
  for (const m of d.moves.values()) {
    if (!d.types.has(m.type)) errs.push(`招式 ${m.id} 的屬性不存在：${m.type}`);
    if (m.accuracy < 1 || m.accuracy > 100) errs.push(`招式 ${m.id} 命中率要在 1–100`);
    if (m.power < 0) errs.push(`招式 ${m.id} 威力不能是負的`);
    if (m.power === 0 && !m.effect) errs.push(`招式 ${m.id} 沒威力也沒效果`);
    if (m.effect && !EFFECT_KINDS.includes(m.effect.kind)) errs.push(`招式 ${m.id} 的效果種類不認得：${m.effect.kind}`);
    if (m.charge && m.power === 0) errs.push(`招式 ${m.id} 蓄力大招要有威力`);
    if (m.hits && (m.power === 0 || m.hits[0] < 1 || m.hits[1] < m.hits[0])) errs.push(`招式 ${m.id} 連打要有威力，次數 [最少, 最多]`);
  }
  for (const s of d.species.values()) {
    if (!d.types.has(s.type)) errs.push(`怪獸 ${s.id} 的屬性不存在：${s.type}`);
    for (const k of ['hp', 'atk', 'def', 'spd'] as const) if (!(s.base[k] > 0)) errs.push(`怪獸 ${s.id} 的 ${k} 要大於 0`);
    if (s.catchRate < 0 || s.catchRate > 255) errs.push(`怪獸 ${s.id} 的 catchRate 要在 0–255`);
    if (!s.learnset.some(([lv]) => lv <= 1)) errs.push(`怪獸 ${s.id} 一級沒有任何招式`);
    for (const [, mv] of s.learnset) if (!d.moves.has(mv)) errs.push(`怪獸 ${s.id} 要學的招式不存在：${mv}`);
    if (s.evolve && !d.species.has(s.evolve.into)) errs.push(`怪獸 ${s.id} 的進化目標不存在：${s.evolve.into}`);
    // 蓄力大招只給頭目：玩家的島獸用了，介面要能鎖住下一回合，現在沒做
    if (s.catchRate > 0 || s.id === 'orange_cat') for (const [, mv] of s.learnset) if (d.moves.get(mv)?.charge) errs.push(`怪獸 ${s.id} 是玩家會有的島獸，不能學蓄力大招：${mv}`);
    if (s.catchRate > 0 && !s.scared) errs.push(`怪獸 ${s.id} 會在野外遇到，要寫 scared（害怕的樣子）`);
    if (s.catchRate > 0 && !s.home) errs.push(`怪獸 ${s.id} 收得到，要寫 home（家在哪、誰在等）`);
    if (s.habit && !(HABITS as readonly string[]).includes(s.habit)) errs.push(`怪獸 ${s.id} 的習性不存在：${s.habit}`);
  }
  for (const c of d.charms.values()) {
    if (!(CHARM_EFFECTS as readonly string[]).includes(c.effect)) errs.push(`小物 ${c.id} 的作用不認得：${c.effect}`);
    if (d.items.has(c.id)) errs.push(`小物 ${c.id} 跟道具同名`);
  }
  for (const t of d.trainers.values()) {
    if (!t.party.length) errs.push(`訓練師 ${t.id} 沒有島獸`);
    for (const p of t.party) {
      if (!d.species.has(p.species)) errs.push(`訓練師 ${t.id} 的島獸不存在：${p.species}`);
      if (!(p.level >= 1 && p.level <= 50)) errs.push(`訓練師 ${t.id} 的 ${p.species} 等級要在 1–50`);
      for (const mv of p.moves ?? []) if (!d.moves.has(mv)) errs.push(`訓練師 ${t.id} 的 ${p.species} 招式不存在：${mv}`);
      if (p.moves && (p.moves.length < 1 || p.moves.length > 4)) errs.push(`訓練師 ${t.id} 的 ${p.species} 要帶 1–4 招`);
    }
  }
  for (const [id, steps] of Object.entries(d.scripts)) {
    if (!Array.isArray(steps)) continue;
    for (const st of steps) {
      const ref = (k: string | undefined) => { if (k && !d.scripts[k]) errs.push(`腳本 ${id} 要接的腳本不存在：${k}`); };
      // 商店、給東西：道具或小物都可以（小物只有一個，給第二次不會變兩個）
      if ('shop' in st) for (const it of st.shop) if (!d.items.has(it) && !d.charms.has(it)) errs.push(`腳本 ${id} 商店賣的道具不存在：${it}`);
      if ('give' in st && !d.items.has(st.give) && !d.charms.has(st.give)) errs.push(`腳本 ${id} 要給的道具不存在：${st.give}`);
      if ('battle' in st) { if (!d.trainers.has(st.battle)) errs.push(`腳本 ${id} 的訓練師不存在：${st.battle}`); ref(st.win); }
      if ('if' in st) { ref(st.then); ref(st.else); }
      if ('next' in st) ref(st.next);
      if ('goto' in st) ref(st.then);
      if ('choose' in st) { if (!st.options.length) errs.push(`腳本 ${id} 的 choose 沒有選項`); for (const o of st.options) ref(o.then); }
      if ('emote' in st && !['surprise', 'question', 'sweat', 'heart'].includes(st.icon)) errs.push(`腳本 ${id} 的符號不存在：${st.icon}`);
      if ('page' in st && !d.pages.has(st.page)) errs.push(`腳本 ${id} 的作業不存在：${st.page}`);
      if ('cutscene' in st && !CUTSCENES.includes(st.cutscene)) errs.push(`腳本 ${id} 的過場不存在：${st.cutscene}`);
      if ('help' in st) {
        if (!(OBSTACLE_KINDS as readonly string[]).includes(st.help)) errs.push(`腳本 ${id} 的幫忙種類不存在：${st.help}`);
        if (st.by !== 'hero' && !d.species.has(st.by)) errs.push(`腳本 ${id} 幫忙的島獸不存在：${st.by}`);
      }
      // 條件跟 check() 一樣拆：| 再 &，前面的 ! 拿掉
      if ('if' in st) {
        for (const c of st.if.split(/[|&]/).map((x) => x.replace(/^!+/, ''))) {
          const sp = c.startsWith('has:') ? c.slice(4) : c.startsWith('party:') ? c.slice(6) : c.startsWith('seen:') ? c.slice(5) : null;
          if (sp !== null && !d.species.has(sp)) errs.push(`腳本 ${id} 的條件問的島獸不存在：${st.if}`);
        }
      }
    }
  }
  for (const p of d.pages.values()) if (!(p.swirl >= 1 && p.swirl <= 5)) errs.push(`作業 ${p.id} 的 swirl 要在 1–5`);
  return errs;
}

export function loadData(): GameData {
  const d: GameData = {
    types: byId(typesJson.types, '屬性'),
    chart: typesJson.chart as Record<string, Record<string, number>>,
    moves: byId(movesJson.moves as MoveDef[], '招式'),
    species: byId(monstersJson.monsters as SpeciesDef[], '怪獸'),
    items: byId(itemsJson.items as ItemDef[], '道具'),
    trainers: byId(trainersJson.trainers as TrainerDef[], '訓練師'),
    scripts: Object.fromEntries(Object.entries(scriptsJson.scripts).filter(([k]) => !k.startsWith('_'))) as Record<string, ScriptStep[]>,
    pages: byId(pagesJson.pages as PageDef[], '作業'),
    charms: byId(charmsJson.charms as CharmDef[], '小物'),
  };
  const errs = validate(d);
  if (errs.length) throw new Error('遊戲資料有錯：\n' + errs.join('\n'));
  return d;
}

let cached: GameData | null = null;
export function data(): GameData {
  return (cached ??= loadData());
}
