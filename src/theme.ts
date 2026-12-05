import { COMPACT, RES } from './ui/view';

// 介面外觀：繪本風、像素風各一套（對話框、選單、血條、字型）。畫風實測時跟著素材一起切換。
export interface Theme {
  font: string;
  fontSize: number;
  smallSize: number;
  text: string;
  textDim: string;
  /** 選單第二行的小字（剩幾個、收服機會）：比 textDim 深，做決定時要看得清楚 */
  textSub: string;
  /** 選單小字「很有效」：綠色，跟 textSub 一樣在面板上對比 4.5:1 以上 */
  textGood: string;
  panel: number;
  panelAlpha: number;
  border: number;
  borderWidth: number;
  radius: number;
  cursor: string;
  highlight: number;
  hpGood: number;
  hpMid: number;
  hpLow: number;
  hpBack: number;
  /** 像素風：字與框都對齊整數像素 */
  pixel: boolean;
}

export const THEMES: Record<'ehon' | 'pixel', Theme> = {
  ehon: {
    font: 'Huninn',
    fontSize: 24,
    smallSize: 18,
    text: '#3b2a1c',
    textDim: '#8a7560',
    textSub: '#5c4632',
    textGood: '#2f6b2a',
    panel: 0xfbf3e2,
    panelAlpha: 1, // 原本 0.97：兩個框疊在一起時，後面框的字會透出來（12/05 換上場選單後面透出「橘貓 Lv5 0/20」）
    border: 0x6b4a2a,
    borderWidth: 3,
    radius: 16,
    cursor: '▶',
    highlight: 0xf4d9a6,
    hpGood: 0x6fae4f,
    hpMid: 0xe0a83a,
    hpLow: 0xd0553a,
    hpBack: 0xe7dcc4,
    pixel: false,
  },
  pixel: {
    font: 'Cubic11',
    fontSize: 22,
    smallSize: 22,
    text: '#ffffff',
    textDim: '#9aa6c4',
    textSub: '#c9d3ec',
    textGood: '#8fe39a',
    panel: 0x1f2a4a,
    panelAlpha: 1,
    border: 0xffffff,
    borderWidth: 3,
    radius: 0,
    cursor: '▶',
    highlight: 0x3c5a9a,
    hpGood: 0x48c774,
    hpMid: 0xf2c14e,
    hpLow: 0xe0503a,
    hpBack: 0x0e1530,
    pixel: true,
  },
};

/**
 * 手機版字級：正文 24→28（手機上約 17 點，iOS 預設字級）、小字 18→22，副標顏色加深到對比 4.5:1 以上。
 * 量測與依據：docs/research/mobile_readability.md 第三節第 1 項。像素風只在畫風實測用，不調。
 */
export function fitTheme(t: Theme): Theme {
  if (!COMPACT || t.pixel) return t;
  return { ...t, fontSize: 28, smallSize: 22, textDim: '#6e5a45' };
}

export function textStyle(t: Theme, size = t.fontSize, color = t.text): Phaser.Types.GameObjects.Text.TextStyle {
  // resolution：字照畫布倍率畫，不然鏡頭放大後字會糊（src/ui/view.ts）
  return { fontFamily: `${t.font}, 'PingFang TC', 'Noto Sans TC', sans-serif`, fontSize: `${size}px`, color, lineSpacing: 6, resolution: RES };
}

export function drawPanel(g: Phaser.GameObjects.Graphics, t: Theme, x: number, y: number, w: number, h: number) {
  g.clear();
  g.fillStyle(t.panel, t.panelAlpha);
  g.lineStyle(t.borderWidth, t.border, 1);
  if (t.radius) {
    g.fillRoundedRect(x, y, w, h, t.radius);
    paperGrain(g, x, y, w, h, t.radius);
    g.lineStyle(t.borderWidth, t.border, 1);
    g.strokeRoundedRect(x, y, w, h, t.radius);
  } else {
    g.fillRect(x, y, w, h);
    g.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
    g.lineStyle(3, 0x5b6c9a, 1);
    g.strokeRect(x + 6, y + 6, w - 12, h - 12);
  }
}

/**
 * 紙質（v1.0；v0.5 盲測 Gemini：選單是平平的米色框，跟水彩場景不搭）：
 * 框內側一圈淡淡的水彩積色，加上很淡的紙纖維和小點。用框的大小當種子，每次重畫都一樣；夠淡，不影響字。
 */
function paperGrain(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, r: number) {
  let seed = (Math.round(w) * 73856093) ^ (Math.round(h) * 19349663);
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  // 水彩在紙邊積色：內側兩圈，越裡面越淡
  g.lineStyle(7, 0xc9ad7a, 0.16).strokeRoundedRect(x + 5, y + 5, w - 10, h - 10, Math.max(2, r - 4));
  g.lineStyle(5, 0xc9ad7a, 0.08).strokeRoundedRect(x + 11, y + 11, w - 22, h - 22, Math.max(2, r - 8));
  // 紙纖維：短短的細線，方向亂
  const n = Math.min(260, Math.round((w * h) / 1500));
  for (let i = 0; i < n; i++) {
    const px = x + r + rnd() * (w - 2 * r), py = y + r * 0.6 + rnd() * (h - 1.2 * r);
    const len = 3 + rnd() * 8, a = rnd() * Math.PI;
    g.lineStyle(1, rnd() < 0.5 ? 0xa88b5c : 0xffffff, rnd() < 0.5 ? 0.13 : 0.22);
    g.lineBetween(px, py, px + Math.cos(a) * len, py + Math.sin(a) * len);
  }
  // 小點：用小方塊畫。WebGL 每格都重播圖形指令，小圓每個都要重新切成一圈三角形；1–3 像素的點看不出是方是圓（v1.0 Codex review）
  for (let i = 0; i < n / 3; i++) {
    const d = 1.2 + rnd() * 1.6;
    g.fillStyle(0x9c7f52, 0.12).fillRect(x + r + rnd() * (w - 2 * r), y + r * 0.6 + rnd() * (h - 1.2 * r), d, d);
  }
}
