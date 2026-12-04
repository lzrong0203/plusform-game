// 所有地圖放在一起，檢查地圖之間對得上：出口通到的地圖存在、落腳點走得到、村民的腳本與訓練師存在。
import village from '../data/maps/village_road.json';
import bamboo from '../data/maps/bamboo_path.json';
import temple from '../data/maps/temple_square.json';
import mountain from '../data/maps/mountain_tea.json';
import sea from '../data/maps/sea_harbor.json';
import lighthouse from '../data/maps/lighthouse.json';
import type { GameData } from './data';
import { exitAt, isWalkable, reachable, validateMap, type MapDef } from './map';

export const MAPS: Record<string, MapDef> = Object.fromEntries(
  ([village, bamboo, temple, mountain, sea, lighthouse] as unknown as MapDef[]).map((m) => [m.id, m]),
);

export const START_MAP = 'village_road';

/** 這張地圖上（村民、按 A 的東西、擋路的東西）的腳本會坐車去哪裡（goto），包含 if 接過去的腳本 */
export function gotos(d: GameData, m: MapDef): { goto: string; x: number; y: number }[] {
  const ids = [...(m.npcs ?? []).map((n) => n.script), ...(m.interactions ?? []).map((i) => i.script), ...(m.obstacles ?? []).map((o) => o.script), ...(m.triggers ?? []).map((t) => t.script)]
    .filter((k): k is string => !!k);
  const seen = new Set<string>(), out: { goto: string; x: number; y: number }[] = [];
  while (ids.length) {
    const id = ids.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const st of d.scripts[id] ?? []) {
      if ('goto' in st) out.push(st);
      if ('if' in st) for (const k of [st.then, st.else]) if (k) ids.push(k);
      if ('next' in st) ids.push(st.next);
      if ('choose' in st) for (const o of st.options) ids.push(o.then);
    }
  }
  return out;
}

/**
 * 從這個腳本跑下去，有沒有一條路會設這個旗標。只要一條就好：「還沒借到土豆仔」那條只講話、不設，玩家借到了再按一次 A。
 */
export function setsFlag(d: GameData, id: string, flag: string, seen = new Set<string>()): boolean {
  if (seen.has(id)) return false;
  seen.add(id);
  for (const st of d.scripts[id] ?? []) {
    if ('flag' in st && st.flag === flag) return true;
    if ('if' in st) return [st.then, st.else].some((k) => !!k && setsFlag(d, k, flag, seen));
    if ('next' in st) return setsFlag(d, st.next, flag, seen);
    if ('choose' in st) return st.options.some((o) => setsFlag(d, o.then, flag, seen));
  }
  return false;
}

export function validateWorld(d: GameData, maps: Record<string, MapDef> = MAPS): string[] {
  const errs: string[] = [];
  for (const m of Object.values(maps)) {
    errs.push(...validateMap(m));
    for (const e of m.exits ?? []) {
      const to = maps[e.map];
      if (!to) { errs.push(`${m.id}：出口通到不存在的地圖 ${e.map}`); continue; }
      for (let k = e.from; k <= e.to; k++) {
        const x = e.side === 'left' ? 0 : e.side === 'right' ? m.width - 1 : k;
        const y = e.side === 'up' ? 0 : e.side === 'down' ? m.height - 1 : k;
        const t = exitAt(m, x, y, e.side)!;
        if (!isWalkable(to, t.x, t.y)) errs.push(`${m.id} → ${e.map}：落在 (${t.x},${t.y}) 不能走`);
        if (!isWalkable(m, x, y)) errs.push(`${m.id}：出口那格 (${x},${y}) 本身不能走`);
      }
    }
    for (const n of m.npcs ?? []) {
      if (n.script && !d.scripts[n.script]) errs.push(`${m.id}：${n.id} 的腳本不存在：${n.script}`);
      if (n.trainer && !d.trainers.has(n.trainer)) errs.push(`${m.id}：${n.id} 的訓練師不存在：${n.trainer}`);
    }
    for (const it of m.interactions ?? []) if (it.script && !d.scripts[it.script]) errs.push(`${m.id}：(${it.x},${it.y}) 的腳本不存在：${it.script}`);
    for (const t of m.triggers ?? []) {
      if (!d.scripts[t.script]) errs.push(`${m.id}：踩到 (${t.x0},${t.y0})–(${t.x1},${t.y1}) 要跑的腳本不存在：${t.script}`);
      else if (!setsFlag(d, t.script, t.once)) errs.push(`${m.id}：踩到就跑的 ${t.script} 沒有設 ${t.once}，會一直重跑`);
    }
    for (const p of m.pickups ?? []) {
      if (!d.scripts[p.script]) errs.push(`${m.id}：撿東西 ${p.id} 的腳本不存在：${p.script}`);
      // 撿起來要設 id 那個旗標，不然地上那張紙撿了還在
      else if (!d.scripts[p.script].some((st) => ('page' in st && st.page === p.id) || ('flag' in st && st.flag === p.id))) errs.push(`${m.id}：撿東西 ${p.id} 的腳本沒有設旗標 ${p.id}`);
    }
    for (const e of m.encounters?.table ?? []) if (!d.species.has(e.monster)) errs.push(`${m.id}：遇敵表的島獸不存在：${e.monster}`);
    for (const t of gotos(d, m)) {
      const to = maps[t.goto];
      if (!to) errs.push(`${m.id}：坐車去不存在的地圖 ${t.goto}`);
      else if (!isWalkable(to, t.x, t.y)) errs.push(`${m.id} → ${t.goto}：坐車的落點 (${t.x},${t.y}) 不能走`);
    }
    // 擋路的東西：腳本要存在，而且跑得到設旗標的地方（不然清不掉、永遠擋路）
    for (const o of m.obstacles ?? []) {
      if (!d.scripts[o.script]) { errs.push(`${m.id}：障礙 ${o.flag} 的腳本不存在：${o.script}`); continue; }
      if (!setsFlag(d, o.script, o.flag)) errs.push(`${m.id}：障礙 ${o.flag} 的腳本 ${o.script} 怎麼跑都不會設旗標 ${o.flag}`);
    }
    // 村民不能把路整個擋死：每個村民站的位置（兩種旗標狀態都算），出生點都要走得到所有出口
    const after = new Set((m.npcs ?? []).map((n) => { const p = n.moved ?? n; return `${p.x},${p.y}`; }));
    const reach = reachable({ ...m, rows: m.rows.map((r, y) => [...r].map((c, x) => (after.has(`${x},${y}`) ? '#' : c)).join('')), legend: { ...m.legend, '#': { name: '村民', walk: false } } }, m.spawn.x, m.spawn.y);
    for (const e of m.exits ?? []) {
      const x = e.side === 'left' ? 0 : e.side === 'right' ? m.width - 1 : e.from;
      const y = e.side === 'up' ? 0 : e.side === 'down' ? m.height - 1 : e.from;
      if (!reach.has(`${x},${y}`)) errs.push(`${m.id}：旗標都設好以後，從出生點走不到 ${e.side} 的出口`);
    }
  }
  return errs;
}
