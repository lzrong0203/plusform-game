import { describe, expect, it } from 'vitest';
import { goal, toReturn } from '../src/core/goal';
import { newGame } from '../src/core/game';
import { makeRng } from '../src/core/rng';
import { MAPS, START_MAP } from '../src/core/world';

// 選單的「接下來」（v1.1）：一路照劇情的順序設旗標，每一段都有一句話、劇情自己會走的時候不寫
describe('選單的「接下來」', () => {
  const g = newGame(MAPS[START_MAP], makeRng(1));
  const at = (map: string) => goal(g, map);
  const set = (...f: string[]) => { for (const k of f) g.flags[k] = true; };

  it('照劇情一段一段換', () => {
    expect(at('village_road')).toBeNull(); // 開場還沒跑完
    set('introSeen'); expect(at('village_road')).toContain('左邊');
    set('page1'); expect(at('village_road')).toContain('竹林小路');
    set('beat_ming'); expect(at('bamboo_path')).toContain('作業');
    set('page2'); expect(at('bamboo_path')).toContain('廟埕');
    set('beat_lion', 'page3'); expect(at('temple_square')).toBeNull(); // 天黑、吃粥是自己走的
    set('day2'); expect(at('village_road')).toContain('上山');
    expect(at('mountain_tea')).toContain('坍方');
    set('rockfall_cleared'); expect(at('mountain_tea')).toContain('泉眼');
    set('spring_on'); expect(at('mountain_tea')).toContain('山頂');
    set('page4'); expect(at('village_road')).toContain('漁港');
    expect(at('sea_harbor')).toContain('竹竿');
    set('poles_up'); expect(at('sea_harbor')).toContain('燈塔');
    expect(at('lighthouse')).toContain('頂樓');
    set('calm_fengtai'); expect(at('lighthouse')).toBeNull(); // 送它回去、颱風夜、隔天早上
    set('finished'); expect(at('village_road')).toContain('逛逛');
  });

  it('撿到還沒還的東西列出來，還了就拿掉', () => {
    const h = newGame(MAPS[START_MAP], makeRng(2));
    expect(toReturn(h)).toBeNull();
    h.flags.lost_hat = true; h.flags.lost_float = true;
    expect(toReturn(h)).toBe('要還的東西：斗笠（阿伯）、浮球（船長伯）');
    h.flags.lost_hat_back = true;
    expect(toReturn(h)).toBe('要還的東西：浮球（船長伯）');
  });

  it('每一句都短到放得進選單左邊（手機上兩行內）', () => {
    const all = new Set<string>();
    const k = newGame(MAPS[START_MAP], makeRng(3));
    const order = ['introSeen', 'page1', 'beat_ming', 'page2', 'beat_lion', 'day2', 'rockfall_cleared', 'spring_on', 'page4', 'poles_up', 'calm_fengtai', 'finished'];
    for (const f of order) {
      for (const m of Object.keys(MAPS)) { const s = goal(k, m); if (s) all.add(s); }
      k.flags[f] = true;
    }
    for (const s of all) expect(s.length, s).toBeLessThanOrEqual(44);
  });
});
