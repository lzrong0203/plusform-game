// 讓這一頁不從喇叭出聲（測試、錄影用；12/09 Steve：「測試可以不要有聲音嗎？」）。
// 每一頁開頭先跑（context.addInitScript({ path })），遊戲照常播、照常記錄，只是聲音接到音量 0 的節點。
// Chromium 另外用 --mute-audio（tools/play/quiet.mjs、playwright.config.ts）；WebKit 沒有這個開關，靠這支。
// 只動即時播放的 AudioContext：OfflineAudioContext（錄影離線合成音效、風雨聲的 wav，自動測試量音量）不能被靜音。
(() => {
  const muteNodes = new WeakMap();
  for (const C of [window.AudioContext, window.webkitAudioContext]) {
    if (!C) continue;
    const base = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(C.prototype), 'destination')
      ?? Object.getOwnPropertyDescriptor(C.prototype, 'destination');
    if (!base?.get) continue;
    Object.defineProperty(C.prototype, 'destination', {
      configurable: true,
      get() {
        let g = muteNodes.get(this);
        if (!g) {
          g = this.createGain();
          g.gain.value = 0;
          g.connect(base.get.call(this));
          muteNodes.set(this, g);
        }
        return g;
      },
    });
  }
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (...a) { this.muted = true; return play.apply(this, a); };
})();
