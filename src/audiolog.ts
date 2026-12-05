// 實際放出來的音效和說話聲，記下時間（performance.now()）。
// 錄影用：Playwright 錄影沒有聲音，tools/play/record.mjs 每 0.1 秒來收一次，錄完 finish_recording.py 照時間把聲音合回影片。
// k：音效名字或 vo_<id>；說話聲被下一句打斷時記一筆 stop:vo_<id>。v：音量倍率。最多留 400 筆，沒人收就丟舊的。
export interface AudioEvent { t: number; k: string; v: number }
export const audioEvents: AudioEvent[] = [];
export function logAudio(k: string, v = 1) {
  audioEvents.push({ t: performance.now(), k, v });
  if (audioEvents.length > 400) audioEvents.shift();
}
