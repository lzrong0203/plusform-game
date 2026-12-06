// 一隻島獸（隊伍裡、野生的都是這個形狀）：能力值由種族基礎值和等級算出來，存檔只存會變的東西。
import { data, type CharmEffect, type GameData, type StatKey, type StatusId } from './data';
import type { Rng } from './rng';

export interface MoveSlot { id: string; pp: number }

export interface Mon {
  uid: string;
  species: string;
  nickname?: string;
  level: number;
  /** 累積經驗值（不是這一級的） */
  exp: number;
  hp: number;
  moves: MoveSlot[];
  status: StatusId | null;
  /** 帶著的隨身小物 id（v1.8；charms.json） */
  charm?: string;
}

export const MAX_LEVEL = 50;
export const MAX_MOVES = 4;

export function stat(base: number, level: number, key: StatKey): number {
  if (key === 'hp') return Math.floor((base * 2 * level) / 100) + level + 10;
  return Math.floor((base * 2 * level) / 100) + 5;
}

export function stats(m: Mon, d: GameData = data()): Record<StatKey, number> {
  const s = d.species.get(m.species)!;
  return {
    hp: stat(s.base.hp, m.level, 'hp'),
    atk: stat(s.base.atk, m.level, 'atk'),
    def: stat(s.base.def, m.level, 'def'),
    spd: stat(s.base.spd, m.level, 'spd'),
  };
}

export const maxHp = (m: Mon, d: GameData = data()) => stats(m, d).hp;

/** 到達某一級需要的累積經驗（中速曲線：等級的三次方，1 級是 0） */
export function expForLevel(level: number): number {
  return level <= 1 ? 0 : Math.round(level ** 3 * 0.8);
}

export function displayName(m: Mon, d: GameData = data()): string {
  return m.nickname ?? d.species.get(m.species)!.name;
}

/** 這個等級會的招：學到的最後四招（照學會順序） */
export function movesAtLevel(species: string, level: number, d: GameData = data()): MoveSlot[] {
  const s = d.species.get(species)!;
  const ids = s.learnset.filter(([lv]) => lv <= level).map(([, id]) => id);
  const uniq = [...new Set(ids)].slice(-MAX_MOVES);
  return uniq.map((id) => ({ id, pp: d.moves.get(id)!.pp }));
}

let uidCounter = 0;
export function createMon(species: string, level: number, rng?: Rng, d: GameData = data()): Mon {
  if (!d.species.has(species)) throw new Error(`沒有這種島獸：${species}`);
  const uid = rng ? `m${rng.int(0, 2 ** 30).toString(36)}` : `m${Date.now().toString(36)}${(uidCounter++).toString(36)}`;
  const m: Mon = { uid, species, level, exp: expForLevel(level), hp: 1, moves: movesAtLevel(species, level, d), status: null };
  m.hp = maxHp(m, d);
  return m;
}

/** 訓練師的島獸：照等級建立；有指定招式就換成指定的（trainers.json 的 moves） */
export function trainerMon(p: { species: string; level: number; moves?: string[] }, rng?: Rng, d: GameData = data()): Mon {
  const m = createMon(p.species, p.level, rng, d);
  if (p.moves) m.moves = p.moves.map((id) => ({ id, pp: d.moves.get(id)!.pp }));
  return m;
}

/** 全部回滿：體力、招式次數、狀態（在休息的地方用） */
export function restore(m: Mon, d: GameData = data()): void {
  m.hp = maxHp(m, d);
  m.status = null;
  for (const s of m.moves) s.pp = d.moves.get(s.id)!.pp;
}

export interface LevelUpResult { level: number; learned: string[]; pending: string[]; evolveTo?: string }

/** 加經驗，回傳升了哪幾級、自動學會的招、因為招式滿了要玩家決定的招。體力跟著最大體力一起加。 */
export function gainExp(m: Mon, amount: number, d: GameData = data()): LevelUpResult[] {
  const out: LevelUpResult[] = [];
  m.exp += amount;
  while (m.level < MAX_LEVEL && m.exp >= expForLevel(m.level + 1)) {
    const before = maxHp(m, d);
    m.level += 1;
    m.hp += maxHp(m, d) - before;
    const r: LevelUpResult = { level: m.level, learned: [], pending: [] };
    const s = d.species.get(m.species)!;
    for (const [lv, id] of s.learnset) {
      if (lv !== m.level || m.moves.some((x) => x.id === id)) continue;
      if (m.moves.length < MAX_MOVES) {
        m.moves.push({ id, pp: d.moves.get(id)!.pp });
        r.learned.push(id);
      } else r.pending.push(id);
    }
    if (s.evolve && m.level >= s.evolve.level) r.evolveTo = s.evolve.into;
    out.push(r);
  }
  if (m.level >= MAX_LEVEL) m.exp = Math.min(m.exp, expForLevel(MAX_LEVEL));
  return out;
}

/** 學過的招：等級表裡到現在這一級的全部，加上身上帶著的（照學會順序）。
 *  換招（v1.7，Steve「招數可以換」）就從這裡挑，忘掉的招不會真的不見，存檔也不用多記。 */
export function learnedMoves(m: Mon, d: GameData = data()): string[] {
  const s = d.species.get(m.species)!;
  const ids = s.learnset.filter(([lv]) => lv <= m.level).map(([, id]) => id);
  return [...new Set([...ids, ...m.moves.map((x) => x.id)])];
}

/** 換招：第 slot 招換成學過的另一招（身上已經帶著的不行）。新換上的招次數是滿的。 */
export function swapMove(m: Mon, slot: number, moveId: string, d: GameData = data()): boolean {
  if (!m.moves[slot] || m.moves.some((x) => x.id === moveId) || !learnedMoves(m, d).includes(moveId)) return false;
  m.moves[slot] = { id: moveId, pp: d.moves.get(moveId)!.pp };
  return true;
}

/** 把第 index 招換成新招（玩家選擇忘記哪一招） */
export function replaceMove(m: Mon, index: number, moveId: string, d: GameData = data()): void {
  m.moves[index] = { id: moveId, pp: d.moves.get(moveId)!.pp };
}

/** 進化：換種族，體力照比例調整，名字沒取暱稱的跟著換 */
export function evolve(m: Mon, into: string, d: GameData = data()): void {
  const ratio = m.hp / maxHp(m, d);
  m.species = into;
  m.hp = Math.max(1, Math.round(maxHp(m, d) * ratio));
}

/** 這隻帶的小物是哪一種作用（v1.8；只有我方會帶） */
export function charmOf(m: Mon | undefined, d: GameData = data()): CharmEffect | null {
  return (m?.charm && d.charms.get(m.charm)?.effect) || null;
}
