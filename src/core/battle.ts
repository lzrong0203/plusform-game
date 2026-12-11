// 回合制戰鬥：純邏輯，不碰畫面。resolveTurn 吃玩家這回合的選擇，回傳一串事件（訊息、扣血、收服搖晃…），畫面照順序播。
import { data, type CharmEffect, type GameData, type MoveDef, type StageKey, type StatusId } from './data';
import { charmOf, displayName, gainExp, maxHp, stats, type LevelUpResult, type Mon } from './monster';
import type { Rng } from './rng';
import { GUST_FRACTION, habitCatchMul, initHabit, SPIN_BLOCKS, spinBlocks, TIDE_EVERY, type HabitState } from './habit';

export type Side = 'player' | 'enemy';

export interface Fighter {
  party: Mon[];
  active: number;
  stages: Record<StageKey, number>;
  /** 頭暈還剩幾回合 */
  dizzy: number;
  /** 正在蓄力的招式（招式欄位置）；下一回合一定放出來 */
  charging: number | null;
  /** 剛放完的蓄力大招，下一回合不會馬上再用 */
  cooldown: string | null;
  /** 擋浪：這一回合擋下對方的招；連著用幾次（越連越容易失敗） */
  protect?: boolean;
  protectStreak?: number;
  /** 滿滿汁液：之後每回合結束恢復一點（換下場就沒了） */
  regen?: number;
}

export interface BattleState {
  wild: boolean;
  /** 訓練師或守護獸（野生的沒有） */
  foe?: { name: string; guardian?: boolean };
  player: Fighter;
  enemy: Fighter;
  turn: number;
  runAttempts: number;
  /** 這場有上場過的我方島獸（分經驗用） */
  participants: string[];
  /** 野生的島獸體力剩一半以下時，提示過「可以撐傘了」（每場只提示一次） */
  calmHinted: boolean;
  /** 對方現在這隻的習性（v0.5，src/core/habit.ts）；換下一隻時重來 */
  habit: HabitState | null;
  /** 還沒收服過任何島獸（隊伍只有阿橘、島獸之家空著）：傘的效果加倍。
   *  v1.1.5 盲測 Gemini：第一隻旺來仔撐了四次傘才收到，教學那一場就拖了兩分多鐘 */
  firstCatch?: boolean;
  /** 這場已經發揮過的小物（每場一次的：平安符、保溫壺），存 `uid:作用` */
  charmUsed?: string[];
  /** 每回合都會發生的回血（吸回、喝汁、曬太陽）：講過一次的，存 `uid:哪一種`。第二次起不再停下來講，只在數字下面寫小字
   *  （v1.1.30 盲測 Gemini D9、D14：茶米仔、柿餅仔每回合都停一句，打起來很拖） */
  told?: string[];
  result: null | 'win' | 'lose' | 'run' | 'caught';
}

export type Action =
  | { kind: 'move'; index: number }
  | { kind: 'item'; itemId: string; targetIndex?: number }
  | { kind: 'switch'; index: number }
  | { kind: 'run' }
  /** 風颱仔那一場的傘鍵（不用背包裡的傘）：還在怕 → 擋風；放心了 → 讓牠躲 */
  | { kind: 'umbrella' };

export type BattleEvent =
  | { t: 'msg'; text: string }
  | { t: 'move'; side: Side; moveId: string }
  /** 連打的第幾下（0 起算）：畫面每一下換一隻爪子 */
  | { t: 'hit'; side: Side; index: number; of: number }
  | { t: 'damage'; side: Side; amount: number; hp: number; maxHp: number; eff: number; crit: boolean }
  /** tag：數字下面的小字（每回合都會補的那種，第二次起不講話，只寫這個） */
  | { t: 'heal'; side: Side; amount: number; hp: number; maxHp: number; tag?: string }
  | { t: 'miss'; side: Side }
  | { t: 'stat'; side: Side; stat: StageKey; delta: number }
  | { t: 'status'; side: Side; status: StatusId | 'dizzy' }
  | { t: 'faint'; side: Side }
  | { t: 'switch'; side: Side; index: number }
  | { t: 'throw'; itemId: string; shakes: number; success: boolean }
  /** 頭目在蓄力（畫面可以晃一下、讓玩家注意） */
  | { t: 'charge'; side: Side; moveId: string }
  /** 野生的島獸冷靜下來了：可以撐傘（畫面把「道具」亮一下） */
  | { t: 'calm' }
  /** 睡著的醒了：習性的牌子跟「被吵醒了」那句一起換（v1.1.25 盲測 Gemini 505 秒：講了「被傘的聲音吵醒了」，牌子還寫睡著了，要等那回合打完才換） */
  | { t: 'wake' }
  /** 風颱仔：撐傘擋風（guard）、大風（gust，blocked 有沒有擋住）、放心了（settle） */
  | { t: 'guard' }
  | { t: 'gust'; blocked: boolean }
  | { t: 'settle' }
  /** 擋風格變了（擋住一陣、轉慢了、放心了）：畫面播到這裡才更新，不要先讀回合結束的狀態 */
  | { t: 'blocks'; filled: number; of: number }
  | { t: 'exp'; uid: string; amount: number }
  | { t: 'levelup'; uid: string; result: LevelUpResult }
  | { t: 'end'; result: NonNullable<BattleState['result']> };

export const STAGE_NAME: Record<StageKey, string> = { atk: '攻擊', def: '防禦', spd: '速度', acc: '命中' };
const STATUS_NAME: Record<StatusId, string> = { burn: '曬傷', soaked: '濕透' };

export const freshStages = (): Record<StageKey, number> => ({ atk: 0, def: 0, spd: 0, acc: 0 });

/** 第一次收服時傘的效果幾倍：旺來仔體力剩一半時從 50% 變幾乎一定成功，滿血時約一半 */
export const FIRST_CATCH_MUL = 2;

export function startBattle(playerParty: Mon[], enemyParty: Mon[], wild: boolean, foe?: BattleState['foe']): BattleState {
  const first = playerParty.findIndex((m) => m.hp > 0);
  if (first < 0) throw new Error('隊伍裡沒有能上場的島獸');
  return {
    wild,
    foe,
    player: { party: playerParty, active: first, stages: freshStages(), dizzy: 0, charging: null, cooldown: null },
    enemy: { party: enemyParty, active: 0, stages: freshStages(), dizzy: 0, charging: null, cooldown: null },
    turn: 0,
    runAttempts: 0,
    participants: [playerParty[first].uid],
    calmHinted: false,
    habit: initHabit(data().species.get(enemyParty[0].species)?.habit),
    result: null,
  };
}

export const activeMon = (f: Fighter) => f.party[f.active];

/** 訊息裡怎麼稱呼敵方的島獸：野生的／阿明的／（守護獸直接叫名字） */
function foeLabel(st: BattleState) {
  if (st.wild) return '野生的';
  if (st.foe?.guardian) return '';
  return st.foe ? `${st.foe.name}的` : '對方的';
}
const other = (s: Side): Side => (s === 'player' ? 'enemy' : 'player');

/** 能力階段倍率：+1 = 1.5 倍、-1 = 2/3 倍，最多 ±6 */
export function stageMul(stage: number): number {
  return stage >= 0 ? (2 + stage) / 2 : 2 / (2 - stage);
}

export function effectiveness(moveType: string, defType: string, d: GameData = data()): number {
  return d.chart[moveType]?.[defType] ?? 1;
}

/** 招式選單左邊說明的最後一行：這一招的屬性打誰很有效、打誰減半。平沒有相剋，寫「打誰都一樣」。
 *  v1.1.25 盲測：相剋只有阿伯講過一次，做決定的畫面上看不到（Gemini）；「平」是什麼看不懂（兩位）。 */
export function typeRule(moveType: string, d: GameData = data()): string {
  const name = (id: string) => d.types.get(id)?.name ?? id;
  const row = d.chart[moveType];
  const strong = row ? Object.keys(row).filter((k) => row[k] > 1).map(name) : [];
  const weak = row ? Object.keys(row).filter((k) => row[k] < 1).map(name) : [];
  if (!strong.length && !weak.length) return `${name(moveType)}：打誰都一樣`;
  const parts = [strong.length ? `打${strong.join('、')}很有效` : '', weak.length ? `打${weak.join('、')}減半` : ''].filter(Boolean);
  // 兩段用「　」隔開（跟說明框第二行一樣）：小手機一行放不下時剛好在中間換行
  return `${name(moveType)}：${parts.join('　')}`;
}

/** 隊伍選單用：我方這隻（照牠自己的屬性）對上對方，誰占便宜。牠的屬性打對方加倍 → good；對方的屬性打牠加倍 → bad；其他 null。
 *  v0.3 盲測：新夥伴要有用、要看得出來。 */
export function matchup(mineType: string, foeType: string, d: GameData = data()): 'good' | 'bad' | null {
  if (effectiveness(mineType, foeType, d) > 1) return 'good';
  if (effectiveness(foeType, mineType, d) > 1) return 'bad';
  return null;
}

function effStat(f: Fighter, key: 'atk' | 'def' | 'spd', d: GameData): number {
  const m = activeMon(f);
  let v = stats(m, d)[key] * stageMul(f.stages[key]);
  if (key === 'spd' && m.status === 'soaked') v *= 0.5;
  return v;
}

/** 傷害公式。roll 是 0.85–1.0 的亂數係數，crit 會心一擊 1.5 倍；同屬性加成 1.5 倍。 */
export function calcDamage(attacker: Mon, aStages: Record<StageKey, number>, defender: Mon, dStages: Record<StageKey, number>,
  move: MoveDef, roll: number, crit: boolean, d: GameData = data()): { damage: number; eff: number } {
  const as = d.species.get(attacker.species)!;
  const ds = d.species.get(defender.species)!;
  // 會心一擊無視對自己不利的階段
  const atkStage = crit ? Math.max(0, aStages.atk) : aStages.atk;
  const defStage = crit ? Math.min(0, dStages.def) : dStages.def;
  const atk = stats(attacker, d).atk * stageMul(atkStage);
  const def = stats(defender, d).def * stageMul(defStage);
  const eff = effectiveness(move.type, ds.type, d);
  const stab = move.type === as.type ? 1.5 : 1;
  const base = ((2 * attacker.level) / 5 + 2) * move.power * (atk / def) / 50 + 2;
  const damage = Math.max(1, Math.floor(base * stab * eff * roll * (crit ? 1.5 : 1)));
  return { damage, eff };
}

export function speedOf(st: BattleState, side: Side, d: GameData = data()): number {
  return effStat(st[side], 'spd', d);
}

/** 纏線讓快飄走的多留幾回合（這回合結束照樣減 1，所以 2 = 多一回合）；12/06 系統設計準則 BT3 */
export const TANGLE_TURNS = 2;
const charmReady = (st: BattleState, m: Mon, eff: CharmEffect) => !(st.charmUsed ?? []).includes(`${m.uid}:${eff}`);
const useCharm = (st: BattleState, m: Mon, eff: CharmEffect) => { (st.charmUsed ??= []).push(`${m.uid}:${eff}`); };
/** 每回合的回血：這場第一次就講一句（回傳 true），之後只在數字下面寫 tag */
function healOnce(st: BattleState, m: Mon, kind: string, heal: Extract<BattleEvent, { t: 'heal' }>, tag: string, text: string, ev: BattleEvent[]) {
  const key = `${m.uid}:${kind}`;
  if ((st.told ??= []).includes(key)) { ev.push({ ...heal, tag }); return; }
  st.told.push(key);
  ev.push(heal, { t: 'msg', text });
}

function applyDamage(st: BattleState, side: Side, amount: number, ev: BattleEvent[], eff: number, crit: boolean, d: GameData) {
  const m = activeMon(st[side]);
  // 風颱仔不會被打倒：體力最少留 1，掉到一半以下就放心（會心一擊、曬傷也不會直接判贏：Codex 審查）
  // 香包（v1.8）：我方上場的帶著，野生的最後一下留 1 點，留給玩家撐傘
  const spare = side === 'enemy' && st.wild && charmOf(activeMon(st.player), d) === 'spare';
  // 平安符（v1.8）：會倒下的那一下撐住剩 1，每場一次
  const amulet = side === 'player' && m.hp > 1 && amount >= m.hp && charmOf(m, d) === 'amulet' && charmReady(st, m, 'amulet');
  const floor = (side === 'enemy' && st.habit?.id === 'spin') || spare || amulet ? 1 : 0;
  const dealt = Math.max(0, Math.min(m.hp - floor, amount));
  const saved = floor === 1 && amount >= m.hp && m.hp > 0;
  m.hp -= dealt;
  ev.push({ t: 'damage', side, amount: dealt, hp: m.hp, maxHp: maxHp(m, d), eff, crit });
  if (saved && amulet) {
    useCharm(st, m, 'amulet');
    ev.push({ t: 'msg', text: `平安符亮了一下，${displayName(m, d)}撐住了！` });
  } else if (saved && spare && st.habit?.id !== 'spin') ev.push({ t: 'msg', text: `${displayName(m, d)}累得坐下來，聞到香包的味道，沒有跑掉。` });
  const h = st.habit;
  if (side === 'enemy' && h?.id === 'sleepy' && h.asleep && dealt > 0 && m.hp > 0) {
    h.asleep = false;
    ev.push({ t: 'wake' }, { t: 'msg', text: `${displayName(m, d)}被打醒了！` });
  }
  if (side === 'enemy' && h?.id === 'spin' && !h.calm && !h.tired && m.hp * 2 <= maxHp(m, d)) {
    h.tired = true;
    // 打不倒：至少要擋過一陣風才會放心（v1.0 平衡模擬：晴屬性打頭陣第 2 回合就打到一半，玩家一次大風都沒看到）
    if ((h.blocked ?? 0) >= 1) settle(st, ev, d);
    else {
      ev.push({ t: 'blocks', ...spinBlocks(h)! });
      ev.push({ t: 'msg', text: `${displayName(m, d)}轉慢了一點，眼睛一直往傘那邊看。` });
    }
  }
}

/** 風颱仔放心了：不轉了、不攻擊，傘鍵變「讓牠躲」 */
function settle(st: BattleState, ev: BattleEvent[], d: GameData) {
  const h = st.habit!;
  h.calm = true; h.gustNext = false; h.guard = false;
  ev.push({ t: 'settle' });
  ev.push({ t: 'blocks', ...spinBlocks(h)! });
  ev.push({ t: 'msg', text: `${displayName(activeMon(st.enemy), d)}不轉了，慢慢飄到傘旁邊，眨了眨眼睛。` });
}

/** 大風：傘撐著就擋住（擋到兩陣就放心）；沒撐，全隊各扣最大體力 1/5（後排的最少留 1，不會在後面倒下） */
function gust(st: BattleState, ev: BattleEvent[], d: GameData) {
  const h = st.habit!;
  const name = displayName(activeMon(st.enemy), d);
  h.gustNext = false;
  // 每一陣說得不一樣，擋住以後的反應也一陣比一陣近（v1.1.25 盲測 Gemini：最後一場三次一模一樣）
  h.gusts = (h.gusts ?? 0) + 1;
  ev.push({ t: 'msg', text: h.gusts === 1 ? `${name}捲起了一陣大風！` : h.gusts === 2 ? '又一陣大風捲過來！' : `${name}用盡力氣，捲起一陣大風！` });
  if (h.guard) {
    h.guard = false;
    h.blocked = (h.blocked ?? 0) + 1;
    ev.push({ t: 'gust', blocked: true });
    ev.push({ t: 'blocks', ...spinBlocks(h)! });
    const settles = h.blocked >= SPIN_BLOCKS || !!h.tired;
    if (h.blocked === 1) ev.push({ t: 'msg', text: `大風被傘擋住了！${name}盯著傘，眼睛睜得好大。` });
    else if (!settles) ev.push({ t: 'msg', text: `又擋住了！${name}往傘這邊飄近了一點。` }, { t: 'msg', text: '阿明：「它一直在看傘耶……」' });
    else ev.push({ t: 'msg', text: `擋住了！${name}轉得越來越慢。` });
    if (settles) settle(st, ev, d);
    return;
  }
  ev.push({ t: 'gust', blocked: false });
  const me = activeMon(st.player);
  for (const m of st.player.party) {
    if (m === me || m.hp <= 0) continue;
    m.hp = Math.max(1, m.hp - Math.max(1, Math.floor(maxHp(m, d) * GUST_FRACTION)));
  }
  applyDamage(st, 'player', Math.max(1, Math.floor(maxHp(me, d) * GUST_FRACTION)), ev, 1, false, d);
  if (st.player.party.length > 1) ev.push({ t: 'msg', text: '隊伍裡的大家也被吹得東倒西歪。' });
}

function changeStage(st: BattleState, side: Side, stat: StageKey, delta: number, ev: BattleEvent[], d: GameData) {
  const f = st[side];
  const name = displayName(activeMon(f), d);
  const before = f.stages[stat];
  f.stages[stat] = Math.max(-6, Math.min(6, before + delta));
  if (f.stages[stat] === before) {
    ev.push({ t: 'msg', text: `${name}的${STAGE_NAME[stat]}已經${delta > 0 ? '不能再升高' : '不能再降低'}了！` });
    return;
  }
  ev.push({ t: 'stat', side, stat, delta });
  ev.push({ t: 'msg', text: `${name}的${STAGE_NAME[stat]}${Math.abs(delta) >= 2 ? '大幅' : ''}${delta > 0 ? '上升' : '下降'}了！` });
}

function applyEffect(st: BattleState, user: Side, move: MoveDef, rng: Rng, ev: BattleEvent[], d: GameData) {
  const e = move.effect;
  if (!e) return;
  if ('chance' in e && e.chance !== undefined && !rng.chance(e.chance / 100)) return;
  const target = e.target === 'self' ? user : other(user);
  const tm = activeMon(st[target]);
  if (e.kind !== 'heal' && e.target === 'foe' && tm.hp <= 0) return;
  switch (e.kind) {
    case 'stat': {
      // 大聲公（v1.8）：改變能力的招（不攻擊的那種）效果兩倍
      const loud = move.power === 0 && charmOf(activeMon(st[user]), d) === 'megaphone';
      if (loud) ev.push({ t: 'msg', text: '拿起大聲公——' });
      changeStage(st, target, e.stat, loud ? e.delta * 2 : e.delta, ev, d);
      // 纏線（12/06 系統設計準則 BT3）：快飄走的被纏住，每場一次多留一回合（+2：這回合結束照樣減 1，等於多一回合能撐傘）
      const h = st.habit;
      if (user === 'player' && target === 'enemy' && e.stat === 'spd' && e.delta < 0 && h?.id === 'drift' && !h.tangled) {
        h.tangled = true;
        h.turnsLeft = (h.turnsLeft ?? 0) + TANGLE_TURNS;
        ev.push({ t: 'msg', text: `線纏住了${displayName(activeMon(st.enemy), d)}，一時飄不走了！` });
      }
      break;
    }
    case 'status':
      if (tm.status) {
        if (move.power === 0) ev.push({ t: 'msg', text: '但是沒有效果。' });
        return;
      }
      tm.status = e.status;
      ev.push({ t: 'status', side: target, status: e.status });
      ev.push({ t: 'msg', text: `${displayName(tm, d)}${STATUS_NAME[e.status]}了！` });
      break;
    case 'dizzy':
      if (st[target].dizzy > 0) return;
      st[target].dizzy = rng.int(2, 4);
      ev.push({ t: 'status', side: target, status: 'dizzy' });
      ev.push({ t: 'msg', text: `${displayName(tm, d)}被吹得頭暈眼花！` });
      break;
    case 'protect': {
      // 連著用：第二次一半機會、第三次四分之一……（系統設計準則 BT2，12/06：原本擋浪跟縮成一團一模一樣）
      const n = st[target].protectStreak ?? 0;
      if (n > 0 && !rng.chance(0.5 ** n)) {
        st[target].protectStreak = 0;
        ev.push({ t: 'msg', text: '連著擋太多次，這次沒站穩……' });
        return;
      }
      st[target].protect = true;
      st[target].protectStreak = n + 1;
      ev.push({ t: 'msg', text: `${displayName(tm, d)}四隻腳站穩，準備擋下這一回合的攻擊！` });
      break;
    }
    case 'regen':
      if (st[target].regen) { ev.push({ t: 'msg', text: '已經在慢慢恢復了。' }); return; }
      st[target].regen = e.fraction;
      ev.push({ t: 'msg', text: `${displayName(tm, d)}之後每回合都會恢復一點體力。` });
      break;
    case 'recoil': {
      const dmg = Math.max(1, Math.floor(maxHp(tm, d) * e.fraction));
      ev.push({ t: 'msg', text: `${displayName(tm, d)}也受到了反作用力！` });
      applyDamage(st, target, dmg, ev, 1, false, d);
      break;
    }
    case 'heal': {
      const mx = maxHp(tm, d);
      const amt = Math.min(mx - tm.hp, Math.ceil(mx * e.fraction));
      // 攻擊順便回血的招（茶園起霧）滿血時不用多講一句
      if (amt <= 0) { if (move.power === 0) ev.push({ t: 'msg', text: '但是體力已經是滿的。' }); return; }
      tm.hp += amt;
      const heal = { t: 'heal', side: target, amount: amt, hp: tm.hp, maxHp: mx } as const;
      // 攻擊順便回血：講成「吸回」，看得出是這一招的效果（v1.1.25 盲測 Gemini：茶園起霧每回合「恢復了體力」，不知道是招式還是特性）
      if (move.power > 0) healOnce(st, tm, 'drain', heal, '吸回', `${displayName(tm, d)}從打中的地方吸回了一點體力！`, ev);
      else ev.push(heal, { t: 'msg', text: `${displayName(tm, d)}恢復了體力！` });
      break;
    }
  }
}

function useMove(st: BattleState, side: Side, index: number, rng: Rng, ev: BattleEvent[], d: GameData) {
  const f = st[side];
  const m = activeMon(f);
  const name = displayName(m, d);
  const h = side === 'enemy' ? st.habit : null;
  if (h?.id === 'spin') {
    if (h.calm) { ev.push({ t: 'msg', text: `${name}停在傘旁邊，等你。` }); return; }
    if (h.gustNext) { gust(st, ev, d); return; }
  }
  if (h?.id === 'sleepy' && h.asleep) {
    ev.push({ t: 'msg', text: `${name}睡得頭一點一點……` });
    return;
  }
  let copied: string | null = null;
  if (h?.id === 'mimic') {
    if (!h.copy) {
      ev.push({ t: 'msg', text: `${name}想學你，可是學不會，愣在那裡。` });
      return;
    }
    copied = h.copy;
  }
  const slot = copied ? null : index >= 0 ? m.moves[index] : null; // -1：招式都用完了，硬拚
  const move = d.moves.get(copied ?? (slot ? slot.id : STRUGGLE))!;
  if (h?.id === 'spin') h.lastMove = move.id;
  if (f.dizzy > 0) {
    f.dizzy -= 1;
    if (f.dizzy === 0) {
      ev.push({ t: 'msg', text: `${name}不暈了！` });
    } else if (rng.chance(1 / 3)) {
      ev.push({ t: 'msg', text: `${name}頭暈到搞錯方向，撞到自己了！` });
      const dmg = Math.max(1, Math.floor(maxHp(m, d) / 10));
      applyDamage(st, side, dmg, ev, 1, false, d);
      // 蓄力被打斷：下次要衝撞前重新預告，不會沒預告就撞過來（12/04 Codex review）
      f.charging = null;
      return;
    }
  }
  // 蓄力大招（只有敵方會用）：第一回合只預告，下一回合才放
  if (side === 'enemy' && move.charge) {
    if (f.charging === null) {
      f.charging = index;
      ev.push({ t: 'charge', side, moveId: move.id });
      ev.push({ t: 'msg', text: move.charge.replace('{mon}', name) });
      return;
    }
    f.charging = null;
    f.cooldown = move.id;
  } else if (side === 'enemy') f.cooldown = null;
  if (slot) slot.pp = Math.max(0, slot.pp - 1);
  if (move.effect?.kind !== 'protect') f.protectStreak = 0;
  ev.push({ t: 'move', side, moveId: move.id });
  ev.push({ t: 'msg', text: copied ? `${name}學你使出了${move.name}！` : `${name}使出了${move.name}！` });
  const foe = other(side);
  // 對方這回合擋浪：打過去的招、對對方用的招都被擋下（對自己用的照樣有效）
  if (st[foe].protect && (move.power > 0 || move.effect?.target === 'foe')) {
    ev.push({ t: 'msg', text: `${displayName(activeMon(st[foe]), d)}站得穩穩的，把這一下擋下來了！` });
    return;
  }
  const accMul = stageMul(f.stages.acc);
  if (!rng.chance((move.accuracy / 100) * accMul)) {
    ev.push({ t: 'miss', side });
    ev.push({ t: 'msg', text: '但是沒有打中！' });
    return;
  }
  if (move.power > 0) {
    const fh = foe === 'enemy' ? st.habit : null;
    const hard = fh?.id === 'sturdy' && !fh.wobble;
    // 連打（貓貓拳）：每一下各擲會心、各算傷害；對方倒下就停
    const times = move.hits ? rng.int(move.hits[0], move.hits[1]) : 1;
    let eff = 1, anyCrit = false, landed = 0;
    for (let k = 0; k < times && activeMon(st[foe]).hp > 0; k++) {
      const crit = rng.chance(1 / 16);
      const roll = 0.85 + rng.next() * 0.15;
      const r = calcDamage(m, f.stages, activeMon(st[foe]), st[foe].stages, move, roll, crit, d);
      eff = r.eff; anyCrit ||= crit;
      if (times > 1) ev.push({ t: 'hit', side, index: k, of: times });
      applyDamage(st, foe, hard ? Math.max(1, Math.floor(r.damage / 2)) : r.damage, ev, eff, crit, d);
      landed++;
    }
    if (times > 1) ev.push({ t: 'msg', text: `打了 ${landed} 下！` });
    if (anyCrit) ev.push({ t: 'msg', text: '打到要害了！' });
    if (eff > 1) ev.push({ t: 'msg', text: '效果很好！' });
    else if (eff < 1) ev.push({ t: 'msg', text: '效果不太好……' });
    const target = activeMon(st[foe]);
    if (hard && target.hp > 0) ev.push({ t: 'msg', text: `${displayName(target, d)}硬梆梆的，只打掉一點點。` });
    if (fh?.id === 'sunbath' && move.type === 'rain' && target.hp > 0 && target.status !== 'soaked') {
      target.status = 'soaked';
      ev.push({ t: 'status', side: foe, status: 'soaked' });
      ev.push({ t: 'msg', text: `${displayName(target, d)}被雨淋濕了，曬不乾！` });
    }
  }
  applyEffect(st, side, move, rng, ev, d);
}

/** 招式次數都用完時用的招（資料在 moves.json） */
export const STRUGGLE = 'struggle';
export const outOfMoves = (m: Mon) => m.moves.every((s) => s.pp <= 0);

/** 連打平均打幾下（選招時估威力用） */
export const avgHits = (mv: MoveDef) => (mv.hits ? (mv.hits[0] + mv.hits[1]) / 2 : 1);

/** 對手這回合用了也沒效果的招（不攻擊的招才會）：滿血回血、自己的能力已經最高、對方的已經最低 */
function uselessNow(st: BattleState, mv: MoveDef, d: GameData): boolean {
  if (mv.power > 0 || !mv.effect) return false;
  const me = activeMon(st.enemy);
  if (mv.effect.kind === 'heal') return me.hp >= maxHp(me, d);
  if (mv.effect.kind === 'regen') return !!st.enemy.regen;
  if (mv.effect.kind === 'stat') {
    const f = mv.effect.target === 'self' ? st.enemy : st.player;
    const now = f.stages[mv.effect.stat as StageKey];
    return mv.effect.delta > 0 ? now >= 6 : now <= -6;
  }
  return false;
}

/** 野生／對手怎麼選招：大多選預期傷害最高的，偶爾亂出。招式次數用完的不選。 */
export function chooseEnemyMove(st: BattleState, rng: Rng, d: GameData = data()): number {
  const me = activeMon(st.enemy);
  const foe = activeMon(st.player);
  const foeType = d.species.get(foe.species)!.type;
  const myType = d.species.get(me.species)!.type;
  if (st.enemy.charging !== null) return st.enemy.charging;
  const all = me.moves.map((s, i) => ({ s, i })).filter(({ s }) => s.pp > 0);
  if (!all.length) return -1;
  const rest = all.filter(({ s }) => s.id !== st.enemy.cooldown);
  const usable0 = rest.length ? rest : all;
  // 風颱仔不連續出同一招（v1.1.25 盲測：最後一場三次一模一樣；以前幾乎每回合都揚沙，橘貓的命中一直往下掉）
  const last = st.habit?.id === 'spin' ? st.habit.lastMove : undefined;
  const fresh = last ? usable0.filter(({ s }) => s.id !== last) : usable0;
  const usable = fresh.length ? fresh : usable0;
  // 亂選也不挑現在沒效果的招（滿血喝回血、能力已經到頂）：系統設計準則現況問題 12，「但是體力已經是滿的」白白浪費一回合
  const sensible = usable.filter(({ s }) => !uselessNow(st, d.moves.get(s.id)!, d));
  if (rng.chance(0.3)) return rng.pick(sensible.length ? sensible : usable).i;
  let best = usable[0].i, bestScore = -1;
  for (const { s, i } of usable) {
    const mv = d.moves.get(s.id)!;
    let score: number;
    if (mv.power > 0) score = mv.power * avgHits(mv) * effectiveness(mv.type, foeType, d) * (mv.type === myType ? 1.5 : 1) * mv.accuracy / 100;
    else if (mv.effect?.kind === 'heal') score = me.hp < maxHp(me, d) * 0.4 ? 90 : 0;
    else score = 25;
    if (score > bestScore) { bestScore = score; best = i; }
  }
  return best;
}

/** 收服：體力越少、捕獲率越高、傘越好越容易。回傳搖了幾下（0–3）和成不成功。 */
export function captureRoll(target: Mon, bonus: number, rng: Rng, d: GameData = data(), habitMul = 1): { shakes: number; success: boolean } {
  const s = d.species.get(target.species)!;
  const mx = maxHp(target, d);
  const statusBonus = Math.max(target.status ? 1.5 : 1, habitMul);
  const a = ((3 * mx - 2 * target.hp) * s.catchRate * bonus * statusBonus) / (3 * mx);
  const p = Math.min(1, a / 255);
  if (p >= 1) return { shakes: 3, success: true };
  const each = Math.cbrt(p);
  let shakes = 0;
  while (shakes < 3 && rng.chance(each)) shakes++;
  return { shakes, success: shakes === 3 };
}

export function captureChance(target: Mon, bonus: number, d: GameData = data(), habitMul = 1): number {
  const s = d.species.get(target.species)!;
  const mx = maxHp(target, d);
  const a = ((3 * mx - 2 * target.hp) * s.catchRate * bonus * Math.max(target.status ? 1.5 : 1, habitMul)) / (3 * mx);
  return Math.min(1, a / 255);
}

/** 這場戰鬥撐這把傘的收服機會：選單上寫的跟真的擲骰用同一套（第一次收服加倍、習性）。
 *  12/05 Codex review：原本只有擲骰乘了 FIRST_CATCH_MUL，選單寫 25%、實際約 50% */
export function battleCatchBonus(st: BattleState, bonus: number): number {
  return bonus * (st.firstCatch ? FIRST_CATCH_MUL : 1);
}
export function battleCaptureChance(st: BattleState, bonus: number, d: GameData = data()): number {
  return captureChance(activeMon(st.enemy), battleCatchBonus(st, bonus), d, habitCatchMul(st.habit));
}

export function expReward(defeated: Mon, d: GameData = data()): number {
  const s = d.species.get(defeated.species)!;
  return Math.max(1, Math.floor((s.baseExp * defeated.level) / 6));
}

function endOfTurn(st: BattleState, ev: BattleEvent[], d: GameData) {
  for (const side of ['player', 'enemy'] as Side[]) {
    const m = activeMon(st[side]);
    st[side].protect = false;
    // 保溫壺（v1.8）：每場一次，體力一半以下自己喝一口回 1/3
    if (side === 'player' && m.hp > 0 && m.hp * 2 <= maxHp(m, d) && charmOf(m, d) === 'thermos' && charmReady(st, m, 'thermos')) {
      useCharm(st, m, 'thermos');
      const mx = maxHp(m, d);
      const amt = Math.min(mx - m.hp, Math.ceil(mx / 3));
      m.hp += amt;
      ev.push({ t: 'heal', side, amount: amt, hp: m.hp, maxHp: mx });
      ev.push({ t: 'msg', text: `${displayName(m, d)}從保溫壺喝了一口，恢復了 ${amt} 點體力。` });
    }
    const rg = st[side].regen;
    if (rg && m.hp > 0 && m.hp < maxHp(m, d)) {
      const mx = maxHp(m, d);
      const amt = Math.min(mx - m.hp, Math.max(1, Math.ceil(mx * rg)));
      m.hp += amt;
      healOnce(st, m, 'regen', { t: 'heal', side, amount: amt, hp: m.hp, maxHp: mx }, '喝汁', `${displayName(m, d)}喝著自己的汁，恢復了一點體力。`, ev);
    }
    if (m.hp > 0 && m.status === 'burn') {
      ev.push({ t: 'msg', text: `${displayName(m, d)}曬傷了，好痛！` });
      applyDamage(st, side, Math.max(1, Math.floor(maxHp(m, d) / 12)), ev, 1, false, d);
    }
  }
}

/** 打倒或收服一隻：經驗平分給這場上過場、還站著的島獸 */
function awardExp(st: BattleState, ev: BattleEvent[], defeated: Mon, d: GameData) {
  const alive = st.participants.map((u) => st.player.party.find((m) => m.uid === u)!).filter((m) => m && m.hp > 0);
  const total = expReward(defeated, d);
  const each = Math.max(1, Math.floor(total / Math.max(1, alive.length)));
  for (const m of alive) {
    ev.push({ t: 'exp', uid: m.uid, amount: each });
    ev.push({ t: 'msg', text: `${displayName(m, d)}得到了 ${each} 點經驗！` });
    for (const r of gainExp(m, each, d)) {
      ev.push({ t: 'levelup', uid: m.uid, result: r });
      ev.push({ t: 'msg', text: `${displayName(m, d)}升到 ${r.level} 級了！` });
      for (const id of r.learned) ev.push({ t: 'msg', text: `${displayName(m, d)}學會了${d.moves.get(id)!.name}！` });
    }
  }
}

/** 處理倒下：敵方倒下 → 分經驗；全倒 → 結束。我方倒下但還有別隻 → 等玩家換（state.result 仍是 null，needSwitch 為 true）。 */
function checkFaints(st: BattleState, ev: BattleEvent[], d: GameData): void {
  const em = activeMon(st.enemy);
  if (em.hp <= 0 && !ev.some((e) => e.t === 'faint' && e.side === 'enemy')) {
    ev.push({ t: 'faint', side: 'enemy' });
    // 野生的：打倒其實是「累了、跑回草叢」，跟安撫的說法一致
    ev.push({ t: 'msg', text: st.wild ? `${displayName(em, d)}累壞了，一溜煙跑回草叢裡。` : `${foeLabel(st)}${displayName(em, d)}倒下了！` });
    awardExp(st, ev, em, d);
    const next = st.enemy.party.findIndex((m) => m.hp > 0);
    if (next < 0) {
      st.result = 'win';
      ev.push({ t: 'end', result: 'win' });
      return;
    }
    st.enemy.active = next;
    st.enemy.stages = freshStages();
    st.enemy.regen = 0;
    st.enemy.dizzy = 0;
    st.enemy.charging = null;
    st.enemy.cooldown = null;
    st.habit = initHabit(d.species.get(activeMon(st.enemy).species)?.habit);
    ev.push({ t: 'switch', side: 'enemy', index: next });
    ev.push({ t: 'msg', text: `${st.foe?.name ?? '對方'}派出了${displayName(activeMon(st.enemy), d)}！` });
  }
  const pm = activeMon(st.player);
  if (pm.hp <= 0 && !ev.some((e) => e.t === 'faint' && e.side === 'player')) {
    ev.push({ t: 'faint', side: 'player' });
    ev.push({ t: 'msg', text: `${displayName(pm, d)}倒下了！` });
    if (!st.player.party.some((m) => m.hp > 0)) {
      st.result = 'lose';
      ev.push({ t: 'msg', text: '隊伍裡沒有能戰鬥的島獸了……' });
      ev.push({ t: 'end', result: 'lose' });
    }
  }
}

export const needSwitch = (st: BattleState) => st.result === null && activeMon(st.player).hp <= 0;

function doSwitch(st: BattleState, index: number, ev: BattleEvent[], d: GameData) {
  const m = st.player.party[index];
  if (!m || m.hp <= 0 || index === st.player.active) throw new Error('不能換成這隻');
  st.player.active = index;
  st.player.stages = freshStages();
  st.player.regen = 0;
  st.player.dizzy = 0;
  if (!st.participants.includes(m.uid)) st.participants.push(m.uid);
  ev.push({ t: 'switch', side: 'player', index });
  ev.push({ t: 'msg', text: `上吧，${displayName(m, d)}！` });
}

/** 我方倒下後換上另一隻（不算一回合） */
export function forcedSwitch(st: BattleState, index: number, d: GameData = data()): BattleEvent[] {
  const ev: BattleEvent[] = [];
  doSwitch(st, index, ev, d);
  return ev;
}

/** 道具用完之後要從背包扣掉；這裡只處理效果。bag 傳進來檢查有沒有。 */
export function resolveTurn(st: BattleState, action: Action, rng: Rng, bag: Record<string, number>, d: GameData = data()): BattleEvent[] {
  if (st.result) throw new Error('戰鬥已經結束了');
  if (needSwitch(st)) throw new Error('要先換上另一隻');
  const ev: BattleEvent[] = [];
  st.turn += 1;
  let playerActsWithMove = false;

  // 1. 不是出招的選擇先處理（換人、道具、逃跑都比出招早）
  if (action.kind === 'run') {
    if (!st.wild) {
      ev.push({ t: 'msg', text: st.foe?.guardian ? `${st.foe.name}擋住了路，逃不掉！` : '這是對戰，不能逃跑！' });
      return ev;
    }
    st.runAttempts += 1;
    const ps = speedOf(st, 'player', d), es = speedOf(st, 'enemy', d);
    const p = Math.min(1, (ps * 128) / Math.max(1, es) / 256 + 0.1 * st.runAttempts + 0.2);
    if (rng.chance(p)) {
      st.result = 'run';
      ev.push({ t: 'msg', text: '順利逃走了！' });
      ev.push({ t: 'end', result: 'run' });
      return ev;
    }
    ev.push({ t: 'msg', text: '逃不掉！' });
  } else if (action.kind === 'switch') {
    doSwitch(st, action.index, ev, d);
  } else if (action.kind === 'umbrella' || (action.kind === 'item' && st.habit?.id === 'spin' && d.items.get(action.itemId)?.kind === 'capture')) {
    // 風颱仔那一場：傘鍵（背包裡的傘拿來用也一樣，不會用掉：Codex 審查，玩家會照習慣進「道具」）
    const h = st.habit;
    if (h?.id !== 'spin') throw new Error('這一場不能用傘鍵');
    const target = activeMon(st.enemy);
    if (h.calm) {
      st.result = 'win';
      ev.push({ t: 'msg', text: '撐開小紙傘。' });
      ev.push({ t: 'throw', itemId: 'paper_umbrella', shakes: 3, success: true });
      ev.push({ t: 'msg', text: `${displayName(target, d)}自己飄進傘裡，縮成小小一團。` });
      ev.push({ t: 'end', result: 'win' });
      return ev;
    }
    if (!h.guard) {
      h.guard = true;
      ev.push({ t: 'guard' });
      // 照擋過幾陣換說法（v1.1.28：最後一場三次一模一樣）
      const b = h.blocked ?? 0;
      ev.push({ t: 'msg', text: h.gustNext ? '撐開小紙傘，擋在大家前面！'
        : b === 0 ? '先把小紙傘撐開，等風來。' : b === 1 ? '再把小紙傘撐開，等下一陣風。' : '小紙傘又撐開了。風颱仔偷偷看著傘。' });
    } else {
      const b = h.blocked ?? 0;
      ev.push({ t: 'msg', text: b === 0 ? '小紙傘一直撐著。' : b === 1 ? '小紙傘撐著，大家躲在傘後面。' : '小紙傘撐得穩穩的，風颱仔一直看著它。' });
    }
  } else if (action.kind === 'item') {
    const item = d.items.get(action.itemId);
    if (!item || !(bag[action.itemId] > 0)) throw new Error(`背包裡沒有 ${action.itemId}`);
    bag[action.itemId] -= 1;
    if (item.kind === 'capture') {
      if (!st.wild) {
        ev.push({ t: 'msg', text: st.foe?.guardian ? `${st.foe.name}不肯躲進傘裡！` : '別人的島獸不能收服！' });
      } else {
        const target = activeMon(st.enemy);
        const r = captureRoll(target, battleCatchBonus(st, item.bonus), rng, d, habitCatchMul(st.habit));
        ev.push({ t: 'msg', text: `撐開了${item.name}！` });
        ev.push({ t: 'throw', itemId: item.id, shakes: r.shakes, success: r.success });
        if (r.success) {
          st.result = 'caught';
          ev.push({ t: 'msg', text: `${displayName(target, d)}躲進傘裡了！收服成功！` });
          // 收服也給經驗，跟打倒一樣（系統設計準則 RW1，12/06：故事講安撫，以前只有打倒才給）
          awardExp(st, ev, target, d);
          ev.push({ t: 'end', result: 'caught' });
          return ev;
        }
        ev.push({ t: 'msg', text: ['牠跑出來了！', '差一點點！', '可惜，就差一點！'][Math.min(2, r.shakes)] });
        if (st.habit?.id === 'sleepy' && st.habit.asleep) {
          st.habit.asleep = false;
          ev.push({ t: 'wake' }, { t: 'msg', text: `${displayName(target, d)}被傘的聲音吵醒了！` });
        }
      }
    } else {
      const m = st.player.party[action.targetIndex ?? st.player.active];
      const mx = maxHp(m, d);
      const amt = Math.min(mx - m.hp, item.amount);
      m.hp += amt;
      const cured = item.cure ? m.status : null;
      if (cured) m.status = null;
      if (amt > 0 || !cured) {
        ev.push({ t: 'heal', side: 'player', amount: amt, hp: m.hp, maxHp: mx });
        ev.push({ t: 'msg', text: `${displayName(m, d)}喝了${item.name}，恢復了 ${amt} 點體力。` });
      } else ev.push({ t: 'msg', text: `${displayName(m, d)}喝了${item.name}。` });
      if (cured) ev.push({ t: 'msg', text: `${displayName(m, d)}的${STATUS_NAME[cured]}也好了。` });
    }
  } else {
    if (action.index === -1) {
      if (!outOfMoves(activeMon(st.player))) throw new Error('還有招式可以用');
    } else {
      const slot = activeMon(st.player).moves[action.index];
      if (!slot) throw new Error('沒有這一招');
      if (slot.pp <= 0) throw new Error('這招已經用完了');
    }
    playerActsWithMove = true;
  }

  // 2. 出招：速度快的先（玩家沒出招就只有敵方出）
  const enemyIdx = chooseEnemyMove(st, rng, d);
  const order: Side[] = [];
  if (playerActsWithMove) {
    // 先手的招（撲過去）先出；一樣才比速度
    const prioOf = (side: Side, idx: number) => {
      const slot = idx >= 0 ? activeMon(st[side]).moves[idx] : null;
      return (slot && d.moves.get(slot.id)?.priority) || 0;
    };
    const pp = prioOf('player', action.kind === 'move' ? action.index : -1), ep = prioOf('enemy', enemyIdx);
    const ps = speedOf(st, 'player', d), es = speedOf(st, 'enemy', d);
    // 風鈴（v1.8）：每場第一回合一定先出手
    const chime = st.turn === 1 && charmOf(activeMon(st.player), d) === 'chime';
    if (chime) ev.push({ t: 'msg', text: `風鈴叮叮響，${displayName(activeMon(st.player), d)}搶先動了！` });
    const playerFirst = chime || (pp !== ep ? pp > ep : ps > es || (ps === es && rng.chance(0.5)));
    order.push(...((playerFirst ? ['player', 'enemy'] : ['enemy', 'player']) as Side[]));
  } else order.push('enemy');

  // 回合中倒下被換上的那隻，這回合不出招
  const startActive = { player: st.player.active, enemy: st.enemy.active };
  for (const side of order) {
    if (st.result) break;
    if (st[side].active !== startActive[side] && side === 'enemy') continue;
    if (activeMon(st[side]).hp <= 0) continue;
    if (side === 'player' && action.kind === 'move') useMove(st, 'player', action.index, rng, ev, d);
    else if (side === 'enemy') useMove(st, 'enemy', enemyIdx, rng, ev, d);
    checkFaints(st, ev, d);
    if (side === 'enemy' && needSwitch(st)) break;
  }
  if (!st.result) {
    endOfTurn(st, ev, d);
    checkFaints(st, ev, d);
  }
  if (!st.result) habitEndOfTurn(st, action, ev, d);
  if (!st.result) calmHint(st, bag, ev, d);
  return ev;
}

/** 習性的回合結束：曬太陽補血、飄高一點、浪推一下、記下要學的招、漲退潮 */
function habitEndOfTurn(st: BattleState, action: Action, ev: BattleEvent[], d: GameData) {
  const h = st.habit;
  if (!h) return;
  const m = activeMon(st.enemy);
  if (m.hp <= 0) return;
  const name = displayName(m, d);
  switch (h.id) {
    case 'sunbath': {
      const mx = maxHp(m, d);
      if (m.status === 'soaked' || m.hp >= mx) break;
      // 1/12（12/05 第一版 1/8：沒有雨屬性的隊伍打阿明第二場的柿餅仔幾乎贏不了，見 tests/balance_v05.test.ts）
      const amt = Math.min(mx - m.hp, Math.max(1, Math.floor(mx / 12)));
      m.hp += amt;
      healOnce(st, m, 'sunbath', { t: 'heal', side: 'enemy', amount: amt, hp: m.hp, maxHp: mx }, '曬太陽', `${name}曬著太陽，恢復了一點體力。`, ev);
      break;
    }
    case 'drift':
      h.turnsLeft = (h.turnsLeft ?? 1) - 1;
      if (h.turnsLeft <= 0) {
        st.result = 'run';
        ev.push({ t: 'msg', text: `${name}被風吹走了……` });
        ev.push({ t: 'end', result: 'run' });
      } else ev.push({ t: 'msg', text: `${name}又飄高了一點……` });
      break;
    case 'sturdy':
      h.wobble = !h.wobble;
      if (h.wobble) ev.push({ t: 'msg', text: `浪打過來，${name}晃了一下！現在打得動。` });
      else ev.push({ t: 'msg', text: `${name}又站穩了。` });
      break;
    case 'mimic': {
      const mv = action.kind === 'move' ? d.moves.get(action.index >= 0 ? activeMon(st.player).moves[action.index]?.id ?? STRUGGLE : STRUGGLE) : null;
      h.copy = mv && mv.power > 0 ? mv.id : null;
      break;
    }
    case 'tide':
      if (h.low) {
        h.low = false;
        h.ebb = 0;
        ev.push({ t: 'msg', text: '潮水又漲上來了。' });
      } else {
        h.ebb = (h.ebb ?? 0) + 1;
        if (h.ebb >= TIDE_EVERY) {
          h.low = true;
          h.ebb = 0;
          ev.push({ t: 'msg', text: `潮水退了，礁石露出來，${name}看起來想找地方躲！` });
        }
      }
      break;
    case 'sleepy':
      break;
    case 'spin':
      // 第 1 回合結束就預告，第 2 回合第一陣大風；之後每兩回合一陣。預告只在這裡算，打多重都不會跳過（Codex 審查）
      if (!h.calm && !h.gustNext && st.turn % 2 === 1) {
        h.gustNext = true;
        ev.push({ t: 'charge', side: 'enemy', moveId: 'gust' });
        // 照擋過幾陣換說法（畫面上也是擋越多轉越慢，Battle.ts spinBase）
        const b = h.blocked ?? 0;
        ev.push({ t: 'msg', text: h.tired ? `${name}轉得慢吞吞的，還是捲起風來……下一回合，大風！`
          : b === 0 ? `${name}${h.gusts ? '又' : ''}越轉越快……下一回合會捲起大風！`
          : b === 1 ? `${name}又轉起來了，可是比剛才慢一點……下一回合還有大風！`
          : `${name}轉得歪歪的，還是硬撐著捲起風來……下一回合，大風！` });
      }
      break;
  }
}

/**
 * 野生的島獸體力剩一半以下（還沒倒）、背包裡有傘：提示一次「現在撐傘，牠可能會躲進來」。
 * 研究：docs/research/story_research.md 第 4 節「戰鬥改成安撫」。
 */
function calmHint(st: BattleState, bag: Record<string, number>, ev: BattleEvent[], d: GameData) {
  if (!st.wild || st.calmHinted) return;
  const em = activeMon(st.enemy);
  if (em.hp <= 0 || em.hp * 2 > maxHp(em, d)) return;
  if (!Object.entries(bag).some(([id, n]) => n > 0 && d.items.get(id)?.kind === 'capture')) return;
  st.calmHinted = true;
  ev.push({ t: 'calm' });
  ev.push({ t: 'msg', text: `${displayName(em, d)}好像沒那麼害怕了。現在從「道具」撐傘，牠可能會躲進來！` });
}
