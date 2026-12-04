// 可重現的亂數（mulberry32）：同一個種子每次結果都一樣，測試和自動試玩才能固定結果。
export interface Rng {
  /** 0 ≤ x < 1 */
  next(): number;
  /** lo ≤ x ≤ hi 的整數 */
  int(lo: number, hi: number): number;
  /** 機率 p（0–1）成立 */
  chance(p: number): boolean;
  pick<T>(list: readonly T[]): T;
  state(): number;
}

export function makeRng(seed: number): Rng {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    chance: (p) => next() < p,
    pick: (list) => list[Math.floor(next() * list.length)],
    state: () => s,
  };
}

/** 測試用：照順序吐出指定的數字，用完就重頭。 */
export function scriptedRng(values: number[]): Rng {
  let i = 0;
  const next = () => values[i++ % values.length];
  return {
    next,
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    chance: (p) => next() < p,
    pick: (list) => list[Math.floor(next() * list.length)],
    state: () => i,
  };
}
