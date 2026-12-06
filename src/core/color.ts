// 顏色對比的計算（不碰 Phaser，單元測試用得到）。
/** 相對亮度（WCAG 2.2 的算法），0x rrggbb 數字 */
function luminance(c: number) {
  const ch = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * ch((c >> 16) & 255) + 0.7152 * ch((c >> 8) & 255) + 0.0722 * ch(c & 255);
}

/** 兩個顏色的對比（1–21） */
export function contrast(a: number, b: number) {
  const la = luminance(a), lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/**
 * 底色上要放白字時，把底色壓暗到白字對比夠（預設 4.5:1，小字的標準）。色相不變，只有越來越深。
 * 遊戲 UX 檢查 C1（12/06）：戰鬥的屬性標籤「晴／雨／風／平」白字直接放在屬性色上，對比只有 2.4–3.9。
 */
export function darkenForWhite(c: number, min = 4.5) {
  let r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
  const pack = () => (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);
  for (let i = 0; i < 60 && contrast(pack(), 0xffffff) < min; i++) { r *= 0.96; g *= 0.96; b *= 0.96; }
  return pack();
}
