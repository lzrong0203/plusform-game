// 腳本直譯器：照順序跑 scripts.json 的步驟。畫面相關的事（說話、開商店、開打）交給 host 做，這裡只管流程，方便測試。
import { data, type GameData, type ScriptStep } from './data';
import { gainCharm, type GameState } from './game';
import type { Dir } from './map';
import { restore } from './monster';

export interface ScriptHost {
  game: GameState;
  say(lines: string[]): Promise<void>;
  shop(items: string[]): Promise<void>;
  /** 開打。打贏後要接的腳本由 host 記著，戰鬥結束回到地圖時再跑 */
  battle(trainerId: string, win?: string): void;
  /** 回復點：記下來，打輸時回到這裡 */
  healed?(): void;
  /** 頭上冒符號（沒有畫面時可以不做） */
  emote?(who: string, icon: string): Promise<void>;
  /** 攤開一張作業給玩家看，同時說這幾句（沒有畫面時只說話） */
  page?(id: string, lines: string[]): Promise<void>;
  /** 程式演的小過場（沒有畫面時跳過） */
  cutscene?(id: string): Promise<void>;
  /** 地圖上幫忙的動畫（沒有畫面時跳過） */
  help?(kind: string, by: string, line?: string): Promise<void>;
  /** 問玩家，回傳選了第幾個；取消回傳 null（沒有畫面時選第一個） */
  choose?(question: string, labels: string[]): Promise<number | null>;
  /** 換地圖；腳本跟著結束 */
  goto?(map: string, x: number, y: number, facing: Dir, then?: string): void;
  ending(): Promise<void>;
  /** 片尾：換到片尾畫面；腳本跟著結束 */
  credits?(): void;
  /** 存檔（沒有畫面時可以不做） */
  save?(): void;
}

/**
 * if 的條件：旗標名；has:島獸 是隊伍或島獸之家裡有沒有這種（地圖上幫忙用）；party:島獸 只看隊伍（「你傘下的…」）；seen:島獸 是見過沒有（「路上看過的…」）；用 | 隔開是「其中一個成立就好」
 */
export function check(cond: string, g: GameState): boolean {
  // a|b：其中一個成立；a&b：兩個都成立（& 比 | 先算）；!a：沒設（v1.1，颱風夜阿伯要躲進屋裡：sent_off&!storm_night）
  const one = (c: string): boolean => {
    if (c.startsWith('!')) return !one(c.slice(1));
    if (c.startsWith('has:')) { const sp = c.slice(4); return [...g.party, ...g.storage].some((m) => m.species === sp); }
    if (c.startsWith('party:')) { const sp = c.slice(6); return g.party.some((m) => m.species === sp); }
    if (c.startsWith('seen:')) return (g.seen ?? []).includes(c.slice(5));
    if (c.startsWith('charm:')) return (g.charms ?? []).includes(c.slice(6));
    return !!g.flags[c];
  };
  return cond.split('|').some((alt) => alt.split('&').every(one));
}

/** 這個村民現在在不在地圖上（showIf 設了、hideIf 不成立）：地圖場景和讀檔找安全格共用（v1.1.4 Codex review） */
export function npcShown(def: { showIf?: string; hideIf?: string }, g: GameState): boolean {
  return (!def.showIf || !!g.flags[def.showIf]) && !(def.hideIf && check(def.hideIf, g));
}

/** 跑一個腳本。遇到 battle 就停（戰鬥是另一個畫面），回傳 'battle'；換地圖回傳 'goto'；跑完回傳 'done'。 */
export async function runScript(id: string, host: ScriptHost, d: GameData = data()): Promise<'done' | 'battle' | 'goto'> {
  let steps: ScriptStep[] | undefined = d.scripts[id];
  if (!steps) throw new Error(`沒有這個腳本：${id}`);
  for (let guard = 0; guard < 50; guard++) {
    let jump: string | undefined;
    for (const st of steps) {
      // page 也有 say，要先判斷
      if ('page' in st) {
        host.game.flags[st.page] = true;
        if (host.page) await host.page(st.page, st.say); else await host.say(st.say);
      } else if ('say' in st) await host.say(st.say);
      else if ('heal' in st) { for (const m of host.game.party) restore(m); host.healed?.(); }
      else if ('shop' in st) await host.shop(st.shop);
      else if ('battle' in st) { host.battle(st.battle, st.win); return 'battle'; }
      else if ('give' in st && d.charms.has(st.give)) {
        // 隨身小物（v1.8）：只有一個，已經有了就不再給
        if (gainCharm(host.game, st.give) && !st.quiet) await host.say([`得到了${d.charms.get(st.give)!.name}！（隨身小物：在選單的「隊伍」裡讓島獸帶上）`]);
      } else if ('give' in st) {
        const n = st.n ?? 1;
        host.game.bag[st.give] = (host.game.bag[st.give] ?? 0) + n;
        if (!st.quiet) await host.say([`得到了${d.items.get(st.give)!.name} ×${n}！`]);
      } else if ('money' in st) { host.game.money += st.money; await host.say([`得到了 ${st.money} 元！`]); }
      else if ('flag' in st) host.game.flags[st.flag] = true;
      else if ('if' in st) { jump = check(st.if, host.game) ? st.then : st.else; break; }
      else if ('next' in st) { jump = st.next; break; }
      else if ('choose' in st) {
        const i = host.choose ? await host.choose(st.choose, st.options.map((o) => o.label)) : 0;
        if (i === null) return 'done';
        jump = st.options[i].then;
        break;
      }
      else if ('help' in st) await host.help?.(st.help, st.by, st.line);
      else if ('goto' in st) { host.goto?.(st.goto, st.x, st.y, st.facing ?? 'down', st.then); return 'goto'; }
      else if ('emote' in st) await host.emote?.(st.emote, st.icon);
      else if ('cutscene' in st) await host.cutscene?.(st.cutscene);
      else if ('ending' in st) await host.ending();
      else if ('credits' in st) { host.game.flags.finished = true; host.credits?.(); return 'goto'; }
      else if ('save' in st) host.save?.();
    }
    if (!jump) return 'done';
    steps = d.scripts[jump];
  }
  throw new Error(`腳本 ${id} 跳太多次，可能繞圈了`);
}
