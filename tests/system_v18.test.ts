// 系統設計準則（docs/research/game_design_guidelines_2026-12-06.md）第二批直接修的，和每版必查第 1–3 條的資料檢查。
import { describe, expect, it } from 'vitest';
import { data, type MoveDef } from '../src/core/data';
import { avgHits, calcDamage, chooseEnemyMove, freshStages, resolveTurn, startBattle } from '../src/core/battle';
import { newGame } from '../src/core/game';
import { collection } from '../src/core/goal';
import { createMon, maxHp } from '../src/core/monster';
import { makeRng, scriptedRng } from '../src/core/rng';
import { MAPS } from '../src/core/world';
import type { MapDef } from '../src/core/map';

const d = data();
const village = { id: 'village', spawn: { x: 0, y: 0, facing: 'down' } } as MapDef;
const slots = (ids: string[]) => ids.map((id) => ({ id, pp: d.moves.get(id)!.pp }));

/** 玩家收得到的島獸：野生遇得到的加阿橘（守護獸、風颱仔收不了） */
const catchable = (() => {
  const s = new Set<string>(['orange_cat']);
  for (const m of Object.values(MAPS)) for (const e of m.encounters?.table ?? []) s.add(e.monster);
  return [...s];
})();
const learnable = (sp: string) => [...new Set(d.species.get(sp)!.learnset.map(([, id]) => id))];

describe('第二批直接修的', () => {
  it('收服也給經驗（RW1：故事講安撫，以前只有打倒才給）', () => {
    const cat = createMon('orange_cat', 5, makeRng(1));
    const st = startBattle([cat], [createMon('wanglai', 4, makeRng(2))], true);
    const exp0 = cat.exp;
    const ev = resolveTurn(st, { kind: 'item', itemId: 'paper_umbrella' }, scriptedRng([0.001]), { paper_umbrella: 1 });
    expect(st.result).toBe('caught');
    expect(ev.some((e) => e.t === 'exp')).toBe(true);
    expect(cat.exp).toBeGreaterThan(exp0);
  });

  it('對手亂選時不挑沒效果的招：滿血不回血', () => {
    const foe = createMon('orange_cat', 10, makeRng(3));
    foe.moves = slots(['groom', 'bump']);
    const st = startBattle([createMon('peanut', 10, makeRng(4))], [foe], true);
    for (let s = 0; s < 200; s++) {
      // 第一個亂數 < 0.3 → 走亂選那一支；第二個決定挑哪一招
      const i = chooseEnemyMove(st, scriptedRng([0.1, s / 200]), d);
      expect(foe.moves[i].id).toBe('bump');
    }
  });

  it('冬瓜茶：體力回滿，曬傷也好了', () => {
    const cat = createMon('orange_cat', 12, makeRng(1));
    cat.hp = 3; cat.status = 'burn';
    const st = startBattle([cat], [createMon('wanglai', 4, makeRng(2))], true);
    resolveTurn(st, { kind: 'item', itemId: 'winter_melon_tea' }, scriptedRng([0.99]), { winter_melon_tea: 1 });
    expect(cat.status).toBeNull();
    expect(cat.hp).toBeGreaterThan(maxHp(cat) - 6); // 對手這回合打一下
  });

  it('茶園起霧：打過去，自己也回一點；滿血時不多講「已經是滿的」', () => {
    const me = createMon('tea_bud', 12, makeRng(1));
    me.moves = slots(['tea_mist']);
    me.hp = 10;
    const foe = createMon('peanut', 12, makeRng(2));
    foe.moves = slots(['curl']);
    const st = startBattle([me], [foe], true);
    resolveTurn(st, { kind: 'move', index: 0 }, scriptedRng([0.5]), {});
    expect(me.hp).toBeGreaterThan(10);
    me.hp = maxHp(me);
    const ev = resolveTurn(st, { kind: 'move', index: 0 }, scriptedRng([0.5]), {});
    expect(ev.some((e) => e.t === 'msg' && e.text.includes('已經是滿的'))).toBe(false);
  });

  it('擋浪：先出手擋下對方這一回合的招；連著用會越來越容易失敗', () => {
    const me = createMon('tetrapod', 14, makeRng(1));
    me.moves = slots(['wave_block']);
    const foe = createMon('kite', 14, makeRng(2));
    foe.moves = slots(['bump']);
    const st = startBattle([me], [foe], true);
    const hp0 = me.hp;
    const ev = resolveTurn(st, { kind: 'move', index: 0 }, scriptedRng([0.5]), {});
    expect(me.hp).toBe(hp0);
    expect(ev.some((e) => e.t === 'msg' && e.text.includes('擋下來了'))).toBe(true);
    // 第二次：亂數 0.9 > 0.5 → 沒站穩，被打到
    resolveTurn(st, { kind: 'move', index: 0 }, scriptedRng([0.9]), {});
    expect(me.hp).toBeLessThan(hp0);
    expect(st.player.protect).toBe(false);
  });

  it('滿滿汁液：之後每回合結束回一點；換下場就沒了', () => {
    const me = createMon('wax_apple', 12, makeRng(1));
    me.moves = slots(['juicy', 'bump']);
    const other = createMon('peanut', 12, makeRng(5));
    const foe = createMon('peanut', 12, makeRng(2));
    foe.moves = slots(['curl']);
    const st = startBattle([me, other], [foe], true);
    me.hp = 10;
    resolveTurn(st, { kind: 'move', index: 0 }, scriptedRng([0.5]), {});
    const after1 = me.hp;
    expect(after1).toBeGreaterThan(10);
    resolveTurn(st, { kind: 'move', index: 1 }, scriptedRng([0.5]), {});
    expect(me.hp).toBeGreaterThanOrEqual(Math.min(maxHp(me), after1)); // 用撞一下的回合也照樣回
    resolveTurn(st, { kind: 'switch', index: 1 }, scriptedRng([0.5]), {});
    expect(st.player.regen).toBe(0);
  });

  it('收集進度：野生遇得到的十種加阿橘', () => {
    const g = newGame(village, makeRng(1));
    expect(collection(g)).toEqual({ caught: 1, total: catchable.length });
    expect(catchable.length).toBe(11);
    g.caught.push('wanglai', 'stone_lion');
    expect(collection(g).caught).toBe(2); // 守護獸不算
  });
});

describe('每版必查（資料檢查）', () => {
  const refA = createMon('orange_cat', 10, makeRng(1)), refB = createMon('peanut', 10, makeRng(2));
  const expDmg = (mv: MoveDef) => calcDamage(refA, freshStages(), refB, freshStages(), mv, 0.925, false, d).damage * avgHits(mv);
  /** b 每一方面都不比 a 差、至少一樣比較好：a 就被 b 完全取代了 */
  const dominates = (b: MoveDef, a: MoveDef) => {
    if (a.type !== b.type || a.power === 0 || b.power === 0) return false;
    if (JSON.stringify(a.effect ?? null) !== JSON.stringify(b.effect ?? null) && a.effect) return false;
    // 預期傷害照公式算（連打每一下都多加一點固定傷害，只看威力×下數會低估貓貓拳）：10 級橘貓打 10 級土豆仔、亂數取中間
    const pa = expDmg(a), pb = expDmg(b);
    const ge = pb >= pa && b.accuracy >= a.accuracy && b.pp >= a.pp && (b.priority ?? 0) >= (a.priority ?? 0);
    const gt = pb > pa || b.accuracy > a.accuracy || b.pp > a.pp || (b.priority ?? 0) > (a.priority ?? 0) || (!!b.effect && !a.effect);
    return ge && gt;
  };

  it('必查 1（BT1）：同一隻學得到的招，沒有一招被另一招完全取代', () => {
    const bad: string[] = [];
    for (const sp of catchable) {
      const ids = learnable(sp);
      for (const a of ids) for (const b of ids) {
        if (a !== b && dominates(d.moves.get(b)!, d.moves.get(a)!)) bad.push(`${sp}：${a} 被 ${b} 取代`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('必查 1（EC4）：沒有一樣道具被另一樣完全取代', () => {
    const items = [...d.items.values()];
    const bad: string[] = [];
    for (const a of items) for (const b of items) {
      if (a === b || a.kind !== b.kind) continue;
      const better = a.kind === 'heal' && b.kind === 'heal'
        ? b.amount >= a.amount && (!!b.cure || !a.cure) && b.price <= a.price
        : a.kind === 'capture' && b.kind === 'capture' && b.bonus >= a.bonus && b.price <= a.price;
      if (better) bad.push(`${a.id} 被 ${b.id} 取代`);
    }
    expect(bad).toEqual([]);
  });

  it('必查 2（BT2）：玩家學得到的招，效果不重複（同樣是攻擊或不攻擊，效果種類、對象、能力一樣就算重複）', () => {
    const seen = new Map<string, string>();
    const bad: string[] = [];
    const ids = new Set(catchable.flatMap(learnable));
    for (const id of ids) {
      const mv = d.moves.get(id)!;
      if (!mv.effect) continue;
      const e = mv.effect as { kind: string; target: string; stat?: string; status?: string; delta?: number };
      const sig = [mv.power > 0 ? '攻擊' : '不攻擊', e.kind, e.target, e.stat ?? e.status ?? '', Math.sign(e.delta ?? 0)].join('|');
      if (seen.has(sig)) bad.push(`${seen.get(sig)} 和 ${id}`);
      else seen.set(sig, id);
    }
    expect(bad).toEqual([]);
  });

  it('必查 2（BT2）：同屬性的純傷害招，一隻最多兩招（肉粽角仔以前三招都是平屬性的撞）', () => {
    for (const sp of catchable) {
      const byType = new Map<string, string[]>();
      for (const id of learnable(sp)) {
        const m = d.moves.get(id)!;
        if (m.power > 0 && !m.effect && !m.hits && !m.priority) byType.set(m.type, [...(byType.get(m.type) ?? []), id]);
      }
      for (const [t, ids] of byType) expect(ids.length, `${sp} 的${t}屬性：${ids.join('、')}`).toBeLessThanOrEqual(2);
    }
  });

  // 每版必查 2 後半（TM1，12/06 Steve 選「只調能力和招式」）：同屬性的兩隻要有不同的定位
  it('必查 2（TM1）：同屬性的兩隻，能力比例差 10% 以上，或招式效果重疊一半以下', () => {
    const ratio = (sp: string) => { const b = d.species.get(sp)!.base; const t = b.hp + b.atk + b.def + b.spd; return [b.hp / t, b.atk / t, b.def / t, b.spd / t]; };
    const sigOf = (id: string) => {
      const m = d.moves.get(id)!, e = m.effect as { kind: string; target: string; stat?: string; status?: string; delta?: number } | undefined;
      if (!e) return [m.power > 0 ? '攻擊' : '?', m.hits ? '連打' : m.priority ? '先手' : '一般'].join('|');
      return [m.power > 0 ? '攻擊' : '不攻擊', e.kind, e.target, e.stat ?? e.status ?? '', Math.sign(e.delta ?? 0)].join('|');
    };
    const sigs = (sp: string) => new Set(learnable(sp).map(sigOf));
    const bad: string[] = [];
    for (const a of catchable) for (const b of catchable) {
      if (a >= b || d.species.get(a)!.type !== d.species.get(b)!.type) continue;
      const ra = ratio(a), rb = ratio(b);
      const diff = ra.reduce((s, v, i) => s + Math.abs(v - rb[i]), 0) / 2;
      const sa = sigs(a), sb = sigs(b);
      const overlap = [...sa].filter((x) => sb.has(x)).length / Math.min(sa.size, sb.size);
      if (diff < 0.1 && overlap > 0.5) bad.push(`${a}／${b}：能力比例差 ${diff.toFixed(3)}、效果重疊 ${overlap.toFixed(2)}`);
    }
    expect(bad).toEqual([]);
  });

  // v1.1.21 錄影抓到：茶米仔改得太脆，劇情那場（山泉流出來，11 級）被阿橘一下打倒跑掉。睡著撐傘沒中要能打一下再撐
  it('劇情遇到的茶米仔（11 級）：阿橘 14–16 級最痛的一下也打不倒', () => {
    const tea = createMon('tea_bud', 11, makeRng(2));
    for (const lv of [14, 15, 16]) {
      const cat = createMon('orange_cat', lv, makeRng(1));
      for (const id of learnable('orange_cat')) {
        const mv = d.moves.get(id)!;
        if (!mv.power) continue;
        const hit = calcDamage(cat, freshStages(), tea, freshStages(), mv, 1, false, d).damage * (mv.hits ? mv.hits[1] : 1);
        expect(hit, `阿橘 Lv${lv} 的${mv.name}`).toBeLessThan(maxHp(tea, d));
      }
    }
  });
});
