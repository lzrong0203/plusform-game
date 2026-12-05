import { describe, expect, it } from 'vitest';
import { DIRS, isWalkable, npcPlace, obstacleAt, safeSpot } from '../src/core/map';
import { MAPS } from '../src/core/world';

// v1.1 Codex review：地圖格子對齊畫的時候改掉幾格，v1.0 存在那裡的存檔讀進來會卡在樹裡
describe('讀檔的位置變成牆', () => {
  const open = (map: string, x: number, y: number) =>
    isWalkable(MAPS[map], x, y) && Object.values(DIRS).some((d) => isWalkable(MAPS[map], x + d.dx, y + d.dy));

  it.each([['temple_square', 18, 2], ['mountain_tea', 17, 26], ['sea_harbor', 12, 18]])('%s (%i,%i) 搬到旁邊走得出去的格子', (map, x, y) => {
    expect(isWalkable(MAPS[map], x, y)).toBe(false); // v1.0 能走、v1.1 改成樹
    const s = safeSpot(MAPS[map], x, y);
    expect(open(map, s.x, s.y)).toBe(true);
    expect(Math.abs(s.x - x) + Math.abs(s.y - y)).toBeLessThanOrEqual(4);
  });

  it('本來就站得好好的不動', () => {
    for (const [id, m] of Object.entries(MAPS)) {
      for (let y = 0; y < m.height; y += 3) for (let x = 0; x < m.width; x += 3) {
        // 村民站的、路障（還沒搬開的竹竿、坍方）擋住的格子本來就站不上去
        if (!open(id, x, y) || obstacleAt(m, {}, x, y) || (m.npcs ?? []).some((n) => { const q = npcPlace(n, {}); return Math.abs(q.x - x) + Math.abs(q.y - y) <= 1; })) continue;
        expect(safeSpot(m, x, y), `${id} (${x},${y})`).toEqual({ x, y });
      }
    }
  });
});

// v1.1.4 Codex review：借走土豆仔、坍方還沒推開時，牠原本那格是空的；在那格存檔，讀回來不要被搬走
describe('不在地圖上的村民不佔格', () => {
  it('借走的土豆仔', async () => {
    const { npcShown } = await import('../src/core/script');
    const { newGame } = await import('../src/core/game');
    const m = MAPS.mountain_tea;
    const g = newGame(m);
    g.flags.borrowed_peanut = true;
    expect(safeSpot(m, 6, 27, g.flags, (n) => npcShown(n, g))).toEqual({ x: 6, y: 27 });
    g.flags.rockfall_cleared = true; // 推開坍方，土豆仔回門口打盹
    expect(safeSpot(m, 6, 27, g.flags, (n) => npcShown(n, g))).not.toEqual({ x: 6, y: 27 });
  });
});

describe('party: 只看隊伍', () => {
  it('旺來仔在島獸之家時，阿伯不會說「你傘下的旺來仔」', async () => {
    const { check } = await import('../src/core/script');
    const { newGame } = await import('../src/core/game');
    const g = newGame(MAPS.village_road);
    const wl = { species: 'wanglai' } as unknown as (typeof g.party)[number];
    g.storage.push(wl);
    expect(check('has:wanglai', g)).toBe(true);
    expect(check('party:wanglai&!wanglai_uncle', g)).toBe(false);
    g.party.push(wl);
    expect(check('party:wanglai&!wanglai_uncle', g)).toBe(true);
  });
});

// v1.1.5 盲測 Gemini：沒在竹林遇過風吹仔，燈塔上卻說「是竹林那隻風吹仔」
describe('seen: 只看見過沒有', () => {
  it('沒見過風吹仔就不說「竹林那隻」', async () => {
    const { check } = await import('../src/core/script');
    const { newGame, markSeen } = await import('../src/core/game');
    const g = newGame(MAPS.village_road);
    expect(check('seen:kite', g)).toBe(false);
    markSeen(g, 'kite');
    expect(check('seen:kite', g)).toBe(true);
    expect(check('seen:orange_cat', g)).toBe(true);
  });
});
