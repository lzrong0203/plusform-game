// v1.0 最後一場：風颱仔「越捲越大」（docs/design/v10_設計.md 第 4 節）
import { describe, expect, it } from 'vitest';
import { data } from '../src/core/data';
import { activeMon, resolveTurn, startBattle, type BattleEvent } from '../src/core/battle';
import { habitLabel, spinBlocks } from '../src/core/habit';
import { createMon, maxHp } from '../src/core/monster';
import { makeRng } from '../src/core/rng';
import { classicCat } from './classic_cat';

const d = data();
/** 橘貓的招式欄：0 瞪你喔（不痛）、1 貓貓拳 */
const GLARE = 0, PUNCH = 1;
const setup = (seed = 1, party: [string, number][] = [['orange_cat', 16], ['wanglai', 15]]) => {
  const rng = makeRng(seed);
  const st = startBattle(party.map(([s, l]) => classicCat(createMon(s, l, rng))), [createMon('fengtai', 17, rng)], false, { name: '風颱仔', guardian: true });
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
    expect(spinBlocks(st.habit), '擋風格亮一格').toEqual({ filled: 1, of: 3 });
    expect(label(st), '牌子不再寫次數（在擋風格上）').not.toContain('／');
  });

  it('擋三陣就放心：不攻擊，按傘鍵一定成功（贏）', () => {
    const { st, rng } = setup(3);
    for (let t = 1; t <= 6; t++) resolveTurn(st, { kind: 'umbrella' }, rng, {});
    expect(st.habit!.blocked).toBe(3);
    expect(st.habit!.calm).toBe(true);
    expect(label(st)).toContain('讓牠躲');
    expect(spinBlocks(st.habit), '放心了：三格全滿').toEqual({ filled: 3, of: 3 });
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
    // 同時大風要來：牌子先寫比較急的那個
    expect(label(st)).toMatch(st.habit!.gustNext ? /大風要來了/ : /轉慢了/);
    expect(spinBlocks(st.habit), '轉慢了：只要再擋一陣').toEqual({ filled: 0, of: 1 });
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

  it('擋風格照事件的順序亮：擋住那一陣之後才亮、放心了全滿（Codex review v1.1.12：畫面先讀到回合結束的狀態，大風還沒吹就亮滿）', () => {
    const { st, rng } = setup(3);
    const order: string[] = [];
    for (let t = 1; t <= 6 && !st.habit!.calm; t++) {
      for (const e of resolveTurn(st, { kind: 'umbrella' }, rng, {})) {
        if (e.t === 'gust') order.push(`gust:${e.blocked}`);
        if (e.t === 'settle') order.push('settle');
        if (e.t === 'blocks') order.push(`blocks:${e.filled}/${e.of}`);
      }
    }
    expect(order).toEqual(['gust:true', 'blocks:1/3', 'gust:true', 'blocks:2/3', 'gust:true', 'blocks:3/3', 'settle', 'blocks:3/3']);
  });

  it('先打到一半（轉慢了）：擋風格變一格；擋住一陣就全滿', () => {
    const { st, rng } = setup(4, [['orange_cat', 40]]);
    const seen: string[] = [];
    for (let t = 0; t < 12 && !st.habit!.calm; t++) {
      const act = st.habit!.tired && st.habit!.gustNext ? { kind: 'umbrella' as const } : { kind: 'move' as const, index: st.habit!.tired ? GLARE : PUNCH };
      for (const e of resolveTurn(st, act, rng, {})) if (e.t === 'blocks') seen.push(`${e.filled}/${e.of}`);
    }
    expect(st.habit!.calm).toBe(true);
    expect(seen[0], '轉慢了：只要擋一陣').toBe('0/1');
    expect(seen.at(-1), '放心了：全滿').toBe('3/3');
  });

    it('不能逃', () => {
    const { st, rng } = setup(6);
    const ev = resolveTurn(st, { kind: 'run' }, rng, {});
    expect(msgs(ev)).toContain('逃不掉');
    expect(st.result).toBe(null);
  });
});
