import { describe, expect, it } from 'vitest';
import village from '../src/data/maps/village_road.json';
import { MAPS } from '../src/core/world';
import { actionVerb, findPath, interactionAt, isEncounterTile, occludersCovering, reachable, step, stepsApart, validateMap, DIRS, type MapDef, type NpcDef } from '../src/core/map';
import { addCaught, load, MAX_PARTY, newGame, rollEncounter, save, SAVE_KEY, type Storage } from '../src/core/game';
import { createMon } from '../src/core/monster';
import { makeRng } from '../src/core/rng';
import { data } from '../src/core/data';

const maps = Object.values(MAPS);

describe('地圖', () => {
  for (const m of maps) {
    it(`${m.id} 格式正確`, () => expect(validateMap(m)).toEqual([]));
    it(`${m.id} 每個可走的格子都走得到（沒有被圍住的死區）`, () => {
      const r = reachable(m, m.spawn.x, m.spawn.y);
      const walkable: string[] = [];
      m.rows.forEach((row, y) => [...row].forEach((c, x) => { if (m.legend[c].walk) walkable.push(`${x},${y}`); }));
      expect(walkable.filter((k) => !r.has(k))).toEqual([]);
    });
    it(`${m.id} 每個互動點旁邊都站得到`, () => {
      const r = reachable(m, m.spawn.x, m.spawn.y);
      for (const it of m.interactions ?? []) {
        const ok = Object.values(DIRS).some((d) => r.has(`${it.x + d.dx},${it.y + d.dy}`));
        expect(ok, `(${it.x},${it.y})`).toBe(true);
      }
    });
    it(`${m.id} 遇敵表的島獸都存在`, () => {
      for (const e of m.encounters?.table ?? []) expect(data().species.has(e.monster)).toBe(true);
    });
  }
  const m = village as MapDef;
  it('撞牆不會動、走出邊界回報出口', () => {
    expect(step(m, 2, 5, 'right')).toEqual({ x: 2, y: 5, moved: false });
    expect(step(m, 0, 6, 'left')).toEqual({ x: 0, y: 6, moved: false, exit: 'left' });
    expect(step(m, 7, 7, 'down').moved).toBe(true);
  });
  it('A 鍵旁的字：村民寫要找誰、東西看看、商店買東西；沒東西就不顯示', () => {
    const grandma = m.npcs!.find((n) => n.id === 'grandma') as NpcDef;
    expect(actionVerb(m, grandma, true, 24, 6)).toBe('找阿嬤'); // v0.3 盲測：兩個「…」擠在一起時，不知道 A 會找誰
    expect(actionVerb(m, { ...grandma, verb: undefined }, true, 24, 6)).toBe('說話'); // 沒寫就是「說話」
    expect(actionVerb(m, grandma, false, 24, 6)).toBe(null); // 打過的訓練師、沒腳本：按 A 沒反應，就不寫
    expect(actionVerb(m, undefined, false, 9, 5)).toBe('看看');
    expect(actionVerb(m, undefined, false, 6, 5)).toBe('買東西');
    expect(actionVerb(m, undefined, false, 7, 7)).toBe(null);
  });
  it('「…」泡泡：走 2 步到得了才算（不算斜走）', () => {
    expect(stepsApart(5, 5, 6, 6)).toBe(2);
    expect(stepsApart(5, 5, 5, 8)).toBe(3);
    // 容易錯過的門都有標：商店、阿嬤家
    expect((m.interactions ?? []).filter((i) => i.hint).map((i) => i.script).sort()).toEqual(['grandma_home', 'lost_sign_owner']);
  });
  it('草叢會遇敵、路不會', () => {
    expect(isEncounterTile(m, 13, 10)).toBe(true);
    expect(isEncounterTile(m, 7, 7)).toBe(false);
  });
  it('找得到從出生點到草叢的路', () => {
    const p = findPath(m, m.spawn.x, m.spawn.y, 13, 10)!;
    expect(p).not.toBeNull();
    let x = m.spawn.x, y = m.spawn.y;
    for (const d of p) ({ x, y } = step(m, x, y, d));
    expect([x, y]).toEqual([13, 10]);
    expect(findPath(m, 7, 7, 5, 10)).toBeNull(); // 稻田走不進去
  });
  it('互動點', () => {
    expect(interactionAt(m, 6, 5)?.script, '柑仔店：先看木牌還了沒（v1.1），再開店').toBe('lost_sign_owner');
    expect(interactionAt(m, 9, 5)?.script, '招牌：第二天會換一句（v0.5 颱風倒數）').toBe('sign');
    expect(interactionAt(m, 7, 7)).toBeUndefined();
  });
});

function memStore(): Storage & { data: Record<string, string> } {
  const data: Record<string, string> = {};
  return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v; }, removeItem: (k) => { delete data[k]; } };
}

describe('前景（v1.1：主角站在電線桿上、貼在大樹上）', () => {
  const v = village as unknown as MapDef;
  // 主角寬 0.8 格、高 1.6 格，腳在格子底邊往上 0.08 格
  const hero = (x: number, y: number) => occludersCovering(v, x + 0.1, x + 0.9, y + 1 - 0.08 - 1.6, y + 1 - 0.08).map((o) => o.art);
  it('走到電線桿後面（北邊的路上）：被電線桿蓋住', () => expect(hero(2, 7)).toEqual(['occ_village_road_pole_left']));
  it('站在電線桿旁邊同一列：在前面，不蓋', () => expect(hero(1, 8)).toEqual([]));
  it('大榕樹左邊：被樹冠蓋住；樹前面的路：不蓋', () => {
    expect(hero(10, 2)).toEqual(['occ_village_road_banyan']);
    expect(hero(12, 5)).toEqual([]);
  });
  it('每張有前景的地圖：base 都在切下來那塊的範圍裡', () => {
    for (const m of maps) for (const o of m.occluders ?? []) expect(o.base, o.art).toBeGreaterThan(o.y);
  });
});

describe('進度與存檔', () => {
  const m = village as MapDef;
  it('新遊戲：帶著橘貓（紙傘由阿嬤在開場給）', () => {
    const g = newGame(m, makeRng(1));
    expect(g.party[0].species).toBe('orange_cat');
    expect(g.bag.paper_umbrella ?? 0).toBe(0);
    expect([g.x, g.y]).toEqual([m.spawn.x, m.spawn.y]);
  });
  it('存了讀得回來', () => {
    const s = memStore();
    const g = newGame(m, makeRng(1));
    g.x = 13; g.money = 123;
    save(g, s);
    const back = load(s)!;
    expect(back.x).toBe(13);
    expect(back.money).toBe(123);
    expect(back.party[0]).toEqual(g.party[0]);
  });
  it('壞掉的存檔當成沒有', () => {
    const s = memStore();
    expect(load(s)).toBeNull();
    s.setItem(SAVE_KEY, '{亂碼');
    expect(load(s)).toBeNull();
    s.setItem(SAVE_KEY, JSON.stringify({ version: 999, party: [{}] }));
    expect(load(s)).toBeNull();
  });
  it('隊伍滿了放進島獸之家', () => {
    const g = newGame(m, makeRng(1));
    for (let i = 1; i < MAX_PARTY; i++) expect(addCaught(g, createMon('wanglai', 3))).toBe('party');
    expect(addCaught(g, createMon('wanglai', 3))).toBe('storage');
    expect(g.party).toHaveLength(MAX_PARTY);
    expect(g.caught).toContain('wanglai');
  });
  it('遇敵等級在範圍內', () => {
    const rng = makeRng(3);
    for (let i = 0; i < 200; i++) {
      const w = rollEncounter(m.encounters!.table, rng);
      expect(w.level).toBeGreaterThanOrEqual(3);
      expect(w.level).toBeLessThanOrEqual(5);
    }
  });
});

describe('颱風倒數（天色）', () => {
  it('打贏阿明、石獅仔回座，天一段比一段陰：雲更多、更暗、風更大', async () => {
    const { weatherFor } = await import('../src/core/weather');
    const a = weatherFor({}), b = weatherFor({ beat_ming: true }), c = weatherFor({ beat_ming: true, beat_lion: true });
    expect([a.stage, b.stage, c.stage]).toEqual([0, 1, 2]);
    for (const [x, y] of [[a, b], [b, c]]) {
      expect(y.clouds).toBeGreaterThan(x.clouds);
      expect(y.cloudAlpha).toBeGreaterThan(x.cloudAlpha);
      expect(y.dim).toBeGreaterThanOrEqual(x.dim);
      expect(y.wind).toBeGreaterThan(x.wind);
    }
  });
  it('第二天的海邊：比村子更陰、風更大，開始飄細雨（雨絲淡，不蓋過人物）；其他地方不下雨', async () => {
    const { weatherFor } = await import('../src/core/weather');
    const village = weatherFor({ day2: true }, 'village_road'), sea = weatherFor({ day2: true }, 'sea_harbor');
    expect(sea.stage).toBeGreaterThan(village.stage);
    expect(sea.clouds).toBeGreaterThan(village.clouds);
    expect(sea.wind).toBeGreaterThan(village.wind);
    expect(sea.rain).toBeGreaterThan(0);
    expect(sea.rain).toBeLessThanOrEqual(0.4);
    expect(village.rain ?? 0).toBe(0);
    expect(weatherFor({}, 'sea_harbor').rain ?? 0, '第一天不下').toBe(0);
  });
  it('風雨的環境音：畫面上下雨的地方就聽得到雨（v1.1.11 盲測 Gemini：燈塔頂只聽到配樂）', async () => {
    const { ambienceFor, weatherFor } = await import('../src/core/weather');
    expect(ambienceFor({}, 'sea_harbor'), '第一天的海邊安靜').toBe('none');
    expect(ambienceFor({ day2: true }, 'sea_harbor')).toBe('drizzle');
    expect(ambienceFor({ day2: true }, 'village_road'), '第二天的村子還沒下雨，只有風（v1.1.29 盲測 Gemini）').toBe('breeze');
    expect(ambienceFor({ day2: true }, 'mountain_tea'), '山上也起風').toBe('breeze');
    expect(ambienceFor({ beat_lion: true }, 'village_road'), '第一天安靜').toBe('none');
    expect(ambienceFor({ day2: true }, 'lighthouse'), '燈塔裡隔著牆聽').toBe('indoor');
    expect(ambienceFor({ day2: true, calm_fengtai: true }, 'lighthouse'), '打贏以後在陽台送它回去：最大').toBe('storm');
    expect(ambienceFor({ day2: true, sent_off: true }, 'village_road'), '送它回去以後走回家').toBe('rain');
    expect(ambienceFor({ day2: true, sent_off: true, storm_night: true }, 'village_road'), '隔天早上雨停了').toBe('none');
    // 地圖上有雨絲的，一定有雨聲
    for (const [f, m] of [[{ day2: true }, 'sea_harbor'], [{ day2: true, sent_off: true }, 'village_road']] as const) {
      expect(weatherFor(f, m).rain ?? 0).toBeGreaterThan(0);
      expect(ambienceFor(f, m)).not.toBe('none');
    }
  });
});
