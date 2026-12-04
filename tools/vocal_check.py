"""放進遊戲的配樂逐段查人聲（2026-12-04）。
為什麼：整首丟給 Gemini 聽，第一次說竹林小路第 1 首沒有人聲，第二次說有；切成 12 秒一段問，三次都說有、時間點一致
（對照：廟埕第 1 首已知有女聲吟唱，三次都抓到；標題曲沒有，三次都說沒有）。所以正式要用的循環，逐段查。
做法：把 public/assets/game/audio/<曲>.opus（玩家實際聽到的）切成 12 秒一段，每段問一次；說有的段再問兩次，三次裡兩次以上說有才算。
用法：.venv/bin/python tools/vocal_check.py [--round v05] [曲名 ...]  → art/review/music_<round>/vocals.json（沒給 round 就是 v01）
"""
import json, os, subprocess, sys, tempfile, concurrent.futures as cf
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
YT = Path(os.environ.get('YT_PROJ', Path.home() / 'Projects/youtube_proj'))
AUDIO = ROOT / 'public/assets/game/audio'
PROMPT = """Listen to this short instrumental clip very carefully, including quiet background layers. Is there ANY human voice in it: singing, humming, choir, chanting, shouting, cheering, spoken words, breaths or vocal samples (even short or processed ones)?
Answer JSON only: {"voice": true/false, "where": "timestamps within this clip, empty if none", "what": "short description in Traditional Chinese (Taiwan), empty if none"}"""
SCHEMA = {"type": "object", "properties": {"voice": {"type": "boolean"}, "where": {"type": "string"}, "what": {"type": "string"}}, "required": ["voice", "where", "what"]}
SEG = 12


def ask(mp3, d):
    r = subprocess.run([str(YT / '.venv/bin/python'), str(YT / 'motion/tools/gemini_vision.py'), '--json', '--model', 'gemini-flash-latest',
                        '--schema', f'{d}/s.json', '--prompt-file', f'{d}/p.txt', mp3], capture_output=True, text=True, timeout=600)
    t = r.stdout
    try:
        return json.loads(t[t.index('{'):t.rindex('}') + 1])
    except Exception:
        return {'error': (r.stderr or t)[-200:]}


def dur(f):
    return float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', str(f)], capture_output=True, text=True).stdout)


def main(keys, rnd='v01'):
    out_p = ROOT / f'art/review/music_{rnd}/vocals.json'
    with tempfile.TemporaryDirectory() as d:
        Path(f'{d}/p.txt').write_text(PROMPT); Path(f'{d}/s.json').write_text(json.dumps(SCHEMA))
        jobs = []
        for k in keys:
            f = AUDIO / f'{k}.opus'
            n = int(dur(f) // SEG) + 1
            for i in range(n):
                mp3 = f'{d}/{k}_{i}.mp3'
                subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', str(i * SEG), '-t', str(SEG), '-i', str(f), '-ac', '1', '-b:a', '96k', mp3], check=True)
                jobs.append((k, i, mp3))
        res = {}
        with cf.ThreadPoolExecutor(6) as ex:
            for (k, i, mp3), r in zip(jobs, ex.map(lambda j: ask(j[2], d), jobs)):
                res.setdefault(k, {})[i] = [r]
        flagged = [(k, i, f'{d}/{k}_{i}.mp3') for k in res for i in res[k] if res[k][i][0].get('voice')]
        with cf.ThreadPoolExecutor(6) as ex:
            for (k, i, mp3), r in zip(flagged * 2, ex.map(lambda j: ask(j[2], d), flagged * 2)):
                res[k][i].append(r)
    summary = {}
    for k in keys:
        bad = []
        for i, rs in sorted(res[k].items()):
            yes = sum(1 for r in rs if r.get('voice'))
            if yes >= 2: bad.append({'from_s': i * SEG, 'to_s': (i + 1) * SEG, 'votes': f'{yes}/{len(rs)}', 'what': [r.get('what') for r in rs if r.get('voice')]})
        summary[k] = {'segments': len(res[k]), 'voice': bad, 'errors': sum(1 for rs in res[k].values() for r in rs if 'error' in r)}
        print('VOCALS', k, '段數', len(res[k]), '有人聲' if bad else '沒有人聲', json.dumps(bad, ensure_ascii=False)[:300], flush=True)
    old = json.loads(out_p.read_text()) if out_p.exists() else {}
    out_p.write_text(json.dumps(old | summary, ensure_ascii=False, indent=1) + '\n')


if __name__ == '__main__':
    args = sys.argv[1:]
    rnd = 'v01'
    if args[:1] == ['--round']: rnd, args = args[1], args[2:]
    main(args or ['bgm_title', 'bgm_village', 'bgm_route', 'bgm_temple', 'bgm_battle', 'bgm_boss'], rnd)
