// 遊戲字型是子集（只留用到的字）。程式或資料新增了字卻忘了重跑 `npm run fonts`，畫面會悄悄改用系統字型，看起來不一致。
// 這裡檢查 src 與 index.html 裡的每個中日韓字、全形標點都在字表（public/fonts/chars.txt，跟字型一起產生）裡。
import { describe, expect, it } from 'vitest';
import chars from '../public/fonts/chars.txt?raw';
import html from '../index.html?raw';

const sources = import.meta.glob(['../src/**/*.ts', '../src/**/*.json'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

describe('字型', () => {
  it('用到的中文字都在字型裡（漏了就跑 npm run fonts）', () => {
    const have = new Set(chars);
    const missing = new Set<string>();
    for (const text of [...Object.values(sources), html]) {
      for (const ch of text) if (/[　-鿿＀-￯]/.test(ch) && !have.has(ch)) missing.add(ch);
    }
    expect(Object.keys(sources).length).toBeGreaterThan(10);
    expect([...missing].join('')).toBe('');
  });
});
