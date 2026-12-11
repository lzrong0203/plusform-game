// 島獸的習性（v0.5，docs/design/v05_設計.md 第 3 節）：每種新島獸一個戰鬥裡的小規則，讓收服不只是「打到黃血、撐傘」。
// 只在牠是對方的時候有作用（安撫戰的對象）；我方收服之後就是一般的島獸。
// 狀態一直寫在牠的體力條旁邊（label），手機上不用記上一頁的預告。純邏輯，不碰畫面。

export const HABITS = ['sleepy', 'drift', 'sunbath', 'sturdy', 'mimic', 'tide', 'spin'] as const;
export type HabitId = (typeof HABITS)[number];

export interface HabitState {
  id: HabitId;
  /** sleepy：還在睡 */
  asleep?: boolean;
  /** drift：還有幾回合飄走 */
  turnsLeft?: number;
  /** drift：被線纏住過了（讓對方速度下降的招，每場一次多留一回合；系統設計準則 BT3） */
  tangled?: boolean;
  /** sturdy：這回合被浪推得晃了，打得動 */
  wobble?: boolean;
  /** mimic：下一回合要學的招（上一回合玩家用的攻擊招）；null 就是學不會 */
  copy?: string | null;
  /** tide：退潮中；ebb 數到第幾回合 */
  low?: boolean;
  ebb?: number;
  /** spin（v1.0 風颱仔，docs/design/v10_設計.md 第 4 節）：下一回合會捲起大風（已經預告了） */
  gustNext?: boolean;
  /** spin：傘撐著，下一陣大風會被擋住 */
  guard?: boolean;
  /** spin：擋過幾陣風 */
  blocked?: number;
  /** spin：放心了（擋過三陣；或體力掉到一半以下、又擋過至少一陣）：不攻擊、按「讓牠躲」一定成功 */
  calm?: boolean;
  /** spin：體力掉到一半以下了（還沒擋過風的話，會一直看著傘） */
  tired?: boolean;
  /** spin：捲過幾陣大風（擋住、沒擋住都算）。預告和大風那句照第幾陣換（v1.1.28：盲測說三次一模一樣） */
  gusts?: number;
  /** spin：上一回合出的招。不連續出同一招（v1.1.28：以前幾乎每回合都揚沙，命中一直往下掉） */
  lastMove?: string;
}

/** 風颱仔：擋過幾陣風就放心（打到一半以下的話，擋一陣就夠） */
export const SPIN_BLOCKS = 3;
/** 大風：全隊各扣最大體力的幾分之一 */
export const GUST_FRACTION = 1 / 5;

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
    case 'spin': return { id, gustNext: false, guard: false, blocked: 0, calm: false, tired: false, gusts: 0 };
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

/** 風颱仔那一場的「擋風」格：要擋幾陣（打到一半以下、轉慢了只要一陣）、已經擋了幾陣。放心了就全滿 */
export function spinBlocks(h: HabitState | null): { filled: number; of: number } | null {
  if (h?.id !== 'spin') return null;
  const of = h.tired && !h.calm && !(h.blocked ?? 0) ? 1 : SPIN_BLOCKS;
  return { filled: h.calm ? of : Math.min(h.blocked ?? 0, of), of };
}

/** 體力條旁邊的字。soaked：牠現在是不是濕透；moveName：把招式 id 換成名字 */
export function habitLabel(h: HabitState | null, soaked: boolean, moveName: (id: string) => string): string | null {
  if (!h) return null;
  switch (h.id) {
    // 寫出從哪裡撐傘（v1.1.15 盲測 Codex 圖 18～19：有時機提示，卻沒指出要從哪個指令拿傘）
    case 'sleepy': return h.asleep ? '睡著了：從「道具」撐傘，機會高一點' : null;
    case 'drift': return `還有 ${h.turnsLeft} 回合飄走`;
    // 「淋濕」看不出怎樣算（v1.1.32 盲測兩位；旺來仔的「酸甜噴汁」名字像會弄濕）：被雨屬性的招打到才會濕透（battle.ts）
    case 'sunbath': return soaked ? '濕透了：不會補血' : '曬太陽補血：被雨招打到就不補';
    case 'sturdy': return h.wobble ? '晃了：這回合打得動' : '硬梆梆：傷害減半';
    case 'mimic': return h.copy ? `下一招學你：${moveName(h.copy)}` : '學不會：下回合不會動';
    case 'tide': return h.low ? '退潮：願意躲進傘下' : `漲潮：再 ${TIDE_EVERY - (h.ebb ?? 0)} 回合退潮`;
    case 'spin': {
      if (h.calm) return '放心了：按「讓牠躲」';
      // 擋過幾陣不寫在這裡：體力框裡的體力條換成「擋風」三格（spinBlocks）。
      // 歷史：v1.0「已擋 1/3」跟風勢擠在一排 → v1.1 圓點 → v1.1.3「三個圓圈在記什麼」→ 寫成「已擋風 1／3」
      // → v1.1.11 盲測 Codex：小字在滿格的綠色體力條下面，最醒目的是體力條；這場不是要打倒牠
      // 傘已經撐著：這回合可以出招，傘會一直撐到下一陣大風（Codex review v1.1.12 第 6 點：牌子還叫玩家再撐一次）
      // 「這回合可以出招」看不出出招有什麼用（v1.1.25 盲測 Gemini：一直擋風也能過）→ 寫出打到一半的好處（擋一陣就放心，battle.ts applyDamage）
      // 「打到一半」：打到誰的什麼一半？風颱仔的體力條已經換成擋風格，玩家看不到牠的體力；也不知道出招會不會收傘
      // （v1.1.29 盲測兩位第一名）→ 先講傘不會收，好處寫成看得到的「打累了」（打到一半以下會說「轉慢了」）
      // 「打累了」：沒有體力條，看不出怎樣算累、出招到底有沒有用（v1.1.30 盲測 Gemini UX3、D10）→ 用跟「轉慢了」同一個詞，寫出擋幾陣
      // 「打到轉慢擋一陣就好」跟開場的「慢慢轉」撞詞，一句又塞兩個條件（v1.1.32 盲測 Codex 第二名、Gemini）
      // → 開場寫牠的狀態「還在怕」；撐著傘只講出招會讓牠轉慢，好處等真的轉慢了再寫（「轉慢了：再擋一陣就好」）
      // 「出招打牠，牠會轉慢」跟同一格的「下一回合會捲起大風」打架：傘撐著還該不該打？一直撐傘也過得了，出招有什麼用？（v1.1.33 盲測兩位）
      // 平衡模擬：照錄影的隊伍（橘貓 18 級撞一下，一下約 13），傘撐著的回合都出招，打到第三陣才轉慢，跟一直撐傘一樣 7 回合。
      // 出招幾乎沒差，牌子就不叫人出招：只講這一陣擋得住。真的打到轉慢了，「轉慢了：再擋一陣就好」照舊會出來
      if (h.guard) return h.gustNext ? (h.tired ? '傘撐著：擋住這一陣就好' : '傘撐著：大風來也擋得住') : '傘撐著：等大風來';
      return h.gustNext ? '大風要來了！撐傘擋住' : h.tired ? '轉慢了：再擋一陣就好' : '還在怕：先撐傘等大風';
    }
  }
}
