// v0.5 山上的平衡（12/05）：阿明第二場（蓮霧仔 12、柿餅仔 13）用「每回合出傷害最高的招、體力剩三成喝青草茶」的打法模擬。
// 第一次自動試玩只帶一隻 18 級的阿橘、一直用第一招「撞一下」，被柿餅仔（曬太陽補血＋縮成一團）打輸；這裡量一般玩家的隊伍贏不贏得了。
import { describe, expect, it } from 'vitest';
import { data } from '../src/core/data';
import { activeMon, calcDamage, forcedSwitch, resolveTurn, startBattle } from '../src/core/battle';
import { createMon, maxHp, trainerMon } from '../src/core/monster';
import { classicCat } from './classic_cat';
import { makeRng } from '../src/core/rng';

const d = data();

/** 這隻對眼前的對手，最痛的一招打多少（乘命中率） */
function bestHit(me: ReturnType<typeof createMon>, foe: ReturnType<typeof createMon>, st: ReturnType<typeof startBattle>, mine = true) {
  let best = 0, bs = -1;
  me.moves.forEach((x, i) => {
    const mv = d.moves.get(x.id)!;
    if (x.pp <= 0 || mv.power <= 0) return;
    const sc = calcDamage(me, mine ? st.player.stages : { atk: 0, def: 0, acc: 0, spd: 0 }, foe, st.enemy.stages, mv, 0.92, false).damage * mv.accuracy;
    if (sc > bs) { bs = sc; best = i; }
  });
  return { index: best, score: bs };
}

/** switchSmart：對手換了、隊伍裡有別隻打得痛很多（1.6 倍以上），就換上去（玩家看隊伍選單的「對牠有利」會這樣做） */
function fight(seed: number, party: [string, number][], trainer = 'ming2', teas = 3, switchSmart = false) {
  const rng = makeRng(seed);
  const t = d.trainers.get(trainer)!;
  // 橘貓照 v1.7 以前的四招（tests/classic_cat.ts）：12/06 新招往前移以後，預設的四招變成三招不攻擊，不像真的玩家會帶的
  const mine = party.map(([sp, lv]) => classicCat(createMon(sp, lv, rng)));
  const foes = t.party.map((p) => trainerMon(p, rng));
  const st = startBattle(mine, foes, false, { name: t.name, guardian: t.guardian });
  const bag: Record<string, number> = { herb_tea: teas };
  let lastFoe: ReturnType<typeof createMon> | undefined;
  for (let turn = 0; turn < 80 && !st.result; turn++) {
    const me = activeMon(st.player);
    if (me.hp <= 0) { forcedSwitch(st, st.player.party.findIndex((m) => m.hp > 0)); continue; }
    const foe = activeMon(st.enemy);
    let a;
    const here = bestHit(me, foe, st);
    const alt = switchSmart && foe !== lastFoe
      ? st.player.party.map((m, i) => ({ i, sc: m.hp > 0 && m !== me ? bestHit(m, foe, st, false).score : -1 })).sort((x, y) => y.sc - x.sc)[0]
      : undefined;
    lastFoe = foe;
    if (alt && alt.sc > here.score * 1.6) a = { kind: 'switch' as const, index: alt.i };
    else if (me.hp < maxHp(me) * 0.3 && bag.herb_tea > 0) a = { kind: 'item' as const, itemId: 'herb_tea' };
    else a = { kind: 'move' as const, index: here.index };
    resolveTurn(st, a, rng, bag);
  }
  return st.result === 'win';
}
const rate = (party: [string, number][], n = 300, teas = 3, switchSmart = false) => {
  let w = 0;
  for (let s = 1; s <= n; s++) if (fight(s, party, 'ming2', teas, switchSmart)) w++;
  return w / n;
};

describe('v0.5 平衡：阿明第二場', () => {
  // 第一版（蓮霧仔 13、柿餅仔 14、曬太陽每回合補 1/8）：有雨屬性 64–100%，沒有雨 0–1%，等於一道牆（阿明擋在上山頂的窄路）。
  // 改成 12／13、補 1/12：雨屬性是聰明的解法（九成以上），沒有也打得過，只是要多試幾次。
  it('隊伍裡有雨屬性（蓮霧仔或茶米仔），一般等級照最簡單的打法九成以上會贏', () => {
    expect(rate([['orange_cat', 12], ['wanglai', 11], ['wax_apple', 11]])).toBeGreaterThanOrEqual(0.9);
    expect(rate([['orange_cat', 12], ['tung', 12], ['tea_bud', 11]])).toBeGreaterThanOrEqual(0.9);
  });

  it('沒有雨屬性也不是一道牆：一般等級至少三成會贏（輸了補好血再來）', () => {
    expect(rate([['orange_cat', 12], ['wanglai', 11], ['peanut', 11]])).toBeGreaterThanOrEqual(0.3);
    expect(rate([['orange_cat', 12], ['kite', 11], ['peanut', 11]])).toBeGreaterThanOrEqual(0.3);
  });

  it('雨屬性有用：同樣等級，帶雨的贏面比不帶的高很多', () => {
    expect(rate([['orange_cat', 12], ['wanglai', 11], ['wax_apple', 11]]) - rate([['orange_cat', 12], ['wanglai', 11], ['peanut', 11]])).toBeGreaterThanOrEqual(0.25);
  });
});
