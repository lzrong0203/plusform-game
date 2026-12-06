// 每版必查 3（系統設計準則 BT3）：不攻擊的招有舞台。
// 每招不攻擊的招 × 會的島獸 × 四場設計過的戰鬥（阿明、石獅仔、阿明第二場、風颱仔），「該用的時候用」vs「一直打」各 N 場。
// 標準（專案門檻）：每招至少一場裡勝率高 5 個百分點、或少 0.5 回合、或剩下的體力多 10%。
import { describe, expect, it } from 'vitest';
import { data, type MoveDef } from '../src/core/data';
import { activeMon, avgHits, calcDamage, forcedSwitch, freshStages, resolveTurn, startBattle, type Action, type BattleState } from '../src/core/battle';
import { createMon, maxHp, trainerMon, type Mon } from '../src/core/monster';
import { makeRng } from '../src/core/rng';
import { MAPS } from '../src/core/world';

const d = data();
const N = 200;
/** 打到這場時自然練到的等級（balance_v05、v10 用的） */
const BATTLES: [string, number][] = [['ming', 8], ['lion', 11], ['ming2', 14], ['fengtai', 16]];
/** 舞台在收服會飄走的油桐仔（上面那條測），不在設計過的戰鬥 */
const DRIFT_STAGE = new Set(['tangle']);

const catchable = (() => {
  const s = new Set<string>(['orange_cat']);
  for (const m of Object.values(MAPS)) for (const e of m.encounters?.table ?? []) s.add(e.monster);
  return [...s];
})();

/** 這隻在這個等級帶的招：學得到的攻擊招挑最痛的三招，加上要測的那招 */
function loadout(m: Mon, x: string) {
  const ref = createMon('peanut', m.level, makeRng(9));
  const dmg = (mv: MoveDef) => calcDamage(m, freshStages(), ref, freshStages(), mv, 0.925, false, d).damage * avgHits(mv) * mv.accuracy;
  const attacks = [...new Set(d.species.get(m.species)!.learnset.filter(([lv]) => lv <= m.level).map(([, id]) => id))]
    .map((id) => d.moves.get(id)!).filter((mv) => mv.power > 0).sort((a, b) => dmg(b) - dmg(a)).slice(0, 3);
  m.moves = [...attacks.map((mv) => mv.id), x].map((id) => ({ id, pp: d.moves.get(id)!.pp }));
}

/** 「該用的時候用」：能力招對現在這隻還沒用過就用；回血體力四成以下用；慢慢回復沒在回就用；擋浪在對方蓄力時用 */
function wantStatus(st: BattleState, mv: MoveDef): boolean {
  const me = activeMon(st.player), e = mv.effect!;
  switch (e.kind) {
    case 'stat': return (e.target === 'self' ? st.player.stages : st.enemy.stages)[e.stat] === 0;
    case 'heal': return me.hp < maxHp(me, d) * 0.4;
    case 'regen': return !st.player.regen && me.hp < maxHp(me, d) * 0.9;
    case 'protect': return st.enemy.charging !== null && !st.player.protectStreak;
    default: return false;
  }
}

function fight(seed: number, sp: string, lv: number, trainer: string, x: string, useX: boolean) {
  const rng = makeRng(seed);
  const t = d.trainers.get(trainer)!;
  const me = createMon(sp, lv, rng);
  loadout(me, x);
  const st = startBattle([me], t.party.map((p) => trainerMon(p, rng)), false, { name: t.name, guardian: !!t.guardian });
  const xi = me.moves.findIndex((s) => s.id === x), xm = d.moves.get(x)!;
  let turns = 0;
  while (!st.result && turns < 60) {
    if (activeMon(st.player).hp <= 0) { forcedSwitch(st, st.player.party.findIndex((m) => m.hp > 0)); continue; }
    const h = st.habit;
    let a: Action;
    if (h?.calm) a = { kind: 'umbrella' };
    else if (h?.gustNext && !h.guard) a = { kind: 'umbrella' };
    else if (useX && me.moves[xi].pp > 0 && wantStatus(st, xm)) a = { kind: 'move', index: xi };
    else {
      let best = 0, bs = -1;
      const foe = activeMon(st.enemy);
      me.moves.forEach((s, i) => {
        const mv = d.moves.get(s.id)!;
        if (s.pp <= 0 || mv.power <= 0) return;
        const sc = calcDamage(me, st.player.stages, foe, st.enemy.stages, mv, 0.925, false, d).damage * avgHits(mv) * mv.accuracy;
        if (sc > bs) { bs = sc; best = i; }
      });
      a = { kind: 'move', index: best };
    }
    resolveTurn(st, a, rng, {});
    turns++;
  }
  return { win: st.result === 'win', turns, hp: st.result === 'win' ? me.hp / maxHp(me, d) : 0 };
}

function stats(sp: string, lv: number, trainer: string, x: string, useX: boolean) {
  let w = 0, t = 0, hp = 0;
  for (let s = 1; s <= N; s++) { const r = fight(s, sp, lv, trainer, x, useX); w += +r.win; t += r.turns; hp += r.hp; }
  return { rate: w / N, turns: t / N, hp: hp / N };
}

/** 收服會飄走的油桐仔（山上高草叢 11–13 級）：體力一半以上先打（會打倒就不打），一半以下撐紙傘；useX：只剩 1 回合就飄走時用那招（快來不及了才想到） */
function catchDrift(seed: number, sp: string, lv: number, x: string, useX: boolean) {
  const rng = makeRng(seed);
  const me = createMon(sp, lv, rng);
  loadout(me, x);
  const foe = createMon('tung', 12, rng);
  const st = startBattle([me], [foe], true);
  const bag: Record<string, number> = { paper_umbrella: 20 };
  const xi = me.moves.findIndex((s) => s.id === x);
  for (let turn = 0; !st.result && turn < 30; turn++) {
    if (me.hp <= 0) break;
    let a: Action;
    if (useX && st.habit?.turnsLeft === 1 && !st.habit.tangled) a = { kind: 'move', index: xi };
    else if (foe.hp * 2 > maxHp(foe, d)) {
      let best = -1, bs = -1;
      me.moves.forEach((s, i) => {
        const mv = d.moves.get(s.id)!;
        if (s.pp <= 0 || mv.power <= 0) return;
        const dm = calcDamage(me, st.player.stages, foe, st.enemy.stages, mv, 1, false, d).damage * (mv.hits ? mv.hits[1] : 1);
        if (dm >= foe.hp) return; // 會打倒就不打
        const sc = dm * mv.accuracy;
        if (sc > bs) { bs = sc; best = i; }
      });
      a = best >= 0 ? { kind: 'move', index: best } : { kind: 'item', itemId: 'paper_umbrella' };
    } else a = { kind: 'item', itemId: 'paper_umbrella' };
    resolveTurn(st, a, rng, bag);
  }
  return st.result === 'caught';
}

describe('每版必查 3（BT3）：不攻擊的招有舞台', () => {
  it('纏線：收服會飄走的油桐仔，快飄走時纏住，收到的機率高 5 個百分點以上', () => {
    for (const sp of ['kite']) { // 12/06 TM1：纏線只留給風吹仔（油桐仔改成攻擊型）
      let a = 0, b = 0;
      // 14 級：山上自然練到的等級（阿明第二場的平衡測試也是 14）。11 級打 12 級的油桐仔本來就勉強，多拖回合只會更容易被打倒
      for (let s = 1; s <= N; s++) { a += +catchDrift(s, sp, 14, 'tangle', false); b += +catchDrift(s, sp, 14, 'tangle', true); }
      console.log(`纏線 ${sp} Lv14 收服油桐仔：${(a / N).toFixed(2)} → ${(b / N).toFixed(2)}`);
      expect(b / N - a / N, sp).toBeGreaterThanOrEqual(0.05);
    }
  });

  it('每招不攻擊的招，至少一場設計過的戰鬥裡用了有差（勝率 +5 點、少 0.5 回合或剩的體力多 10%）', () => {
    const xs = new Map<string, string[]>();
    for (const sp of catchable) for (const [, id] of d.species.get(sp)!.learnset) {
      const mv = d.moves.get(id)!;
      if (mv.power === 0 && mv.effect) xs.set(id, [...new Set([...(xs.get(id) ?? []), sp])]);
    }
    const rows: string[] = [], bad: string[] = [];
    for (const [x, sps] of xs) {
      let bestNote = '', ok = false;
      for (const sp of sps) for (const [tr, lv0] of BATTLES) {
        const learnAt = Math.min(...d.species.get(sp)!.learnset.filter(([, id]) => id === x).map(([lv]) => lv));
        if (learnAt > lv0 + 1) continue; // 那時還學不到
        const lv = Math.max(lv0, learnAt);
        const a = stats(sp, lv, tr, x, false), b = stats(sp, lv, tr, x, true);
        const dr = b.rate - a.rate, dt = a.turns - b.turns, dh = b.hp - a.hp;
        const good = dr >= 0.05 || (dt >= 0.5 && dr >= 0) || (dh >= 0.1 && dr >= 0);
        const note = `${sp} Lv${lv} 打 ${tr}：勝率 ${a.rate.toFixed(2)}→${b.rate.toFixed(2)}、回合 ${a.turns.toFixed(1)}→${b.turns.toFixed(1)}、剩體力 ${a.hp.toFixed(2)}→${b.hp.toFixed(2)}`;
        rows.push(`${good ? '✓' : '　'} ${d.moves.get(x)!.name}（${x}）${note}`);
        if (good) ok = true; else bestNote ||= note;
      }
      if (!ok && !DRIFT_STAGE.has(x)) bad.push(`${d.moves.get(x)!.name}（${x}）`);
    }
    console.log(rows.join('\n'));
    expect(bad).toEqual([]);
  });
});
