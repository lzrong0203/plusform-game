// 中文換行：句號、逗號、右引號這類標點不放在一行的開頭，左引號、左括號不留在一行的結尾。
// Phaser 的換行只看寬度，「。」常常一個字掉到下一行（v1.1：第一晚吃粥那句、選單的「接下來」）。
// 做法：照原本的換行切，下一行會以標點開頭的話，把這一行最後一個字一起帶下去。
// wrap 傳進來（遊戲裡是 Phaser 文字物件的 getWrappedText），單元測試可以用固定字數代替。
// 最後一行只剩一個字（「放／心。」「攻擊下／降。」）：v1.1.32 盲測兩位都點名，見 noWidow。

export const NO_START = '。，、；：！？」』）〉》…—～.,;:!?)';
const NO_END = '「『（〈《(';

export function kinsoku(s: string, wrap: (rest: string) => string[]): string {
  if (s.includes('\n')) return s;
  const out: string[] = [];
  let rest = s;
  for (let guard = 0; rest && guard < 40; guard++) {
    const w = wrap(rest);
    if (w.length <= 1) { out.push(rest); rest = ''; break; }
    // 換行的地方有被吃掉的空白：對不上原文，不動它
    if (!rest.startsWith(w[0])) return s;
    let cut = w[0].length;
    while (cut > 1 && NO_START.includes(rest[cut])) cut--;
    while (cut > 1 && NO_END.includes(rest[cut - 1])) cut--;
    out.push(rest.slice(0, cut));
    rest = rest.slice(cut);
  }
  if (rest) return s;
  return noWidow(out, (l) => wrap(l).length <= 1).join('\n');
}

/** 可以在後面斷行的標點（斷在這些後面，下一行不會以標點開頭） */
const BREAK_AFTER = '，、。；：！？」』）…';

/**
 * 最後一行只剩一個字（加標點）時往回補：上一行最後 10 個字裡有標點，就從標點後面斷
 * （「……擋住三陣大風，牠就會放／心。」→「……擋住三陣大風，／牠就會放心。」）；沒有就多帶一個字下去。
 * 搬下去的字放得下才搬（fits），只動最後兩行，行數不會變多。
 */
export function noWidow(lines: string[], fits: (line: string) => boolean): string[] {
  const n = lines.length;
  if (n < 2) return lines;
  const prev = [...lines[n - 2]], last = lines[n - 1];
  const body = [...last].filter((c) => !NO_START.includes(c) && !NO_END.includes(c)).length;
  if (body !== 1) return lines;
  const ok = (head: string[], tail: string) =>
    head.length >= 2 && !NO_START.includes(tail[0]) && !NO_END.includes(head[head.length - 1]) && fits(tail);
  for (let i = prev.length - 2; i >= Math.max(1, prev.length - 10); i--) {
    if (!BREAK_AFTER.includes(prev[i])) continue;
    const head = prev.slice(0, i + 1), tail = prev.slice(i + 1).join('') + last;
    if (ok(head, tail)) return [...lines.slice(0, n - 2), head.join(''), tail];
    break;
  }
  const head = prev.slice(0, -1), tail = prev[prev.length - 1] + last;
  return ok(head, tail) ? [...lines.slice(0, n - 2), head.join(''), tail] : lines;
}
