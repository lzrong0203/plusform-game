// 查 iPhone 打不開用（12/06）：每 0.5 秒記一次 WebKit 各程序的記憶體（footprint），看是開機一下子跳上去還是一直漲
import { webkit, devices } from 'playwright';
import { execSync } from 'node:child_process';
import { launchQuiet } from './quiet.mjs'; // 不出聲（12/09 Steve）
const url = process.argv[2];
const secs = +(process.argv[3] ?? 12);
const procs = () => execSync('ps -axo pid=,command=').toString().split('\n').filter((l) => /ms-playwright\/webkit/.test(l) && /GPU|WebContent/.test(l)).map((l) => { const [pid, ...c] = l.trim().split(/\s+/); return { pid: +pid, name: /GPU/.test(c.join(' ')) ? 'gpu' : 'web' }; });
const fp = (pid) => { try { const m = execSync(`footprint ${pid} 2>/dev/null`).toString().match(/Footprint:\s*([\d.]+)\s*(KB|MB|GB)/); return m ? +m[1] * (m[2] === 'GB' ? 1024 : m[2] === 'KB' ? 1 / 1024 : 1) : 0; } catch { return 0; } };
const b = await launchQuiet(webkit);
const ctx = await b.newContext({ ...devices[process.env.DEV ?? 'iPhone 13 landscape'], javaScriptEnabled: process.env.NOJS !== '1' });
if (process.env.NOAA === '1') await ctx.addInitScript(() => { const og = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, a) { return og.call(this, t, /webgl/.test(t) ? { ...(a || {}), antialias: false } : a); }; });
const p = await ctx.newPage();
const t0 = Date.now();
const rows = [];
const tick = () => { const r = { t: ((Date.now() - t0) / 1000).toFixed(1) }; for (const { pid, name } of procs()) r[name] = Math.round(fp(pid)); rows.push(r); };
const timer = setInterval(tick, 500);
await p.goto(url, { waitUntil: 'commit' });
await p.waitForTimeout(secs * 1000);
clearInterval(timer);
const scene = await p.evaluate(() => window.__pf?.scene?.()).catch(() => null);
console.log('TIMELINE', rows.filter((_, i) => i % 2 === 0).map((r) => `${r.t}s gpu${r.gpu ?? '-'} web${r.web ?? '-'}`).join(' | '), 'scene', scene);
await b.close();
