// 背景音樂：每張地圖、戰鬥各一首，換場景時接著放或換曲。可以在選單關掉（記在瀏覽器）。
// 手機瀏覽器要使用者先點一下才能出聲，Phaser 會在第一次點擊時自動解鎖。
import Phaser from 'phaser';

const KEY = 'plusform-muted';
let current: Phaser.Sound.BaseSound | null = null;
let currentKey = '';

export const music = {
  get muted() {
    try { return localStorage.getItem(KEY) === '1'; } catch { return false; }
  },
  setMuted(scene: Phaser.Scene, v: boolean) {
    try { localStorage.setItem(KEY, v ? '1' : '0'); } catch { /* 無痕模式 */ }
    if (v) current?.pause();
    else if (current) { if (current.isPaused) current.resume(); else if (!current.isPlaying) current.play(); }
    else if (currentKey) { const k = currentKey; currentKey = ''; this.play(scene, k); }
  },
  /** 換曲（同一首就繼續放，不重頭） */
  play(scene: Phaser.Scene, key: string | undefined, volume = 0.45) {
    if (!key || key === currentKey) return;
    current?.stop();
    current?.destroy();
    current = null;
    currentKey = key;
    if (!scene.cache.audio.exists(key)) return; // 還沒做好的曲子先安靜
    current = scene.sound.add(key, { loop: true, volume });
    if (!this.muted) current.play();
  },
  get playing() {
    return currentKey;
  },
};
