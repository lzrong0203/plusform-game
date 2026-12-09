// v1.1.27：照 v1.1.25 AI 盲測（docs/research/playtest_v1125_摘要.md「先不改」那張表）改戰鬥畫面看得懂的地方。
// 招式選單左邊最後一行寫這一招的相剋：阿伯只講過一次（Gemini 以為沒教）、「平」是什麼看不懂（兩位）。
import { describe, expect, it } from 'vitest';
import { data } from '../src/core/data';
import { effectiveness, typeRule } from '../src/core/battle';

const d = data();

describe('招式的相剋說明（typeRule）', () => {
  it('三個天氣屬性：寫剋誰、打誰減半，跟相剋表一致', () => {
    expect(typeRule('sun', d)).toBe('晴：打風很有效　打雨、晴減半');
    expect(typeRule('rain', d)).toBe('雨：打晴很有效　打風、雨減半');
    expect(typeRule('wind', d)).toBe('風：打雨很有效　打晴、風減半');
  });

  it('平沒有相剋：打誰都一樣', () => {
    expect(typeRule('plain', d)).toBe('平：打誰都一樣');
    for (const t of d.types.keys()) expect(effectiveness('plain', t, d)).toBe(1);
  });

  it('每個屬性寫出來的「很有效」「減半」都對得上相剋表', () => {
    for (const a of d.types.keys()) {
      const rule = typeRule(a, d);
      for (const b of d.types.keys()) {
        const e = effectiveness(a, b, d), n = d.types.get(b)!.name;
        const strongPart = rule.match(/打([^　]*)很有效/)?.[1] ?? '';
        const weakPart = rule.match(/打([^　]*)減半/)?.[1] ?? '';
        expect(strongPart.split('、').includes(n), `${a}→${b}`).toBe(e > 1);
        expect(weakPart.split('、').includes(n), `${a}→${b}`).toBe(e < 1);
      }
    }
  });

  it('招式選單的說明框放得下：整句不超過 16 個字；小手機分兩段，每段不超過 7 個字', () => {
    for (const t of d.types.keys()) {
      expect([...typeRule(t, d)].length).toBeLessThanOrEqual(16);
      for (const part of typeRule(t, d).split('　')) expect([...part].length).toBeLessThanOrEqual(7);
    }
  });
});
