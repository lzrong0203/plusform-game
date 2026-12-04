// 所有地圖放在一起，檢查地圖之間對得上：出口通到的地圖存在、落腳點走得到、村民的腳本與訓練師存在。
import village from '../data/maps/village_road.json';
import bamboo from '../data/maps/bamboo_path.json';
import temple from '../data/maps/temple_square.json';
import type { GameData } from './data';
import { exitAt, isWalkable, reachable, validateMap, type MapDef } from './map';

export const MAPS: Record<string, MapDef> = Object.fromEntries(
  ([village, bamboo, temple] as unknown as MapDef[]).map((m) => [m.id, m]),
);

export const START_MAP = 'village_road';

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
    for (const p of m.pickups ?? []) {
      if (!d.scripts[p.script]) errs.push(`${m.id}：撿東西 ${p.id} 的腳本不存在：${p.script}`);
      // 撿起來要設 id 那個旗標，不然地上那張紙撿了還在
      else if (!d.scripts[p.script].some((st) => ('page' in st && st.page === p.id) || ('flag' in st && st.flag === p.id))) errs.push(`${m.id}：撿東西 ${p.id} 的腳本沒有設旗標 ${p.id}`);
    }
    for (const e of m.encounters?.table ?? []) if (!d.species.has(e.monster)) errs.push(`${m.id}：遇敵表的島獸不存在：${e.monster}`);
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
