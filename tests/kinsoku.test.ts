import { describe, expect, it } from 'vitest';
import { kinsoku, noWidow } from '../src/core/kinsoku';

// 每行固定 n 個字的換行（代替 Phaser 量字寬）
const fixed = (n: number) => (s: string) => s.match(new RegExp(`.{1,${n}}`, 'gsu')) ?? [''];

describe('中文換行：標點不放行首', () => {
  it('「。」不會自己一行：把前一個字帶下去（最後一行不只一個字：再多帶一個）', () => {
    expect(kinsoku('阿嬤煮了一鍋鹹粥。', fixed(8))).toBe('阿嬤煮了一鍋\n鹹粥。');
    expect(kinsoku('阿嬤煮了一鍋鹹粥，大家吃。', fixed(8))).toBe('阿嬤煮了一鍋鹹\n粥，大家吃。');
  });
  it('連續的標點（」。）一起帶下去；只剩「吃」。」一個字時從「：」後面斷', () => {
    expect(kinsoku('阿嬤說：「好吃」。', fixed(7))).toBe('阿嬤說：\n「好吃」。');
  });
  it('左引號不留在行尾', () => {
    expect(kinsoku('阿伯說「上車」', fixed(4))).toBe('阿伯說\n「上車」');
  });
  it('放得下就不動；有換行符號、對不上原文也不動', () => {
    expect(kinsoku('短短一句。', fixed(10))).toBe('短短一句。');
    expect(kinsoku('第一行\n第二行。', fixed(3))).toBe('第一行\n第二行。');
    expect(kinsoku('ab cd', () => ['ab', 'cd'])).toBe('ab cd');
  });
  it('字都沒有少', () => {
    const s = '路被坍方堵住了：找會鑽洞的島獸（工寮那邊好像有什麼在動）。';
    for (const n of [5, 7, 9, 11, 13]) expect(kinsoku(s, fixed(n)).replace(/\n/g, '')).toBe(s);
  });
});

describe('最後一行不只剩一個字（v1.1.32 盲測：「放／心。」「攻擊下／降。」）', () => {
  it('上一行後段有標點：從標點後面斷', () => {
    const s = '風颱仔一害怕就捲起大風。撐傘替牠擋住三陣大風，牠就會放心。';
    expect(kinsoku(s, fixed(27))).toBe('風颱仔一害怕就捲起大風。撐傘替牠擋住三陣大風，\n牠就會放心。');
    expect(kinsoku('噴出酸甜的汁，可能酸得對方攻擊下降。', fixed(16))).toBe('噴出酸甜的汁，\n可能酸得對方攻擊下降。');
  });
  it('只動最後兩行；最後一行本來就不只一個字就不動', () => {
    expect(kinsoku('一二三四五六七八九十一二三四五六七八九十', fixed(8))).toBe('一二三四五六七八\n九十一二三四五六\n七八九十');
    expect(kinsoku('一二三四五六七，九十一二三四五六七八九好？', fixed(8))).toBe('一二三四五六七，\n九十一二三四五六\n七八九好？');
  });
  it('搬下去放不下就不搬', () => {
    // 寬 4：「鹹粥。」放得下 → 搬；寬 2：放不下（上一行也只剩一個字）→ 不動
    expect(kinsoku('一鍋鹹粥。', fixed(4))).toBe('一鍋\n鹹粥。');
    expect(kinsoku('一鍋鹹粥。', fixed(2)).replace(/\n/g, '')).toBe('一鍋鹹粥。');
  });
  it('noWidow 單獨用（招式說明的 packLines）', () => {
    expect(noWidow(['噴出酸甜的汁，可能酸得對方攻擊下', '降。'], (l) => l.length <= 16)).toEqual(['噴出酸甜的汁，', '可能酸得對方攻擊下降。']);
    expect(noWidow(['只有一行。'], () => true)).toEqual(['只有一行。']);
  });
});
