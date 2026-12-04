// 遊戲資料：怪獸、招式、屬性、道具都從 JSON 讀進來，這裡只定義形狀與載入時的檢查。
import typesJson from '../data/types.json';
import movesJson from '../data/moves.json';
import monstersJson from '../data/monsters.json';
import itemsJson from '../data/items.json';

export type StatKey = 'hp' | 'atk' | 'def' | 'spd';
export type StageKey = 'atk' | 'def' | 'spd' | 'acc';
export type StatusId = 'burn' | 'soaked';

export interface TypeDef { id: string; name: string; color: string }

export type MoveEffect =
  | { kind: 'stat'; target: 'self' | 'foe'; stat: StageKey; delta: number; chance?: number }
  | { kind: 'status'; target: 'foe'; status: StatusId; chance?: number }
  | { kind: 'dizzy'; target: 'foe'; chance?: number }
  | { kind: 'heal'; target: 'self'; fraction: number };

export interface MoveDef {
  id: string; name: string; type: string; power: number; accuracy: number; pp: number;
  effect?: MoveEffect; text: string;
}

export interface SpeciesDef {
  id: string; name: string; type: string;
  base: Record<StatKey, number>;
  catchRate: number; baseExp: number;
  learnset: [number, string][];
  evolve?: { level: number; into: string };
  dex: string;
  art: { front: string; back: string };
}

export type ItemDef =
  | { id: string; name: string; kind: 'capture'; bonus: number; price: number; text: string }
  | { id: string; name: string; kind: 'heal'; amount: number; price: number; text: string };

export interface GameData {
  types: Map<string, TypeDef>;
  chart: Record<string, Record<string, number>>;
  moves: Map<string, MoveDef>;
  species: Map<string, SpeciesDef>;
  items: Map<string, ItemDef>;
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
  }
  for (const s of d.species.values()) {
    if (!d.types.has(s.type)) errs.push(`怪獸 ${s.id} 的屬性不存在：${s.type}`);
    for (const k of ['hp', 'atk', 'def', 'spd'] as const) if (!(s.base[k] > 0)) errs.push(`怪獸 ${s.id} 的 ${k} 要大於 0`);
    if (s.catchRate < 0 || s.catchRate > 255) errs.push(`怪獸 ${s.id} 的 catchRate 要在 0–255`);
    if (!s.learnset.some(([lv]) => lv <= 1)) errs.push(`怪獸 ${s.id} 一級沒有任何招式`);
    for (const [, mv] of s.learnset) if (!d.moves.has(mv)) errs.push(`怪獸 ${s.id} 要學的招式不存在：${mv}`);
    if (s.evolve && !d.species.has(s.evolve.into)) errs.push(`怪獸 ${s.id} 的進化目標不存在：${s.evolve.into}`);
  }
  return errs;
}

export function loadData(): GameData {
  const d: GameData = {
    types: byId(typesJson.types, '屬性'),
    chart: typesJson.chart as Record<string, Record<string, number>>,
    moves: byId(movesJson.moves as MoveDef[], '招式'),
    species: byId(monstersJson.monsters as SpeciesDef[], '怪獸'),
    items: byId(itemsJson.items as ItemDef[], '道具'),
  };
  const errs = validate(d);
  if (errs.length) throw new Error('遊戲資料有錯：\n' + errs.join('\n'));
  return d;
}

let cached: GameData | null = null;
export function data(): GameData {
  return (cached ??= loadData());
}
