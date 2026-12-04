// 腳本直譯器：照順序跑 scripts.json 的步驟。畫面相關的事（說話、開商店、開打）交給 host 做，這裡只管流程，方便測試。
import { data, type GameData, type ScriptStep } from './data';
import type { GameState } from './game';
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
  ending(): Promise<void>;
}

/** 跑一個腳本。遇到 battle 就停（戰鬥是另一個畫面），回傳 'battle'；跑完回傳 'done'。 */
export async function runScript(id: string, host: ScriptHost, d: GameData = data()): Promise<'done' | 'battle'> {
  let steps: ScriptStep[] | undefined = d.scripts[id];
  if (!steps) throw new Error(`沒有這個腳本：${id}`);
  for (let guard = 0; guard < 50; guard++) {
    let jump: string | undefined;
    for (const st of steps) {
      if ('say' in st) await host.say(st.say);
      else if ('heal' in st) { for (const m of host.game.party) restore(m); host.healed?.(); }
      else if ('shop' in st) await host.shop(st.shop);
      else if ('battle' in st) { host.battle(st.battle, st.win); return 'battle'; }
      else if ('give' in st) {
        const n = st.n ?? 1;
        host.game.bag[st.give] = (host.game.bag[st.give] ?? 0) + n;
        if (!st.quiet) await host.say([`得到了${d.items.get(st.give)!.name} ×${n}！`]);
      } else if ('money' in st) { host.game.money += st.money; await host.say([`得到了 ${st.money} 元！`]); }
      else if ('flag' in st) host.game.flags[st.flag] = true;
      else if ('if' in st) { jump = host.game.flags[st.if] ? st.then : st.else; break; }
      else if ('emote' in st) await host.emote?.(st.emote, st.icon);
      else if ('ending' in st) await host.ending();
    }
    if (!jump) return 'done';
    steps = d.scripts[jump];
  }
  throw new Error(`腳本 ${id} 跳太多次，可能繞圈了`);
}
