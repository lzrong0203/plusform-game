// 習性（v0.5，docs/design/v05_設計.md 第 3 節）：每一種都測「玩家看得到的結果」和「會改變決定的那一點」。
import { describe, expect, it } from 'vitest';
import { data, validate } from '../src/core/data';
import { activeMon, captureChance, resolveTurn, startBattle, type BattleEvent } from '../src/core/battle';
import { DRIFT_TURNS, habitCatchMul, habitLabel } from '../src/core/habit';
import { createMon, maxHp } from '../src/core/monster';
import { scriptedRng } from '../src/core/rng';
import { classicCat } from './classic_cat';

const d = data();
// 0.5：一定打中、不會爆擊、不觸發機率效果、敵方照最佳選擇出招
const steady = () => scriptedRng([0.5]);
const msgs = (ev: BattleEvent[]) => ev.filter((e) => e.t === 'msg').map((e) => (e as { text: string }).text);
const name = (id: string) => d.moves.get(id)?.name ?? id;
/** 橘貓的貓貓拳（12 級的招式欄不一定排第一） */
const punch = (st: ReturnType<typeof startBattle>) => activeMon(st.player).moves.findIndex((m) => m.id === 'cat_punch');
const fight = (foe: string, level = 12, me = 'orange_cat') =>
  startBattle([classicCat(createMon(me, level))], [createMon(foe, level)], true);

describe('習性的資料', () => {
  it('六隻新島獸和風颱仔都有習性，資料檢查過得了', () => {
    expect(validate(d)).toEqual([]);
    const withHabit = [...d.species.values()].filter((s) => s.habit).map((s) => `${s.id}:${s.habit}`);
    expect(withHabit).toEqual(['tea_bud:sleepy', 'tung:drift', 'persimmon:sunbath', 'tetrapod:sturdy', 'casuarina:mimic', 'agar:tide', 'fengtai:spin']);
  });
  it('沒有習性的島獸不受影響', () => {
    expect(fight('wanglai').habit).toBeNull();
  });
});

describe('茶米仔：打瞌睡', () => {
  it('一開始睡著，不會出招；體力條旁寫「睡著了」，撐傘機會高一點', () => {
    const st = fight('tea_bud');
    expect(habitLabel(st.habit, false, name)).toContain('睡著了');
    const foe = activeMon(st.enemy);
    expect(captureChance(foe, 1, d, habitCatchMul(st.habit))).toBeGreaterThan(captureChance(foe, 1, d));
    const ev = resolveTurn(st, { kind: 'move', index: activeMon(st.player).moves.findIndex((m) => m.id === 'glare') }, steady(), {});
    expect(msgs(ev).join()).toContain('睡得頭一點一點');
    expect(ev.some((e) => e.t === 'move' && e.side === 'enemy')).toBe(false);
  });
  it('被打到就醒', () => {
    const st = fight('tea_bud');
    const ev = resolveTurn(st, { kind: 'move', index: punch(st) }, steady(), {});
    expect(msgs(ev).join()).toContain('被打醒了');
    expect(st.habit!.asleep).toBe(false);
    expect(habitCatchMul(st.habit)).toBe(1);
  });
  it('傘沒撐成也會醒（不然玩家會一直撐傘）', () => {
    const st = fight('tea_bud');
    const bag = { paper_umbrella: 3 };
    const ev = resolveTurn(st, { kind: 'item', itemId: 'paper_umbrella' }, scriptedRng([0.999]), bag);
    expect(st.result).toBeNull();
    expect(msgs(ev).join()).toContain('被傘的聲音吵醒');
    expect(st.habit!.asleep).toBe(false);
  });
  it('睡著和一般狀態的加成取高的，不相乘', () => {
    const st = fight('tea_bud');
    const foe = activeMon(st.enemy);
    foe.status = 'soaked';
    expect(captureChance(foe, 1, d, habitCatchMul(st.habit))).toBeCloseTo(captureChance(foe, 1, d), 6);
  });
});

describe('油桐仔：越飄越高', () => {
  it(`倒數寫在體力條旁，第 ${DRIFT_TURNS} 回合結束飄走（戰鬥結束、沒有經驗）`, () => {
    const st = fight('tung', 30, 'orange_cat');
    activeMon(st.player).hp = 999; // 不會被打倒
    expect(habitLabel(st.habit, false, name)).toBe(`還有 ${DRIFT_TURNS} 回合飄走`);
    const guard = activeMon(st.player).moves.findIndex((m) => m.id === 'glare');
    let last: BattleEvent[] = [];
    for (let i = 0; i < DRIFT_TURNS && !st.result; i++) last = resolveTurn(st, { kind: 'move', index: guard }, steady(), {});
    expect(st.result).toBe('run');
    expect(msgs(last).join()).toContain('被風吹走了');
    expect(last.some((e) => e.t === 'exp')).toBe(false);
  });
});

describe('柿餅仔：曬太陽', () => {
  it('每回合補血；被雨屬性打到就濕透，之後不補', () => {
    const st = startBattle([createMon('wax_apple', 12)], [createMon('persimmon', 12)], true);
    const foe = activeMon(st.enemy);
    foe.hp = Math.floor(maxHp(foe) / 2);
    const curl = createMon('wax_apple', 12).moves.findIndex((m) => d.moves.get(m.id)!.power === 0);
    const hp0 = foe.hp;
    resolveTurn(st, { kind: 'move', index: curl }, steady(), {});
    expect(foe.hp).toBeGreaterThan(hp0);
    expect(habitLabel(st.habit, false, name), '牌子上寫怎麼對付牠').toBe('曬太陽補血：被雨招打到就不補');
    const splash = activeMon(st.player).moves.findIndex((m) => m.id === 'splash');
    const ev = resolveTurn(st, { kind: 'move', index: splash }, steady(), {});
    expect(msgs(ev).join()).toContain('曬不乾');
    expect(foe.status).toBe('soaked');
    expect(habitLabel(st.habit, true, name)).toContain('不會補血');
    const hp1 = foe.hp;
    resolveTurn(st, { kind: 'move', index: curl }, steady(), {});
    expect(foe.hp).toBe(hp1);
  });
});

describe('肉粽角仔：硬梆梆', () => {
  it('平常傷害減半；晃的那回合打得動', () => {
    const a = fight('tetrapod', 12);
    const b = fight('tetrapod', 12);
    b.habit!.wobble = true;
    activeMon(a.enemy).hp = activeMon(b.enemy).hp = 999;
    const ea = resolveTurn(a, { kind: 'move', index: punch(a) }, steady(), {});
    const eb = resolveTurn(b, { kind: 'move', index: punch(b) }, steady(), {});
    const dmg = (ev: BattleEvent[]) => (ev.find((e) => e.t === 'damage' && e.side === 'enemy') as { amount: number }).amount;
    expect(dmg(eb)).toBeGreaterThanOrEqual(dmg(ea) * 2 - 1);
    expect(msgs(ea).join()).toContain('硬梆梆');
  });
  it('每隔一回合晃一次，體力條旁的字跟著換', () => {
    const st = fight('tetrapod', 12);
    activeMon(st.player).hp = 999;
    expect(habitLabel(st.habit, false, name)).toContain('傷害減半');
    const ev = resolveTurn(st, { kind: 'move', index: punch(st) }, steady(), {});
    expect(msgs(ev).join()).toContain('晃了一下');
    expect(habitLabel(st.habit, false, name)).toContain('打得動');
    resolveTurn(st, { kind: 'move', index: punch(st) }, steady(), {});
    expect(habitLabel(st.habit, false, name)).toContain('傷害減半');
  });
});

describe('木麻黃仔：學你', () => {
  it('第一回合學不會，不出招；之後學你上一回合的攻擊招', () => {
    const st = fight('casuarina', 12);
    activeMon(st.player).hp = activeMon(st.enemy).hp = 999;
    expect(habitLabel(st.habit, false, name)).toContain('學不會');
    const punch = activeMon(st.player).moves.findIndex((m) => m.id === 'cat_punch' || m.id === 'bump');
    const punchId = activeMon(st.player).moves[punch].id;
    const ev1 = resolveTurn(st, { kind: 'move', index: punch }, steady(), {});
    expect(msgs(ev1).join()).toContain('學不會');
    expect(habitLabel(st.habit, false, name)).toBe(`下一招學你：${name(punchId)}`);
    const ev2 = resolveTurn(st, { kind: 'move', index: punch }, steady(), {});
    expect(msgs(ev2).join()).toContain(`學你使出了${name(punchId)}`);
  });
  it('你沒攻擊（用不痛的招、道具），牠下一回合就學不會：那回合可以安心撐傘', () => {
    const st = fight('casuarina', 12);
    activeMon(st.player).hp = activeMon(st.enemy).hp = 999;
    const glare = activeMon(st.player).moves.findIndex((m) => m.id === 'glare');
    resolveTurn(st, { kind: 'move', index: glare }, steady(), {});
    expect(st.habit!.copy).toBeNull();
    const ev = resolveTurn(st, { kind: 'move', index: glare }, steady(), {});
    expect(ev.some((e) => e.t === 'move' && e.side === 'enemy')).toBe(false);
  });
});

describe('石花仔：漲退潮', () => {
  it('兩回合退一次潮，退潮那回合撐傘機會加倍，之後又漲回來', () => {
    const st = fight('agar', 12);
    activeMon(st.player).hp = activeMon(st.enemy).hp = 999;
    const glare = activeMon(st.player).moves.findIndex((m) => m.id === 'glare');
    expect(habitLabel(st.habit, false, name)).toBe('漲潮：再 2 回合退潮');
    resolveTurn(st, { kind: 'move', index: glare }, steady(), {});
    expect(habitLabel(st.habit, false, name)).toBe('漲潮：再 1 回合退潮');
    const ev = resolveTurn(st, { kind: 'move', index: glare }, steady(), {});
    expect(msgs(ev).join()).toContain('潮水退了');
    expect(habitCatchMul(st.habit)).toBe(2);
    resolveTurn(st, { kind: 'move', index: glare }, steady(), {});
    expect(habitCatchMul(st.habit)).toBe(1);
    expect(habitLabel(st.habit, false, name)).toBe('漲潮：再 2 回合退潮');
  });
});
