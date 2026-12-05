// 人物說話聲（v1.1 試做，docs/design/v11_旁白音效與配音.md）。
// 台詞原文 → 聲音檔、音效的對照在 src/data/voice.json，腳本不用改：對話框每換一句就來這裡查。
// 12/05 試聽後先收起來（docs/research/voice_listen_v11.md：字 0.8 秒出完、聲音要 8 秒；阿嬤不像七十歲）：
// 一般玩家聽不到；網址加 ?voice=1（?voice=taigi：阿嬤有兩句講台語）只在這次打開，留給之後有更合適的聲音時重測。
// 旁白音效（停電、碗筷、收音機、電話）不受影響，一直都會響。
// 聲音檔跟配樂一樣放 public/assets/game/audio/vo_<id>.{opus,m4a}，用到才下載；說話時配樂壓小一點。
import Phaser from 'phaser';
import { session } from './session';
import { music } from './audio';
import { sfx, type Sfx } from './sfx';
import { logAudio } from './audiolog';
import table from './data/voice.json';

interface VoiceLine { vo?: string; voTaigi?: string; sfx?: Sfx; sfxVol?: number; voDelay?: number }
type Mode = 'off' | 'on' | 'taigi';
const LINES = table.lines as Record<string, VoiceLine>;

/** 只認 1（開）、taigi（開，阿嬤講台語）；其他值當作沒寫（v1.1 Codex review：?voice=false 會被當成開） */
const asMode = (v: string | null): Mode | null => (v === '1' ? 'on' : v === 'taigi' ? 'taigi' : null);
const fromUrl = (() => { try { return asMode(new URLSearchParams(location.search).get('voice')); } catch { return null; } })();
// 試做期間記在瀏覽器的開關（v1.1–v1.1.1）清掉：打開過的人不會一直聽到
try { localStorage.removeItem('plusform-voice'); localStorage.removeItem('plusform-voice-joined'); } catch { /* 無痕 */ }
let mode: Mode = fromUrl ?? 'off';

/** 這句要念哪個檔：阿嬤講台語模式有台語版就用台語版 */
const pick = (v: VoiceLine) => (mode === 'taigi' && v.voTaigi) || v.vo;

let current: Phaser.Sound.BaseSound | null = null;
let currentKey = '';
let wanted = '';

let duckScene: Phaser.Scene | null = null;
/** 這句的音效（收音機沙沙聲有 1.4 秒）：換句時一起停 */
let stopSfx: () => void = () => {};

function stopNow() {
  wanted = '';
  stopSfx(); stopSfx = () => {};
  if (current) { if (current.isPlaying) logAudio(`stop:${currentKey}`, 0); current.stop(); current.destroy(); current = null; }
  if (currentKey) { currentKey = ''; music.duck(duckScene?.sys.isActive() ? duckScene : null, false); }
}

function start(scene: Phaser.Scene, key: string) {
  if (wanted !== key || music.muted) return;
  current = scene.game.sound.add(key, { volume: 0.9 });
  currentKey = key;
  duckScene = scene;
  music.duck(scene, true);
  current.once('complete', () => {
    if (currentKey !== key) return;
    current?.destroy(); current = null; currentKey = '';
    music.duck(scene.sys.isActive() ? scene : null, false);
  });
  current.play();
  logAudio(key, 0.9);
}

export const voice = {
  /** 選單要不要出現「說話聲」開關：只有這次用網址打開的人看得到 */
  get offered() { return fromUrl !== null; },
  get on() { return mode !== 'off'; },
  get mode() { return mode; },
  /** 選單的切換：關 → 開 → 開（阿嬤講台語）→ 關 */
  cycle() {
    mode = mode === 'off' ? 'on' : mode === 'on' ? 'taigi' : 'off';
    if (mode === 'off') stopNow();
  },
  /** 現在在講哪一句（自動試玩用） */
  get playing() { return currentKey; },
  /**
   * 對話框換到這一句：前一句還沒講完就停掉，這句有音效就響、有聲音（說話聲開著時）就講。
   * 旁白音效（停電、碗筷、收音機、電話）不管說話聲開不開都響：Steve 要的是旁白有音效，說話聲才是試做（12/05）
   */
  line(scene: Phaser.Scene, text: string) {
    stopNow();
    const v = LINES[text];
    if (!v) return;
    if (v.sfx) stopSfx = sfx(scene, v.sfx, v.sfxVol ?? 0.8);
    if (mode === 'off') return;
    const vo = pick(v);
    if (!vo) return;
    const key = `vo_${vo}`;
    const urls = session.audio[key];
    if (!urls) return;
    wanted = key;
    // 音效先響、隔一下才開始講（voDelay）；下載好了也要等到那個時間
    const at = scene.time.now + (v.voDelay ?? 0);
    const go = () => { const wait = at - scene.time.now; if (wait > 10) scene.time.delayedCall(wait, () => start(scene, key)); else start(scene, key); };
    if (scene.cache.audio.exists(key)) { go(); return; }
    scene.load.audio(key, urls);
    scene.load.once(`filecomplete-audio-${key}`, go);
    if (!scene.load.isLoading()) scene.load.start();
  },
  /** 對話框關掉 */
  stop() { stopNow(); },
  /** 這段腳本會用到的聲音先下載（開場、颱風夜開始時） */
  prefetch(scene: Phaser.Scene, lines: string[]) {
    if (mode === 'off') return;
    for (const l of lines) {
      const vo = LINES[l] && pick(LINES[l]); const key = vo && `vo_${vo}`;
      if (!key || scene.cache.audio.exists(key) || !session.audio[key]) continue;
      scene.load.audio(key, session.audio[key]);
    }
    if (!scene.load.isLoading()) scene.load.start();
  },
};
