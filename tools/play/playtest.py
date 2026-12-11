"""AI 盲測試玩（v1.0 起寫成工具；v0.2–v0.5 是臨時腳本）。同一份錄影，兩位試玩員：
- Gemini：看手機版面的全程錄影（有配樂）＋幾張原尺寸截圖，照 playtest_schema 回 JSON。
- Codex：看比較多張原尺寸截圖＋讀全部對話（tools/dump_dialogue.py 產生），回同一個格式。
不告訴試玩員上一版改了什麼；提示詞每一版自己寫（docs/research/playtest_prompt_<版>_{gemini,codex}.txt），
這支只負責：壓錄影、挑截圖、補上「截圖是第幾秒」、送出、存結果、印 Gemini 用量（記帳用）。

用法：.venv/bin/python tools/play/playtest.py <版，例 v10> <錄影資料夾（record.mjs 的輸出：raw.webm 旁邊有 log.json、shot_*.png）> <成品 mp4（有配樂）>
  [--only gemini|codex] [--gemini-stills 12] [--codex-stills 40] [--via agy] [--must 99,237,871] [--slow 124-128,941-947]
--slow：放慢 4 倍的片段（只有 --via agy）。12/11 實測 agy 的 Gemini 看影片一秒只取一格（同一段「撞一下」原速說貓沒動、
  放慢 4 倍才看到往前衝），不到一秒的動畫會落在兩格之間。題目問到動畫手感的那幾秒，另外給放慢的片段
--via agy：Gemini 改用 Antigravity CLI（~/.gemini/bin/agy，Steve 個人 Google 帳號的額度，不走 API 專案）。
  12/05 API 專案的每月支出上限用完（429「exceeded its monthly spending cap」），盲測改走這條；跟 gemini_view.py 共用鎖，同時只跑一支。
輸出：docs/research/playtest_<版>_gemini.json、playtest_<版>_codex.json、dialogue_<版>.md
"""
import argparse, json, os, shutil, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
YT = Path(os.environ.get('YT_PROJ', Path.home() / 'Projects/youtube_proj'))
RES = ROOT / 'docs/research'
# additionalProperties false、全部必填：Gemini、Codex 都能用。
# v04（12/08）多一欄 guideline_answers：兩份準則檔附錄的問題逐題回答（之前塞在 clarity_notes、top_problems 裡，題目一多就看不出答了哪題）
SCHEMA = RES / 'playtest_schema_v04.json'
# 12/09 v1.1.29：題目問「第 X 秒畫面上的字」，那幾秒兩位試玩員都要有原尺寸截圖；原本照章節挑，招式選單那段（章節中間）挑不到
MUST: list[float] = []
# 12/11：給 Gemini 放慢的片段（--slow）
SLOW_RANGES: list[tuple[float, float]] = []


def pick(shots, times, n):
    """題目問「第 X 秒」的那幾張一定要給（--must）：先放進去，剩下的名額照原本的挑法。"""
    forced = []
    for t in MUST:
        s = min(shots, key=lambda s: abs(s['t'] - t))
        if s not in forced: forced.append(s)
    chosen = [s for s in _pick(shots, times, max(1, n - len(forced))) if s not in forced]
    return sorted(forced + chosen, key=lambda s: s['t'])


def _pick(shots, times, n):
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


AGY = Path.home() / '.gemini/bin/agy'
AGY_LOCK = Path('/tmp/plusform_gemini_view.lock')  # youtube_proj 的 gemini_view.py 也用這把鎖


def agy_usage():
    try:
        return subprocess.run([str(AGY), 'usage'], capture_output=True, text=True, timeout=60).stdout.strip()[-600:]
    except Exception as e:
        return f'（查不到：{e}）'


SLOW = 4

def slow_clips(mp4, cwd, ranges):
    """每一段放慢 SLOW 倍（沒有聲音：放慢的聲音會變調），回傳 [(檔名, 起, 迄)]"""
    out = []
    for a, b in ranges:
        nm = f'slow{SLOW}x_{int(a):04d}-{int(b):04d}.mp4'
        subprocess.run(['nice', '-n', '10', 'ffmpeg', '-v', 'error', '-y', '-ss', str(a), '-t', str(b - a), '-i', str(mp4),
                        '-vf', f'setpts={SLOW}*PTS,scale=640:-2,fps=30', '-an', '-c:v', 'libx264', '-crf', '28', '-preset', 'veryfast',
                        str(cwd / nm)], check=True)
        out.append((nm, a, b))
    return out

def gemini_agy(ver, rec, mp4, n, prompt, model='gemini-4-neon-medium'):
    shots = rec['shots']; times = [x['t'] for x in rec['log'] if not x['what'].startswith('　')]
    stills = pick(shots, times, n)
    for _ in range(360):  # 最多等 60 分鐘
        try:
            AGY_LOCK.mkdir(); (AGY_LOCK / 'pid').write_text(str(os.getpid())); break
        except FileExistsError:
            import time; time.sleep(10)
    else:
        sys.exit('GEMINI_FAIL agy 的鎖等了 60 分鐘還在')
    cwd = Path(tempfile.mkdtemp(prefix='playtest_agy.'))
    try:
        mb = shrink(mp4, cwd / 'video.mp4')
        names = []
        for x in stills:
            nm = f"still_{int(round(x['t'])):04d}.png"; shutil.copy(rec['_dir'] / x['file'], cwd / nm); names.append(nm)
        slows = slow_clips(mp4, cwd, SLOW_RANGES)
        p = prompt + '\n\nFiles in the current folder: video.mp4 is the recording (with its audio track). ' + \
            'The still images, in time order, are ' + ', '.join(f"{nm} ({x['t']:.0f}s)" for nm, x in zip(names, stills)) + '. '
        if slows:
            p += (f'You probably see video.mp4 at about one frame per second, so a movement shorter than a second can fall between frames. '
                  f'For the moments the questions ask about how an animation looks or feels, there are clips slowed down {SLOW} times (no sound): ' +
                  ', '.join(f'{nm} (seconds {a:g}–{b:g} of the recording)' for nm, a, b in slows) +
                  f'. In a slowed clip, clip time ÷ {SLOW} + its start second = the recording second. Judge quick movements from these clips, not from video.mp4. ')
        p += ('Watch the whole video, listen to its audio, and look at every still before answering. '
              'If you cannot actually watch the video or hear its audio, say so at the start of first_impression. Do not modify any files.\n')
        before = agy_usage()
        r = subprocess.run(['nice', '-n', '10', str(AGY), '-p', p, '--model', model, '--sandbox', '--output-format', 'json',
                            '--json-schema', str(SCHEMA), '--print-timeout', '1800s'],
                           cwd=cwd, stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=2000)
        after = agy_usage()
    finally:
        shutil.rmtree(cwd, ignore_errors=True)
        shutil.rmtree(AGY_LOCK, ignore_errors=True)
    try:
        outer = json.loads(r.stdout)
        j = outer.get('structured_output')
        if not isinstance(j, dict):
            txt = outer.get('response', '')
            j = json.loads(txt[txt.rindex('{', 0, txt.index('"first_impression"')):txt.rindex('}') + 1])
    except Exception:
        sys.exit('GEMINI_FAIL ' + (r.stderr or r.stdout)[-800:])
    j['_stills'] = [x['t'] for x in stills]; j['_video_mb'] = round(mb, 1)
    if SLOW_RANGES: j['_slow'] = [f'{a:g}-{b:g}' for a, b in SLOW_RANGES]
    j['_usage'] = [f'agy {model}', f'before: {before}', f'after: {after}']
    (RES / f'playtest_{ver}_gemini.json').write_text(json.dumps(j, ensure_ascii=False, indent=2) + '\n')
    print('GEMINI_OK via agy', model)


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
    ap.add_argument('--via', choices=['api', 'agy'], default='api')
    ap.add_argument('--must', default='', help='逗號分隔的秒數：題目問到的那幾秒，兩位試玩員一定要有截圖')
    ap.add_argument('--slow', default='', help='逗號分隔的「起-迄」秒數：給 Gemini 放慢 4 倍的片段（只有 --via agy）')
    A = ap.parse_args()
    MUST[:] = [float(x) for x in A.must.split(',') if x.strip()]
    SLOW_RANGES[:] = [tuple(float(v) for v in r.split('-')) for r in A.slow.split(',') if r.strip()]
    if SLOW_RANGES and A.via != 'agy': sys.exit('--slow 只有 --via agy 支援')
    recdir = Path(A.recdir).expanduser()
    rec = json.loads((recdir / 'log.json').read_text()); rec['_dir'] = recdir
    dlg = RES / f'dialogue_{A.ver}.md'
    # v10 → v1.0、v1125 → v1.1.25（原本一律寫成 v1.125）
    dg = A.ver[1:]
    dot = A.ver if '.' in A.ver or not dg.isdigit() else 'v' + '.'.join([dg[0], dg[1]] + ([dg[2:]] if len(dg) > 2 else []))
    dlg.write_text(subprocess.run([sys.executable, str(ROOT / 'tools/dump_dialogue.py'), dot], capture_output=True, text=True, check=True).stdout)
    # 遊戲 UX 檢查（12/06）：里程碑的盲測要問 docs/research/game_ux_guidelines_2026-12-06.md 附錄的問題（第 X 秒要自己填），
    # 答案放在 guideline_answers（schema v04）。提示詞裡寫一行「遊戲 UX 檢查」當記號，沒寫就提醒（不擋）
    for who in ('gemini', 'codex'):
        pf_ = RES / f'playtest_prompt_{A.ver}_{who}.txt'
        if pf_.exists() and '遊戲 UX 檢查' not in pf_.read_text():
            print(f'⚠ {pf_.name} 還沒加準則檔附錄的問題（遊戲 UX 檢查）', file=sys.stderr)
    if A.only != 'codex':
        run = gemini_agy if A.via == 'agy' else gemini
        run(A.ver, rec, Path(A.mp4).expanduser(), A.gemini_stills, (RES / f'playtest_prompt_{A.ver}_gemini.txt').read_text())
    if A.only != 'gemini':
        codex(A.ver, rec, A.codex_stills, (RES / f'playtest_prompt_{A.ver}_codex.txt').read_text())


if __name__ == '__main__':
    main()
