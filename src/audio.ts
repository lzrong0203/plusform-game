// 背景音樂：每張地圖、戰鬥各一首，換場景時接著放或換曲。可以在選單關掉（記在瀏覽器）。
// 一首約 1 MB，用到才下載（標題那首在 Boot 先載）。每首有 Opus 與 M4A 兩種，Phaser 挑瀏覽器能放的：
// Chrome／Android 用 Opus、iPhone 用 M4A，兩種循環接點都不會有 MP3 那種空白。
// 手機瀏覽器要使用者先點一下才能出聲，Phaser 會在第一次點擊時自動解鎖。
import Phaser from 'phaser';
import { session } from './session';
import { ambience } from './ambience';

const KEY = 'plusform-muted';
let current: Phaser.Sound.BaseSound | null = null;
let currentKey = '';
let volumeNow = 0.45;
/** 人物說話時配樂壓小（src/voice.ts） */
let ducked = false;
const DUCK = 0.4;

/**
 * 解開的曲子很大（48 kHz 立體聲，一首 21–35 MB；11 首全留著約 300 MB）：快取最多留 3 首
 * （現在這首、剛剛那首、預先下載的），更早的放掉，再用到就重新下載（瀏覽器有快取，很快）。
 * 12/05 iPhone Safari 一次載完全部的圖就「重複發生問題」；曲子一路累積到片尾也會撐爆（src/ui/lazy.ts）。
 */
const KEEP = 3;
const recent: string[] = [];
let gameRef: Phaser.Game | null = null;
function touch(game: Phaser.Game, key: string) {
  const i = recent.indexOf(key);
  if (i >= 0) recent.splice(i, 1);
  recent.push(key);
  for (let guard = 0; recent.length > KEEP && guard < 10; guard++) {
    const old = recent.shift()!;
    if (old === currentKey) { recent.push(old); continue; }
    game.sound.removeByKey(old);
    game.cache.audio.remove(old);
  }
}

/**
 * 曲子解完一放進快取就登記（v1.1.4 Codex review）：場景關掉時 Phaser 會拿掉那個場景載入器的監聽，
 * 可是還在解的曲子解完照樣放進全遊戲共用的快取，只靠 filecomplete 登記會漏掉、超過三首。
 */
function watch(game: Phaser.Game) {
  if (gameRef === game) return;
  gameRef = game;
  // 開頭就載好的（標題曲在 Boot 載）也登記，不然永遠不會被放掉
  for (const k of game.cache.audio.getKeys()) if (k.startsWith('bgm_')) touch(game, k);
  game.cache.audio.events.on('add', (_c: unknown, key: string) => { if (key.startsWith('bgm_')) touch(game, key); });
}

/** 測試用：快取裡現在有哪幾首（直接看快取，不是看登記） */
export const cachedTracks = () => (gameRef?.cache.audio.getKeys() ?? []).filter((k) => k.startsWith('bgm_'));

function start(scene: Phaser.Scene, key: string) {
  touch(scene.game, key);
  current?.stop();
  current?.destroy();
  current = scene.game.sound.add(key, { loop: true, volume: ducked ? volumeNow * DUCK : volumeNow });
  if (!music.muted) current.play();
}

/** 還沒下載的曲子：用這個場景的載入器下載，好了以後如果還是要放這首就開始放 */
function download(scene: Phaser.Scene, key: string, then?: () => void) {
  watch(scene.game);
  // 已經在快取：也算剛用過（v1.1.4 Codex review：預先下載的戰鬥曲沒更新順序，下一首地圖曲解完就把它擠掉）
  if (scene.cache.audio.exists(key)) { touch(scene.game, key); then?.(); return; }
  const urls = session.audio[key];
  if (!urls) return; // 這首還沒做：安靜
  scene.load.audio(key, urls);
  scene.load.once(`filecomplete-audio-${key}`, () => then?.());
  if (!scene.load.isLoading()) scene.load.start();
}

// 靜音記在記憶體；瀏覽器肯讓網頁存資料的話也記下來，下次打開還原
let mutedNow = (() => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } })();
ambience.mute(mutedNow);

export const music = {
  get muted() {
    return mutedNow;
  },
  setMuted(scene: Phaser.Scene, v: boolean) {
    mutedNow = v;
    ambience.mute(v);
    try { localStorage.setItem(KEY, v ? '1' : '0'); } catch { /* 無痕模式：只記在這次 */ }
    if (v) current?.pause();
    else if (current) { if (current.isPaused) current.resume(); else if (!current.isPlaying) current.play(); }
    else if (currentKey) { const k = currentKey; currentKey = ''; this.play(scene, k, volumeNow); }
  },
  /** 換曲（同一首就繼續放，不重頭） */
  play(scene: Phaser.Scene, key: string | undefined, volume = 0.45) {
    if (!key) return;
    if (key === currentKey) {
      // 同一首：在放就繼續放；還在下載（前一個場景關掉時下載可能被中斷）就用這個場景再要一次
      if (!current) download(scene, key, () => { if (currentKey === key && !current) start(scene, key); });
      return;
    }
    current?.stop();
    current?.destroy();
    current = null;
    currentKey = key;
    volumeNow = volume;
    watch(scene.game);
    if (scene.cache.audio.exists(key)) start(scene, key);
    else download(scene, key, () => { if (currentKey === key && !current) start(scene, key); });
  },
  /** 配樂慢慢收掉（中場那種只留環境音的段落）。下一次 play 不管哪一首都會重新開始放 */
  stop(scene: Phaser.Scene, ms = 1500) {
    const snd = current as Phaser.Sound.WebAudioSound | null;
    current = null;
    currentKey = '';
    if (!snd) return;
    scene.tweens.killTweensOf(snd);
    scene.tweens.add({ targets: snd, volume: 0, duration: ms, onComplete: () => { snd.stop(); snd.destroy(); } });
  },
  /** 先在背景下載下一首可能會用到的曲子 */
  prefetch(scene: Phaser.Scene, ...keys: string[]) {
    for (const k of keys) download(scene, k);
  },
  get playing() {
    return currentKey;
  },
  /** 人物說話時壓小、講完回來（0.25 秒滑過去，不要一下子跳） */
  duck(scene: Phaser.Scene | null, v: boolean) {
    if (ducked === v) return;
    ducked = v;
    ambience.duck(v);
    const snd = current as Phaser.Sound.WebAudioSound | null;
    if (!snd) return;
    // 講話的場景已經關掉（例如換到戰鬥）：沒有補間可以用，直接設回去（v1.1 Codex review：戰鬥配樂一直只剩四成）
    if (!scene) { snd.setVolume(v ? volumeNow * DUCK : volumeNow); return; }
    scene.tweens.killTweensOf(snd);
    scene.tweens.add({ targets: snd, volume: v ? volumeNow * DUCK : volumeNow, duration: 250 });
  },
};
