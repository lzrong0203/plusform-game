// v1.1.25 AI 盲測（docs/research/playtest_v1125_摘要.md）抓到、v1.1.26 修的：
// 茶米仔醒了牌子還寫睡著、茶園起霧回血看不出是招式效果、山上被雨沖掉一半的粉筆字像漏字、中場還在放白天的配樂。
import { describe, expect, it } from 'vitest';
import { data, validate } from '../src/core/data';
import { activeMon, resolveTurn, startBattle, type BattleEvent } from '../src/core/battle';
import { createMon, maxHp } from '../src/core/monster';
import { scriptedRng } from '../src/core/rng';
import { AMBIENCE } from '../src/ambience';
import { MAPS } from '../src/core/world';
import { classicCat } from './classic_cat';

const d = data();
const steady = () => scriptedRng([0.5]);
const texts = (ev: BattleEvent[]) => ev.filter((e) => e.t === 'msg').map((e) => (e as { text: string }).text);
/** 「醒了」事件要排在講醒了那句前面：牌子跟那句一起換 */
const wakeBefore = (ev: BattleEvent[], says: string) => {
  const w = ev.findIndex((e) => e.t === 'wake');
  const m = ev.findIndex((e) => e.t === 'msg' && (e as { text: string }).text.includes(says));
  return w >= 0 && m >= 0 && w < m && ev.filter((e) => e.t === 'wake').length === 1;
};

describe('茶米仔醒了：牌子跟「醒了」那句一起換', () => {
  const fight = () => startBattle([classicCat(createMon('orange_cat', 12))], [createMon('tea_bud', 12)], true);
  it('傘沒撐成、被吵醒', () => {
    const st = fight();
    const ev = resolveTurn(st, { kind: 'item', itemId: 'paper_umbrella' }, scriptedRng([0.999]), { paper_umbrella: 3 });
    expect(wakeBefore(ev, '被傘的聲音吵醒')).toBe(true);
  });
  it('被打醒', () => {
    const st = fight();
    const ev = resolveTurn(st, { kind: 'move', index: activeMon(st.player).moves.findIndex((m) => m.id === 'cat_punch') }, steady(), {});
    expect(wakeBefore(ev, '被打醒了')).toBe(true);
  });
  it('沒有習性的、已經醒著的：不會有「醒了」事件', () => {
    const st = startBattle([classicCat(createMon('orange_cat', 12))], [createMon('wanglai', 12)], true);
    expect(resolveTurn(st, { kind: 'move', index: 0 }, steady(), {}).some((e) => e.t === 'wake')).toBe(false);
  });
});

describe('攻擊順便回血的招：講成「吸回」', () => {
  it('茶園起霧打中、自己沒滿血：說從打中的地方吸回了體力；理毛這種純回血照舊說恢復了體力', () => {
    const tea = createMon('tea_bud', 14);
    tea.moves = [{ id: 'tea_mist', pp: 25 }];
    tea.hp = Math.floor(maxHp(tea, d) / 2);
    const st = startBattle([tea], [createMon('wanglai', 12)], true);
    const t = texts(resolveTurn(st, { kind: 'move', index: 0 }, steady(), {}));
    expect(t.some((x) => x.includes('從打中的地方吸回了一點體力'))).toBe(true);
    expect(t.some((x) => x.endsWith('恢復了體力！'))).toBe(false);

    const cat = classicCat(createMon('orange_cat', 12));
    cat.moves = [{ id: 'groom', pp: 10 }];
    cat.hp = 5;
    const st2 = startBattle([cat], [createMon('wanglai', 12)], true);
    expect(texts(resolveTurn(st2, { kind: 'move', index: 0 }, steady(), {})).some((x) => x.endsWith('恢復了體力！'))).toBe(true);
  });
});

describe('山上被雨沖掉一半的粉筆字、中場的風聲', () => {
  it('山上的「阿明到此一」帶著被沖掉的「遊」；資料檢查過得了', () => {
    expect(validate(d)).toEqual([]);
    const dec = MAPS.mountain_tea.decals!.find((x) => x.text === '阿明到此一')!;
    expect(dec.washed).toBe('遊');
  });
  it('中場用的「起風」：只有風，沒有雨、沒有呼嘯，比漁港的細雨小', () => {
    expect(AMBIENCE.breeze.rain).toBe(0);
    expect(AMBIENCE.breeze.howl).toBe(0);
    expect(AMBIENCE.breeze.wind).toBeLessThanOrEqual(AMBIENCE.drizzle.wind);
  });
});
