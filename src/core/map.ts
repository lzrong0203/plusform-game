// 地圖格子：用字元畫的格子 JSON（rows），每個字元在 legend 裡說明能不能走、會不會遇敵。純邏輯，畫面另外疊。
export type Dir = 'up' | 'down' | 'left' | 'right';

export interface TileDef { name: string; walk: boolean; encounter?: boolean }

export interface EncounterEntry { monster: string; minLevel: number; maxLevel: number; weight: number }

export interface Interaction { x: number; y: number; text: string[] }

export interface MapDef {
  id: string;
  name: string;
  width: number;
  height: number;
  tileSize: number;
  legend: Record<string, TileDef>;
  rows: string[];
  spawn: { x: number; y: number; facing: Dir };
  encounters?: { rate: number; table: EncounterEntry[] };
  interactions?: Interaction[];
  art: Record<string, string>;
}

export const DIRS: Record<Dir, { dx: number; dy: number }> = {
  up: { dx: 0, dy: -1 },
  down: { dx: 0, dy: 1 },
  left: { dx: -1, dy: 0 },
  right: { dx: 1, dy: 0 },
};

export function validateMap(m: MapDef): string[] {
  const errs: string[] = [];
  if (m.rows.length !== m.height) errs.push(`${m.id}：rows 有 ${m.rows.length} 列，height 寫 ${m.height}`);
  m.rows.forEach((r, y) => {
    if ([...r].length !== m.width) errs.push(`${m.id}：第 ${y} 列有 ${[...r].length} 格，width 寫 ${m.width}`);
    for (const c of r) if (!m.legend[c]) errs.push(`${m.id}：第 ${y} 列有 legend 沒定義的字元「${c}」`);
  });
  if (!isWalkable(m, m.spawn.x, m.spawn.y)) errs.push(`${m.id}：出生點 (${m.spawn.x},${m.spawn.y}) 不能走`);
  for (const it of m.interactions ?? []) {
    if (!inBounds(m, it.x, it.y)) errs.push(`${m.id}：互動點 (${it.x},${it.y}) 在地圖外`);
  }
  if (m.encounters) {
    if (!(m.encounters.rate > 0 && m.encounters.rate <= 1)) errs.push(`${m.id}：遇敵率要在 0–1`);
    for (const e of m.encounters.table) if (e.minLevel > e.maxLevel) errs.push(`${m.id}：${e.monster} 最低等級比最高等級大`);
  }
  return errs;
}

export const inBounds = (m: MapDef, x: number, y: number) => x >= 0 && y >= 0 && x < m.width && y < m.height;

export function tileAt(m: MapDef, x: number, y: number): TileDef | null {
  if (!inBounds(m, x, y)) return null;
  return m.legend[m.rows[y][x]] ?? null;
}

export function isWalkable(m: MapDef, x: number, y: number): boolean {
  return tileAt(m, x, y)?.walk ?? false;
}

export function isEncounterTile(m: MapDef, x: number, y: number): boolean {
  return tileAt(m, x, y)?.encounter ?? false;
}

/** 從 (x,y) 往 dir 走一格的結果：能走就是新座標，不能走就停在原地（只轉向）。走出地圖邊界回傳 exit。 */
export function step(m: MapDef, x: number, y: number, dir: Dir): { x: number; y: number; moved: boolean; exit?: Dir } {
  const nx = x + DIRS[dir].dx, ny = y + DIRS[dir].dy;
  if (!inBounds(m, nx, ny)) return { x, y, moved: false, exit: dir };
  if (!isWalkable(m, nx, ny)) return { x, y, moved: false };
  return { x: nx, y: ny, moved: true };
}

export function interactionAt(m: MapDef, x: number, y: number): Interaction | undefined {
  return m.interactions?.find((i) => i.x === x && i.y === y);
}

/** 從起點出發走得到的所有格子（測試用：確認地圖沒有被擋住的死區、互動點走得到旁邊） */
export function reachable(m: MapDef, sx: number, sy: number): Set<string> {
  const seen = new Set<string>([`${sx},${sy}`]);
  const q: [number, number][] = [[sx, sy]];
  while (q.length) {
    const [x, y] = q.shift()!;
    for (const d of Object.values(DIRS)) {
      const nx = x + d.dx, ny = y + d.dy, k = `${nx},${ny}`;
      if (!seen.has(k) && isWalkable(m, nx, ny)) { seen.add(k); q.push([nx, ny]); }
    }
  }
  return seen;
}

/** 最短路徑（自動試玩用）：回傳方向序列，走不到回傳 null */
export function findPath(m: MapDef, sx: number, sy: number, tx: number, ty: number): Dir[] | null {
  const prev = new Map<string, [string, Dir]>();
  const start = `${sx},${sy}`, goal = `${tx},${ty}`;
  const q: [number, number][] = [[sx, sy]];
  const seen = new Set([start]);
  while (q.length) {
    const [x, y] = q.shift()!;
    if (`${x},${y}` === goal) break;
    for (const [dir, d] of Object.entries(DIRS) as [Dir, { dx: number; dy: number }][]) {
      const nx = x + d.dx, ny = y + d.dy, k = `${nx},${ny}`;
      if (!seen.has(k) && isWalkable(m, nx, ny)) { seen.add(k); prev.set(k, [`${x},${y}`, dir]); q.push([nx, ny]); }
    }
  }
  if (!seen.has(goal)) return null;
  const path: Dir[] = [];
  for (let k = goal; k !== start;) { const [p, dir] = prev.get(k)!; path.unshift(dir); k = p; }
  return path;
}
