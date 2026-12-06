// 音效：全部用程式合成（Web Audio 的振盪器＋白噪音＋濾波器），不用音效檔，也不用現成音效包。
// 企劃：「音效用程式合成（自己寫類似 sfxr 的產生器）」。每個音效是幾段「音」和「噪音」疊起來，參數都在這個檔案。
// 跟音樂共用同一個開關（選單的「音樂」關掉，音效也不出聲）。手機要先點一下才會出聲（Phaser 第一次點擊時解鎖）。
import { logAudio } from './audiolog';
import Phaser from 'phaser';
import { music } from './audio';

export type Sfx =
  | 'hit' | 'hitStrong' | 'hitWeak' | 'hitHeavy' | 'miss' | 'faint' | 'heal'
  | 'throw' | 'open' | 'caught' | 'escape' | 'calm' | 'charge' | 'levelup' | 'peek' | 'encounter'
  | 'rumble' | 'splash' | 'creak' | 'alarm' | 'gust' | 'ring'
  | 'powerOut' | 'bowl' | 'static' | 'pickup'
  /** v1.7 阿橘的招：肉球揮過去、腳步亂跑、伸懶腰、撒嬌 */
  | 'swipe' | 'scramble' | 'stretch' | 'cute';

/** 整體音量（音樂是 0.45 左右，音效不要比它大聲太多） */
const MASTER = 0.55;

interface Tone { type: OscillatorType; from: number; to?: number; at?: number; dur: number; vol: number; attack?: number }
interface Noise { filter: BiquadFilterType; freq: number; via?: number; to?: number; q?: number; at?: number; dur: number; vol: number; attack?: number }
/** 敲擊共鳴（modal）：用一下很短的敲擊去敲幾個調好音的共鳴器，像真的木琴、鐘、木魚那樣自己響、自己停。modes：[倍率, 音量, 餘音秒數] */
interface Modal { f: number; modes: [number, number, number][]; at?: number; vol: number; hard?: number }
type Part = ({ k: 'tone' } & Tone) | ({ k: 'noise' } & Noise) | ({ k: 'modal' } & Modal);

const tone = (t: Tone): Part => ({ k: 'tone', ...t });
const noise = (n: Noise): Part => ({ k: 'noise', ...n });

// v0.3 第二版：Gemini 試聽說第一版「像 8-bit 電子遊戲，跟水彩繪本、台灣鄉下脫節」。
// 改成木頭、紙、風鈴的聲音：每個樂器音是幾個正弦波疊起來（泛音比例照真的樂器），高的泛音掉得比較快。

const modal = (m: Modal): Part => ({ k: 'modal', ...m });
/** 木琴／馬林巴：泛音約 1、4、10.6 倍，高的泛音掉得快 */
const marimba = (f: number, at = 0, vol = 0.5, ring = 0.3): Part[] => [modal({ f, at, vol, hard: 0.9, modes: [[1, 1, ring], [3.99, 0.45, ring * 0.22], [10.65, 0.18, ring * 0.07]] })];
/** 鐵琴／風鈴：不和諧的泛音、拖得比較長 */
const bell = (f: number, at = 0, vol = 0.3, ring = 0.9): Part[] => [modal({ f, at, vol, hard: 0.5, modes: [[1, 1, ring], [2.76, 0.5, ring * 0.5], [5.4, 0.28, ring * 0.25], [8.93, 0.12, ring * 0.12]] })];
/** 木魚、竹子敲一下：很短 */
const wood = (f: number, at = 0, vol = 0.5): Part[] => [modal({ f, at, vol, hard: 0.7, modes: [[1, 1, 0.07], [2.31, 0.5, 0.035], [3.93, 0.25, 0.02]] })];
/** 輕拍坐墊：低低的「噗」，用敲擊打在很低、很快停的共鳴上，再加一點悶悶的空氣聲 */
const pat = (at = 0, vol = 0.6, low = 130): Part[] => [
  modal({ f: low, at, vol, hard: 6, modes: [[1, 1, 0.09], [1.6, 0.6, 0.06], [2.5, 0.35, 0.04]] }),
  noise({ filter: 'lowpass', freq: 520, at, dur: 0.08, vol: vol * 0.45 }),
];
/** 一陣「咻」：一段連續的噪音，濾波往上再往下（東西飛過去），慢慢起來、慢慢收 */
const swoosh = (at: number, dur: number, vol: number, from = 500, via = 1800, to = 700, q = 1.1): Part =>
  noise({ filter: 'bandpass', freq: from, via, to, q, at, dur, vol, attack: dur * 0.4 });
/** 一陣柔和的風：慢慢起來的低通噪音 */
const breeze = (at: number, dur: number, vol: number, from = 500, to = 1400): Part =>
  noise({ filter: 'lowpass', freq: from, to, at, dur, vol, q: 0.7, attack: dur * 0.35 });

// 音名（Hz）
const C5 = 523.3, D5 = 587.3, E5 = 659.3, G5 = 784, A5 = 880, C6 = 1046.5, E6 = 1318.5, G4 = 392, E4 = 329.6, C4 = 261.6;

const BANK: Record<Sfx, Part[]> = {
  // 打到：輕拍坐墊＋一聲低的木頭「叩」（是安撫，不要像爆炸）
  hit: [...pat(0, 0.8), ...wood(300, 0.005, 0.28)],
  // 效果很好／會心一擊：拍大力一點、厚一點，木頭叩兩聲（叩叩）
  hitStrong: [...pat(0, 1, 105), ...wood(330, 0.005, 0.36), ...wood(440, 0.075, 0.3)],
  // 頭目蓄力的大招打到（v1.1.11 盲測 Gemini 290 秒：石獅仔的大招聽起來太弱）：很低的「咚」＋一團悶悶的低頻、木頭叩兩聲比較低
  hitHeavy: [...pat(0, 1, 70), noise({ filter: 'lowpass', freq: 220, to: 70, dur: 0.42, vol: 0.85, attack: 0.01 }), ...wood(180, 0.006, 0.4), ...wood(140, 0.09, 0.34)],
  // 效果不好：輕拍紙一下
  hitWeak: [...pat(0, 0.7, 150), noise({ filter: 'bandpass', freq: 2200, q: 1, dur: 0.03, vol: 0.25 })],
  // 沒打中：揮空的「呼」
  miss: [swoosh(0, 0.26, 0.9, 1600, 900, 450, 0.9)],
  // 體力歸零：木琴慢慢往下三個音，像睡著；最後輕輕倒進草裡（沙）
  faint: [...marimba(G4, 0, 0.42), ...marimba(E4, 0.17, 0.38), ...marimba(C4, 0.34, 0.38, 0.45), noise({ filter: 'bandpass', freq: 2600, to: 1600, q: 0.8, at: 0.4, dur: 0.22, vol: 0.12, attack: 0.05 })],
  // 喝補品：鐵琴往上兩個音
  heal: [...bell(C6, 0, 0.3, 0.35), ...bell(E6, 0.1, 0.28, 0.45)],
  // 丟傘：紙傘飄過去的「咻」
  throw: [swoosh(0, 0.42, 0.9, 450, 1700, 800, 1.2), noise({ filter: 'bandpass', freq: 3200, to: 2400, q: 2, at: 0.08, dur: 0.25, vol: 0.12, attack: 0.08 })],
  // 傘打開：紙面一下撐緊的「啪」＋一團空氣＋竹骨輕輕「喀」（沒有音高，不會像拔瓶塞）
  open: [
    noise({ filter: 'highpass', freq: 1500, dur: 0.035, vol: 0.85, attack: 0.001 }),
    noise({ filter: 'lowpass', freq: 320, dur: 0.12, vol: 0.55, attack: 0.004 }),
    noise({ filter: 'bandpass', freq: 3400, to: 2200, q: 1.5, at: 0.02, dur: 0.14, vol: 0.18, attack: 0.01 }),
    ...wood(1500, 0.012, 0.12),
  ],
  // 探頭：小小、好奇的「噗咿？」（兩個往上滑的柔和口哨）
  peek: [tone({ type: 'sine', from: 620, to: 760, dur: 0.08, vol: 0.26, attack: 0.02 }), tone({ type: 'sine', from: 780, to: 1050, at: 0.1, dur: 0.11, vol: 0.3, attack: 0.025 })],
  // 收服成功：木琴往上四個音，最後一聲風鈴
  caught: [...marimba(C5, 0, 0.36, 0.22), ...marimba(E5, 0.1, 0.36, 0.22), ...marimba(G5, 0.2, 0.36, 0.22), ...marimba(C6, 0.3, 0.42, 0.4), ...bell(E6 * 1.5, 0.34, 0.14, 0.45)],
  // 沒收成：小碎步跑進草叢（沙沙沙）＋兩個往下的木頭音
  escape: [
    ...[0, 0.06, 0.12, 0.18].map((t, i) => noise({ filter: 'bandpass', freq: 1900 - i * 150, q: 1.2, at: t, dur: 0.05, vol: 0.32, attack: 0.004 })),
    ...wood(660, 0.1, 0.3), ...wood(495, 0.22, 0.3),
  ],
  // 冷靜下來：風鈴（夏天屋簷下那種，三個音輕輕碰在一起）
  calm: [...bell(1760, 0, 0.3, 0.6), ...bell(1568, 0.12, 0.26, 0.55), ...bell(2093, 0.25, 0.22, 0.5)],
  // 頭目蓄力：低低的木鼓越敲越快＋一陣越來越大的風
  charge: [...pat(0, 0.55, 82), ...pat(0.18, 0.6, 86), ...pat(0.31, 0.68, 90), ...pat(0.41, 0.78, 95), breeze(0, 0.55, 0.45, 250, 1100)],
  // 進戰鬥：一陣風捲起來，最後兩聲竹子「叩叩」
  encounter: [swoosh(0, 0.42, 0.9, 350, 1200, 2600, 0.9), breeze(0, 0.4, 0.35, 300, 1500), ...wood(880, 0.34, 0.26), ...wood(1180, 0.41, 0.22)],
  // v0.5 地圖上幫忙。坍方的石頭滾開：低低的悶響＋幾顆石頭碰在一起（低的木頭音）
  rumble: [noise({ filter: 'lowpass', freq: 160, to: 90, dur: 0.5, vol: 0.7, attack: 0.06 }), ...wood(190, 0.08, 0.35), ...wood(240, 0.2, 0.3), ...wood(170, 0.33, 0.32)],
  // 山泉湧出來：水聲（帶通噪音往下）＋三滴水（短的高音往上滑）
  splash: [
    noise({ filter: 'bandpass', freq: 1800, to: 700, q: 0.9, dur: 0.38, vol: 0.45, attack: 0.03 }),
    ...[0.05, 0.16, 0.27].map((t, i) => tone({ type: 'sine', from: 900 + i * 220, to: 1500 + i * 260, at: t, dur: 0.06, vol: 0.22, attack: 0.005 })),
  ],
  // 竹竿扶起來：竹子嘎吱兩聲往上，最後輕輕敲一下
  creak: [
    tone({ type: 'triangle', from: 210, to: 260, dur: 0.18, vol: 0.18, attack: 0.04 }), tone({ type: 'triangle', from: 240, to: 300, at: 0.2, dur: 0.18, vol: 0.18, attack: 0.04 }),
    ...wood(520, 0.42, 0.32),
  ],
  // 漁港的警鐘（v0.5）：銅鐘噹—噹兩下，低一點、餘音長一點（不要像風鈴）
  alarm: [...bell(493.9, 0, 0.3, 0.55), ...bell(493.9, 0.5, 0.24, 0.5)],
  // 風颱仔的大風（v1.0）：低的呼呼聲＋一陣掃過去的風
  // 老式電話響：兩個音很快地交替（一聲「鈴——」約 0.8 秒）
  ring: Array.from({ length: 16 }, (_, i) => tone({ type: 'sine', from: i % 2 ? 1180 : 1420, at: i * 0.05, dur: 0.05, vol: 0.16, attack: 0.004 })),
  gust: [breeze(0, 0.95, 0.6, 160, 700), breeze(0.12, 0.75, 0.5, 300, 1300), swoosh(0.05, 0.62, 0.8, 300, 1300, 500, 1.0)],
  // v1.1 旁白的音效（說話聲試做，docs/design/v11_旁白音效與配音.md）
  // 停電：開關「啪」一聲，冰箱、日光燈的嗡嗡聲往下掉、停掉
  powerOut: [
    noise({ filter: 'highpass', freq: 2500, dur: 0.02, vol: 0.7, attack: 0.001 }),
    ...wood(900, 0.004, 0.22),
    tone({ type: 'sine', from: 118, to: 62, at: 0.03, dur: 0.95, vol: 0.2, attack: 0.005 }),
    tone({ type: 'triangle', from: 236, to: 124, at: 0.03, dur: 0.7, vol: 0.07, attack: 0.005 }),
  ],
  // 碗放到桌上（悶悶的「叩」），湯匙碰碗兩下（瓷器：不和諧的高泛音、很快停）
  bowl: [
    ...pat(0, 0.8, 170),
    modal({ f: 2350, at: 0.16, vol: 0.55, hard: 0.6, modes: [[1, 1, 0.22], [2.32, 0.45, 0.12], [4.17, 0.2, 0.06]] }),
    modal({ f: 2350, at: 0.34, vol: 0.38, hard: 0.6, modes: [[1, 1, 0.18], [2.32, 0.4, 0.1], [4.17, 0.18, 0.05]] }),
  ],
  // 收音機的沙沙聲：中頻的噪音，中間夾幾下劈啪
  // （Gemini 盲聽：只有沙沙聲像在揉塑膠袋；加一聲轉台的「咻—」才像收音機）
  static: [
    noise({ filter: 'bandpass', freq: 2600, to: 1900, q: 0.5, dur: 1.4, vol: 0.32, attack: 0.08 }),
    tone({ type: 'sine', from: 2400, to: 700, at: 0.05, dur: 0.55, vol: 0.05, attack: 0.03 }),
    ...[0.12, 0.31, 0.47, 0.8, 1.05].map((at, i) => noise({ filter: 'highpass', freq: 3000, at, dur: 0.012, vol: 0.35 - i * 0.04, attack: 0.001 })),
  ],
  // 拿起話筒：塑膠「喀」一聲，掛勾彈起來
  pickup: [
    ...wood(620, 0, 0.4),
    noise({ filter: 'bandpass', freq: 1800, q: 1.2, dur: 0.04, vol: 0.4, attack: 0.002 }),
    ...wood(1250, 0.09, 0.22),
  ],
  // 升級：木琴快速往上五個音＋風鈴
  // 肉球揮過去：很短、偏高的「咻」，最後輕輕一拍（是在玩，不是抓）
  swipe: [swoosh(0, 0.12, 0.55, 900, 2600, 1500, 1.4), ...pat(0.1, 0.35, 190)],
  // 半夜暴衝：一串快快的小腳步（木頭地板上「噠噠噠」），越來越近
  scramble: [...[0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35].flatMap((t, i) => wood(i % 2 ? 620 : 540, t, 0.12 + i * 0.025)), swoosh(0.05, 0.4, 0.4, 400, 1400, 700, 0.9)],
  // 伸懶腰：慢慢往上滑的柔和聲音，最後放鬆
  stretch: [tone({ type: 'sine', from: 330, to: 520, dur: 0.5, vol: 0.18, attack: 0.25 }), tone({ type: 'sine', from: 660, to: 1040, dur: 0.5, vol: 0.06, attack: 0.25 }), ...marimba(G4, 0.5, 0.2, 0.2)],
  // 翻肚撒嬌：兩聲軟軟往上的鈴
  cute: [...bell(E6, 0, 0.18, 0.3), ...bell(G5 * 2, 0.14, 0.2, 0.4)],
  levelup: [...marimba(C5, 0, 0.3, 0.18), ...marimba(D5, 0.06, 0.3, 0.18), ...marimba(E5, 0.12, 0.3, 0.18), ...marimba(G5, 0.18, 0.3, 0.18), ...marimba(A5, 0.24, 0.36, 0.4), ...bell(E6, 0.27, 0.16, 0.45)],
};

let noiseBuf: AudioBuffer | null = null;
function noiseBuffer(c: BaseAudioContext) {
  if (noiseBuf && noiseBuf.sampleRate === c.sampleRate) return noiseBuf;
  noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noiseBuf;
}

/** 敲擊（半個正弦波）的面積：秒 × 0.85 × 2/π */
const strikeArea = (ms: number) => (ms / 1000) * 0.85 * (2 / Math.PI);
const strikes = new WeakMap<BaseAudioContext, Map<number, AudioBuffer>>();
function strike(c: BaseAudioContext, ms: number) {
  let m = strikes.get(c);
  if (!m) strikes.set(c, (m = new Map()));
  let b = m.get(ms);
  if (b) return b;
  const n = Math.max(2, Math.round((c.sampleRate * ms) / 1000));
  b = c.createBuffer(1, n, c.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.sin((Math.PI * i) / (n - 1)) * 0.85 + (Math.random() * 2 - 1) * 0.15;
  m.set(ms, b);
  return b;
}

/** 起音很快、往下淡掉的音量包絡 */
function envelope(c: BaseAudioContext, t0: number, vol: number, dur: number, attack = 0.004) {
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  return g;
}

/** 一點點房間殘響：每個音訊環境做一次，音效乾聲直接出去、另外送一點進殘響 */
const rooms = new WeakMap<BaseAudioContext, AudioNode>();
function room(c: BaseAudioContext, dst: AudioNode) {
  let input = rooms.get(c);
  if (input) return input;
  const len = Math.floor(c.sampleRate * 0.45);
  const ir = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    let prev = 0;
    for (let i = 0; i < len; i++) {
      const v = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
      prev = prev * 0.6 + v * 0.4; // 高頻少一點，聽起來像木頭房間
      d[i] = prev;
    }
  }
  const conv = c.createConvolver();
  conv.buffer = ir;
  const wet = c.createGain();
  wet.gain.value = 0.16;
  const mix = c.createGain();
  mix.connect(dst);
  mix.connect(conv).connect(wet).connect(dst);
  rooms.set(c, mix);
  input = mix;
  return input;
}

/** 合成一個音效。每次有自己的音量節點，接到共用的殘響前面（以前把 vol 的節點當輸出傳給 room()，殘響只認第一次的輸出，之後的音量都沒效，v1.1 Codex review） */
function play(c: BaseAudioContext, out: AudioNode, parts: Part[], vol = 1) {
  const dst = c.createGain();
  dst.gain.value = vol;
  dst.connect(room(c, out));
  const now = c.currentTime + 0.01;
  for (const p of parts) {
    const t0 = now + (p.at ?? 0);
    if (p.k === 'tone') {
      const o = c.createOscillator();
      o.type = p.type;
      o.frequency.setValueAtTime(p.from, t0);
      if (p.to) o.frequency.exponentialRampToValueAtTime(p.to, t0 + p.dur);
      o.connect(envelope(c, t0, p.vol * MASTER, p.dur, p.attack)).connect(dst);
      o.start(t0);
      o.stop(t0 + p.dur + 0.03);
    } else if (p.k === 'noise') {
      const s = c.createBufferSource();
      s.buffer = noiseBuffer(c);
      const f = c.createBiquadFilter();
      f.type = p.filter;
      f.frequency.setValueAtTime(p.freq, t0);
      if (p.via) f.frequency.exponentialRampToValueAtTime(p.via, t0 + p.dur * 0.5);
      if (p.to) f.frequency.exponentialRampToValueAtTime(p.to, t0 + p.dur);
      if (p.q) f.Q.value = p.q;
      s.connect(f).connect(envelope(c, t0, p.vol * MASTER, p.dur, p.attack)).connect(dst);
      s.start(t0);
      s.stop(t0 + p.dur + 0.03);
    } else {
      // 敲一下：很短的半個正弦波（硬一點的槌子就短一點、亮一點）＋一點點噪音
      const src = c.createBufferSource();
      src.buffer = strike(c, p.hard ?? 1);
      for (const [ratio, gain, ring] of p.modes) {
        const fr = p.f * ratio;
        if (fr >= c.sampleRate / 2.2) continue;
        const bp = c.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = fr;
        bp.Q.value = Math.max(1, Math.PI * fr * ring); // 共鳴越尖、響越久
        const g = c.createGain();
        // 共鳴器被很短的敲擊敲一下，振幅大約是 2 ÷ 餘音秒數 × 敲擊面積；除掉它，vol 就是這個音的振幅
        g.gain.value = (p.vol * gain * MASTER * ring) / (2 * strikeArea(p.hard ?? 1));
        src.connect(bp).connect(g).connect(dst);
      }
      src.start(t0);
    }
  }
  return dst;
}

const noop = () => {};

/** 最近放過的音效（自動試玩看得到；不出聲的環境也會記） */
export const sfxLog: string[] = [];

/** 放一個音效。靜音、瀏覽器不支援 Web Audio、還沒解鎖時安靜跳過。vol：音量倍率（遠處的警鐘小聲一點）。
 * 回傳停掉它的函式（說話聲換句時，上一句的收音機沙沙聲要一起停，v1.1 Codex review） */
export function sfx(scene: Phaser.Scene, name: Sfx, vol = 1): () => void {
  sfxLog.push(name);
  if (sfxLog.length > 30) sfxLog.shift();
  if (music.muted) return noop;
  logAudio(name, vol);
  const sm = scene.sound as Phaser.Sound.WebAudioSoundManager;
  const c = (sm as unknown as { context?: AudioContext }).context;
  if (!c || c.state !== 'running') return noop;
  const dst = (sm as unknown as { destination?: AudioNode }).destination ?? c.destination;
  try {
    const bus = play(c, dst, BANK[name], vol);
    const seconds = Math.max(...BANK[name].map(partEnd)) + 0.5;
    const off = () => { try { bus.disconnect(); } catch { /* 已經斷了 */ } };
    const timer = setTimeout(off, seconds * 1000);
    return () => {
      clearTimeout(timer);
      try { bus.gain.setTargetAtTime(0, c.currentTime, 0.02); } catch { /* 少數瀏覽器 */ }
      setTimeout(off, 150);
    };
  } catch { /* 少數瀏覽器不支援某個參數：不出聲就好 */ }
  return noop;
}

export const SFX_NAMES = Object.keys(BANK) as Sfx[];

/** 一段聲音大概響到第幾秒（共鳴器：最長的餘音 ×3，大約小了 26 dB） */
const partEnd = (p: Part) => (p.at ?? 0) + (p.k === 'modal' ? Math.max(...p.modes.map((m) => m[2])) * 3 : p.dur);

/** 檢查用：在不出聲的音訊環境裡合成一次，量最大音量和平均音量（自動測試確認每個音效有聲音、不會爆音） */
export async function measureSfx(name: Sfx) {
  const parts = BANK[name];
  const seconds = Math.max(...parts.map(partEnd)) + 0.4; // 多留殘響的尾巴
  const rate = 44100;
  const c = new OfflineAudioContext(1, Math.ceil(rate * seconds), rate);
  play(c, c.destination, parts);
  const d = (await c.startRendering()).getChannelData(0);
  let peak = 0, sum = 0;
  for (let i = 0; i < d.length; i++) { const v = Math.abs(d[i]); if (v > peak) peak = v; sum += d[i] * d[i]; }
  return { peak, rms: Math.sqrt(sum / d.length), seconds };
}

/** 檢查用：合成成 16-bit WAV（給試玩員聽） */
export async function sfxWav(name: Sfx) {
  const parts = BANK[name];
  const seconds = Math.max(...parts.map(partEnd)) + 0.4; // 多留殘響的尾巴
  const rate = 44100;
  const c = new OfflineAudioContext(1, Math.ceil(rate * seconds), rate);
  play(c, c.destination, parts);
  const d = (await c.startRendering()).getChannelData(0);
  const buf = new DataView(new ArrayBuffer(44 + d.length * 2));
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) buf.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); buf.setUint32(4, 36 + d.length * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  buf.setUint32(16, 16, true); buf.setUint16(20, 1, true); buf.setUint16(22, 1, true);
  buf.setUint32(24, rate, true); buf.setUint32(28, rate * 2, true); buf.setUint16(32, 2, true); buf.setUint16(34, 16, true);
  str(36, 'data'); buf.setUint32(40, d.length * 2, true);
  for (let i = 0; i < d.length; i++) buf.setInt16(44 + i * 2, Math.max(-1, Math.min(1, d[i])) * 32767, true);
  let bin = '';
  const bytes = new Uint8Array(buf.buffer);
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}
