// 風雨的環境音：一直在背後響、壓在配樂下面（v1.1.11 盲測 Gemini 963 秒：燈塔頂狂風暴雨，聽起來只有配樂）。
// 全部用 Web Audio 現場合成，不用錄音檔：
// - 風：低沉的棕色噪音過帶通濾波，濾波的中心頻率和音量各被一個很慢的波帶著走，一陣大一陣小；風大時再加一點呼嘯
// - 雨：白噪音只留高頻的「沙」
// - 在室內：整個再過一道低通，像隔著牆聽
// 跟配樂一樣跨場景接著響（地圖 → 戰鬥 → 地圖不中斷），換強度時慢慢滑過去。靜音、說話時壓小都跟配樂一起。
// 錄影沒有聲音：每次換強度記一筆 amb:<名字>（src/audiolog.ts），tools/play/finish_recording.py 照時間合回去。

import Phaser from 'phaser';
import { logAudio } from './audiolog';

export type AmbienceName = 'none' | 'breeze' | 'drizzle' | 'indoor' | 'storm' | 'rain';

interface Preset {
  /** 風的音量 */
  wind: number;
  /** 風大時的呼嘯（高一點、窄一點的那層）音量 */
  howl: number;
  /** 雨的音量 */
  rain: number;
  /** 整體低通（Hz）：室內低、室外高 */
  lp: number;
}

/** 音量是乘在遊戲聲音總輸出上的倍率。量過（ffmpeg ebur128，__pf.ambWav 的 wav）：配樂乘 0.45 以後約 -25 LUFS。
 *  12/10 v1.1.31：燈塔頂 -33.5（比配樂小 8 dB；原本 -30.5，三次盲測說太大）、走回家的大雨 -34.3、
 *  漁港細雨 -36.6、燈塔裡 -37.2、起風 -44.6 */
export const AMBIENCE: Record<Exclude<AmbienceName, 'none'>, Preset> = {
  // 颱風前一晚（中場）在阿嬤家門口：配樂停掉，只剩起風的聲音，還沒下雨（v1.1.25 盲測 Gemini 302–326 秒：吃鹹粥、看颱風新聞時還在放白天村子的輕快配樂）
  breeze: { wind: 0.09, howl: 0, rain: 0, lp: 3500 },
  // 第二天的漁港：開始飄細雨，風也起來了
  drizzle: { wind: 0.0979, howl: 0, rain: 0.0179, lp: 7000 },
  // 燈塔裡：外面的風雨隔著牆，悶悶的；陣風時呼嘯
  // v1.1.31 整體乘 0.7（-3 dB）：燈塔頂收掉高頻、調小以後還要比這裡大
  indoor: { wind: 0.189, howl: 0.0395, rain: 0.0107, lp: 900 },
  // 燈塔頂、陽台上送它回去：最大
  // v1.1.31 lp 9000 → 4000：Gemini 三次盲測（v1.1.25、v1.1.29、v1.1.30 第一名）都說最後一場的風雨聲太大、刺耳，蓋過配樂。
  // 收掉嘶嘶的高頻（手機喇叭低音出不來，高頻最刺），整體再乘 0.85。響度 -30.5 → 約 -33.5 LUFS（比配樂小 8 dB）
  storm: { wind: 0.171, howl: 0.0593, rain: 0.0262, lp: 4000 },
  // 送它回去以後走回家、颱風夜：大雨
  // v1.1.31 跟燈塔頂一起乘 0.85，還是比燈塔頂小
  rain: { wind: 0.0707, howl: 0.0147, rain: 0.0262, lp: 6000 },
};

/** 換強度滑過去的時間常數（秒） */
const GLIDE = 0.6;
const DUCK = 0.5;

interface Graph {
  out: GainNode;
  wind: GainNode;
  howl: GainNode;
  rain: GainNode;
  lp: BiquadFilterNode;
  stoppers: AudioScheduledSourceNode[];
}

/** 亂數（每次一樣，錄影和遊戲裡聽到的是同一段） */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

/**
 * 會循環的聲音：多生一小段，頭尾交叉淡化，接縫不會「啪」一聲。
 * 第一版 5–7 秒一圈，Gemini 盲聽在第 6、10、15、20 秒聽出「規律重複的循環」：拉長到 11–19 秒。
 * 風只有低頻，用低取樣率（11025 Hz）存，記憶體小很多（三段合起來約 3 MB）。
 * kind：brown 低沉的風；white 白噪音
 */
function loopBuffer(c: BaseAudioContext, seconds: number, rate: number, kind: 'brown' | 'white', seed: number) {
  const n = Math.floor(rate * seconds), m = Math.floor(rate * 0.4);
  const x = new Float32Array(n + m);
  const r = rng(seed);
  {
    let last = 0;
    for (let i = 0; i < n + m; i++) {
      const w = r() * 2 - 1;
      if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; x[i] = last * 3.5; } else x[i] = w;
    }
  }
  const b = c.createBuffer(1, n, rate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = i < m ? x[i] * (i / m) + x[n + i] * (1 - i / m) : x[i];
  return b;
}

/** 很慢的波：接到一個或幾個參數上（各自的深度），讓它們在原本的值附近一起上下走。phase：晚幾個週期開始 */
function lfo(c: BaseAudioContext, hz: number, targets: [AudioParam, number][], phase: number, starts: Start[]) {
  const o = c.createOscillator();
  o.frequency.value = hz;
  for (const [t, depth] of targets) {
    const g = c.createGain();
    g.gain.value = depth;
    o.connect(g).connect(t);
  }
  starts.push({ node: o, at: phase / hz });
}

/** 建好以後才一起開始的聲源 */
interface Start { node: AudioScheduledSourceNode; at: number }

function build(c: BaseAudioContext, dst: AudioNode): Graph {
  const starts: Start[] = [];
  const out = c.createGain();
  out.gain.value = 1;
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass'; lp.frequency.value = 9000; lp.Q.value = 0.5;
  lp.connect(out);

  // 風：棕色噪音 → 帶通（中心 380 Hz）→ 音量一陣一陣
  const windSrc = c.createBufferSource();
  windSrc.buffer = loopBuffer(c, 19.3, 11025, 'brown', 11); windSrc.loop = true;
  const bp = c.createBiquadFilter();
  bp.type = 'bandpass'; bp.frequency.value = 380; bp.Q.value = 0.7;
  // 50 Hz 以下手機放不出來，只會吃掉音量：切掉
  const low = c.createBiquadFilter(); low.type = 'highpass'; low.frequency.value = 90; low.Q.value = 0.5;
  const wind = c.createGain(); wind.gain.value = 0;
  // 一陣一陣：風和呼嘯先各自調音量，再一起過這一層。
  // 第一版兩個波、週期 9 秒和 23 秒，Gemini 盲聽說像海浪、像規律的循環：改成三個對不上的週期（7.3、17、32 秒），
  // 而且風越大音越高（同一個波也推濾波的中心頻率），真的風是這樣
  const gust = c.createGain(); gust.gain.value = 1;
  const howl = c.createGain(); howl.gain.value = 0;
  const hbp = c.createBiquadFilter();
  hbp.type = 'bandpass'; hbp.frequency.value = 900; hbp.Q.value = 5;
  lfo(c, 0.137, [[gust.gain, 0.4], [bp.frequency, 110], [hbp.frequency, 260]], 0.3, starts);
  lfo(c, 0.059, [[gust.gain, 0.28], [bp.frequency, 80], [hbp.frequency, 180]], 0.7, starts);
  lfo(c, 0.031, [[gust.gain, 0.2], [bp.frequency, 50]], 0.1, starts);
  gust.connect(lp);
  windSrc.connect(bp).connect(low).connect(wind).connect(gust);
  starts.push({ node: windSrc, at: 0 });

  // 呼嘯：白噪音 → 窄帶通（900 Hz，跟著陣風往上），一樣過陣風那層
  const howlSrc = c.createBufferSource();
  howlSrc.buffer = loopBuffer(c, 13.7, 11025, 'white', 23); howlSrc.loop = true;
  howlSrc.connect(hbp).connect(howl).connect(gust);

  // 雨：白噪音只留高頻（第一版的做法，循環拉長到 11 秒）。
  // 試過兩種「一顆一顆的雨滴」：脈衝版 Gemini 聽成電視沒訊號、短音版聽成蟲鳴和機器；成對比較（A/B 對調各一次）兩次都選這個
  const rainSrc = c.createBufferSource();
  rainSrc.buffer = loopBuffer(c, 11.3, 24000, 'white', 37); rainSrc.loop = true;
  const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1800; hp.Q.value = 0.5;
  const rlp = c.createBiquadFilter(); rlp.type = 'lowpass'; rlp.frequency.value = 9500; rlp.Q.value = 0.5;
  const rain = c.createGain(); rain.gain.value = 0;
  rainSrc.connect(hp).connect(rlp).connect(rain).connect(lp);
  starts.push({ node: rainSrc, at: 0 }, { node: howlSrc, at: 0 });

  // 全部建好了才接上喇叭、開始響；開到一半失敗就把開了的停掉
  const stoppers: AudioScheduledSourceNode[] = [];
  try {
    for (const st of starts) { st.node.start(c.currentTime + st.at); stoppers.push(st.node); }
    out.connect(dst);
  } catch (e) {
    for (const n of stoppers) { try { n.stop(); } catch { /* 已經停了 */ } }
    try { out.disconnect(); } catch { /* */ }
    throw e;
  }
  return { out, wind, howl, rain, lp, stoppers };
}

/** 把某個強度設上去：glide 是滑過去的時間常數（秒），0 就直接設 */
function apply(c: BaseAudioContext, g: Graph, name: AmbienceName, glide: number) {
  const p = name === 'none' ? { wind: 0, howl: 0, rain: 0, lp: 9000 } : AMBIENCE[name];
  const t = c.currentTime;
  const set = (a: AudioParam, v: number) => { if (glide > 0) { a.cancelScheduledValues(t); a.setTargetAtTime(v, t, glide); } else a.value = v; };
  set(g.wind.gain, p.wind); set(g.howl.gain, p.howl); set(g.rain.gain, p.rain); set(g.lp.frequency, p.lp);
}

let graph: Graph | null = null;
let ctxRef: AudioContext | null = null;
let current: AmbienceName = 'none';
let muted = false;
let ducked = false;
let stopTimer: ReturnType<typeof setTimeout> | null = null;

/** 停掉一組節點 */
function drop(g: Graph) {
  for (const n of g.stoppers) { try { n.stop(); } catch { /* 已經停了 */ } }
  try { g.out.disconnect(); } catch { /* */ }
}

function outLevel() { return muted ? 0 : ducked ? DUCK : 1; }

export const ambience = {
  /** 換強度（同一個就不動）。'none' 慢慢收掉，收完把節點停掉 */
  set(scene: Phaser.Scene, name: AmbienceName) {
    const sm = scene.sound as Phaser.Sound.WebAudioSoundManager;
    const c = (sm as unknown as { context?: AudioContext }).context ?? null;
    // 同一個強度：同一個 context、節點也還在才略過（context 被換掉時要在新的上面重建；Codex review v1.1.12 第 3 點）
    if (name === current && (name === 'none' || !c || (graph && ctxRef === c))) return;
    if (name !== current) logAudio(`amb:${name}`, 1);
    current = name;
    if (!c) return; // 不支援 Web Audio：安靜
    if (stopTimer) { clearTimeout(stopTimer); stopTimer = null; }
    if (graph && ctxRef !== c) { drop(graph); graph = null; }
    if (name === 'none') {
      if (graph && ctxRef) {
        apply(ctxRef, graph, 'none', GLIDE);
        const g = graph;
        stopTimer = setTimeout(() => { drop(g); if (graph === g) graph = null; }, GLIDE * 6000);
      }
      return;
    }
    if (!graph || ctxRef !== c) {
      const dst = (sm as unknown as { destination?: AudioNode }).destination ?? c.destination;
      // 建不起來：安靜，下次換強度再試（current 改回 none，同一個強度再叫一次也會重試）
      try { graph = build(c, dst); ctxRef = c; } catch { graph = null; current = 'none'; return; }
      graph.out.gain.value = outLevel();
      apply(c, graph, 'none', 0);
    }
    apply(c, graph, name, GLIDE);
  },
  get name() { return current; },
  mute(v: boolean) {
    muted = v;
    if (graph && ctxRef) graph.out.gain.setTargetAtTime(outLevel(), ctxRef.currentTime, 0.05);
  },
  duck(v: boolean) {
    ducked = v;
    if (graph && ctxRef) graph.out.gain.setTargetAtTime(outLevel(), ctxRef.currentTime, 0.1);
  },
};

/** 檢查用：離線合成一段，量音量（跟配樂比） */
export async function measureAmbience(name: Exclude<AmbienceName, 'none'>, seconds = 20) {
  const rate = 44100;
  const c = new OfflineAudioContext(1, Math.ceil(rate * seconds), rate);
  const g = build(c, c.destination);
  apply(c, g, name, 0);
  const d = (await c.startRendering()).getChannelData(0);
  let peak = 0, sum = 0;
  for (let i = 0; i < d.length; i++) { const v = Math.abs(d[i]); if (v > peak) peak = v; sum += d[i] * d[i]; }
  return { peak, rms: Math.sqrt(sum / d.length) };
}

/** 錄影用：離線合成一段（16-bit WAV，base64），finish_recording.py 循環接起來 */
export async function ambienceWav(name: Exclude<AmbienceName, 'none'>, seconds = 40) {
  const rate = 48000;
  const c = new OfflineAudioContext(1, Math.ceil(rate * seconds), rate);
  const g = build(c, c.destination);
  apply(c, g, name, 0);
  const d = (await c.startRendering()).getChannelData(0);
  const buf = new DataView(new ArrayBuffer(44 + d.length * 2));
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) buf.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); buf.setUint32(4, 36 + d.length * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  buf.setUint32(16, 16, true); buf.setUint16(20, 1, true); buf.setUint16(22, 1, true); buf.setUint32(24, rate, true);
  buf.setUint32(28, rate * 2, true); buf.setUint16(32, 2, true); buf.setUint16(34, 16, true); str(36, 'data'); buf.setUint32(40, d.length * 2, true);
  for (let i = 0; i < d.length; i++) buf.setInt16(44 + i * 2, Math.max(-1, Math.min(1, d[i])) * 32767, true);
  let bin = '';
  const bytes = new Uint8Array(buf.buffer);
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
