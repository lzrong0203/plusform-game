"""配樂候選的檢核（2026-12-04，跟審圖一樣分兩道，最後 Claude 看數字＋試聽紀錄挑）：
1. 程式量（youtube_proj/motion/tools/music_weird.py）：調性飄（key_wander ≥0.40）、不在調上（out_scale ≥0.37）、
   Audiobox 分數（CE 好聽度、PQ 製作品質；PQ <7.0 的聲音多半爛掉或很吵）。
2. Gemini 試聽：整首聽，照 art/review/music_rubric.md 打分（art/review/music_schema.json），抓人聲、像哪首現成的歌、哪幾秒有問題。
用法：.venv/bin/python tools/music_review.py v01
  候選：~/Projects/plusform-game-media/music/<round>/<曲名>_<n>.wav，提示在旁邊的 .prompt.txt
  結果：art/review/music_<round>/<檔名>.json（每首一份，做過的不重做）、summary.md
  （另外的旋律抄襲檢查存成 <檔名>_melody.json，不要用 <檔名>.json，會蓋掉這裡的紀錄）
"""
import json, os, subprocess, sys, tempfile, concurrent.futures as cf
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
YT = Path(os.environ.get('YT_PROJ', Path.home() / 'Projects/youtube_proj'))
MEDIA = Path.home() / 'Projects/plusform-game-media/music'
KS = ('fits_brief', 'mood_match', 'loopable_steady', 'sound_quality', 'appeal')


def measure(wav):
    with tempfile.TemporaryDirectory() as d:
        r = subprocess.run([str(YT / '.venv/bin/python'), 'tools/music_weird.py', 'game', '--wav', str(wav), '--json', f'{d}/m.json'],
                           cwd=YT / 'motion', capture_output=True, text=True, timeout=1800)
        try:
            return json.load(open(f'{d}/m.json')) | {'line': r.stdout.strip()[-300:]}
        except Exception:
            return {'error': (r.stdout + r.stderr)[-400:]}


def listen(wav, brief):
    with tempfile.TemporaryDirectory() as d:
        mp3 = f'{d}/c.mp3'
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(wav), '-ac', '1', '-b:a', '64k', mp3], check=True)
        pf = f'{d}/p.txt'
        Path(pf).write_text((ROOT / 'art/review/music_rubric.md').read_text().replace('{BRIEF}', brief))
        r = subprocess.run([str(YT / '.venv/bin/python'), str(YT / 'motion/tools/gemini_vision.py'), '--json', '--model', 'gemini-flash-latest',
                            '--schema', str(ROOT / 'art/review/music_schema.json'), '--prompt-file', pf, mp3], capture_output=True, text=True, timeout=900)
    t = r.stdout.strip()
    try:
        return json.loads(t[t.index('{'):t.rindex('}') + 1]) | {'_model': (r.stderr.strip().split() or [''])[-1]}
    except Exception:
        return {'error': (r.stderr or t)[-500:]}


def score(v):
    return round(sum(v[k] for k in KS) / len(KS), 2) if v and all(isinstance(v.get(k), int) for k in KS) else None


def main(rnd):
    outdir = ROOT / 'art/review' / f'music_{rnd}'; outdir.mkdir(parents=True, exist_ok=True)
    recs = {}
    for w in sorted((MEDIA / rnd).glob('*.wav')):
        f = outdir / f'{w.stem}.json'
        recs[f] = json.loads(f.read_text()) if f.exists() else {'file': f'music/{rnd}/{w.name}', 'track': w.stem.rsplit('_', 1)[0]}
    def job(f, rec):
        w = MEDIA.parent / rec['file']
        brief = w.with_suffix('.prompt.txt').read_text().strip()
        if 'measure' not in rec or 'error' in rec['measure']: rec['measure'] = measure(w)
        if score(rec.get('gemini')) is None: rec['gemini'] = listen(w, brief)
        f.write_text(json.dumps(rec, ensure_ascii=False, indent=1))
        return f, rec
    with cf.ThreadPoolExecutor(3) as ex:
        for f, rec in ex.map(lambda kv: job(*kv), list(recs.items())):
            m, g = rec['measure'], rec['gemini']
            print('MUSIC_REVIEWED', f.stem, 'PQ', m.get('PQ'), 'CE', m.get('CE'), 'wander', m.get('key_wander'), 'G', score(g), g.get('verdict'), (g.get('one_line') or g.get('error', ''))[:70], flush=True)
    lines = [f'# 配樂候選 {rnd}', '', 'PQ＝製作品質、CE＝好聽度（Audiobox，1–10）；調性飄／不在調上超過門檻（0.40／0.37）就標 ⚠。G＝Gemini 試聽五項平均（1–5）。', '']
    for track in sorted({r['track'] for r in recs.values()}):
        lines += [f'## {track}', '', '| 候選 | PQ | CE | 調性飄 | 不在調上 | 調 | G 分 | G 判定 | 人聲 | 像 | 問題 | 摘要 |', '|---|---|---|---|---|---|---|---|---|---|---|---|']
        for f, r in sorted(((f, r) for f, r in recs.items() if r['track'] == track), key=lambda fr: -(score(fr[1].get('gemini')) or 0)):
            m, g = r.get('measure', {}), r.get('gemini', {})
            warn = lambda v, th: (f'⚠ {v}' if v is not None and v >= th else str(v))
            lines.append(f"| {f.stem} | {m.get('PQ')} | {m.get('CE')} | {warn(m.get('key_wander'), 0.40)} | {warn(m.get('out_scale'), 0.37)} | {m.get('key', '')} | {score(g) or '—'} | {g.get('verdict', '—')} | {'有' if g.get('has_vocals') else ''} | {g.get('sounds_like', '')} | {'；'.join(g.get('issues', []))[:120]} | {(g.get('one_line') or g.get('error', ''))[:100]} |")
        lines.append('')
    (outdir / 'summary.md').write_text('\n'.join(lines), encoding='utf-8')
    print('SUMMARY', outdir / 'summary.md')


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'v01')
