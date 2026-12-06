// 遊戲 UX 檢查 C1（12/06）：小字對比至少 4.5:1。螢幕上的實際量測在 tools/play/ux_report.py，這裡守住顏色本身。
import { describe, expect, it } from 'vitest';
import { contrast, darkenForWhite } from '../src/core/color';
import types from '../src/data/types.json';

const hex = (s: string) => parseInt(s.replace('#', ''), 16);
const list = types.types as { id: string; name: string; color: string }[];

describe('顏色對比', () => {
  it('算法對得上 WCAG：黑白 21:1、同色 1:1', () => {
    expect(contrast(0x000000, 0xffffff)).toBeCloseTo(21, 1);
    expect(contrast(0x777777, 0x777777)).toBeCloseTo(1, 5);
  });
  it('戰鬥的屬性標籤：壓暗以後白字對比 ≥ 4.5，而且原本夠的不動', () => {
    for (const t of list) {
      const c = darkenForWhite(hex(t.color));
      expect(contrast(c, 0xffffff), `${t.name} ${t.color}`).toBeGreaterThanOrEqual(4.5);
    }
    expect(darkenForWhite(0x224488)).toBe(0x224488);
  });
});
