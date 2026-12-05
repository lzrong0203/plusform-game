// 人物說話聲（v1.1 試做，docs/design/v11_旁白音效與配音.md）。
// 台詞原文 → 聲音檔、音效的對照在 src/data/voice.json，腳本不用改：對話框每換一句就來這裡查。
// 試做期間預設關：網址加 ?voice=1 打開，選單多一個「說話聲」開關（記在瀏覽器）。
// 聲音檔跟配樂一樣放 public/assets/game/audio/vo_<id>.{opus,m4a}，用到才下載；說話時配樂壓小一點。
import Phaser from 'phaser';
import { session } from './session';
import { music } from './audio';
import { sfx, type Sfx } from './sfx';
import table from './data/voice.json';

interface VoiceLine { vo?: string; sfx?: Sfx; sfxVol?: number; voDelay?: number }
const LINES = table.lines as Record<string, VoiceLine>;
const KEY = 'plusform-voice';

/** 網址有 ?voice（=1 開、=0 關）就照它，也記下來；沒有就看上次記的；都沒有：試做期間預設關 */
const fromUrl = (() => {
  try { const v = new URLSearchParams(location.search).get('voice'); return v === null ? null : v !== '0'; } catch { return null; }
})();
let on = (() => {
  if (fromUrl !== null) { try { localStorage.setItem(KEY, fromUrl ? '1' : '0'); } catch { /* 無痕 */ } return fromUrl; }
  try { return localStorage.getItem(KEY) === '1'; } catch { return false; }
})();

let current: Phaser.Sound.BaseSound | null = null;
let currentKey = '';
let wanted = '';

let duckScene: Phaser.Scene | null = null;

function stopNow() {
  wanted = '';
  if (current) { current.stop(); current.destroy(); current = null; }
  if (currentKey) { currentKey = ''; if (duckScene?.sys.isActive()) music.duck(duckScene, false); }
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
    if (scene.sys.isActive()) music.duck(scene, false);
  });
  current.play();
}

export const voice = {
  /** 選單要不要出現「說話聲」開關：試做期間只有打開過的人看得到 */
  get offered() { return fromUrl !== null || on; },
  get on() { return on; },
  setOn(v: boolean) {
    on = v;
    try { localStorage.setItem(KEY, v ? '1' : '0'); } catch { /* 無痕 */ }
    if (!v) stopNow();
  },
  /** 現在在講哪一句（自動試玩用） */
  get playing() { return currentKey; },
  /** 對話框換到這一句：前一句還沒講完就停掉，這句有聲音就講、有音效就響 */
  line(scene: Phaser.Scene, text: string) {
    stopNow();
    if (!on) return;
    const v = LINES[text];
    if (!v) return;
    if (v.sfx) sfx(scene, v.sfx, v.sfxVol ?? 0.8);
    if (!v.vo) return;
    const key = `vo_${v.vo}`;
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
    if (!on) return;
    for (const l of lines) {
      const vo = LINES[l]?.vo; const key = vo && `vo_${vo}`;
      if (!key || scene.cache.audio.exists(key) || !session.audio[key]) continue;
      scene.load.audio(key, session.audio[key]);
    }
    if (!scene.load.isLoading()) scene.load.start();
  },
};
