"""AI 盲測試玩（v1.0 起寫成工具；v0.2–v0.5 是臨時腳本）。同一份錄影，兩位試玩員：
- Gemini：看手機版面的全程錄影（有配樂）＋幾張原尺寸截圖，照 playtest_schema 回 JSON。
- Codex：看比較多張原尺寸截圖＋讀全部對話（tools/dump_dialogue.py 產生），回同一個格式。
不告訴試玩員上一版改了什麼；提示詞每一版自己寫（docs/research/playtest_prompt_<版>_{gemini,codex}.txt），
這支只負責：壓錄影、挑截圖、補上「截圖是第幾秒」、送出、存結果、印 Gemini 用量（記帳用）。

用法：.venv/bin/python tools/play/playtest.py <版，例 v10> <錄影資料夾（record.mjs 的輸出：raw.webm 旁邊有 log.json、shot_*.png）> <成品 mp4（有配樂）>
  [--only gemini|codex] [--gemini-stills 12] [--codex-stills 40]
輸出：docs/research/playtest_<版>_gemini.json、playtest_<版>_codex.json、dialogue_<版>.md
"""
import argparse, json, os, shutil, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
YT = Path(os.environ.get('YT_PROJ', Path.home() / 'Projects/youtube_proj'))
RES = ROOT / 'docs/research'
SCHEMA = RES / 'playtest_schema_v03_codex.json'  # additionalProperties false、全部必填：Gemini、Codex 都能用


def pick(shots, times, n):
    """七成名額給章節開頭（往後 4 秒，畫面已經出來；章節太多就平均挑），剩下的補在空最久的地方
    （最後一場、放線這種一個章節很長的段落）。照時間排序。
    v1.0 第一次跑時先挑前 n 個章節再截斷，Codex 只看到 734 秒、沒看到結尾。"""
    def near(t):
        return min(shots, key=lambda s: abs(s['t'] - t))
    m = max(1, round(n * 0.7))
    if len(times) > m:
        times = [times[round(k * (len(times) - 1) / max(1, m - 1))] for k in range(m)]
    chosen = []
    for t in times:
        s = near(t + 4)
        if s not in chosen: chosen.append(s)
    while len(chosen) < n:
        ts = sorted([shots[0]['t'] - 1] + [c['t'] for c in chosen] + [shots[-1]['t'] + 1])
        a, b = max(zip(ts, ts[1:]), key=lambda ab: ab[1] - ab[0])
        s = near((a + b) / 2)
        if s in chosen: break
        chosen.append(s)
    return sorted(chosen, key=lambda s: s['t'])


def shrink(mp4, out):
    """Gemini 直接收檔案（inline 上限約 20 MB）：640 寬、每秒 5 格、單聲道配樂"""
    subprocess.run(['nice', '-n', '10', 'ffmpeg', '-v', 'error', '-y', '-i', str(mp4), '-vf', 'scale=640:-2,fps=5',
                    '-c:v', 'libx264', '-crf', '34', '-preset', 'veryfast', '-c:a', 'aac', '-ac', '1', '-b:a', '32k', str(out)], check=True)
    mb = out.stat().st_size / 1e6
    if mb > 19:
        raise SystemExit(f'壓完還有 {mb:.1f} MB，超過 inline 上限：把 crf 調高')
    return mb


def gemini(ver, rec, mp4, n, prompt):
    shots = rec['shots']; times = [x['t'] for x in rec['log'] if not x['what'].startswith('　')]
    stills = pick(shots, times, n)
    with tempfile.TemporaryDirectory() as d:
        small = Path(d) / 'play.mp4'
        mb = shrink(mp4, small)
        p = prompt + '\n\nThe attached still images (after the video) are in time order, taken at ' + \
            ', '.join(f"{s['t']:.0f}s" for s in stills) + ' of the video.\n'
        pf = Path(d) / 'p.txt'; pf.write_text(p)
        imgs = [str(rec['_dir'] / s['file']) for s in stills]
        r = subprocess.run([str(YT / '.venv/bin/python'), str(YT / 'motion/tools/gemini_vision.py'), '--json', '--model', 'gemini-3.1-pro-preview',
                            '--schema', str(SCHEMA), '--prompt-file', str(pf), '--max-side', '1688', str(small), *imgs],
                           capture_output=True, text=True, timeout=1800)
    txt = r.stdout.strip()
    try:
        j = json.loads(txt[txt.index('{'):txt.rindex('}') + 1])
    except Exception:
        sys.exit('GEMINI_FAIL ' + (r.stderr or txt)[-800:])
    j['_stills'] = [s['t'] for s in stills]; j['_video_mb'] = round(mb, 1)
    usage = [l for l in r.stderr.splitlines() if l.startswith('USAGE') or 'FALLBACK' in l]
    j['_usage'] = usage
    (RES / f'playtest_{ver}_gemini.json').write_text(json.dumps(j, ensure_ascii=False, indent=2) + '\n')
    print('GEMINI_OK', *usage)


def codex(ver, rec, n, prompt):
    shots = rec['shots']; times = [x['t'] for x in rec['log']]
    stills = pick(shots, times, n)
    with tempfile.TemporaryDirectory() as d:
        out = Path(d) / 'out.json'
        imgs = []
        for s in stills:
            dst = Path(d) / f"t{int(round(s['t'])):04d}.png"; shutil.copy(rec['_dir'] / s['file'], dst); imgs.append(dst)
        p = prompt + '\n\n附圖依序是第 ' + '、'.join(f"{s['t']:.0f}" for s in stills) + ' 秒的畫面。\n不要修改任何檔案、不要執行程式；只讀對話檔、看附圖，然後回答。'
        args = ['codex', 'exec', '--sandbox', 'read-only', '--skip-git-repo-check', '--ephemeral', '-C', str(ROOT),
                '-c', 'web_search="disabled"', '--disable', 'browser_use', '--disable', 'browser_use_external', '--disable', 'in_app_browser',
                '--disable', 'computer_use', '--disable', 'apps', '--disable', 'plugins', '--disable', 'image_generation',
                '--output-schema', str(SCHEMA), '-o', str(out), p]
        for i in imgs: args += ['-i', str(i)]
        r = subprocess.run(['nice', '-n', '10', *args], stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=3600)
        try:
            j = json.loads(out.read_text())
        except Exception:
            sys.exit('CODEX_FAIL ' + (r.stdout + r.stderr)[-800:])
    j['_stills'] = [s['t'] for s in stills]
    (RES / f'playtest_{ver}_codex.json').write_text(json.dumps(j, ensure_ascii=False, indent=2) + '\n')
    print('CODEX_OK')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('ver'); ap.add_argument('recdir'); ap.add_argument('mp4')
    ap.add_argument('--only'); ap.add_argument('--gemini-stills', type=int, default=12); ap.add_argument('--codex-stills', type=int, default=40)
    A = ap.parse_args()
    recdir = Path(A.recdir).expanduser()
    rec = json.loads((recdir / 'log.json').read_text()); rec['_dir'] = recdir
    dlg = RES / f'dialogue_{A.ver}.md'
    dot = A.ver[:2] + '.' + A.ver[2:] if '.' not in A.ver else A.ver
    dlg.write_text(subprocess.run([sys.executable, str(ROOT / 'tools/dump_dialogue.py'), dot], capture_output=True, text=True, check=True).stdout)
    if A.only != 'codex':
        gemini(A.ver, rec, Path(A.mp4).expanduser(), A.gemini_stills, (RES / f'playtest_prompt_{A.ver}_gemini.txt').read_text())
    if A.only != 'gemini':
        codex(A.ver, rec, A.codex_stills, (RES / f'playtest_prompt_{A.ver}_codex.txt').read_text())


if __name__ == '__main__':
    main()
