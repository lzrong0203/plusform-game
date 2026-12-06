// v1.8 島獸的隨身小物（docs/design/v18_隨身小物.md）：六樣各自的效果、沒帶就沒有、存檔、哪裡拿得到。
import { describe, expect, it } from 'vitest';
import { data } from '../src/core/data';
import { resolveTurn, startBattle, type BattleEvent } from '../src/core/battle';
import { charmHolder, equipCharm, gainCharm, load, newGame, save, SAVE_KEY } from '../src/core/game';
import { charmOf, createMon, maxHp, type Mon } from '../src/core/monster';
import { makeRng, scriptedRng } from '../src/core/rng';
import { check } from '../src/core/script';
import { MAPS } from '../src/core/world';
import type { MapDef } from '../src/core/map';

const d = data();
const village = { id: 'village', spawn: { x: 0, y: 0, facing: 'down' } } as MapDef;
const slots = (ids: string[]) => ids.map((id) => ({ id, pp: d.moves.get(id)!.pp }));
const msgs = (ev: BattleEvent[]) => ev.filter((e) => e.t === 'msg').map((e) => (e as { text: string }).text);
const mon = (sp: string, lv: number, moves: string[], charm?: string): Mon => {
  const m = createMon(sp, lv, makeRng(lv));
  m.moves = slots(moves);
  if (charm) m.charm = charm;
  return m;
};

describe('隨身小物：資料', () => {
  it('六樣小物，每樣都有地方拿（商店或腳本給）', () => {
    expect(d.charms.size).toBe(6);
    const sources = new Set<string>();
    for (const steps of Object.values(d.scripts)) for (const st of steps) {
      if ('shop' in st) st.shop.forEach((id) => sources.add(id));
      if ('give' in st) sources.add(st.give);
    }
    for (const id of d.charms.keys()) expect(sources.has(id), `${id} 沒有地方拿`).toBe(true);
  });

  it('地圖上撿得到的小物：撿拾點的腳本存在、設的旗標就是撿拾點 id（撿完從地上拿走）', () => {
    for (const [mapId, id] of [['bamboo_path', 'charm_sachet'], ['lighthouse', 'lighthouse_gift']]) {
      const pk = MAPS[mapId].pickups!.find((p) => p.id === id)!;
      expect(pk, `${mapId} 的 ${id}`).toBeTruthy();
      const flat = JSON.stringify(Object.entries(d.scripts).filter(([k]) => k.startsWith(pk.script)).map(([, v]) => v));
      expect(flat).toContain(`"flag":"${id}"`);
    }
  });
});

describe('隨身小物：拿到、帶上、存檔', () => {
  it('同一樣只有一個；換給別隻帶，原本那隻就拿下來', () => {
    const g = newGame(village, makeRng(1));
    expect(gainCharm(g, 'amulet')).toBe(true);
    expect(gainCharm(g, 'amulet')).toBe(false);
    expect(g.charms).toEqual(['amulet']);
    const a = g.party[0], b = createMon('wanglai', 5, makeRng(2));
    g.party.push(b);
    equipCharm(g, a, 'amulet');
    expect(charmHolder(g, 'amulet')).toBe(a);
    equipCharm(g, b, 'amulet');
    expect(a.charm).toBeUndefined();
    expect(charmHolder(g, 'amulet')).toBe(b);
    equipCharm(g, b, null);
    expect(charmHolder(g, 'amulet')).toBeUndefined();
    expect(() => equipCharm(g, a, 'chime')).toThrow();
  });

  it('存檔多存手上的小物和誰帶著；舊存檔（沒有 charms）讀進來就是一樣都沒有', () => {
    const store = new Map<string, string>();
    const s = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) } as unknown as Storage;
    const g = newGame(village, makeRng(1));
    gainCharm(g, 'chime'); equipCharm(g, g.party[0], 'chime');
    save(g, s);
    const back = load(s)!;
    expect(back.charms).toEqual(['chime']);
    expect(back.party[0].charm).toBe('chime');
    const old = JSON.parse(store.get(SAVE_KEY)!); delete old.charms; delete old.party[0].charm;
    store.set(SAVE_KEY, JSON.stringify(old));
    expect(load(s)!.charms).toEqual([]);
  });

  it('腳本的條件 charm:xxx 看手上有沒有（船長伯的風鈴買過就不再問）', () => {
    const g = newGame(village, makeRng(1));
    g.flags.lost_float_back = true;
    expect(check('lost_float_back&!charm:chime', g)).toBe(true);
    gainCharm(g, 'chime');
    expect(check('lost_float_back&!charm:chime', g)).toBe(false);
  });
});

describe('隨身小物：戰鬥裡的效果（沒帶就沒有）', () => {
  it('香包：野生的最後一下留 1 點，講出來；訓練師的照樣打倒', () => {
    for (const [charm, wild, alive] of [['sachet', true, true], [undefined, true, false], ['sachet', false, false]] as const) {
      const foe = mon('wanglai', 3, ['curl']);
      foe.hp = 1;
      const st = startBattle([mon('orange_cat', 20, ['bump'], charm)], [foe], wild);
      const ev = resolveTurn(st, { kind: 'move', index: 0 }, scriptedRng([0.5]), {});
      expect(foe.hp > 0, `香包 ${charm ?? '沒帶'}、${wild ? '野生' : '訓練師'}`).toBe(alive);
      if (alive) expect(msgs(ev).some((t) => t.includes('香包'))).toBe(true);
    }
  });

  it('平安符：會倒下的那一下撐住剩 1，每場一次；體力只剩 1 的時候不算', () => {
    const me = mon('wanglai', 5, ['curl'], 'amulet');
    const foe = mon('orange_cat', 30, ['bump']);
    const st = startBattle([me], [foe], true);
    let ev = resolveTurn(st, { kind: 'move', index: 0 }, scriptedRng([0.5]), {});
    expect(me.hp).toBe(1);
    expect(msgs(ev).some((t) => t.includes('平安符亮了一下'))).toBe(true);
    ev = resolveTurn(st, { kind: 'move', index: 0 }, scriptedRng([0.5]), {});
    expect(me.hp).toBe(0);
    // 沒帶：一下就倒
    const me2 = mon('wanglai', 5, ['curl']);
    const st2 = startBattle([me2], [mon('orange_cat', 30, ['bump'])], true);
    resolveTurn(st2, { kind: 'move', index: 0 }, scriptedRng([0.5]), {});
    expect(me2.hp).toBe(0);
  });

  it('保溫壺：體力一半以下時回合結束喝一口回 1/3，每場一次', () => {
    const me = mon('peanut', 12, ['curl'], 'thermos');
    const foe = mon('kite', 12, ['curl']);
    const st = startBattle([me], [foe], true);
    const mx = maxHp(me);
    me.hp = Math.floor(mx / 2) - 1;
    const before = me.hp;
    let ev = resolveTurn(st, { kind: 'move', index: 0 }, scriptedRng([0.5]), {});
    expect(me.hp).toBe(Math.min(mx, before + Math.ceil(mx / 3)));
    expect(msgs(ev).some((t) => t.includes('保溫壺'))).toBe(true);
    me.hp = 3;
    ev = resolveTurn(st, { kind: 'move', index: 0 }, scriptedRng([0.5]), {});
    expect(me.hp).toBe(3);
    // 一半以上不喝
    const me2 = mon('peanut', 12, ['curl'], 'thermos');
    const st2 = startBattle([me2], [mon('kite', 12, ['curl'])], true);
    me2.hp = Math.ceil(maxHp(me2) * 0.6);
    const h2 = me2.hp;
    resolveTurn(st2, { kind: 'move', index: 0 }, scriptedRng([0.5]), {});
    expect(me2.hp).toBe(h2);
  });

  it('大聲公：不攻擊的能力招效果兩倍、講「大幅」；沒帶就一格', () => {
    for (const [charm, want] of [['megaphone', -2], [undefined, -1]] as const) {
      const st = startBattle([mon('orange_cat', 10, ['glare'], charm)], [mon('peanut', 10, ['curl'])], true);
      const ev = resolveTurn(st, { kind: 'move', index: 0 }, scriptedRng([0.5]), {});
      expect(st.enemy.stages.atk).toBe(want);
      if (charm) expect(msgs(ev).some((t) => t.includes('大幅下降'))).toBe(true);
    }
  });

  it('風鈴：第一回合一定先出手，第二回合照速度', () => {
    // 土豆仔比風吹仔慢：帶風鈴第一回合先動
    const slow = mon('peanut', 10, ['bump'], 'chime');
    const fast = mon('kite', 10, ['bump']);
    const st = startBattle([slow], [fast], true);
    const first = (ev: BattleEvent[]) => (ev.find((e) => e.t === 'move') as { side: string } | undefined)?.side;
    let ev = resolveTurn(st, { kind: 'move', index: 0 }, scriptedRng([0.5]), {});
    expect(first(ev)).toBe('player');
    expect(msgs(ev).some((t) => t.includes('風鈴'))).toBe(true);
    ev = resolveTurn(st, { kind: 'move', index: 0 }, scriptedRng([0.5]), {});
    expect(first(ev)).toBe('enemy');
    // 沒帶：第一回合就是對方先
    const st2 = startBattle([mon('peanut', 10, ['bump'])], [mon('kite', 10, ['bump'])], true);
    expect(first(resolveTurn(st2, { kind: 'move', index: 0 }, scriptedRng([0.5]), {}))).toBe('enemy');
  });

  it('蚊香：帶在第一隻身上才算', () => {
    const g = newGame(village, makeRng(1));
    gainCharm(g, 'coil');
    expect(charmOf(g.party[0])).toBeNull();
    equipCharm(g, g.party[0], 'coil');
    expect(charmOf(g.party[0])).toBe('coil');
  });
});
