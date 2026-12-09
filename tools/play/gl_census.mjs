// 統計遊戲往 WebGL 送了多少東西：每張貼圖的大小、render target、緩衝區；找 GPU 記憶體花在哪
import { webkit, chromium, devices } from 'playwright';
import { launchQuiet } from './quiet.mjs'; // 不出聲（12/09 Steve）
const url = process.argv[2] ?? 'http://localhost:5189/';
const engine = process.argv[3] === 'chromium' ? chromium : webkit;
const b = await launchQuiet(engine);
const ctx = await b.newContext({ ...devices[process.env.DEV ?? (engine === webkit ? 'iPhone 13 landscape' : 'Pixel 7 landscape')] });
await ctx.addInitScript(() => {
  const C = (window.__gl = { tex: new Map(), rb: 0, buf: 0, ctxs: [], uploads: 0, big: [] });
  const og = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, attrs) {
    const r = og.call(this, type, attrs);
    if (/webgl/.test(type) && r && !C.ctxs.includes(this)) { C.ctxs.push(this); C.attrs = JSON.stringify(r.getContextAttributes()); C.ver = type; }
    return r;
  };
  for (const P of [window.WebGLRenderingContext?.prototype, window.WebGL2RenderingContext?.prototype].filter(Boolean)) {
    const bound = new WeakMap();
    const obt = P.bindTexture;
    P.bindTexture = function (t, tex) { this.__cur = tex; return obt.call(this, t, tex); };
    const oti = P.texImage2D;
    P.texImage2D = function (...a) {
      let w, h;
      if (a.length >= 8) { w = a[3]; h = a[4]; } else { const s = a[5]; w = s?.naturalWidth || s?.videoWidth || s?.width; h = s?.naturalHeight || s?.videoHeight || s?.height; }
      if (this.__cur) { C.tex.set(this.__cur, w * h * 4); C.uploads++; if (w * h * 4 > 8e6) C.big.push(`${w}x${h}${a.length >= 8 && !a[8] ? '(空)' : ''}`); }
      return oti.apply(this, a);
    };
    const orb = P.renderbufferStorage;
    P.renderbufferStorage = function (t, f, w, h) { C.rb += w * h * 4; C.big.push(`rb ${Math.round(w)}x${h}`); if (w * h > 1e6) { const st = new Error().stack.split('\n').slice(1, 9).map((l) => l.replace(/https?:\/\/[^ ]*\//, '').trim()).join(' < '); (C.stacks ??= {})[st] = (C.stacks[st] ?? 0) + 1; } return orb.call(this, t, f, w, h); };
    if (P.renderbufferStorageMultisample) { const om = P.renderbufferStorageMultisample; P.renderbufferStorageMultisample = function (t, s, f, w, h) { C.rb += w * h * 4 * s; C.big.push(`msaa${s} ${w}x${h}`); return om.call(this, t, s, f, w, h); }; }
    const obd = P.bufferData;
    P.bufferData = function (t, d, u) { C.buf += typeof d === 'number' ? d : d?.byteLength ?? 0; return obd.call(this, t, d, u); };
    const odt = P.deleteTexture;
    P.deleteTexture = function (tex) { C.tex.delete(tex); return odt.call(this, tex); };
  }
});
const p = await ctx.newPage();
const report = async (label) => console.log(label, await p.evaluate(() => { const C = window.__gl; let t = 0; for (const v of C.tex.values()) t += v; return JSON.stringify({ ctxs: C.ctxs.length, ver: C.ver, attrs: C.attrs, texLive: C.tex.size, texMB: Math.round(t / 1e6), uploads: C.uploads, rbMB: Math.round(C.rb / 1e6), bufMB: Math.round(C.buf / 1e6), canvas: C.ctxs.map((c) => `${c.width}x${c.height}`), big: Object.entries(C.big.reduce((m, k) => (m[k] = (m[k] ?? 0) + 1, m), {})).filter(([k]) => /\d{4}/.test(k)), stacks: C.stacks }); }));
await p.goto(url, { waitUntil: 'load' });
await p.waitForTimeout(5000);
await report('LOAD');
await p.locator('.start button').first().tap({ timeout: 8000 }).catch(() => {});
await p.waitForTimeout(5000);
await report('TITLE');
await b.close();
