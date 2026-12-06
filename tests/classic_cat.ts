// v1.7 橘貓多了新招（撲過去、伸懶腰、翻肚撒嬌、半夜暴衝），用 createMon 做出來的預設招式跟著變了。
// 測習性、風颱仔、平衡的測試，測的不是招式本身：橘貓照 v1.7 以前那一級會帶的四招，結果才跟原本比得起來。
import { data } from '../src/core/data';
import type { Mon } from '../src/core/monster';

const OLD: [number, string][] = [[1, 'bump'], [1, 'glare'], [4, 'cat_punch'], [8, 'groom'], [12, 'gust']];

export function classicCat<T extends Mon>(m: T): T {
  if (m.species !== 'orange_cat') return m;
  m.moves = OLD.filter(([lv]) => lv <= m.level).map(([, id]) => ({ id, pp: data().moves.get(id)!.pp })).slice(-4);
  return m;
}
