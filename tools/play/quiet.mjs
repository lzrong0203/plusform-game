// 測試、錄影的瀏覽器一律不出聲（12/09 Steve：「測試可以不要有聲音嗎？」）。新寫的探查腳本也用這支開瀏覽器。
// 遊戲裡的配樂、音效照常跑、照常記錄（錄影的聲音是 finish_recording.py 事後照記錄合成的），只是不從喇叭出來。
// Chromium：--mute-audio；WebKit 沒有這個開關：每個 context 開頭跑 mute_audio.js。
import { fileURLToPath } from 'node:url';

export const MUTE_SCRIPT = fileURLToPath(new URL('./mute_audio.js', import.meta.url));

/** 開瀏覽器（不出聲）：用法跟 engine.launch(opts) 一樣，之後 newContext 開的每一頁都不出聲 */
export async function launchQuiet(engine, opts = {}) {
  const chromium = engine.name() === 'chromium';
  const b = await engine.launch({ ...opts, args: [...(opts.args ?? []), ...(chromium ? ['--mute-audio'] : [])] });
  if (!chromium) {
    const newContext = b.newContext.bind(b);
    b.newContext = async (o) => { const c = await newContext(o); await c.addInitScript({ path: MUTE_SCRIPT }); return c; };
  }
  return b;
}
