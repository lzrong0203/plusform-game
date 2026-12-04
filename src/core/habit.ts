// 島獸的習性（v0.5，docs/design/v05_設計.md 第 3 節）：每種新島獸一個戰鬥裡的小規則，讓收服不只是「打到黃血、撐傘」。
// 只在牠是對方的時候有作用（安撫戰的對象）；我方收服之後就是一般的島獸。
// 狀態一直寫在牠的體力條旁邊（label），手機上不用記上一頁的預告。純邏輯，不碰畫面。

export const HABITS = ['sleepy', 'drift', 'sunbath', 'sturdy', 'mimic', 'tide'] as const;
export type HabitId = (typeof HABITS)[number];

export interface HabitState {
  id: HabitId;
  /** sleepy：還在睡 */
  asleep?: boolean;
  /** drift：還有幾回合飄走 */
  turnsLeft?: number;
  /** sturdy：這回合被浪推得晃了，打得動 */
  wobble?: boolean;
  /** mimic：下一回合要學的招（上一回合玩家用的攻擊招）；null 就是學不會 */
  copy?: string | null;
  /** tide：退潮中；ebb 數到第幾回合 */
  low?: boolean;
  ebb?: number;
}

/** 飄走前有幾回合 */
export const DRIFT_TURNS = 4;
/** 漲退潮：每幾回合退一次 */
export const TIDE_EVERY = 2;

export function initHabit(id: HabitId | undefined): HabitState | null {
  switch (id) {
    case 'sleepy': return { id, asleep: true };
    case 'drift': return { id, turnsLeft: DRIFT_TURNS };
    case 'sunbath': return { id };
    case 'sturdy': return { id, wobble: false };
    case 'mimic': return { id, copy: null };
    case 'tide': return { id, low: false, ebb: 0 };
    default: return null;
  }
}

/** 撐傘機會的倍率（跟一般狀態的 1.5 倍取高的，不相乘：Codex 審查） */
export function habitCatchMul(h: HabitState | null): number {
  if (!h) return 1;
  if (h.id === 'sleepy' && h.asleep) return 1.5;
  if (h.id === 'tide' && h.low) return 2;
  return 1;
}

/** 體力條旁邊的字。soaked：牠現在是不是濕透；moveName：把招式 id 換成名字 */
export function habitLabel(h: HabitState | null, soaked: boolean, moveName: (id: string) => string): string | null {
  if (!h) return null;
  switch (h.id) {
    case 'sleepy': return h.asleep ? '睡著了：撐傘機會高一點' : null;
    case 'drift': return `還有 ${h.turnsLeft} 回合飄走`;
    case 'sunbath': return soaked ? '濕透了：不會補血' : '曬太陽補血：淋濕就不補';
    case 'sturdy': return h.wobble ? '晃了：這回合打得動' : '硬梆梆：傷害減半';
    case 'mimic': return h.copy ? `下一招學你：${moveName(h.copy)}` : '學不會：下回合不會動';
    case 'tide': return h.low ? '退潮：願意躲進傘下' : `漲潮：再 ${TIDE_EVERY - (h.ebb ?? 0)} 回合退潮`;
  }
}
