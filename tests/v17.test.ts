// v1.7（12/06）Steve：「隊伍可以換嗎？不然收滿就不能收新人了？」「招數是可以更多，且可以換。可以先讓橘貓更多特點，例如貓貓拳是有不同動畫」
import { describe, expect, it } from 'vitest';
import { data, validate } from '../src/core/data';
import { activeMon, resolveTurn, startBattle, type BattleEvent } from '../src/core/battle';
import { MAX_PARTY, STAYS_IN_PARTY, addCaught, newGame, sendToStorage, swapWithStorage, takeFromStorage } from '../src/core/game';
import { createMon, gainExp, expForLevel, learnedMoves, swapMove } from '../src/core/monster';
import { makeRng, scriptedRng } from '../src/core/rng';
import type { MapDef } from '../src/core/map';

const d = data();
const texts = (ev: BattleEvent[]) => ev.filter((e) => e.t === 'msg').map((e) => (e as { text: string }).text);
const village = { id: 'village', spawn: { x: 0, y: 0, facing: 'down' } } as MapDef;

describe('阿橘的招式', () => {
  it('資料檢查過得了；阿橘九招，貓才會的五招每一招都有自己的動畫', () => {
    expect(validate(d)).toEqual([]);
    const cat = d.species.get('orange_cat')!;
    expect(cat.learnset.length).toBe(9);
    for (const id of ['cat_punch', 'pounce', 'stretch', 'belly_up', 'zoomies']) expect(d.moves.get(id)?.anim, id).toBeTruthy();
    // 新招只有阿橘會（是牠的特色）
    for (const s of d.species.values()) if (s.id !== 'orange_cat') for (const [, id] of s.learnset) expect(['pounce', 'stretch', 'belly_up', 'zoomies']).not.toContain(id);
  });

  it('貓貓拳左右連打：每一下各扣一次血，最後說打了幾下', () => {
    const cat = createMon('orange_cat', 10, makeRng(1));
    cat.moves = [{ id: 'cat_punch', pp: 25 }];
    const foe = createMon('wanglai', 10, makeRng(2));
    const st = startBattle([cat], [foe], true);
    // 0.99：連打取最多（3 下）、敵方不亂出；0.5：打中、不會心
    const ev = resolveTurn(st, { kind: 'move', index: 0 }, scriptedRng([0.5]), {});
    const hits = ev.filter((e) => e.t === 'hit' && e.side === 'player');
    const dmg = ev.filter((e) => e.t === 'damage' && e.side === 'enemy');
    expect(hits.length).toBe(3);
    expect(dmg.length).toBe(3);
    expect(hits.map((e) => (e as { index: number }).index)).toEqual([0, 1, 2]);
    expect(texts(ev)).toContain('打了 3 下！');
    // 沒打中就一下都沒有
    const miss = resolveTurn(st, { kind: 'move', index: 0 }, scriptedRng([0.99, 0.999]), {});
    if (miss.some((e) => e.t === 'miss' && e.side === 'player')) expect(miss.filter((e) => e.t === 'hit' && e.side === 'player').length).toBe(0);
  });

  it('連打打到對方倒下就停，不會多打', () => {
    const cat = createMon('orange_cat', 30, makeRng(1));
    cat.moves = [{ id: 'cat_punch', pp: 25 }];
    const foe = createMon('wanglai', 2, makeRng(2));
    const st = startBattle([cat], [foe], true);
    const ev = resolveTurn(st, { kind: 'move', index: 0 }, scriptedRng([0.5]), {});
    expect(ev.filter((e) => e.t === 'damage' && e.side === 'enemy').length).toBe(1);
    expect(texts(ev)).toContain('打了 1 下！');
  });

  it('貓貓拳平均跟原本一招 50 差不多（不會一改動畫就變超強）', () => {
    const cat = createMon('orange_cat', 12, makeRng(1));
    const foe = createMon('wanglai', 12, makeRng(2));
    const punch = d.moves.get('cat_punch')!;
    const old = { ...punch, power: 50, hits: undefined };
    let a = 0, b = 0;
    for (let s = 1; s <= 300; s++) {
      for (const [mv, add] of [[punch, (n: number) => (a += n)], [old, (n: number) => (b += n)]] as const) {
        const c = structuredClone(cat), f = structuredClone(foe);
        c.moves = [{ id: 'cat_punch', pp: 25 }];
        const st = startBattle([c], [f], true);
        const dd = { ...d, moves: new Map(d.moves).set('cat_punch', mv) };
        const before = f.hp;
        resolveTurn(st, { kind: 'move', index: 0 }, makeRng(s), {}, dd);
        add(before - activeMon(st.enemy).hp);
      }
    }
    expect(a / b).toBeGreaterThan(0.9);
    expect(a / b).toBeLessThan(1.25);
  });

  it('撲過去比速度快的對手先出', () => {
    const first = (index: number) => {
      const cat = createMon('orange_cat', 10, makeRng(1));
      cat.moves = [{ id: 'pounce', pp: 20 }, { id: 'bump', pp: 35 }];
      const foe = createMon('wanglai', 30, makeRng(2)); // 等級高很多，比較快
      const st = startBattle([cat], [foe], true);
      return (resolveTurn(st, { kind: 'move', index }, makeRng(3), {}).find((e) => e.t === 'move') as { side: string }).side;
    };
    expect(first(1)).toBe('enemy');
    expect(first(0)).toBe('player');
  });

  // 12/06 系統設計準則 BT3：伸懶腰、翻肚撒嬌改成大幅（±2），一回合換兩倍，短的戰鬥也來得及回本（tests/bt3_status.test.ts）
  it('伸懶腰攻擊大幅上升、翻肚撒嬌讓對方防禦大幅下降、半夜暴衝衝完速度下降', () => {
    for (const [id, side, stat, delta] of [['stretch', 'player', 'atk', 2], ['belly_up', 'enemy', 'def', -2], ['zoomies', 'player', 'spd', -1]] as const) {
      const cat = createMon('orange_cat', 16, makeRng(1));
      cat.moves = [{ id, pp: 10 }];
      const st = startBattle([cat], [createMon('wanglai', 16, makeRng(2))], true);
      resolveTurn(st, { kind: 'move', index: 0 }, scriptedRng([0.5]), {});
      expect(st[side].stages[stat], id).toBe(delta);
    }
  });
});

describe('換招', () => {
  it('學過的招都記得：等級到了的全部，加上身上帶的', () => {
    const cat = createMon('orange_cat', 12, makeRng(1));
    expect(learnedMoves(cat)).toEqual(['bump', 'glare', 'cat_punch', 'pounce', 'groom', 'stretch', 'gust', 'belly_up']);
    expect(cat.moves.length).toBe(4);
  });
  it('換成學過但沒帶的招，次數是滿的；沒學過、已經帶著的不行', () => {
    const cat = createMon('orange_cat', 12, makeRng(1));
    const slot = cat.moves.findIndex((m) => m.id === 'stretch');
    expect(swapMove(cat, slot, 'cat_punch')).toBe(true);
    expect(cat.moves[slot]).toEqual({ id: 'cat_punch', pp: d.moves.get('cat_punch')!.pp });
    expect(swapMove(cat, 0, 'zoomies')).toBe(false); // 16 級才學
    expect(swapMove(cat, 0, 'cat_punch')).toBe(false); // 已經帶著
    expect(swapMove(cat, 9, 'bump')).toBe(false);
  });
  it('升級時沒學（招式滿了選不學）的招，之後還是換得回來', () => {
    const cat = createMon('orange_cat', 7, makeRng(1));
    expect(cat.moves.map((m) => m.id)).toEqual(['bump', 'glare', 'cat_punch', 'pounce']);
    const r = gainExp(cat, expForLevel(8) - cat.exp);
    expect(r[0].pending).toEqual(['groom']);
    expect(learnedMoves(cat)).toContain('groom');
    expect(swapMove(cat, 0, 'groom')).toBe(true);
  });
});

describe('島獸之家', () => {
  const full = () => {
    const g = newGame(village, makeRng(1));
    for (const s of ['wanglai', 'kite', 'tung']) addCaught(g, createMon(s, 5, makeRng(2)));
    expect(g.party.length).toBe(MAX_PARTY);
    return g;
  };
  it('隊伍滿了收服的去島獸之家；隊伍裡的可以跟牠交換', () => {
    const g = full();
    const tea = createMon('tea_bud', 5, makeRng(3));
    expect(addCaught(g, tea)).toBe('storage');
    expect(swapWithStorage(g, 2, 0)).toBe(true);
    expect(g.party[2]).toBe(tea);
    expect(g.storage.map((m) => m.species)).toEqual(['kite']);
  });
  it('阿橘是家裡的貓，不送去島獸之家', () => {
    const g = full();
    addCaught(g, createMon('tea_bud', 5, makeRng(3)));
    const i = g.party.findIndex((m) => m.species === STAYS_IN_PARTY);
    expect(swapWithStorage(g, i, 0)).toBe(false);
    expect(sendToStorage(g, i)).toBe(false);
  });
  it('送去、帶回來：隊伍最多四隻、最少一隻', () => {
    const g = full();
    expect(takeFromStorage(g, 0)).toBe(false); // 島獸之家是空的
    expect(sendToStorage(g, 1)).toBe(true);
    expect(g.party.length).toBe(3);
    addCaught(g, createMon('tea_bud', 5, makeRng(3))); // 隊伍有空位：直接進隊伍
    expect(g.party.length).toBe(4);
    expect(takeFromStorage(g, 0)).toBe(false); // 隊伍滿了
    const solo = newGame(village, makeRng(1));
    expect(sendToStorage(solo, 0)).toBe(false);
  });
});
