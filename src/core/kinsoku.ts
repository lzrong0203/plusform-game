// 中文換行：句號、逗號、右引號這類標點不放在一行的開頭，左引號、左括號不留在一行的結尾。
// Phaser 的換行只看寬度，「。」常常一個字掉到下一行（v1.1：第一晚吃粥那句、選單的「接下來」）。
// 做法：照原本的換行切，下一行會以標點開頭的話，把這一行最後一個字一起帶下去。
// wrap 傳進來（遊戲裡是 Phaser 文字物件的 getWrappedText），單元測試可以用固定字數代替。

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
  return out.join('\n');
}
