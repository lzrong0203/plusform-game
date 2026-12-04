// 地圖上幫忙（v0.5，docs/design/v05_設計.md 第 4 節）：障礙擋路、清掉就不擋；有收服的島獸比較快，沒有也有就地的辦法。
import { describe, expect, it } from 'vitest';
import { data, validate, type GameData } from '../src/core/data';
import { actionVerb, encounterTable, obstacleAt, step, validateMap, type MapDef } from '../src/core/map';
import { check, runScript, type ScriptHost } from '../src/core/script';
import { newGame } from '../src/core/game';
import { createMon } from '../src/core/monster';
import { setsFlag } from '../src/core/world';

const tiny: MapDef = {
  id: 'tiny', name: '測試', width: 5, height: 3, tileSize: 48,
  legend: { '.': { name: '路', walk: true }, ',': { name: '草叢', walk: true, encounter: true } },
  rows: ['.....', '.....', ',,,,,'],
  spawn: { x: 0, y: 1, facing: 'right' },
  encounters: { rate: 0.1, table: [{ monster: 'peanut', minLevel: 3, maxLevel: 3, weight: 1 }, { monster: 'tea_bud', minLevel: 10, maxLevel: 10, weight: 1, flag: 'spring_on' }] },
  obstacles: [{ kind: 'rockfall', flag: 'rocks_gone', tiles: [[2, 0], [2, 1]], script: 'rocks', verb: '看坍方' }],
  art: { map: 'map_village', battlebg: 'battlebg_field' },
};

describe('擋路的東西', () => {
  it('還沒清掉就擋路，A 鍵旁寫要做什麼；清掉以後可以走過去', () => {
    const flags: Record<string, boolean> = {};
    const blocked = (x: number, y: number) => !!obstacleAt(tiny, flags, x, y);
    expect(step(tiny, 1, 1, 'right', blocked).moved).toBe(false);
    expect(actionVerb(tiny, undefined, false, 2, 1, flags)).toBe('看坍方');
    flags.rocks_gone = true;
    expect(step(tiny, 1, 1, 'right', blocked).moved).toBe(true);
    expect(actionVerb(tiny, undefined, false, 2, 1, flags)).toBeNull();
  });
  it('地圖檢查抓得到種類寫錯、格子在地圖外', () => {
    const bad = { ...tiny, obstacles: [{ kind: 'lava' as never, flag: 'x', tiles: [[9, 9]] as [number, number][], script: 'rocks', verb: '看' }] };
    expect(validateMap(bad).join()).toMatch(/種類不存在.*在地圖外/);
  });
});

describe('有旗標才遇得到', () => {
  it('山泉流出來以前遇不到茶米仔', () => {
    expect(encounterTable(tiny, {}).map((e) => e.monster)).toEqual(['peanut']);
    expect(encounterTable(tiny, { spring_on: true }).map((e) => e.monster)).toEqual(['peanut', 'tea_bud']);
  });
});

describe('腳本的條件', () => {
  it('has:島獸 看隊伍和島獸之家；| 是其中一個成立就好', () => {
    const g = newGame(tiny);
    expect(check('has:peanut', g)).toBe(false);
    g.storage.push(createMon('peanut', 5));
    expect(check('has:peanut', g)).toBe(true);
    expect(check('borrowed|has:kite', g)).toBe(false);
    g.flags.borrowed = true;
    expect(check('borrowed|has:kite', g)).toBe(true);
  });

  const d: GameData = {
    ...data(),
    scripts: {
      rocks: [{ if: 'has:peanut|borrowed_peanut', then: 'rocks_peanut', else: 'rocks_alone' }],
      rocks_peanut: [{ say: ['土豆仔鑽進去了！'] }, { help: 'rockfall', by: 'peanut' }, { flag: 'rocks_gone' }],
      rocks_alone: [{ say: ['石頭太重了，推不動。'] }],
      broken: [{ say: ['……'] }],
    },
  };
  const host = (g = newGame(tiny)) => {
    const said: string[] = [];
    const helped: string[] = [];
    const h: ScriptHost = {
      game: g,
      say: async (l) => { said.push(...l); },
      shop: async () => {}, battle: () => {}, ending: async () => {},
      help: async (k, by) => { helped.push(`${k}:${by}`); },
    };
    return { h, said, helped };
  };

  it('有土豆仔：演動畫、設旗標；沒有：只講話，不設', async () => {
    const a = host();
    await runScript('rocks', a.h, d);
    expect(a.said).toEqual(['石頭太重了，推不動。']);
    expect(a.h.game.flags.rocks_gone).toBeUndefined();
    a.h.game.party.push(createMon('peanut', 5));
    await runScript('rocks', a.h, d);
    expect(a.helped).toEqual(['rockfall:peanut']);
    expect(a.h.game.flags.rocks_gone).toBe(true);
  });

  it('資料檢查：腳本要設得到旗標；幫忙的種類、島獸要存在', () => {
    expect(setsFlag(d, 'rocks', 'rocks_gone')).toBe(true);
    expect(setsFlag(d, 'broken', 'rocks_gone')).toBe(false);
    const bad: GameData = { ...d, scripts: { x: [{ help: 'lava' as never, by: 'nobody' }, { if: 'has:nobody', then: 'x' }] } };
    expect(validate(bad).join()).toMatch(/幫忙種類不存在.*幫忙的島獸不存在.*條件問的島獸不存在/);
  });
});
