// 地圖格子：用字元畫的格子 JSON（rows），每個字元在 legend 裡說明能不能走、會不會遇敵。純邏輯，畫面另外疊。
export type Dir = 'up' | 'down' | 'left' | 'right';

export interface TileDef { name: string; walk: boolean; encounter?: boolean }

/** flag：這個旗標設了才會遇到（例：山泉流出來以後，茶米仔才肯出來）；tile：只在這種草叢遇到（岔路的草叢用不同字元） */
export interface EncounterEntry { monster: string; minLevel: number; maxLevel: number; weight: number; flag?: string; tile?: string }

/** 對著某一格按確認：直接說幾句話，或跑一個腳本 */
/** 地圖上可以按 A 看的東西。hint：靠近時頭上浮「…」（門、商店這種容易錯過的）；verb：A 鍵旁的字，沒寫就是「看看」 */
export interface Interaction { x: number; y: number; text?: string[]; script?: string; hint?: boolean; verb?: string;
  /** 幾步內浮「…」（預設 2；柑仔店 4：v0.5 盲測 Codex「要等頭家娘開口才知道鐵捲門前可以買東西」） */
  hintRange?: number }

/** 走出地圖邊界的某一段就換地圖：side 那一邊、第 from–to 格（左右邊是列、上下邊是行），到 map 的 (x,y)，位移照原本的差距 */
export interface ExitDef { side: Dir; from: number; to: number; map: string; x: number; y: number }

/** 站在地圖上的人或島獸。trainer：看到主角就來挑戰（sight 格內、面向那一邊）。moved：某個旗標設了以後換位置 */
export interface NpcDef {
  id: string; sprite: string; x: number; y: number; facing: Dir;
  script?: string; trainer?: string; sight?: number;
  /** A 鍵旁的字，沒寫就是「說話」 */
  verb?: string;
  /** 在地圖上顯示的高度（px），沒寫就跟主角差不多 */
  height?: number;
  moved?: { flag: string; x: number; y: number; facing: Dir };
  /** 這個旗標設了才出現（v1.0 燈塔裡的阿明：追上來以後才站在那裡） */
  showIf?: string;
  /** 這個條件成立時不在（v1.1：颱風夜阿伯回家躲雨，sent_off&!storm_night）。條件寫法跟腳本的 if 一樣 */
  hideIf?: string;
}

/** 走進這個範圍（格子，含兩端）就跑腳本，只跑一次（once 旗標設了就不再跑；腳本自己要設 once） */
export interface Trigger { x0: number; y0: number; x1: number; y1: number; script: string; once: string }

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
  exits?: ExitDef[];
  /** 走到沒有出口的邊界時說的話 */
  edgeText?: string[];
  npcs?: NpcDef[];
  bgm?: string;
  /** 暗的地方（燈塔裡）：進出戰鬥的轉場用暗一點的紙色，不要突然全白（v1.1.29 盲測 Gemini UX9） */
  dim?: boolean;
  art: { map: string; battlebg: string };
  /** 畫在地上的東西（程式畫，不是地圖原圖的一部分），例：阿明的粉筆字。x、y 是中心所在的格子 */
  decals?: Decal[];
  /** 地上撿得起來的東西（被風吹走的作業）：旗標 id 還沒設就畫在地上，走上去或對著按 A 就跑 script */
  pickups?: Pickup[];
  /** 旗標設了才畫的東西（程式畫，v0.5 颱風倒數：窗戶釘木板、長椅綁繩子）。x、y、w、h 是格子，可以有小數 */
  props?: Prop[];
  /** 會擋住人物的高東西（v1.1：電線桿、樹冠），從地圖原圖切出來（tools/make_occluders.py 產生，不要手改） */
  occluders?: Occluder[];
  /** 擋路的東西（v0.5 地圖上幫忙）：旗標還沒設就擋住、對著按 A 跑 script；設了就不擋（畫成清掉以後的樣子） */
  obstacles?: Obstacle[];
  /** 自己一直響的鐘（v0.5 漁港的警鐘）：每 every 毫秒響一次、頭上冒「噹」；until 那個旗標設了就不響 */
  bell?: { x: number; y: number; every: number; until?: string };
  triggers?: Trigger[];
  /** 小風在前面帶路（v1.0 燈塔裡）：一個一個點，主角靠近就飛到下一個；until 設了就不出現 */
  guide?: { points: [number, number][]; until?: string };
  /** 陣風（v1.0 燈塔三樓）：src/ui/tower.ts。lane 不含門口那一格：都摸到門了還被吹走很冤（12/05 自動試玩：剛好在預告時按 A，被推回去） */
  gusts?: { lane: [number, number, number, number]; every: number; warn: number; push: number; from?: string; until?: string };
}

/** planks 窗戶釘木板、rope 長椅綁繩子（v0.5）；kite 廟口榕樹上接回去的風箏線，線的另一頭是風吹仔（v1.0）；
 * sign 柑仔店門口掛回去的木牌，字是程式寫的（v1.1，art 是木牌的圖、text 是牌子上的字） */
export const PROP_KINDS = ['planks', 'rope', 'kite', 'sign'] as const;
export interface Prop {
  flag: string; kind: (typeof PROP_KINDS)[number]; x: number; y: number; w: number; h: number; art?: string; text?: string;
  /** 有 art 跟 artBox：整塊貼圖疊在地圖這個範圍（格子座標 x, y, 寬, 高），取代程式畫的木板、繩子（v1.1，tools/storm_props.py） */
  artBox?: [number, number, number, number];
}

export const OBSTACLE_KINDS = ['rockfall', 'spring', 'pole'] as const;
export type ObstacleKind = (typeof OBSTACLE_KINDS)[number];

/** rockfall 坍方、spring 乾掉的山泉（不擋路，只是按 A 的地方）、pole 倒下的曬魚竹竿 */
export interface Obstacle {
  kind: ObstacleKind;
  /** 清掉以後設的旗標 */
  flag: string;
  /** 佔的格子 */
  tiles: [number, number][];
  /** 對著按 A 跑的腳本；A 鍵旁的字 */
  script: string;
  verb: string;
}

/** (x,y) 上還沒清掉的障礙 */
export function obstacleAt(m: MapDef, flags: Record<string, boolean>, x: number, y: number): Obstacle | undefined {
  return m.obstacles?.find((o) => !flags[o.flag] && o.tiles.some(([a, b]) => a === x && b === y));
}

/** 現在、在這一格遇得到的島獸（有的要先設旗標；有的只在某一種草叢）。沒給 (x,y) 就不管在哪一格 */
export function encounterTable(m: MapDef, flags: Record<string, boolean>, x?: number, y?: number): EncounterEntry[] {
  const here = x === undefined || y === undefined ? undefined : m.rows[y]?.[x];
  return (m.encounters?.table ?? []).filter((e) => (!e.flag || flags[e.flag]) && (!e.tile || here === undefined || e.tile === here));
}

/**
 * v1.1 前景（Steve 12/05：主角站在電線桿上、貼在大樹上）。地圖是一整張畫，這塊是從原圖切出來的電線桿、樹冠。
 * x、y、w、h 是切下來那塊的範圍（格子，可以有小數）；base 是物件的腳那條線：人物的腳在這條線上面（在物件後面）時，
 * 被這塊蓋到的部分不畫。
 */
export interface Occluder { art: string; x: number; y: number; w: number; h: number; base: number }

/** 人物（左右 left–right、頭頂 top、腳 foot，都是格子單位）被哪幾塊前景蓋住：人在物件後面、範圍又重疊的 */
export function occludersCovering(m: MapDef, left: number, right: number, top: number, foot: number): Occluder[] {
  return (m.occluders ?? []).filter((o) => foot < o.base && right > o.x && left < o.x + o.w && foot > o.y && top < o.y + o.h);
}

export interface Pickup {
  id: string;
  x: number;
  y: number;
  script: string;
  /** 畫哪張圖（v1.1 被風吹走的東西：斗笠、木牌…）；沒寫就是作業紙。撿完 id 那個旗標設了就從地上拿走 */
  art?: string;
}

export interface Decal {
  x: number;
  y: number;
  /** 粉筆字 */
  text: string;
  /** 旋轉角度（度），手寫的歪一點 */
  angle?: number;
  /** 旁邊的小塗鴉：yeah 是比 YA 的小人 */
  doodle?: 'yeah';
  /** 被雨沖掉的字：接在後面畫得很淡、糊成一片，看得出原本有寫（v1.1.25 盲測 Gemini：山上的「阿明到此一」以為是漏字） */
  washed?: string;
}

/** 旗標決定村民現在站哪裡 */
export function npcPlace(n: NpcDef, flags: Record<string, boolean>): { x: number; y: number; facing: Dir } {
  return n.moved && flags[n.moved.flag] ? n.moved : n;
}

/** 走出邊界的這一格有沒有出口；有的話算出到新地圖的哪一格 */
export function exitAt(m: MapDef, x: number, y: number, dir: Dir): { map: string; x: number; y: number; facing: Dir } | null {
  for (const e of m.exits ?? []) {
    if (e.side !== dir) continue;
    const along = dir === 'left' || dir === 'right' ? y : x;
    if (along < e.from || along > e.to) continue;
    const off = along - e.from;
    return dir === 'left' || dir === 'right' ? { map: e.map, x: e.x, y: e.y + off, facing: dir } : { map: e.map, x: e.x + off, y: e.y, facing: dir };
  }
  return null;
}

/** 訓練師看不看得到主角：同一列或同一行、在牠面向的那一邊、sight 格以內、中間沒有擋住的格子 */
export function trainerSees(m: MapDef, at: { x: number; y: number; facing: Dir }, sight: number, px: number, py: number): boolean {
  const d = DIRS[at.facing];
  for (let k = 1; k <= sight; k++) {
    const x = at.x + d.dx * k, y = at.y + d.dy * k;
    if (!isWalkable(m, x, y)) return false;
    if (x === px && y === py) return true;
  }
  return false;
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
    if (!it.text && !it.script) errs.push(`${m.id}：互動點 (${it.x},${it.y}) 沒有話也沒有腳本`);
  }
  for (const p of m.pickups ?? []) {
    if (!isWalkable(m, p.x, p.y)) errs.push(`${m.id}：撿東西的地方 (${p.x},${p.y}) 不能走`);
    if (interactionAt(m, p.x, p.y)) errs.push(`${m.id}：撿東西的地方 (${p.x},${p.y}) 跟互動點疊在一起`);
  }
  for (const p of m.props ?? []) {
    if (!PROP_KINDS.includes(p.kind)) errs.push(`${m.id}：不認得的 prop「${p.kind}」`);
    if (p.x < 0 || p.y < 0 || p.x + p.w > m.width || p.y + p.h > m.height) errs.push(`${m.id}：prop（${p.kind}）超出地圖`);
    if (p.kind === 'sign' && (!p.art || !p.text)) errs.push(`${m.id}：木牌（${p.flag}）要有 art 和 text`);
  }
  for (const o of m.occluders ?? []) {
    if (!o.art) errs.push(`${m.id}：前景沒有圖`);
    if (o.x < 0 || o.y < 0 || o.x + o.w > m.width || o.y + o.h > m.height) errs.push(`${m.id}：前景 ${o.art} 超出地圖`);
    if (!(o.base > o.y && o.base <= o.y + o.h + 1)) errs.push(`${m.id}：前景 ${o.art} 的 base ${o.base} 不在圖的範圍裡`);
  }
  for (const d of m.decals ?? []) {
    if (!inBounds(m, d.x, d.y)) errs.push(`${m.id}：地上的字 (${d.x},${d.y}) 在地圖外`);
    if (!interactionAt(m, d.x, d.y)) errs.push(`${m.id}：地上的字 (${d.x},${d.y}) 要有互動點（按 A 看得到寫什麼）`);
  }
  for (const e of m.exits ?? []) {
    const len = e.side === 'left' || e.side === 'right' ? m.height : m.width;
    if (e.from > e.to || e.from < 0 || e.to >= len) errs.push(`${m.id}：出口 ${e.side} ${e.from}–${e.to} 範圍不對`);
  }
  for (const o of m.obstacles ?? []) {
    if (!(OBSTACLE_KINDS as readonly string[]).includes(o.kind)) errs.push(`${m.id}：障礙 ${o.flag} 的種類不存在：${o.kind}`);
    if (!o.tiles.length) errs.push(`${m.id}：障礙 ${o.flag} 沒有格子`);
    for (const [x, y] of o.tiles) if (!inBounds(m, x, y)) errs.push(`${m.id}：障礙 ${o.flag} 的格子 (${x},${y}) 在地圖外`);
  }
  for (const n of m.npcs ?? []) {
    if (!inBounds(m, n.x, n.y)) errs.push(`${m.id}：${n.id} 站在地圖外`);
    if (!n.script && !n.trainer) errs.push(`${m.id}：${n.id} 沒有腳本也不是訓練師`);
  }
  if (m.encounters) {
    if (!(m.encounters.rate > 0 && m.encounters.rate <= 1)) errs.push(`${m.id}：遇敵率要在 0–1`);
    for (const e of m.encounters.table) if (e.minLevel > e.maxLevel) errs.push(`${m.id}：${e.monster} 最低等級比最高等級大`);
    for (const e of m.encounters.table) if (e.tile && !m.legend[e.tile]?.encounter) errs.push(`${m.id}：${e.monster} 寫在「${e.tile}」，那不是草叢`);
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
export function step(m: MapDef, x: number, y: number, dir: Dir, occupied?: (x: number, y: number) => boolean): { x: number; y: number; moved: boolean; exit?: Dir } {
  const nx = x + DIRS[dir].dx, ny = y + DIRS[dir].dy;
  if (!inBounds(m, nx, ny)) return { x, y, moved: false, exit: dir };
  if (!isWalkable(m, nx, ny) || occupied?.(nx, ny)) return { x, y, moved: false };
  return { x: nx, y: ny, moved: true };
}

export function interactionAt(m: MapDef, x: number, y: number): Interaction | undefined {
  return m.interactions?.find((i) => i.x === x && i.y === y);
}

/** 走幾步到得了（不算斜走）：2 步內就在頭上浮「…」 */
export function stepsApart(ax: number, ay: number, bx: number, by: number): number {
  return Math.abs(ax - bx) + Math.abs(ay - by);
}

/**
 * 面前那一格按 A 會做什麼：回傳 A 鍵旁要顯示的字，沒東西回傳 null。
 * talkable：那一格站的村民現在能不能說話（有腳本、或還沒打過的訓練師）；村民優先於地上的東西，跟按 A 的判斷一樣。
 */
export function actionVerb(m: MapDef, npc: NpcDef | undefined, talkable: boolean, x: number, y: number, flags: Record<string, boolean> = {}): string | null {
  if (npc && talkable) return npc.verb ?? '說話';
  const ob = obstacleAt(m, flags, x, y);
  if (ob) return ob.verb;
  const it = interactionAt(m, x, y);
  if (it && (it.script || it.text)) return it.verb ?? '看看';
  return null;
}

/**
 * 讀檔用（v1.1 Codex review）：改版把存檔的那一格改成不能走（地圖格子對齊畫的時候，樹下、牆邊幾格改掉了），
 * 或四邊都走不出去，就搬到最近一格能走、有路出去的格子；村民、路障站的格子不放。v1.0 在廟埕 (18,2) 存檔的人讀進來會卡在樹裡。
 */
export function safeSpot(m: MapDef, x: number, y: number, flags: Record<string, boolean> = {}, shown: (n: NpcDef) => boolean = () => true): { x: number; y: number } {
  // 不在地圖上的村民（借走的土豆仔）不佔格（v1.1.4 Codex review：在牠原本的格子存檔，讀回來被搬走一格）
  const npcAt = new Set((m.npcs ?? []).filter(shown).map((n) => { const p = npcPlace(n, flags); return `${p.x},${p.y}`; }));
  const free = (a: number, b: number) => isWalkable(m, a, b) && !npcAt.has(`${a},${b}`) && !obstacleAt(m, flags, a, b);
  const open = (a: number, b: number) => free(a, b) && Object.values(DIRS).some((d) => free(a + d.dx, b + d.dy));
  // 從存檔的位置往外一圈一圈找（隔著樹也算近）
  const seen = new Set([`${x},${y}`]);
  const q: [number, number][] = [[x, y]];
  while (q.length) {
    const [a, b] = q.shift()!;
    if (open(a, b)) return { x: a, y: b };
    for (const d of Object.values(DIRS)) {
      const nx = a + d.dx, ny = b + d.dy, k = `${nx},${ny}`;
      if (nx < 0 || ny < 0 || nx >= m.width || ny >= m.height || seen.has(k)) continue;
      seen.add(k);
      q.push([nx, ny]);
    }
  }
  return { x: m.spawn.x, y: m.spawn.y };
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

/** 最短路徑（自動試玩用）：回傳方向序列，走不到回傳 null。blocked 可以把村民站的格子也算成擋住 */
export function findPath(m: MapDef, sx: number, sy: number, tx: number, ty: number, blocked?: (x: number, y: number) => boolean): Dir[] | null {
  const prev = new Map<string, [string, Dir]>();
  const start = `${sx},${sy}`, goal = `${tx},${ty}`;
  const q: [number, number][] = [[sx, sy]];
  const seen = new Set([start]);
  while (q.length) {
    const [x, y] = q.shift()!;
    if (`${x},${y}` === goal) break;
    for (const [dir, d] of Object.entries(DIRS) as [Dir, { dx: number; dy: number }][]) {
      const nx = x + d.dx, ny = y + d.dy, k = `${nx},${ny}`;
      if (!seen.has(k) && isWalkable(m, nx, ny) && !blocked?.(nx, ny)) { seen.add(k); prev.set(k, [`${x},${y}`, dir]); q.push([nx, ny]); }
    }
  }
  if (!seen.has(goal)) return null;
  const path: Dir[] = [];
  for (let k = goal; k !== start;) { const [p, dir] = prev.get(k)!; path.unshift(dir); k = p; }
  return path;
}
