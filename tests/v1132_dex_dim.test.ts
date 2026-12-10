// v1.1.32：照 v1.1.29、v1.1.30 兩輪盲測「先不改」挑的三件事
import { describe, expect, it } from 'vitest';
import { collection, goal, regionDex } from '../src/core/goal';
import { newGame } from '../src/core/game';
import { makeRng } from '../src/core/rng';
import { MAPS, START_MAP } from '../src/core/world';
import trainers from '../src/data/trainers.json';

describe('選單「島獸」：各地方收服了幾種（片尾後「島獸 3/11」像漏了結局；Gemini 想要各地區進度）', () => {
  const fresh = () => newGame(MAPS[START_MAP], makeRng(5));

  it('劇情還沒走到的地方不列：第一天只有村子和竹林小路，第二天多山上，第四張作業以後多漁港', () => {
    const g = fresh();
    expect(regionDex(g).map((r) => r.map)).toEqual(['village_road', 'bamboo_path']);
    g.flags.day2 = true;
    expect(regionDex(g).map((r) => r.map)).toEqual(['village_road', 'bamboo_path', 'mountain_tea']);
    g.flags.page4 = true;
    expect(regionDex(g).map((r) => r.map)).toEqual(['village_road', 'bamboo_path', 'mountain_tea', 'sea_harbor']);
  });

  it('收服、看過、沒遇過分開；同一種在表上出現兩次只算一次', () => {
    const g = fresh();
    g.flags.day2 = true;
    g.caught.push('kite'); g.seen.push('kite', 'tung');
    const m = regionDex(g).find((r) => r.map === 'mountain_tea')!;
    expect(m.species.map((s) => s.id)).toEqual(['kite', 'wax_apple', 'peanut', 'tea_bud', 'tung', 'persimmon', 'wanglai']);
    expect(m.species.find((s) => s.id === 'kite')!.state).toBe('caught');
    expect(m.species.find((s) => s.id === 'tung')!.state).toBe('seen');
    expect(m.species.find((s) => s.id === 'persimmon')!.state).toBe('unseen');
  });

  it('還沒遇過的寫在哪種草叢；要等山泉的茶米仔算「還沒出來」，山泉流出來以後才算進草叢', () => {
    const g = fresh();
    g.flags.day2 = true;
    let m = regionDex(g).find((r) => r.map === 'mountain_tea')!;
    expect(m.later).toBe(1);
    expect(m.where).toEqual(['高草叢', '油桐樹下的草叢', '曬柿場邊的草叢']);
    g.flags.spring_on = true;
    m = regionDex(g).find((r) => r.map === 'mountain_tea')!;
    expect(m.later).toBe(0);
    // 只剩柿餅仔、旺來仔沒遇過：只寫曬柿場邊
    g.seen.push('kite', 'wax_apple', 'peanut', 'tea_bud', 'tung');
    m = regionDex(g).find((r) => r.map === 'mountain_tea')!;
    expect(m.where).toEqual(['曬柿場邊的草叢']);
  });

  it('各地方的島獸合起來就是總數（扣掉一開始就有的阿橘）', () => {
    const g = fresh();
    g.flags.day2 = true; g.flags.page4 = true;
    const all = new Set(regionDex(g).flatMap((r) => r.species.map((s) => s.id)));
    expect(all.size + 1).toBe(collection(g).total);
  });

  it('片尾後的「接下來」講明故事完了，指到選單的「島獸」', () => {
    const g = fresh();
    for (const k of ['introSeen', 'day2', 'page4', 'calm_fengtai', 'finished']) g.flags[k] = true;
    const s = goal(g, 'village_road')!;
    expect(s).toContain('故事到這裡');
    expect(s).toContain('「島獸」');
  });
});

describe('暗的地方進戰鬥不要突然全白（v1.1.29 Gemini UX9）', () => {
  it('燈塔裡標成暗的，其他有戰鬥的地圖不是', () => {
    expect(MAPS.lighthouse.dim).toBe(true);
    for (const id of ['village_road', 'bamboo_path', 'mountain_tea', 'sea_harbor', 'temple_square']) expect(MAPS[id].dim, id).toBeFalsy();
  });
});

describe('阿明爸爸跑船：第一次比試就先埋一句（Codex 兩輪 D12）', () => {
  it('第一場開打前講到爸爸在船上，山頂再講一年回來沒幾次', () => {
    const ming = trainers.trainers.find((t) => t.id === 'ming')!;
    expect(ming.intro.join('')).toContain('我爸在船上');
  });
});
