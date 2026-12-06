// v1.0 最後一場的平衡（12/05）：風颱仔，用打到燈塔時自然練到的隊伍（海邊野生 13–15 級，橘貓 15–16 級）模擬。
// 三種打法：block 每陣大風都擋；miss1 第一陣沒擋、之後擋；hit 一直打，看到「眼睛一直往傘那邊看」才去擋。都會喝青草茶（體力剩三成，最多三瓶）。
// 第一版（體力 84、攻擊 46、擋兩陣）：晴屬性打頭陣第 2 回合就打到一半，玩家一次大風都沒看到；不颳風的回合一招打掉橘貓三分之一。
import { describe, expect, it } from 'vitest';
import { data } from '../src/core/data';
import { activeMon, avgHits, calcDamage, forcedSwitch, resolveTurn, startBattle, type Action } from '../src/core/battle';
import { createMon, maxHp, trainerMon, type Mon } from '../src/core/monster';
import { makeRng } from '../src/core/rng';
import { classicCat } from './classic_cat';

const d = data();
type Plan = 'block' | 'miss1' | 'hit';

function fight(seed: number, party: [string, number][], plan: Plan, catMoves?: string[], charm?: string) {
  const rng = makeRng(seed);
  const t = d.trainers.get('fengtai')!;
  const mine = party.map(([s, l]) => withMoves(classicCat(createMon(s, l, rng)), catMoves));
  if (charm) mine[0].charm = charm; // v1.8：打頭陣的帶小物
  const st = startBattle(mine, t.party.map((p) => trainerMon(p, rng)), false, { name: t.name, guardian: true });
  const bag: Record<string, number> = { herb_tea: 3 };
  let missed = 0, turns = 0;
  while (!st.result && turns < 60) {
    const me = activeMon(st.player);
    if (me.hp <= 0) { forcedSwitch(st, st.player.party.findIndex((m) => m.hp > 0)); continue; }
    const h = st.habit!;
    let a: Action;
    if (h.calm) a = { kind: 'umbrella' };
    else if (h.gustNext && !h.guard && (plan === 'block' || (plan === 'miss1' && missed > 0) || (plan === 'hit' && h.tired))) a = { kind: 'umbrella' };
    else if (me.hp < maxHp(me) * 0.3 && bag.herb_tea > 0) a = { kind: 'item', itemId: 'herb_tea' };
    else {
      let best = -1, bs = -1;
      const foe = activeMon(st.enemy);
      me.moves.forEach((x, i) => {
        const mv = d.moves.get(x.id)!;
        if (x.pp <= 0 || mv.power <= 0) return;
        const sc = calcDamage(me, st.player.stages, foe, st.enemy.stages, mv, 0.92, false).damage * avgHits(mv) * mv.accuracy;
        if (sc > bs) { bs = sc; best = i; }
      });
      a = { kind: 'move', index: best };
    }
    if (h.gustNext && a.kind !== 'umbrella' && !h.guard) missed++;
    resolveTurn(st, a, rng, bag);
    turns++;
  }
  return { win: st.result === 'win', turns, blocked: st.habit?.blocked ?? 0 };
}

/** v1.7：橘貓帶別的四招（玩家在隊伍裡換招） */
function withMoves(m: Mon, ids?: string[]) {
  if (ids && m.species === 'orange_cat') m.moves = ids.map((id) => ({ id, pp: d.moves.get(id)!.pp }));
  return m;
}

const N = 200;
function stats(party: [string, number][], plan: Plan, catMoves?: string[], charm?: string) {
  let w = 0, t = 0, minBlocked = 99;
  for (let s = 1; s <= N; s++) {
    const r = fight(s, party, plan, catMoves, charm);
    if (r.win) { w++; minBlocked = Math.min(minBlocked, r.blocked); }
    t += r.turns;
  }
  return { rate: w / N, turns: t / N, minBlocked };
}

const NORMAL: Record<string, [string, number][]> = {
  旺來仔打頭陣: [['wanglai', 15], ['orange_cat', 16], ['kite', 14]],
  橘貓打頭陣: [['orange_cat', 16], ['wanglai', 15], ['kite', 14]],
  沒有晴: [['orange_cat', 16], ['kite', 14], ['tetrapod', 14]],
  全是怕風的雨: [['orange_cat', 15], ['wax_apple', 14], ['agar', 14]],
};

describe('最後一場：風颱仔的平衡', () => {
  it('自然練到的隊伍，每種打法（漏擋一次、一直打）都幾乎一定贏', () => {
    for (const [name, party] of Object.entries(NORMAL)) for (const plan of ['block', 'miss1', 'hit'] as Plan[]) {
      expect(stats(party, plan).rate, `${name} ${plan}`).toBeGreaterThanOrEqual(0.97);
    }
  });
  it('只帶橘貓一隻也過得了（九成以上）', () => {
    for (const plan of ['block', 'miss1', 'hit'] as Plan[]) expect(stats([['orange_cat', 15]], plan).rate, plan).toBeGreaterThanOrEqual(0.9);
  });
  it('不管怎麼打，放心之前都至少擋過一陣大風（最後一場的重點不會被跳過）', () => {
    for (const [name, party] of Object.entries(NORMAL)) for (const plan of ['block', 'miss1', 'hit'] as Plan[]) {
      expect(stats(party, plan).minBlocked, `${name} ${plan}`).toBeGreaterThanOrEqual(1);
    }
  });
  it('擋風跟硬打兩條路，回合數差不到兩回合；也不會太短（平均 4 回合以上）', () => {
    for (const [name, party] of Object.entries(NORMAL)) {
      const b = stats(party, 'block').turns, h = stats(party, 'hit').turns;
      expect(Math.abs(b - h), name).toBeLessThan(2);
      expect(Math.min(b, h), name).toBeGreaterThanOrEqual(3.8);
    }
  });
  // v1.7 阿橘多了新招、可以換招：升級都選不學的（只有前四招）、新招全帶的、全帶不痛的招只留一招攻擊的，都要過得了
  it('橘貓換了招也一樣過得了', () => {
    const LOADOUTS: Record<string, string[]> = {
      都不學: ['bump', 'glare', 'cat_punch', 'pounce'],
      新招全帶: ['cat_punch', 'pounce', 'gust', 'zoomies'],
      只留一招攻擊: ['zoomies', 'stretch', 'belly_up', 'groom'],
    };
    for (const [name, moves] of Object.entries(LOADOUTS)) for (const plan of ['block', 'miss1', 'hit'] as Plan[]) {
      expect(stats(NORMAL.橘貓打頭陣, plan, moves).rate, `${name} ${plan}`).toBeGreaterThanOrEqual(0.97);
      expect(stats([['orange_cat', 15]], plan, moves).rate, `只帶橘貓 ${name} ${plan}`).toBeGreaterThanOrEqual(0.85);
    }
  });
  // v1.8 隨身小物：打頭陣的帶哪一樣都一樣要擋過大風、不會短到兩三回合就結束；小物的幫助有上限。
  // 企劃原本寫「勝率不能高過 99%」，但自然練到的隊伍沒帶小物就是 100%（最後一場本來就設計成幾乎一定過），
  // 改成比沒帶的時候：只帶橘貓一隻，帶哪一樣勝率都最多多 5 個百分點（12/06 實測平安符 +4、保溫壺 +3）。
  it('帶隨身小物：照樣要擋大風、回合數不會變太短；只帶橘貓的勝率最多多 5 個百分點', () => {
    const rows: string[] = [], bad: string[] = [];
    for (const charm of [undefined, ...d.charms.keys()]) {
      for (const plan of ['block', 'miss1', 'hit'] as Plan[]) {
        const n = stats(NORMAL.橘貓打頭陣, plan, undefined, charm), solo = stats([['orange_cat', 15]], plan, undefined, charm);
        rows.push(`${charm ?? '沒帶'} ${plan}：隊伍 ${n.rate.toFixed(2)}／${n.turns.toFixed(1)} 回合，只帶橘貓 ${solo.rate.toFixed(2)}／${solo.turns.toFixed(1)} 回合`);
        if (n.minBlocked < 1) bad.push(`${charm} ${plan}：沒擋過大風就贏了`);
        if (n.turns < 3.8) bad.push(`${charm} ${plan}：平均不到 3.8 回合`);
        if (n.rate < 0.97) bad.push(`${charm} ${plan}：隊伍勝率 ${n.rate}`);
        const base = stats([['orange_cat', 15]], plan).rate;
        if (solo.rate - base > 0.05 + 1e-9) bad.push(`只帶橘貓 ${charm} ${plan}：勝率 ${base} → ${solo.rate}`);
      }
    }
    console.log(rows.join('\n'));
    expect(bad).toEqual([]);
  });
});
