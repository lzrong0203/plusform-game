// v1.0 最後一場：風颱仔「越捲越大」（docs/design/v10_設計.md 第 4 節）
import { describe, expect, it } from 'vitest';
import { data } from '../src/core/data';
import { activeMon, resolveTurn, startBattle, type BattleEvent } from '../src/core/battle';
import { habitLabel } from '../src/core/habit';
import { createMon, maxHp } from '../src/core/monster';
import { makeRng } from '../src/core/rng';

const d = data();
/** 橘貓的招式欄：0 瞪你喔（不痛）、1 貓貓拳 */
const GLARE = 0, PUNCH = 1;
const setup = (seed = 1, party: [string, number][] = [['orange_cat', 16], ['wanglai', 15]]) => {
  const rng = makeRng(seed);
  const st = startBattle(party.map(([s, l]) => createMon(s, l, rng)), [createMon('fengtai', 17, rng)], false, { name: '風颱仔', guardian: true });
  return { st, rng };
};
const msgs = (ev: BattleEvent[]) => ev.filter((e) => e.t === 'msg').map((e) => (e as { text: string }).text).join('\n');
const label = (st: ReturnType<typeof startBattle>) => habitLabel(st.habit, false, (id) => d.moves.get(id)!.name);

describe('風颱仔：越捲越大', () => {
  it('第 1 回合結束預告，第 2 回合第一陣大風；之後每兩回合一陣，每一陣前一回合都預告', () => {
    const { st, rng } = setup();
    const gustTurns: number[] = [], warnTurns: number[] = [];
    for (let t = 1; t <= 6; t++) {
      // 出不痛的那招（橘貓第 0 招「瞪你喔」），不讓牠掉到一半而放心
      const ev = resolveTurn(st, { kind: 'move', index: GLARE }, rng, {});
      if (ev.some((e) => e.t === 'gust')) gustTurns.push(t);
      if (msgs(ev).includes('下一回合會捲起大風')) warnTurns.push(t);
      if (st.result) break;
    }
    expect(gustTurns.slice(0, 3)).toEqual([2, 4, 6]);
    expect(warnTurns.slice(0, 3)).toEqual([1, 3, 5]);
  });

  it('沒擋：全隊各扣最大體力 1/5，後排不會被吹倒；撐傘擋住：不扣血、擋風多一個圓點', () => {
    const { st, rng } = setup(2);
    resolveTurn(st, { kind: 'move', index: GLARE }, rng, {});
    expect(label(st)).toContain('大風要來了');
    const me = activeMon(st.player), back = st.player.party[1];
    const [h0, b0] = [me.hp, back.hp];
    const ev = resolveTurn(st, { kind: 'move', index: GLARE }, rng, {});
    const g = ev.find((e) => e.t === 'gust') as { blocked: boolean };
    expect(g.blocked).toBe(false);
    expect(back.hp).toBe(b0 - Math.floor(maxHp(back, d) / 5));
    expect(me.hp).toBeLessThan(h0);
    // 下一陣：先撐傘
    resolveTurn(st, { kind: 'move', index: GLARE }, rng, {});
    const hp1 = me.hp;
    const ev2 = resolveTurn(st, { kind: 'umbrella' }, rng, {});
    expect((ev2.find((e) => e.t === 'gust') as { blocked: boolean }).blocked).toBe(true);
    expect(me.hp).toBe(hp1);
    expect(st.habit!.blocked).toBe(1);
    expect(label(st)).toContain('已擋風 1／3');
  });

  it('擋三陣就放心：不攻擊，按傘鍵一定成功（贏）', () => {
    const { st, rng } = setup(3);
    for (let t = 1; t <= 6; t++) resolveTurn(st, { kind: 'umbrella' }, rng, {});
    expect(st.habit!.blocked).toBe(3);
    expect(st.habit!.calm).toBe(true);
    expect(label(st)).toContain('讓牠躲');
    const hp = activeMon(st.player).hp;
    const ev = resolveTurn(st, { kind: 'move', index: GLARE }, rng, {});
    expect(ev.some((e) => e.t === 'gust')).toBe(false);
    expect(activeMon(st.player).hp, '放心以後不攻擊').toBe(hp);
    const end = resolveTurn(st, { kind: 'umbrella' }, rng, {});
    expect(end.some((e) => e.t === 'throw' && e.success)).toBe(true);
    expect(st.result).toBe('win');
  });

  it('打不倒：體力掉到一半以下只會轉慢、看著傘，最少留 1；擋過一陣風才放心', () => {
    const { st, rng } = setup(4, [['orange_cat', 40]]);
    let saw = '';
    for (let t = 0; t < 10 && !st.habit!.tired; t++) saw += msgs(resolveTurn(st, { kind: 'move', index: PUNCH }, rng, {}));
    expect(saw).toContain('往傘那邊看');
    expect(st.habit!.calm).toBe(false);
    expect(label(st)).toMatch(/已擋風 0／1$/);
    for (let t = 0; t < 6; t++) resolveTurn(st, { kind: 'move', index: PUNCH }, rng, {});
    expect(activeMon(st.enemy).hp).toBeGreaterThanOrEqual(1);
    expect(st.result).toBe(null);
    // 等下一陣風擋住
    for (let t = 0; t < 3 && !st.habit!.calm; t++) resolveTurn(st, st.habit!.gustNext ? { kind: 'umbrella' } : { kind: 'move', index: GLARE }, rng, {});
    expect(st.habit!.calm).toBe(true);
  });

  it('背包裡的小紙傘拿來用，等於按傘鍵，而且不會用掉', () => {
    const { st, rng } = setup(5);
    const bag = { paper_umbrella: 1 };
    resolveTurn(st, { kind: 'item', itemId: 'paper_umbrella' }, rng, bag);
    expect(bag.paper_umbrella).toBe(1);
    expect(st.habit!.guard).toBe(true);
  });

  it('不能逃', () => {
    const { st, rng } = setup(6);
    const ev = resolveTurn(st, { kind: 'run' }, rng, {});
    expect(msgs(ev)).toContain('逃不掉');
    expect(st.result).toBe(null);
  });
});
