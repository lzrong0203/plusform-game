// v1.1.30 AI 盲測（docs/research/playtest_v1130_摘要.md）抓到、v1.1.31 修的：
// 每回合的回血每次都停一句、最後一場「打累了」看不懂、下車時主角站在小貨車頂上。
import { describe, expect, it } from 'vitest';
import { data } from '../src/core/data';
import { resolveTurn, startBattle, type BattleEvent } from '../src/core/battle';
import { createMon, maxHp } from '../src/core/monster';
import { scriptedRng } from '../src/core/rng';
import { MAPS } from '../src/core/world';
import { reachable } from '../src/core/map';

const d = data();
const steady = () => scriptedRng([0.5]);
const texts = (ev: BattleEvent[]) => ev.filter((e) => e.t === 'msg').map((e) => (e as { text: string }).text);
const heals = (ev: BattleEvent[]) => ev.filter((e): e is Extract<BattleEvent, { t: 'heal' }> => e.t === 'heal');

describe('每回合都會補的血：這場第一次講一句，之後只在數字下面寫小字', () => {
  it('茶園起霧吸回：第一次講「吸回」，第二次不講、補血事件帶「吸回」', () => {
    const tea = createMon('tea_bud', 30);
    tea.moves = [{ id: 'tea_mist', pp: 25 }];
    tea.hp = maxHp(tea, d) - 10;
    const st = startBattle([tea], [createMon('wanglai', 30)], true);
    const first = resolveTurn(st, { kind: 'move', index: 0 }, steady(), {});
    expect(texts(first).some((x) => x.includes('吸回了一點體力'))).toBe(true);
    expect(heals(first).some((h) => h.side === 'player' && !h.tag)).toBe(true);
    tea.hp = maxHp(tea, d) - 10;
    const second = resolveTurn(st, { kind: 'move', index: 0 }, steady(), {});
    expect(texts(second).some((x) => x.includes('吸回了一點體力'))).toBe(false);
    expect(heals(second).some((h) => h.side === 'player' && h.tag === '吸回')).toBe(true);
  });

  it('換下一隻就重新講一次（每一隻自己算）', () => {
    const a = createMon('tea_bud', 30), b = createMon('tea_bud', 30);
    for (const m of [a, b]) { m.moves = [{ id: 'tea_mist', pp: 25 }]; m.hp = maxHp(m, d) - 10; }
    const st = startBattle([a, b], [createMon('wanglai', 30)], true);
    resolveTurn(st, { kind: 'move', index: 0 }, steady(), {});
    resolveTurn(st, { kind: 'switch', index: 1 }, steady(), {});
    b.hp = maxHp(b, d) - 10;
    expect(texts(resolveTurn(st, { kind: 'move', index: 0 }, steady(), {})).some((x) => x.includes('吸回了一點體力'))).toBe(true);
  });

  it('柿餅仔曬太陽：第一回合講，第二回合只寫「曬太陽」', () => {
    const foe = createMon('persimmon', 13);
    const cat = createMon('orange_cat', 30);
    cat.moves = [{ id: 'groom', pp: 10 }];
    const st = startBattle([cat], [foe], false);
    foe.hp = Math.floor(maxHp(foe, d) / 2);
    const once = (ev: BattleEvent[]) => [texts(ev).filter((x) => x.includes('曬著太陽')).length, heals(ev).filter((h) => h.side === 'enemy').map((h) => h.tag ?? '')];
    expect(once(resolveTurn(st, { kind: 'move', index: 0 }, steady(), {}))).toEqual([1, ['']]);
    foe.hp = Math.floor(maxHp(foe, d) / 2);
    expect(once(resolveTurn(st, { kind: 'move', index: 0 }, steady(), {}))).toEqual([0, ['曬太陽']]);
  });
});

describe('坐小貨車到的地方：主角下車站在車子旁邊，不是車頂上', () => {
  for (const [map, script] of [['sea_harbor', 'uncle_sea'], ['mountain_tea', 'uncle_mountain']] as const) {
    it(map, () => {
      const m = MAPS[map];
      const go = d.scripts[script].find((s) => 'goto' in s) as unknown as { x: number; y: number };
      expect([go.x, go.y], '腳本下車的位置跟地圖的起點一樣').toEqual([m.spawn.x, m.spawn.y]);
      // 正下方那格不是小貨車（站在車子正上方一格，腳剛好踩在車頂的邊）
      expect(m.rows[go.y + 1]?.[go.x]).not.toBe('V');
      expect(m.rows[go.y][go.x - 1] === 'V' || m.rows[go.y + 1]?.[go.x - 1] === 'V', '車子在旁邊').toBe(true);
      expect(reachable(m, go.x, go.y).size).toBeGreaterThan(50);
    });
  }
});
