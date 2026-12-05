"""說話聲試聽（v1.1）：從開說話聲的完整錄影（record.mjs 加 REC_QUERY=voice=1）剪出有人說話的兩段——開場、颱風夜——
交給 Gemini 看影片、聽聲音，問配音跟這個遊戲搭不搭。不是盲測：直接告訴它這是試做、要比較開和關。
它講的每一點都要自己對過（聽那一秒、看那一格）才算數。

用法：.venv/bin/python tools/play/voice_listen.py <錄影資料夾（有 log.json）> <成品 mp4>
輸出：docs/research/voice_listen_v11.json（含 Gemini 用量，記帳用）
"""
import json, os, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
YT = Path(os.environ.get('YT_PROJ', Path.home() / 'Projects/youtube_proj'))
OUT = ROOT / 'docs/research/voice_listen_v11.json'
# 兩段：開場（作業被吹走 → 阿嬤交代、給紙傘）、颱風夜（停電、鹹粥、收音機、阿明的電話、早點睡）
SEGMENTS = [('「我的暑假作業！」', '撿第一張作業'), ('颱風夜', '隔天早上')]

SCHEMA = {
    'type': 'object', 'additionalProperties': False,
    'required': ['scores', 'keep_on', 'why', 'lines', 'problems', 'suggestions'],
    'properties': {
        'scores': {'type': 'object', 'additionalProperties': False,
                   'required': ['fits_game', 'grandma_believable', 'taiwanese_feel', 'pacing_with_text', 'mix_balance', 'not_annoying'],
                   'properties': {k: {'type': 'integer'} for k in ['fits_game', 'grandma_believable', 'taiwanese_feel', 'pacing_with_text', 'mix_balance', 'not_annoying']}},
        'keep_on': {'type': 'string', 'enum': ['開著玩', '關掉玩', '看情況']},
        'why': {'type': 'string'},
        'lines': {'type': 'array', 'items': {'type': 'object', 'additionalProperties': False, 'required': ['second', 'who', 'heard', 'comment'],
                                              'properties': {'second': {'type': 'number'}, 'who': {'type': 'string'}, 'heard': {'type': 'string'}, 'comment': {'type': 'string'}}}},
        'problems': {'type': 'array', 'items': {'type': 'string'}},
        'suggestions': {'type': 'array', 'items': {'type': 'string'}},
    },
}

PROMPT = """You are play-testing an original hand-painted RPG set in a Taiwanese countryside village before a typhoon (browser game, mostly played on phones). Dialogue is shown as text in a box, typed out quickly.
We are TRYING OUT character voices for a few lines only: a girl (the player), her 70-year-old grandma (阿嬤), a radio news announcer, and a boy (阿明) on the phone. Some narration lines have small sound effects instead (power cut, bowl and spoon, radio static, phone pickup). Background music gets quieter while someone speaks.
The attached video is two segments cut from one play-through: the opening (0 to about {cut}s) and the typhoon night (the rest). In this recording the player waits for each voice line to finish before going on.

Listen carefully and judge as a player:
- scores 1–5: fits_game (do the voices suit this cozy hand-painted game), grandma_believable (does 阿嬤 sound like a Taiwanese grandma around 70), taiwanese_feel (Taiwanese Mandarin accent and word choice, not mainland broadcast style), pacing_with_text (text appears almost instantly but the voice takes seconds — does that feel OK), mix_balance (voice vs music vs effects loudness), not_annoying (5 = never annoying).
- keep_on: would you keep voices on or turn them off, and why.
- lines: for each voiced line, the second it starts in THIS video, who speaks, what you actually heard (write it in Traditional Chinese, word for word), and a short comment (mispronunciation, odd tone, wrong age, cut off, too loud…).
- problems: concrete problems with the second they happen.
- suggestions: what to change before voicing the whole game.
Answer in Traditional Chinese (Taiwan usage)."""


def main(rec_dir, mp4):
    rec = json.loads((Path(rec_dir) / 'log.json').read_text())
    marks = rec['log']
    def at(prefix):
        return next(m['t'] for m in marks if m['what'].strip().startswith(prefix))
    spans = [(at(a) - 0.5, at(b) + 1.0) for a, b in SEGMENTS]
    with tempfile.TemporaryDirectory() as d:
        parts = []
        for i, (a, b) in enumerate(spans):
            f = Path(d) / f'p{i}.mp4'
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{a:.2f}', '-to', f'{b:.2f}', '-i', mp4, '-vf', 'scale=960:-2', '-r', '15',
                            '-c:v', 'libx264', '-crf', '28', '-c:a', 'aac', '-b:a', '128k', str(f)], check=True)
            parts.append(f)
        lst = Path(d) / 'l.txt'; lst.write_text(''.join(f"file '{p}'\n" for p in parts))
        clip = Path(d) / 'voice.mp4'
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', str(lst), '-c', 'copy', str(clip)], check=True)
        sch = Path(d) / 'schema.json'; sch.write_text(json.dumps(SCHEMA))
        pf = Path(d) / 'p.txt'; pf.write_text(PROMPT.format(cut=round(spans[0][1] - spans[0][0])))
        r = subprocess.run([str(YT / '.venv/bin/python'), str(YT / 'motion/tools/gemini_vision.py'), '--json', '--model', 'gemini-3.1-pro-preview',
                            '--schema', str(sch), '--prompt-file', str(pf), str(clip)], capture_output=True, text=True, timeout=1800)
        keep = ROOT.parent / 'plusform-game-media/recordings/v1.1_說話聲試聽片段.mp4'
        subprocess.run(['cp', str(clip), str(keep)], check=True)
    txt = r.stdout.strip()
    try:
        j = json.loads(txt[txt.index('{'):txt.rindex('}') + 1])
    except Exception:
        sys.exit('VOICE_LISTEN_FAIL ' + (r.stderr or txt)[-800:])
    j['_segments'] = [[round(a, 1), round(b, 1)] for a, b in spans]
    j['_usage'] = [l for l in r.stderr.splitlines() if l.startswith('USAGE') or 'FALLBACK' in l]
    OUT.write_text(json.dumps(j, ensure_ascii=False, indent=2) + '\n')
    print('VOICE_LISTEN_OK', *j['_usage'])


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
