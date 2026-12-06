import { describe, expect, it } from 'vitest';
import { data, validate } from '../src/core/data';
import { outOfMoves,
  battleCaptureChance, calcDamage, captureChance, captureRoll, FIRST_CATCH_MUL, chooseEnemyMove, effectiveness, expReward, forcedSwitch, matchup, needSwitch,
  resolveTurn, stageMul, startBattle, activeMon, type BattleEvent,
} from '../src/core/battle';
import { createMon, expForLevel, gainExp, maxHp, movesAtLevel, restore, stat, stats } from '../src/core/monster';
import { makeRng, scriptedRng } from '../src/core/rng';
import { classicCat } from './classic_cat';

const d = data();
const flat = { atk: 0, def: 0, spd: 0, acc: 0 };

describe('資料', () => {
  it('JSON 互相對得上', () => {
    expect(validate(d)).toEqual([]);
  });
  it('抓得到故意寫錯的資料', () => {
    const bad = { ...d, moves: new Map(d.moves) };
    bad.moves.set('oops', { id: 'oops', name: '錯', type: 'lava', power: 0, accuracy: 120, pp: 1, text: '' });
    const errs = validate(bad);
    expect(errs.some((e) => e.includes('lava'))).toBe(true);
    expect(errs.some((e) => e.includes('命中率'))).toBe(true);
    expect(errs.some((e) => e.includes('沒威力也沒效果'))).toBe(true);
  });
});

describe('屬性相剋', () => {
  it('隊伍選單的有利／不利：照我方這隻的屬性', () => {
    expect(matchup('wind', 'rain')).toBe('good'); // 風吹仔對蓮霧仔
    expect(matchup('rain', 'wind')).toBe('bad');
    expect(matchup('sun', 'sun')).toBe(null); // 同屬性互打都減半，不算誰有利
    expect(matchup('plain', 'rain')).toBe(null);
  });
  it('雨剋晴、風剋雨、晴剋風', () => {
    expect(effectiveness('rain', 'sun')).toBe(2);
    expect(effectiveness('wind', 'rain')).toBe(2);
    expect(effectiveness('sun', 'wind')).toBe(2);
  });
  it('反過來減半、同屬性減半、平都是 1', () => {
    expect(effectiveness('sun', 'rain')).toBe(0.5);
    expect(effectiveness('sun', 'sun')).toBe(0.5);
    expect(effectiveness('plain', 'sun')).toBe(1);
    expect(effectiveness('rain', 'plain')).toBe(1);
  });
});

describe('能力值與經驗', () => {
  it('公式', () => {
    expect(stat(50, 10, 'hp')).toBe(30);
    expect(stat(50, 10, 'atk')).toBe(15);
    expect(stat(100, 50, 'atk')).toBe(105);
  });
  it('一級沒有經驗，越高級要越多', () => {
    expect(expForLevel(1)).toBe(0);
    for (let l = 2; l <= 50; l++) expect(expForLevel(l)).toBeGreaterThan(expForLevel(l - 1));
  });
  it('建立時體力全滿、招式照等級', () => {
    const m = createMon('wanglai', 9, makeRng(1));
    expect(m.hp).toBe(maxHp(m));
    // 12/06 TM1：旺來仔改攻擊型，拿掉縮成一團
    expect(m.moves.map((x) => x.id)).toEqual(['bump', 'pine_headbutt', 'sour_squirt']);
    expect(movesAtLevel('wanglai', 1).map((x) => x.id)).toEqual(['bump']);
  });
  it('升級會加體力、學新招；招式滿了要玩家決定', () => {
    const m = createMon('wanglai', 4, makeRng(1));
    m.hp -= 3;
    const hpBefore = m.hp, maxBefore = maxHp(m);
    const r = gainExp(m, expForLevel(5) - m.exp);
    expect(r).toHaveLength(1);
    expect(r[0].learned).toEqual(['pine_headbutt']);
    expect(m.hp - hpBefore).toBe(maxHp(m) - maxBefore);
    gainExp(m, expForLevel(14) - m.exp);
    expect(m.level).toBe(14);
    expect(m.moves).toHaveLength(4);
    // 招式已經滿四個 → pending：阿橘 11 級的一陣風（旺來仔 12/06 拿掉縮成一團以後只有四招，學大太陽時還沒滿）
    const m2 = createMon('orange_cat', 10, makeRng(2));
    const r2 = gainExp(m2, expForLevel(11) - m2.exp);
    expect(r2[0].pending).toEqual(['gust']);
  });
  it('一次升好幾級', () => {
    const m = createMon('orange_cat', 2, makeRng(1));
    const r = gainExp(m, expForLevel(9) - m.exp);
    expect(r.map((x) => x.level)).toEqual([3, 4, 5, 6, 7, 8, 9]);
  });
  it('restore 回滿', () => {
    const m = createMon('orange_cat', 5, makeRng(1));
    m.hp = 1; m.status = 'burn'; m.moves[0].pp = 0;
    restore(m);
    expect(m.hp).toBe(maxHp(m));
    expect(m.status).toBeNull();
    expect(m.moves[0].pp).toBe(d.moves.get(m.moves[0].id)!.pp);
  });
});

describe('傷害', () => {
  const cat = createMon('orange_cat', 10, makeRng(1));
  const pine = createMon('wanglai', 10, makeRng(2));
  it('同屬性加成 1.5 倍', () => {
    const headbutt = d.moves.get('pine_headbutt')!;
    const asPlain = { ...headbutt, type: 'plain' };
    const a = calcDamage(pine, flat, cat, flat, headbutt, 1, false).damage;
    const b = calcDamage(pine, flat, cat, flat, asPlain, 1, false).damage;
    expect(a / b).toBeGreaterThan(1.4);
    expect(a / b).toBeLessThan(1.6);
  });
  it('剋制 2 倍、被剋 0.5 倍', () => {
    const splash = d.moves.get('splash')!;
    const strong = calcDamage(cat, flat, pine, flat, splash, 1, false);
    const neutral = calcDamage(cat, flat, cat, flat, splash, 1, false);
    expect(strong.eff).toBe(2);
    expect(neutral.eff).toBe(1);
  });
  it('會心一擊比較痛、亂數係數在 0.85–1', () => {
    const bump = d.moves.get('bump')!;
    const lo = calcDamage(cat, flat, pine, flat, bump, 0.85, false).damage;
    const hi = calcDamage(cat, flat, pine, flat, bump, 1, false).damage;
    const crit = calcDamage(cat, flat, pine, flat, bump, 1, true).damage;
    expect(lo).toBeLessThanOrEqual(hi);
    expect(crit).toBeGreaterThan(hi);
  });
  it('至少 1 點', () => {
    const weak = createMon('orange_cat', 1, makeRng(1));
    const tank = createMon('wanglai', 50, makeRng(1));
    const dmg = calcDamage(weak, flat, tank, { ...flat, def: 6 }, d.moves.get('bump')!, 0.85, false).damage;
    expect(dmg).toBeGreaterThanOrEqual(1);
    expect(dmg).toBeLessThanOrEqual(2);
  });
  it('能力階段倍率', () => {
    expect(stageMul(0)).toBe(1);
    expect(stageMul(1)).toBe(1.5);
    expect(stageMul(-1)).toBeCloseTo(2 / 3);
    expect(stageMul(6)).toBe(4);
    expect(stageMul(-6)).toBe(0.25);
  });
});

function texts(ev: BattleEvent[]) {
  return ev.filter((e) => e.t === 'msg').map((e) => (e as { text: string }).text);
}

describe('回合', () => {
  it('速度快的先出手', () => {
    const fast = createMon('orange_cat', 10, makeRng(1));
    const slow = createMon('wanglai', 10, makeRng(2));
    expect(stats(fast).spd).toBeGreaterThan(stats(slow).spd);
    const st = startBattle([fast], [slow], true);
    const ev = resolveTurn(st, { kind: 'move', index: 0 }, makeRng(5), {});
    const moves = ev.filter((e) => e.t === 'move') as { side: string }[];
    expect(moves[0].side).toBe('player');
  });
  it('打倒野生島獸會拿經驗、戰鬥結束', () => {
    const cat = classicCat(createMon('orange_cat', 20, makeRng(1)));
    const pine = createMon('wanglai', 2, makeRng(2));
    const st = startBattle([cat], [pine], true);
    let ev: BattleEvent[] = [];
    const rng = makeRng(3);
    const punch = cat.moves.findIndex((m) => m.id === 'cat_punch');
    for (let i = 0; i < 10 && !st.result; i++) ev = ev.concat(resolveTurn(st, { kind: 'move', index: punch }, rng, {}));
    expect(st.result).toBe('win');
    const exp = ev.find((e) => e.t === 'exp') as { amount: number };
    expect(exp.amount).toBe(expReward(pine));
    expect(ev[ev.length - 1]).toEqual({ t: 'end', result: 'win' });
  });
  it('我方全倒就輸', () => {
    const cat = createMon('orange_cat', 2, makeRng(1));
    const pine = createMon('wanglai', 30, makeRng(2));
    const st = startBattle([cat], [pine], true);
    const rng = makeRng(4);
    for (let i = 0; i < 20 && !st.result; i++) resolveTurn(st, { kind: 'move', index: 1 }, rng, {});
    expect(st.result).toBe('lose');
  });
  it('倒下後還有別隻就要換人，換完繼續打', () => {
    const a = createMon('orange_cat', 2, makeRng(1));
    const b = createMon('orange_cat', 30, makeRng(9));
    const pine = createMon('wanglai', 25, makeRng(2));
    const st = startBattle([a, b], [pine], true);
    const rng = makeRng(4);
    for (let i = 0; i < 20 && !needSwitch(st) && !st.result; i++) resolveTurn(st, { kind: 'move', index: 1 }, rng, {});
    expect(needSwitch(st)).toBe(true);
    expect(() => resolveTurn(st, { kind: 'move', index: 0 }, rng, {})).toThrow();
    forcedSwitch(st, 1);
    expect(activeMon(st.player)).toBe(b);
    expect(st.participants).toContain(b.uid);
    resolveTurn(st, { kind: 'move', index: 0 }, rng, {});
  });
  it('沒打中', () => {
    const cat = createMon('orange_cat', 10, makeRng(1));
    const pine = createMon('wanglai', 10, makeRng(2));
    const st = startBattle([cat], [pine], true);
    // 第一個亂數給敵方 AI（0.99 → 不亂出，選最好的），玩家命中判定 0.999 → 沒中（貓貓拳 95%）
    cat.moves = [{ id: 'cat_punch', pp: 10 }];
    const ev = resolveTurn(st, { kind: 'move', index: 0 }, scriptedRng([0.99, 0.999, 0.999, 0.5, 0.5, 0.5]), {});
    expect(texts(ev)).toContain('但是沒有打中！');
  });
  it('招式次數會扣、用完不能用', () => {
    const cat = createMon('orange_cat', 10, makeRng(1));
    const pine = createMon('wanglai', 10, makeRng(2));
    const st = startBattle([cat], [pine], true);
    const before = cat.moves[1].pp;
    resolveTurn(st, { kind: 'move', index: 1 }, makeRng(1), {});
    expect(cat.moves[1].pp).toBe(before - 1);
    cat.moves[1].pp = 0;
    expect(() => resolveTurn(st, { kind: 'move', index: 1 }, makeRng(1), {})).toThrow('用完');
  });
  it('瞪你喔會讓對方攻擊下降', () => {
    const cat = classicCat(createMon('orange_cat', 10, makeRng(1)));
    const pine = createMon('wanglai', 10, makeRng(2));
    const st = startBattle([cat], [pine], true);
    const ev = resolveTurn(st, { kind: 'move', index: 1 }, makeRng(7), {});
    expect(cat.moves[1].id).toBe('glare');
    expect(st.enemy.stages.atk).toBe(-1);
    expect(texts(ev)).toContain('旺來仔的攻擊下降了！');
  });
  it('曬傷每回合扣血', () => {
    const cat = createMon('orange_cat', 10, makeRng(1));
    const pine = createMon('wanglai', 10, makeRng(2));
    pine.status = 'burn';
    const st = startBattle([cat], [pine], true);
    cat.moves = [{ id: 'curl', pp: 10 }];
    const ev = resolveTurn(st, { kind: 'move', index: 0 }, makeRng(2), {});
    expect(texts(ev)).toContain('旺來仔曬傷了，好痛！');
  });
  it('濕透速度減半', () => {
    const cat = classicCat(createMon('orange_cat', 10, makeRng(1)));
    const pine = createMon('wanglai', 10, makeRng(2));
    const st = startBattle([cat], [pine], true);
    const before = stats(cat).spd;
    cat.status = 'soaked';
    const ev = resolveTurn(st, { kind: 'move', index: 1 }, makeRng(5), {});
    const first = ev.find((e) => e.t === 'move') as { side: string };
    expect(before).toBeGreaterThan(stats(pine).spd);
    expect(stats(pine).spd).toBeGreaterThan(before / 2);
    expect(first.side).toBe('enemy');
  });
});

describe('收服', () => {
  it('體力越少越好收、好紙傘比較好收', () => {
    const pine = createMon('wanglai', 5, makeRng(2));
    const full = captureChance(pine, 1);
    pine.hp = 1;
    const low = captureChance(pine, 1);
    const better = captureChance(pine, 1.5);
    expect(low).toBeGreaterThan(full);
    expect(better).toBeGreaterThanOrEqual(low);
  });
  it('橘貓收不到（捕獲率 0）', () => {
    const cat = createMon('orange_cat', 5, makeRng(2));
    expect(captureChance(cat, 1.5)).toBe(0);
    expect(captureRoll(cat, 1.5, makeRng(1)).success).toBe(false);
  });
  it('統計上成功率接近公式', () => {
    const pine = createMon('wanglai', 5, makeRng(2));
    const p = captureChance(pine, 1);
    const rng = makeRng(42);
    let ok = 0;
    for (let i = 0; i < 4000; i++) if (captureRoll(pine, 1, rng).success) ok++;
    expect(Math.abs(ok / 4000 - p)).toBeLessThan(0.03);
  });
  it('用紙傘會扣背包、收到就結束', () => {
    const cat = createMon('orange_cat', 5, makeRng(1));
    const pine = createMon('wanglai', 3, makeRng(2));
    pine.hp = 1;
    const st = startBattle([cat], [pine], true);
    const bag = { good_umbrella: 1 };
    const ev = resolveTurn(st, { kind: 'item', itemId: 'good_umbrella' }, scriptedRng([0]), bag);
    expect(bag.good_umbrella).toBe(0);
    expect(st.result).toBe('caught');
    expect(ev.find((e) => e.t === 'throw')).toMatchObject({ shakes: 3, success: true });
  });
  // v1.1.5 盲測 Gemini：第一隻撐了四次傘才收到
  it('第一次收服：傘的效果加倍，旺來仔體力一半時幾乎一定成功', () => {
    let first = 0, normal = 0;
    for (let seed = 0; seed < 400; seed++) {
      for (const fc of [true, false]) {
        const pine = createMon('wanglai', 3, makeRng(2));
        pine.hp = Math.ceil(maxHp(pine) / 2);
        const st = startBattle([createMon('orange_cat', 5, makeRng(1))], [pine], true);
        st.firstCatch = fc;
        resolveTurn(st, { kind: 'item', itemId: 'paper_umbrella' }, makeRng(seed), { paper_umbrella: 1 });
        if (st.result === 'caught') { if (fc) first++; else normal++; }
      }
    }
    expect(first / 400).toBeGreaterThan(0.9);
    expect(normal / 400).toBeLessThan(0.7);
  });
  // 12/05 Codex review：選單寫的機會要跟真的擲骰一樣（原本選單沒乘第一次收服的加倍）
  it('選單上的收服機會：第一次收服也照加倍後的算', () => {
    const pine = createMon('wanglai', 3, makeRng(2));
    const st = startBattle([createMon('orange_cat', 5, makeRng(1))], [pine], true);
    const normal = battleCaptureChance(st, 1);
    st.firstCatch = true;
    expect(battleCaptureChance(st, 1)).toBeCloseTo(Math.min(1, normal * FIRST_CATCH_MUL), 5);
    expect(battleCaptureChance(st, 1)).toBeCloseTo(captureChance(pine, FIRST_CATCH_MUL), 5);
  });
  it('沒有道具不能用', () => {
    const st = startBattle([createMon('orange_cat', 5)], [createMon('wanglai', 3)], true);
    expect(() => resolveTurn(st, { kind: 'item', itemId: 'paper_umbrella' }, makeRng(1), {})).toThrow();
  });
  it('對戰不能收服、不能逃', () => {
    const st = startBattle([createMon('orange_cat', 5)], [createMon('wanglai', 3)], false);
    const ev = resolveTurn(st, { kind: 'item', itemId: 'paper_umbrella' }, makeRng(1), { paper_umbrella: 1 });
    expect(texts(ev)).toContain('別人的島獸不能收服！');
    expect(texts(resolveTurn(st, { kind: 'run' }, makeRng(1), {}))).toContain('這是對戰，不能逃跑！');
  });
});

describe('逃跑與敵方 AI', () => {
  it('比對方快很多一定逃得掉', () => {
    const st = startBattle([createMon('orange_cat', 40)], [createMon('wanglai', 2)], true);
    resolveTurn(st, { kind: 'run' }, makeRng(1), {});
    expect(st.result).toBe('run');
  });
  it('逃不掉時對方會出手', () => {
    const st = startBattle([createMon('orange_cat', 2)], [createMon('wanglai', 40)], true);
    const ev = resolveTurn(st, { kind: 'run' }, scriptedRng([0.99, 0.99, 0.5, 0.5, 0.5]), {});
    expect(texts(ev)).toContain('逃不掉！');
    expect(ev.some((e) => e.t === 'move' && e.side === 'enemy')).toBe(true);
  });
  it('敵方大多選最痛的招', () => {
    const st = startBattle([createMon('orange_cat', 10)], [createMon('wanglai', 10)], true);
    // 0.99 → 不亂出
    const i = chooseEnemyMove(st, scriptedRng([0.99]));
    expect(activeMon(st.enemy).moves[i].id).toBe('pine_headbutt');
  });
  it('敵方招式全部用完就硬拚，自己也受傷', () => {
    const st = startBattle([createMon('orange_cat', 10)], [createMon('wanglai', 10)], true);
    for (const s of activeMon(st.enemy).moves) s.pp = 0;
    expect(chooseEnemyMove(st, makeRng(1))).toBe(-1);
    const hp0 = activeMon(st.enemy).hp;
    const ev = resolveTurn(st, { kind: 'move', index: 2 }, scriptedRng([0.99, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5]), {});
    expect(texts(ev).some((t) => t.includes('使出了硬拚'))).toBe(true);
    expect(texts(ev).some((t) => t.includes('反作用力'))).toBe(true);
    expect(activeMon(st.enemy).hp).toBeLessThan(hp0);
  });
  it('我方招式全部用完：可以硬拚（對戰不能逃也不會卡住）；還有招時不能硬拚', () => {
    const st = startBattle([createMon('orange_cat', 10)], [createMon('wanglai', 10)], false, { name: '阿明' });
    expect(() => resolveTurn(st, { kind: 'move', index: -1 }, makeRng(1), {})).toThrow('還有招式');
    for (const s of activeMon(st.player).moves) s.pp = 0;
    expect(outOfMoves(activeMon(st.player))).toBe(true);
    const ev = resolveTurn(st, { kind: 'move', index: -1 }, makeRng(2), {});
    expect(texts(ev).some((t) => t.includes('使出了硬拚'))).toBe(true);
    expect(activeMon(st.player).moves.every((s) => s.pp === 0)).toBe(true);
  });
});

describe('隨機打很多場也不會壞', () => {
  it('1000 場隨機戰鬥：體力不超過上限也不變負、戰鬥一定會結束', () => {
    const rng = makeRng(2026);
    for (let n = 0; n < 1000; n++) {
      const p = [createMon('orange_cat', rng.int(1, 30), rng), createMon('wanglai', rng.int(1, 30), rng)];
      const e = [createMon('wanglai', rng.int(1, 30), rng)];
      const st = startBattle(p, e, rng.chance(0.7));
      const bag = { paper_umbrella: 3, herb_tea: 3 };
      for (let t = 0; t < 200 && !st.result; t++) {
        if (needSwitch(st)) { forcedSwitch(st, st.player.party.findIndex((m) => m.hp > 0)); continue; }
        const me = activeMon(st.player);
        const usable = me.moves.map((s, i) => ({ s, i })).filter((x) => x.s.pp > 0);
        const r = rng.next();
        const action = r < 0.05 && st.wild ? { kind: 'run' as const }
          : r < 0.1 && bag.paper_umbrella > 0 ? { kind: 'item' as const, itemId: 'paper_umbrella' }
          : usable.length ? { kind: 'move' as const, index: rng.pick(usable).i } : { kind: 'run' as const };
        if (action.kind === 'run' && !st.wild) { for (const s of me.moves) s.pp = 5; continue; }
        resolveTurn(st, action, rng, bag);
        for (const m of [...st.player.party, ...st.enemy.party]) {
          expect(m.hp).toBeGreaterThanOrEqual(0);
          expect(m.hp).toBeLessThanOrEqual(maxHp(m));
        }
      }
      expect(st.result).not.toBeNull();
    }
  });
});

// v0.2：戰鬥改成「安撫」、頭目招式先預告（docs/research/story_research.md 第 4 節）
describe('頭目的蓄力大招', () => {
  const lionFight = (seed: number, catLv = 9, wlLv = 8) => {
    const rng = makeRng(seed);
    const lion = createMon('stone_lion', 9, rng);
    const party = [createMon('orange_cat', catLv, rng), createMon('wanglai', wlLv, rng)];
    return { rng, lion, st: startBattle(party, [lion], false, { name: '石獅仔', guardian: true }) };
  };
  /** 打一場：每回合出傷害最高的招，體力剩三成以下喝青草茶；smart 時看到預告就用「瞪你喔」降石獅仔的攻擊 */
  const play = (seed: number, smart: boolean, catLv: number, wlLv: number) => {
    const { rng, lion, st } = lionFight(seed, catLv, wlLv);
    const bag: Record<string, number> = { herb_tea: 3 };
    let charged = false;
    for (let t = 0; t < 60 && !st.result; t++) {
      const me = activeMon(st.player);
      if (me.hp <= 0) { forcedSwitch(st, st.player.party.findIndex((m) => m.hp > 0)); continue; }
      const glare = me.moves.findIndex((x) => x.id === 'glare' && x.pp > 0);
      let a;
      if (smart && charged && glare >= 0 && st.enemy.stages.atk > -2) a = { kind: 'move' as const, index: glare };
      else if (me.hp < maxHp(me) * 0.3 && bag.herb_tea > 0) a = { kind: 'item' as const, itemId: 'herb_tea' };
      else {
        let best = 0, bs = -1;
        me.moves.forEach((x, i) => {
          const mv = d.moves.get(x.id)!;
          if (x.pp <= 0 || mv.power <= 0) return;
          const sc = calcDamage(me, st.player.stages, lion, st.enemy.stages, mv, 0.92, false).damage * mv.accuracy;
          if (sc > bs) { bs = sc; best = i; }
        });
        a = { kind: 'move' as const, index: best };
      }
      charged = resolveTurn(st, a, rng, bag).some((e) => e.t === 'charge');
    }
    return st.result === 'win';
  };
  const winRate = (smart: boolean, catLv: number, wlLv: number, n = 200) => {
    let w = 0;
    for (let s = 1; s <= n; s++) if (play(s, smart, catLv, wlLv)) w++;
    return w / n;
  };

  it('先預告、下一回合才撞；預告那回合不扣次數；撞完下一回合不會馬上再用', () => {
    const { rng, st } = lionFight(3);
    const seq: string[] = [];
    for (let t = 0; t < 12 && !st.result; t++) {
      const before = activeMon(st.enemy).moves.find((x) => x.id === 'stone_rush')!.pp;
      const ev = resolveTurn(st, { kind: 'move', index: 1 }, rng, {}); // 阿橘用「瞪你喔」，不太傷到石獅仔
      if (activeMon(st.player).hp <= 0) break;
      const charge = ev.find((e) => e.t === 'charge');
      const mv = ev.find((e): e is Extract<BattleEvent, { t: 'move' }> => e.t === 'move' && e.side === 'enemy');
      const after = activeMon(st.enemy).moves.find((x) => x.id === 'stone_rush')!.pp;
      if (charge) {
        expect(after, '預告那回合不扣次數').toBe(before);
        expect(ev.some((e) => e.t === 'msg' && e.text.includes('石球越轉越快'))).toBe(true);
      }
      seq.push(charge ? 'charge' : mv?.moveId ?? '-');
    }
    expect(seq).toContain('charge');
    seq.forEach((x, i) => {
      if (x === 'charge' && i + 1 < seq.length) expect(seq[i + 1], `第 ${i + 2} 回合要撞`).toBe('stone_rush');
      if (x === 'stone_rush' && i + 1 < seq.length) expect(seq[i + 1], '撞完不會馬上再蓄力').not.toBe('charge');
    });
  });

  it('平衡：一般等級（阿橘 9、旺來仔 8）照最簡單的打法也打得贏九成以上', () => {
    expect(winRate(false, 9, 8)).toBeGreaterThanOrEqual(0.9);
  });

  it('預告有用：等級偏低（阿橘 8、旺來仔 7）時，看到預告就降牠攻擊，贏面明顯比不理它高', () => {
    const naive = winRate(false, 8, 7), smart = winRate(true, 8, 7);
    expect(smart - naive).toBeGreaterThanOrEqual(0.1);
  });

  it('頭暈撞到自己會打斷蓄力：下次衝撞前一定再預告一次（12/04 Codex review）', () => {
    let interrupted = 0;
    for (let seed = 1; seed <= 80; seed++) {
      const rng = makeRng(seed);
      const lion = createMon('stone_lion', 9, rng);
      const kite = createMon('kite', 9, rng);
      const st = startBattle([kite], [lion], false, { name: '石獅仔', guardian: true });
      const gust = kite.moves.findIndex((m) => m.id === 'gust');
      expect(gust).toBeGreaterThanOrEqual(0);
      let prev = '';
      for (let t = 0; t < 20 && !st.result; t++) {
        kite.hp = maxHp(kite); // 只看石獅仔怎麼出招，風吹仔不要倒
        const charging = st.enemy.charging !== null;
        const ev = resolveTurn(st, { kind: 'move', index: gust }, rng, {});
        const selfHit = ev.some((e) => e.t === 'msg' && e.text.includes('撞到自己') && e.text.startsWith('石獅仔'));
        if (selfHit && charging) interrupted++;
        const rush = ev.some((e) => e.t === 'move' && e.side === 'enemy' && e.moveId === 'stone_rush');
        if (rush) expect(prev, `種子 ${seed} 第 ${t + 1} 回合：衝撞前一回合要有預告`).toBe('charge');
        prev = ev.some((e) => e.t === 'charge') ? 'charge' : selfHit ? 'self' : 'other';
      }
    }
    expect(interrupted, '有測到「蓄力中撞到自己」的情況').toBeGreaterThan(0);
  });

  it('蓄力大招只給頭目，玩家的島獸學不到', () => {
    const bad = { ...d, species: new Map(d.species) };
    bad.species.set('wanglai', { ...d.species.get('wanglai')!, learnset: [[1, 'stone_rush']] });
    expect(validate(bad).some((e) => e.includes('蓄力大招'))).toBe(true);
  });
});

describe('野生島獸：安撫', () => {
  const wild = (bag: Record<string, number>) => {
    const rng = makeRng(5);
    const st = startBattle([createMon('orange_cat', 8, rng)], [createMon('wanglai', 6, rng)], true);
    // 用威力最小的攻擊招，一下打不倒，才看得到「剩一半」那一刻
    const me = activeMon(st.player);
    const atk = me.moves.map((x, i) => ({ i, p: d.moves.get(x.id)!.power })).filter((x) => x.p > 0).sort((a, b) => a.p - b.p)[0].i;
    const hits: BattleEvent[][] = [];
    for (let t = 0; t < 20 && !st.result; t++) hits.push(resolveTurn(st, { kind: 'move', index: atk }, rng, bag));
    return { st, all: hits.flat() };
  };
  it('體力剩一半以下、背包有傘：提示一次「可以撐傘了」', () => {
    const { all } = wild({ paper_umbrella: 2 });
    expect(all.filter((e) => e.t === 'calm')).toHaveLength(1);
    expect(all.some((e) => e.t === 'msg' && e.text.includes('從「道具」撐傘'))).toBe(true);
  });
  it('沒有傘就不提示', () => {
    const { all } = wild({ herb_tea: 2 });
    expect(all.some((e) => e.t === 'calm')).toBe(false);
  });
  it('打倒野生的島獸是「累了、跑回草叢」，不是「倒下」', () => {
    const { all } = wild({});
    const msgs = all.filter((e): e is Extract<BattleEvent, { t: 'msg' }> => e.t === 'msg').map((e) => e.text);
    expect(msgs.some((m) => m.includes('跑回草叢'))).toBe(true);
    expect(msgs.some((m) => m.includes('倒下'))).toBe(false);
  });
  it('會在野外遇到的島獸都寫了害怕的樣子、家在哪', () => {
    for (const s of d.species.values()) if (s.catchRate > 0) {
      expect(s.scared, s.id).toBeTruthy();
      expect(s.home, s.id).toBeTruthy();
      // 片尾「颱風過後，每一隻都有家可以回」那一行（v1.1.16 後）：抓得到的都要有，石獅仔是故事裡放回石座的
      expect(s.homeAt, s.id).toMatch(/^家在/);
    }
    expect(d.species.get('stone_lion')?.homeAt).toMatch(/^家在/);
  });
});
