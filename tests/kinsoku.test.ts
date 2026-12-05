import { describe, expect, it } from 'vitest';
import { kinsoku } from '../src/core/kinsoku';

// 每行固定 n 個字的換行（代替 Phaser 量字寬）
const fixed = (n: number) => (s: string) => s.match(new RegExp(`.{1,${n}}`, 'gsu')) ?? [''];

describe('中文換行：標點不放行首', () => {
  it('「。」不會自己一行：把前一個字帶下去', () => {
    expect(kinsoku('阿嬤煮了一鍋鹹粥。', fixed(8))).toBe('阿嬤煮了一鍋鹹\n粥。');
  });
  it('連續的標點（」。）一起帶下去', () => {
    expect(kinsoku('阿嬤說：「好吃」。', fixed(7))).toBe('阿嬤說：「好\n吃」。');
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
