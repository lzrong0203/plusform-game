// 選單裡的「現在要做什麼」（v1.1，v1.0 盲測 Codex：「只想用手機玩十分鐘的人，放下手機回來得重新猜上次是在找水、找島獸，還是要上山找阿明」）。
// 照旗標和現在在哪張地圖決定一句話；劇情自己會往下走的時候（天黑、送它回去、颱風夜）不寫。
// 撿到還沒還的零用錢東西另外列一行。句尾不加句號：框窄的時候「。」會自己掉到下一行。
import type { GameState } from './game';
import { MAPS } from './world';

export function goal(g: GameState, mapId: string): string | null {
  const f = g.flags;
  if (!f.introSeen) return null;
  // 先看劇情走到哪一章；第一天漏撿的作業不擋主線，另外列在 missingPages（v1.1 Codex review：漏撿第二張，第二天、破關後都還叫你去竹林）
  if (!f.day2) {
    if (!f.beat_ming) return f.page1 ? '往右邊走，到竹林小路看看' : '找被風吹走的作業：阿嬤說有一張飄到左邊去了';
    // 到了廟埕還叫你「往廟埕走」；風吹仔飛走以後玩家想追風箏（v1.1.29 盲測兩位）→ 到了就講廟埕的事
    if (!f.beat_lion && mapId === 'temple_square') return '小石獅被怪風吹醒了：先去廟門口問廟公';
    if (!f.beat_lion) return f.page2 ? '阿明說怪風往廟埕跑了：穿過竹林小路，一直往右走' : '竹林小路上還有一張作業';
    return null;
  }
  if (!f.page4) {
    if (mapId !== 'mountain_tea') return '山上的山泉乾掉了：坐阿伯的小貨車上山（村子的榕樹下）';
    // 隊伍裡有土豆仔、或跟工寮借到了：回坍方那裡（條件跟 scripts.json 的 rockfall 一樣）
    const peanut = f.borrowed_peanut || [...g.party, ...g.storage].some((m) => m.species === 'peanut');
    if (!f.rockfall_cleared && peanut) return '帶著土豆仔回到坍方的地方，讓牠鑽過去';
    if (!f.rockfall_cleared) return '路被坍方堵住了：找會鑽洞的島獸（工寮那邊好像有什麼在動）';
    if (!f.spring_on) return '茶園的山泉乾掉了：到左上方的泉眼看看';
    return '往山頂走';
  }
  if (!f.calm_fengtai) {
    if (mapId === 'lighthouse') return '跟著小風，爬到燈塔頂樓';
    if (mapId !== 'sea_harbor') return '坐阿伯的小貨車去海邊漁港：那邊的鐘一直自己響';
    if (!f.poles_up) return '堤防上的竹竿倒了，擋住去燈塔的路';
    return '去燈塔門口看看';
  }
  if (!f.finished) return null;
  // 片尾後左上「島獸 3/11」讓人以為漏了結局（v1.1.29、v1.1.30 盲測 Codex）→ 講明主線完了、剩下的是收集，指到選單的「島獸」
  return '颱風過去了，故事到這裡。島上還有沒遇過的島獸：選單的「島獸」看哪裡還有';
}

/** 第一天漏撿的作業（劇情已經往下走了才列）：作業 page3、page5 是劇情給的，page4 不撿就去不了漁港 */
export function missingPages(g: GameState): string | null {
  const f = g.flags, miss: string[] = [];
  if (f.beat_ming && !f.page1) miss.push('村子（阿嬤家左邊）');
  if (f.beat_lion && !f.page2) miss.push('竹林小路');
  return miss.length ? `還有作業沒撿：${miss.join('、')}` : null;
}

/** 零用錢：撿到、還沒還的東西（v1.1，docs/design/v11_零用錢.md） */
const LOST: [string, string, string][] = [
  ['lost_hat', '斗笠', '阿伯'],
  ['lost_sign', '柑仔店的木牌', '頭家娘'],
  ['lost_lantern', '燈籠', '廟公'],
  ['lost_basket', '茶簍', '茶園阿婆'],
  ['lost_float', '浮球', '船長伯'],
];

export function toReturn(g: GameState): string | null {
  const have = LOST.filter(([id]) => g.flags[id] && !g.flags[`${id}_back`]).map(([, what, who]) => `${what}（${who}）`);
  return have.length ? `要還的東西：${have.join('、')}` : null;
}

/**
 * 收集進度（系統設計準則 TM4，12/06：暫停選單只有「作業 n/5」，看不到收服了幾種）。
 * 總數＝野生遇得到的種類加阿橘；守護獸、風颱仔不算（收服不了）。
 */
export function collection(g: GameState): { caught: number; total: number } {
  const all = new Set<string>(['orange_cat']);
  for (const m of Object.values(MAPS)) for (const e of m.encounters?.table ?? []) all.add(e.monster);
  return { caught: g.caught.filter((s) => all.has(s)).length, total: all.size };
}

/**
 * 各地方的島獸（v1.1.32：片尾後選單寫「島獸 3/11」，Codex 兩輪以為漏了結局；Gemini 想要圖鑑、各地區收集進度）。
 * 一張有野生島獸的地圖一列：表上的島獸照順序、不重複；收服了、看過沒收服、還沒遇過分開。還沒遇過的寫在哪種草叢遇得到
 * （地圖格子的名字，例：油桐樹下的草叢）；要旗標才出來、旗標還沒設的（山泉流出來以前的茶米仔）算「還沒出來」。
 * 劇情還沒走到的地方不列（山上要第二天、漁港要第四張作業），免得先爆雷。
 */
export interface RegionDex {
  map: string;
  name: string;
  species: { id: string; state: 'caught' | 'seen' | 'unseen' }[];
  /** 還沒遇過、現在遇得到的在哪裡（格子名字，不重複） */
  where: string[];
  /** 還沒遇過、要等劇情才出來的有幾種 */
  later: number;
}

const OPENS: Record<string, string> = { mountain_tea: 'day2', sea_harbor: 'page4' };

export function regionDex(g: GameState): RegionDex[] {
  const out: RegionDex[] = [];
  for (const m of Object.values(MAPS)) {
    const table = m.encounters?.table;
    if (!table?.length || (OPENS[m.id] && !g.flags[OPENS[m.id]])) continue;
    const grass = Object.values(m.legend).filter((t) => t.encounter).map((t) => t.name);
    const ids = [...new Set(table.map((e) => e.monster))];
    const species = ids.map((id) => ({ id, state: g.caught.includes(id) ? 'caught' as const : g.seen.includes(id) ? 'seen' as const : 'unseen' as const }));
    const where = new Set<string>();
    let later = 0;
    for (const s of species.filter((x) => x.state === 'unseen')) {
      const now = table.filter((e) => e.monster === s.id && (!e.flag || g.flags[e.flag]));
      if (!now.length) { later++; continue; }
      for (const e of now) for (const n of e.tile ? [m.legend[e.tile]?.name ?? '草叢'] : grass) where.add(n);
    }
    out.push({ map: m.id, name: m.name, species, where: [...where], later });
  }
  return out;
}
