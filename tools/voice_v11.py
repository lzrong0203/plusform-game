"""v1.1 人物說話聲試做（2026-12-05）：生成候選、程式檢查、盲聽、挑選。設計見 docs/design/v11_旁白音效與配音.md。

不用任何真人的聲音：三種做法都只用文字描述（art/prompts/v11_voice/<角色>_<做法>.txt）。
  qwen   ：Qwen3-TTS VoiceDesign（instruct＝聲音描述），每句 3 take；另外每個角色生成一段參考音（不是遊戲台詞）給 breeze 用
  breeze ：Breeze TTS 2（mlx_audio 的 breeze_tts），參考音＝qwen 生成的那個角色聲音，instruct＝語氣，每句 3 take
  gemini ：Gemini TTS（預設 gemini-3.8-flash-tts，固定一個內建聲音＋導演說明），每句 2 take
檢核：check＝SenseVoice 字錯率、長度、響度、頭尾、同一角色聲音像不像（3D-Speaker 聲紋）；blind＝改成看不出做法的檔名送 Gemini 聽、打分；
pick＝每個角色挑一個做法、每句挑一個 take，整理到 picked/（去頭尾靜音、單聲道、-18 LUFS），收音機與電話另做 _fx。

用法（重的生成要包負載關卡，用 bash）：
  bash -c 'GATE_KIND=gpu source "$HOME/Projects/youtube_proj/motion/tools/pipeline/load_gate.sh"; ~/Projects/mlx-tts/.venv/bin/python tools/voice_v11.py qwen'
  ~/Projects/youtube_proj/.venv/bin/python tools/voice_v11.py ref        # 挑每個角色的參考音（要 SenseVoice）
  bash -c '... load_gate.sh; ~/Projects/mlx-tts/.venv/bin/python tools/voice_v11.py breeze'
  ~/Projects/youtube_proj/.venv/bin/python tools/voice_v11.py gemini     # Gemini TTS
  ~/Projects/youtube_proj/.venv/bin/python tools/voice_v11.py check
  ~/Projects/youtube_proj/.venv/bin/python tools/voice_v11.py blind
  ~/Projects/youtube_proj/.venv/bin/python tools/voice_v11.py pick [--force grandma=gemini ...]
金鑰只從 youtube_proj/.env 讀進 header，不印出、不寫檔。音檔在 ~/Projects/plusform-game-media/audio/v11/voice/（不進 git）。
"""
import argparse
import base64
import concurrent.futures as cf
import hashlib
import itertools
import json
import re
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
YT = Path.home() / 'Projects/youtube_proj'
MEDIA = Path.home() / 'Projects/plusform-game-media/audio/v11/voice'
PROMPTS = ROOT / 'art/prompts/v11_voice'
REVIEW = ROOT / 'art/review/v11_voice'
SHERPA = Path.home() / 'models/sherpa-onnx'
QWEN_VD = 'mlx-community/Qwen3-TTS-12Hz-1.7B-VoiceDesign-bf16'
BREEZE = 'mlx-community/Breeze-TTS-2-mlx'
GEMINI_TTS = 'gemini-3.8-flash-tts'
BLIND_MODEL = 'gemini-pro-latest'
METHODS = ('qwen', 'breeze', 'gemini', 'gemini_scene')
TAKES = {'qwen': 3, 'breeze': 3, 'gemini': 2}
TYPE_MS = 28  # src/ui/widgets.ts DialogBox 每個字 28ms

LINES = [
    ('hero_01', 'hero', '我的暑假作業！', '一陣怪風把主角手上的暑假作業吹走，她驚叫出來。'),
    ('grandma_01', 'grandma', '哎喲，那是什麼風，怎麼在轉圈圈？', '颱風前一天，阿嬤在家門口看到天上一陣怪風在轉圈圈，覺得奇怪。'),
    ('grandma_02', 'grandma', '阿孫，收音機說颱風明天傍晚就到了。', '阿嬤跟孫子說收音機報的颱風消息。'),
    ('grandma_03', 'grandma', '剛剛那陣怪風，把島上的守護小獸都吹散了。牠們躲在草叢裡會害怕。', '阿嬤擔心被怪風吹散、躲在草叢裡的小動物。'),
    ('grandma_04', 'grandma', '你跟阿橘去把牠們找回來，作業順便撿回來，好不好？', '阿嬤拜託孫子跟家裡的貓阿橘去把小動物找回來。'),
    ('grandma_05', 'grandma', '有一張飄到左邊去了。累了就回來，阿嬤幫你們補一補。', '阿嬤告訴孫子有一張作業飄到哪裡，叮嚀累了就回家休息。'),
    ('grandma_06', 'grandma', '累了吧？趁熱吃。', '颱風夜停電，阿嬤把熱好的鹹粥端給累壞的孫子。'),
    ('grandma_07', 'grandma', '早點睡。', '颱風夜，阿嬤叫孫子早點睡。'),
    ('radio_01', 'radio', '颱風往北偏了，暴風圈擦過北邊的海面。', '颱風夜停電，收音機裡播報颱風最新動態。'),
    ('radio_02', 'radio', '外圍環流整夜都會下大雨，請大家不要出門。', '颱風夜停電，收音機裡播報颱風最新動態。'),
    ('ming_01', 'ming', '我爸剛剛打電話回來，問新聞上那支飛上天的傘，是不是我們的。', '颱風夜，主角的好朋友阿明打電話來，有點興奮地講新聞上看到的事。'),
]
CHARS = {
    'hero': '主角，十歲左右的台灣女生，開朗活潑',
    'grandma': '阿嬤，七十歲左右的台灣老奶奶，溫暖、有一點沙啞、台灣國語口音、講話慢慢的',
    'radio': '收音機裡的新聞播報員，中年男性，廣播腔、沉穩',
    'ming': '阿明，十歲左右的台灣男生，主角的好朋友，在電話裡有點興奮',
}
# 參考音念的句子（不是遊戲台詞），qwen 生成、breeze 拿來當參考
REF_TEXT = {
    'hero': '我今天在海邊撿到好多貝殼，你看這個是不是很漂亮？',
    'grandma': '天氣這麼熱，先進來喝一碗綠豆湯，慢慢喝，不要嗆到喔。',
    'radio': '各位聽眾晚安，現在為您播報最新的天氣消息，請注意收聽。',
    'ming': '欸，你知道嗎？我剛剛在廟口看到一隻好大的獨角仙！',
}
SEED_BASE = {'hero': 1100, 'grandma': 2200, 'radio': 3300, 'ming': 4400}
# 只改餵給 TTS 的寫法（字幕不改）：take 叫 s1、s2（art/prompts/v11_voice/grandma_say.txt）。12/05 Steve：阿嬤要念台語 a-má，
# Qwen 念原字「阿嬤」SenseVoice 聽成「阿勾」「阿嬲」
SAY = {l.split(':', 1)[0].strip(): l.split(':', 1)[1].strip() for l in (PROMPTS / 'grandma_say.txt').read_text(encoding='utf-8').splitlines()
       if l.strip() and not l.startswith('#')}
SAY_TAKES = 2
TAIGI_WORDS = ('阿嬤', '阿孫')  # 台灣人講話會用台語念：a-má、a-sun（盲聽專門問）


def variants(lid, text, n):
    """(take 名稱, 餵給 TTS 的字)：原文 t1..tn，有 say 的另外 s1..s2"""
    out = [(f't{k}', text, k) for k in range(1, n + 1)]
    if lid in SAY:
        out += [(f's{k}', SAY[lid], 50 + k) for k in range(1, SAY_TAKES + 1)]
    return out


def prompt_of(char, method):
    t = (PROMPTS / f'{char}_{method}.txt').read_text(encoding='utf-8').strip()
    if method != 'gemini':
        return t, None
    head, _, body = t.partition('\n---\n')
    return body.strip(), head.split(':', 1)[1].strip()


def gemini_key():
    for line in (YT / '.env').read_text(encoding='utf-8').splitlines():
        k, _, v = line.partition('=')
        if k.strip() in ('GEMINI_API_KEY', 'GOOGLE_API_KEY') and v.strip():
            return v.strip().strip('"').strip("'")
    sys.exit('NO_KEY')


def log_usage(kind, model, usage, extra=None):
    with open(REVIEW / 'gemini_usage.jsonl', 'a', encoding='utf-8') as f:
        f.write(json.dumps({'t': time.strftime('%H:%M:%S'), 'kind': kind, 'model': model, 'usage': usage} | (extra or {}), ensure_ascii=False) + '\n')


# ---------- 生成 ----------
def write_wav(path, audio, sr):
    import soundfile as sf
    path.parent.mkdir(parents=True, exist_ok=True)
    sf.write(path, np.asarray(audio, dtype=np.float32), sr, subtype='PCM_16')


def simp(t):
    """Qwen 餵簡體（12/05 第一輪餵繁體：颱→老／逆、撿→寄、傘→咒、嬤→勾，字錯率高；舊檔在 qwen_trad/）。
    對照表 qwen_simplified.json 用 youtube_proj 的 opencc 產生（mlx-tts 的 venv 沒有 opencc）。"""
    f = PROMPTS / 'qwen_simplified.json'
    m = json.loads(f.read_text(encoding='utf-8')) if f.exists() else {}
    if t not in m:
        import opencc
        m[t] = opencc.OpenCC('t2s').convert(t).replace('牠', '它')
        f.write_text(json.dumps(m, ensure_ascii=False, indent=1), encoding='utf-8')
    return m[t]


def run_qwen(a):
    import mlx.core as mx
    from mlx_audio.tts.utils import load_model
    m = load_model(QWEN_VD)

    def gen(text, instruct, seed, out):
        if out.exists():
            return
        mx.random.seed(seed)
        t0 = time.time()
        res = list(m.generate(text=text, instruct=instruct, lang_code='chinese', split_pattern='\u0000'))
        audio = np.concatenate([np.array(r.audio, dtype=np.float32) for r in res])
        write_wav(out, audio, res[0].sample_rate)
        print('QWEN', out.name, round(len(audio) / res[0].sample_rate, 2), 's', round(time.time() - t0, 1), 's gen', flush=True)
    for char in CHARS:
        instr, _ = prompt_of(char, 'qwen')
        for k in range(1, a.refs + 1):
            gen(simp(REF_TEXT[char]), instr, SEED_BASE[char] + 90 + k, MEDIA / 'ref' / f'{char}_qref{k}.wav')
    for lid, char, text, _ in LINES:
        instr, _ = prompt_of(char, 'qwen')
        for take, say, k in variants(lid, text, a.takes or TAKES['qwen']):
            gen(simp(say), instr, SEED_BASE[char] + k, MEDIA / 'qwen' / f'{lid}_{take}.wav')
    print('QWEN_DONE')


def run_breeze(a):
    from mlx_audio.tts.utils import load_model
    m = load_model(BREEZE)
    refs = json.loads((REVIEW / 'refs.json').read_text())
    for lid, char, text, _ in LINES:
        instr, _ = prompt_of(char, 'breeze')
        ref = refs[char]
        for take, say, k in variants(lid, text, a.takes or TAKES['breeze']):
            out = MEDIA / 'breeze' / f'{lid}_{take}.wav'
            if out.exists():
                continue
            t0 = time.time()
            # 12/05：加 instruct（cfg 4）阿嬤 23 個 take 幾乎都念到崩（盲聽大多 1 分、字錯率 45%）；同一句拿掉 instruct 字錯 0。
            # 所以預設純複製參考音（語氣跟著參考音走），--instruct 才加描述（舊結果在 breeze_v1/、breeze_v2/）
            kw = dict(instruct=instr, cfg_scale=a.cfg) if a.instruct else {}
            res = list(m.generate(text=say, ref_audio=str(MEDIA / 'ref' / ref['file']), ref_text=REF_TEXT[char],
                                  seed=SEED_BASE[char] + k, split_pattern=None, **kw))
            audio = np.concatenate([np.array(r.audio, dtype=np.float32) for r in res])
            write_wav(out, audio, res[0].sample_rate)
            print('BREEZE', out.name, round(len(audio) / res[0].sample_rate, 2), 's', round(time.time() - t0, 1), 's gen', flush=True)
    print('BREEZE_DONE')


def run_gemini(a):
    key = gemini_key()
    model = a.model or GEMINI_TTS

    def one(lid, char, text, take):
        out = MEDIA / 'gemini' / f'{lid}_{take}.wav'
        if out.exists():
            return out.name, 'skip'
        tmpl, voice = prompt_of(char, 'gemini')
        body = {'contents': [{'role': 'user', 'parts': [{'text': tmpl.replace('{TEXT}', text)}]}],
                'generationConfig': {'responseModalities': ['AUDIO'],
                                     'speechConfig': {'voiceConfig': {'prebuiltVoiceConfig': {'voiceName': voice}}}}}
        err = ''
        for attempt in range(4):
            req = urllib.request.Request(f'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent',
                                         data=json.dumps(body).encode(), headers={'Content-Type': 'application/json', 'x-goog-api-key': key})
            try:
                r = json.loads(urllib.request.urlopen(req, timeout=300).read())
            except urllib.error.HTTPError as e:
                err = f'HTTP {e.code}: {e.read().decode()[:300]}'
                time.sleep(30 * (attempt + 1) if e.code == 429 else 5)
                continue
            except Exception as e:  # noqa: BLE001
                err = repr(e)[:300]
                time.sleep(5)
                continue
            log_usage('tts', r.get('modelVersion', model), r.get('usageMetadata', {}), {'file': f'gemini/{out.name}', 'attempt': attempt})
            parts = [p for c in r.get('candidates', []) for p in c.get('content', {}).get('parts', [])]
            aud = [p['inlineData'] for p in parts if 'inlineData' in p]
            if not aud:
                err = 'no audio: ' + json.dumps(r)[:300]
                continue
            mt = aud[0].get('mimeType', '')
            raw = base64.b64decode(aud[0]['data'])
            if raw[:4] == b'RIFF':  # 3.8 flash tts 回 audio/wav（12/05 第一次跑當成 PCM 讀，開頭多了檔頭雜音，重生）
                import io
                import soundfile as sf
                pcm, rate = sf.read(io.BytesIO(raw), dtype='float32')
            else:
                rate = int(re.search(r'rate=(\d+)', mt).group(1)) if 'rate=' in mt else 24000
                pcm = np.frombuffer(raw, dtype='<i2').astype(np.float32) / 32768
            write_wav(out, pcm, rate)
            time.sleep(a.gap)
            return out.name, f'{len(pcm) / rate:.2f}s {mt}'
        return out.name, 'FAIL ' + err

    jobs = [(lid, char, say, take) for lid, char, text, _ in LINES for take, say, _ in variants(lid, text, a.takes or TAKES['gemini'])]
    with cf.ThreadPoolExecutor(1) as ex:  # 3 個一起跑會碰到每分鐘上限（429）
        for name, msg in ex.map(lambda j: one(*j), jobs):
            print('GEMINI_TTS', name, msg, flush=True)
    print('GEMINI_TTS_DONE')


# ---------- 量測 ----------
SR = 16000


def load(p, sr=SR):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(p), '-ac', '1', '-ar', str(sr), '-f', 'f32le', '-'],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).copy()


_ASR = {}


def asr():
    if 'sv' not in _ASR:
        import opencc
        import sherpa_onnx
        sv = SHERPA / 'sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2025-09-09'
        _ASR['sv'] = sherpa_onnx.OfflineRecognizer.from_sense_voice(model=str(sv / 'model.int8.onnx'), tokens=str(sv / 'tokens.txt'),
                                                                    language='zh', use_itn=True, num_threads=4)
        _ASR['cc'] = opencc.OpenCC('t2s')
        cfg = sherpa_onnx.SpeakerEmbeddingExtractorConfig(model=str(SHERPA / '3dspeaker_speech_eres2net_base_sv_zh-cn_3dspeaker_16k.onnx'), num_threads=2)
        _ASR['spk'] = sherpa_onnx.SpeakerEmbeddingExtractor(cfg)
    return _ASR


def recognize(x):
    A = asr()
    pad = np.zeros(int(0.25 * SR), dtype=np.float32)
    st = A['sv'].create_stream()
    st.accept_waveform(SR, np.concatenate([pad, x, pad]))
    A['sv'].decode_stream(st)
    return st.result.text


def recognize_ts(x):
    """(字, 起點秒) 清單：SenseVoice 的逐字時間（約 60 ms 一格），扣掉前面墊的 0.25 秒"""
    A = asr()
    pad = np.zeros(int(0.25 * SR), dtype=np.float32)
    st = A['sv'].create_stream()
    st.accept_waveform(SR, np.concatenate([pad, x, pad]))
    A['sv'].decode_stream(st)
    return [(t, ts - 0.25) for t, ts in zip(st.result.tokens, st.result.timestamps)]


def f0_track(x, sr=SR, hop=0.01, win=0.04, lo=70, hi=420):
    """自相關基頻（每 10 ms 一格，沒聲音的格給 0）"""
    n, h = int(win * sr), int(hop * sr)
    out = []
    for i in range(0, max(0, len(x) - n), h):
        f = x[i:i + n] - np.mean(x[i:i + n])
        if np.sqrt(np.mean(f ** 2)) < 0.01:
            out.append(0.0)
            continue
        ac = np.correlate(f, f, 'full')[n - 1:]
        ac /= ac[0] + 1e-9
        a, b = int(sr / hi), int(sr / lo)
        k = a + int(np.argmax(ac[a:b]))
        out.append(sr / k if ac[k] > 0.45 else 0.0)
    return np.array(out)


def ma_tone(x, toks):
    """「阿嬤」第二個字的音高走向：台語 a-má 的 má 是高降調（下降），華語 ā mā 平、ā mó 升。
    用 SenseVoice 逐字時間找「幫」前面那個字（就是嬤），量那個字到「幫」之間的基頻，線性擬合算總變化（半音）。只當輔助，以盲聽為準。"""
    ks = [i for i, (t, _) in enumerate(toks) if t == '帮']
    if not ks or ks[-1] < 2:
        return None
    kb = ks[-1]
    t0, t1 = toks[kb - 1][1], toks[kb][1]
    seg = x[max(0, int(t0 * SR)):int(t1 * SR)]
    f = f0_track(seg)
    v = np.where(f > 0)[0]
    if len(v) < 5:
        return {'heard': toks[kb - 1][0], 'contour': '量不到', 'st': None}
    st = 12 * np.log2(f[v] / np.median(f[v]))
    slope = np.polyfit(v * 0.01, st, 1)[0]
    change = round(float(slope * (v[-1] - v[0]) * 0.01), 1)
    return {'heard': toks[kb - 1][0], 'contour': '下降' if change <= -2 else ('上升' if change >= 2 else '平'), 'st': change,
            'span': [round(t0, 2), round(t1, 2)]}


def embed(x):
    A = asr()
    st = A['spk'].create_stream()
    st.accept_waveform(sample_rate=SR, waveform=x)
    st.input_finished()
    e = np.array(A['spk'].compute(st))
    return e / (np.linalg.norm(e) + 1e-9)


SAME = str.maketrans({'它': '他', '她': '他', '牠': '他', '祂': '他', '妈': '嬷', '骂': '嬷', '麻': '嬷', '马': '嬷', '嘛': '嬷', '吗': '嬷'})


def norm(s):
    s = asr()['cc'].convert(s)
    return ''.join(ch for ch in s if ch.isalnum()).translate(SAME)


def edit_ops(r, h):
    import difflib
    sm = difflib.SequenceMatcher(None, r, h, autojunk=False)
    ops = [(tag, r[i1:i2], h[j1:j2]) for tag, i1, i2, j1, j2 in sm.get_opcodes() if tag != 'equal']
    d = list(range(len(h) + 1))
    for i in range(1, len(r) + 1):
        prev, d[0] = d[:], i
        for j in range(1, len(h) + 1):
            d[j] = min(prev[j] + 1, d[j - 1] + 1, prev[j - 1] + (r[i - 1] != h[j - 1]))
    return d[len(h)], ops


def loudness(p):
    e = subprocess.run(['ffmpeg', '-nostats', '-i', str(p), '-filter_complex', 'ebur128=peak=true', '-f', 'null', '-'],
                       capture_output=True, text=True).stderr
    summ = e[e.rfind('Summary:'):]
    i = re.search(r'I:\s+(-?[\d.]+|-inf) LUFS', summ)
    pk = re.search(r'Peak:\s+(-?[\d.]+|-inf) dBFS', summ)
    return (float(i.group(1)) if i else None), (float(pk.group(1)) if pk else None)


def frames_db(x, sr, hop=0.01):
    n = int(sr * hop)
    m = len(x) // n
    rms = np.sqrt(np.mean(x[:m * n].reshape(m, n) ** 2, axis=1) + 1e-12)
    return 20 * np.log10(rms)


def edges(x, sr):
    """回傳（開頭靜音秒、結尾靜音秒、頭尾問題清單、說話段）"""
    db = frames_db(x, sr)
    top = np.percentile(db, 95)
    thr = max(top - 35, -55)
    on = db > thr
    idx = np.where(on)[0]
    if len(idx) == 0:
        return 0, 0, ['沒有聲音'], []
    segs, s = [], idx[0]
    for a, b in zip(idx[:-1], idx[1:]):
        if b - a > 25:  # 中間安靜超過 0.25 秒就分段
            segs.append((s, a))
            s = b
    segs.append((s, idx[-1]))
    lead, tail = idx[0] * 0.01, (len(db) - 1 - idx[-1]) * 0.01
    issues = []
    if lead < 0.02:
        issues.append('開頭沒有留白，可能被切掉')
    if tail < 0.03:
        issues.append('結尾沒有留白，可能被截掉')
    # 最後一段很短、離前面很遠＝多出來的聲音（呼吸、雜訊、怪聲）
    if len(segs) > 1:
        a, b = segs[-1]
        gap = (a - segs[-2][1]) * 0.01
        if (b - a) * 0.01 < 0.35 and gap > 0.4:
            issues.append(f'結尾多一段 {(b - a) * 0.01:.2f}s 的聲音（隔 {gap:.2f}s）')
        a, b = segs[0]
        gap = (segs[1][0] - b) * 0.01
        if (b - a) * 0.01 < 0.25 and gap > 0.4:
            issues.append(f'開頭多一段 {(b - a) * 0.01:.2f}s 的聲音（隔 {gap:.2f}s）')
    quiet = np.concatenate([db[:max(0, idx[0] - 3)], db[idx[-1] + 4:]])
    if len(quiet) > 10 and np.median(quiet) > -50:
        issues.append(f'頭尾底噪偏高（{np.median(quiet):.0f} dBFS）')
    return round(lead, 2), round(tail, 2), issues, [(round(a * 0.01, 2), round(b * 0.01, 2)) for a, b in segs]


def candidates():
    out = []
    for m in METHODS:
        for lid, char, text, _ in LINES:
            for p in sorted((MEDIA / m).glob(f'{lid}_[ts][0-9].wav')):
                take = p.stem.split('_')[-1]
                out.append({'key': f'{m}/{p.stem}', 'method': m, 'line': lid, 'char': char, 'text': text, 'take': take, 'path': p,
                            'say': SAY[lid] if take.startswith('s') else text})
    return out


def run_ref(a):
    """每個角色從 qwen 參考音候選裡挑一個：字錯最少，同分挑聲紋最接近這個角色 qwen 台詞平均的（最「典型」的聲音）。"""
    out = {}
    for char in CHARS:
        lines = [p for lid, c, _, _ in LINES if c == char for p in sorted((MEDIA / 'qwen').glob(f'{lid}_t*.wav'))]
        cen = np.mean([embed(load(p)) for p in lines], axis=0) if lines else None
        best = []
        for p in sorted((MEDIA / 'ref').glob(f'{char}_qref*.wav')):
            x = load(p)
            hyp = recognize(x)
            e, ops = edit_ops(norm(REF_TEXT[char]), norm(hyp))
            sim = float(embed(x) @ cen / np.linalg.norm(cen)) if cen is not None else 0
            lead, tail, iss, _ = edges(load(p, 24000), 24000)
            rb = json.loads((REVIEW / 'ref_blind.json').read_text()) if (REVIEW / 'ref_blind.json').exists() else {}
            g = bscore(rb.get(p.stem)) or 0
            best.append((min(e + len(iss), 2), -g, -sim, p.name, hyp, e, round(sim, 3), iss, g))
            print('REF', p.name, 'err', e, 'G', g, 'sim', round(sim, 3), hyp, iss, flush=True)
        best.sort()
        b = best[0]
        out[char] = {'file': b[3], 'text': REF_TEXT[char], 'asr': b[4], 'err': b[5], 'sim_to_qwen_lines': b[6], 'issues': b[7], 'G': b[8],
                     'all': [{'file': x[3], 'err': x[5], 'G': x[8], 'sim': x[6], 'asr': x[4], 'issues': x[7]} for x in best]}
    (REVIEW / 'refs.json').write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding='utf-8')
    print('REF_DONE', {c: v['file'] for c, v in out.items()})


def run_refblind(a):
    """qwen 參考音候選也盲聽（像不像這個角色），ref 依「錯字少 → 盲聽高 → 聲紋典型」挑。
    12/05：只照字錯率＋聲紋挑，阿嬤挑到的 qwen 聲音被盲聽說像阿公，breeze 拿它當參考會跟著錯。"""
    f = REVIEW / 'ref_blind.json'
    recs = json.loads(f.read_text()) if f.exists() else {}
    rubric = (REVIEW / 'rubric.md').read_text(encoding='utf-8')
    work = Path(tempfile.mkdtemp(prefix='voice_ref_'))

    def one(p):
        char = p.stem.split('_')[0]
        aid = 'c' + hashlib.sha1(('v11ref' + p.stem).encode()).hexdigest()[:8]
        d = work / aid
        d.mkdir()
        finish(p, d / 'n.wav')
        mp3 = d / f'{aid}.mp3'
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(d / 'n.wav'), '-ac', '1', '-b:a', '128k', str(mp3)], check=True)
        pf = d / 'p.txt'
        pf.write_text(rubric.replace('{CHAR}', CHARS[char]).replace('{TEXT}', REF_TEXT[char]).replace('{SCENE}', '角色試音：平常說話的樣子。').replace('{TAIGI}', ''), encoding='utf-8')
        r = subprocess.run([str(YT / '.venv/bin/python'), str(YT / 'motion/tools/gemini_vision.py'), '--json', '--model', BLIND_MODEL,
                            '--schema', str(REVIEW / 'schema.json'), '--prompt-file', str(pf), str(mp3)], capture_output=True, text=True, timeout=900)
        t = r.stdout.strip()
        um = re.search(r'USAGE (\{.*?\}) (\S*)', r.stderr)
        if um:
            log_usage('blind_ref', um.group(2), json.loads(um.group(1)), {'id': aid})
        try:
            return p.stem, json.loads(t[t.index('{'):t.rindex('}') + 1])
        except Exception:  # noqa: BLE001
            return p.stem, {'error': (r.stderr or t)[-300:]}
    todo = [p for p in sorted((MEDIA / 'ref').glob('*_qref*.wav')) if bscore(recs.get(p.stem)) is None]
    with cf.ThreadPoolExecutor(a.workers) as ex:
        for k, res in ex.map(one, todo):
            recs[k] = res
            f.write_text(json.dumps(recs, ensure_ascii=False, indent=1), encoding='utf-8')
            print('REFBLIND', k, bscore(res), (res.get('one_line') or res.get('error', ''))[:70], flush=True)


def run_check(a):
    recs = {}
    embs = {}
    for c in candidates():
        x16 = load(c['path'])
        xn = load(c['path'], 24000)
        hyp = recognize(x16)
        r = norm(c['text'])
        e, ops = edit_ops(r, norm(hyp))
        lead, tail, iss, segs = edges(xn, 24000)
        lufs, peak = loudness(c['path'])
        dur = len(xn) / 24000
        speech = (segs[-1][1] - segs[0][0]) if segs else 0
        last_ok = norm(hyp)[-1:] == r[-1:]
        if not last_ok:
            iss.append(f'辨識最後一字是「{norm(hyp)[-1:]}」不是「{r[-1:]}」')
        embs[c['key']] = embed(x16)
        tone = ma_tone(x16, recognize_ts(x16)) if '阿嬤' in c['text'] else None
        recs[c['key']] = {'say': c['say'], 'ma_tone': tone, 'method': c['method'], 'line': c['line'], 'char': c['char'], 'take': c['take'], 'file': f"{c['method']}/{c['path'].name}",
                          'asr': hyp, 'cer': round(e / len(r), 3), 'err': e, 'ops': ops, 'dur': round(dur, 2), 'speech': round(speech, 2),
                          'cps': round(len(r) / speech, 2) if speech else None, 'type_s': round(len(c['text']) * TYPE_MS / 1000, 2),
                          'lufs': lufs, 'peak': peak, 'lead': lead, 'tail': tail, 'issues': iss}
        print('CHECK', c['key'], 'CER', recs[c['key']]['cer'], hyp, iss, flush=True)
    # 同一角色、同一做法的聲音像不像：每個 take 對「這個角色這個做法所有 take 平均聲紋」的相似度
    refs = json.loads((REVIEW / 'refs.json').read_text()) if (REVIEW / 'refs.json').exists() else {}
    for m in METHODS:
        for char in CHARS:
            ks = [k for k, v in recs.items() if v['method'] == m and v['char'] == char]
            if not ks:
                continue
            cen = np.mean([embs[k] for k in ks], axis=0)
            cen /= np.linalg.norm(cen)
            rv = embed(load(MEDIA / 'ref' / refs[char]['file'])) if char in refs else None
            for k in ks:
                recs[k]['spk_sim'] = round(float(embs[k] @ cen), 3)
                if rv is not None and m in ('qwen', 'breeze'):
                    recs[k]['ref_sim'] = round(float(embs[k] @ rv), 3)
    (REVIEW / 'checks.json').write_text(json.dumps(recs, ensure_ascii=False, indent=1), encoding='utf-8')
    print('CHECK_DONE', len(recs))


# ---------- 整理成品 ----------
def finish(src, dst, head=0.05, tail=0.15, lufs=-18.0, af=None):
    """去頭尾靜音（頭留 0.05 秒、尾留 0.15 秒）、單聲道、響度統一。af＝另外的濾波（收音機、電話）。"""
    import pyloudnorm as pyln
    import soundfile as sf
    sr = 24000
    x = load(src, sr)
    db = frames_db(x, sr)
    thr = max(np.percentile(db, 95) - 35, -55)
    idx = np.where(db > thr)[0]
    # 頭尾孤立的小聲響（< 0.06 秒、隔 ≥ 0.3 秒，例如整段切開時帶到上一句的尾巴）不算進來
    while len(idx) > 2:
        gaps = np.where(np.diff(idx) > 30)[0]
        if len(gaps) and gaps[0] < 6:
            idx = idx[gaps[0] + 1:]
            continue
        if len(gaps) and len(idx) - 1 - gaps[-1] < 6:
            idx = idx[:gaps[-1] + 1]
            continue
        break
    s0, s1 = int(idx[0] * 0.01 * sr), min(len(x), int((idx[-1] + 1) * 0.01 * sr))
    # Gemini 的檔一開口就說話（前面沒有留白）：不夠的頭尾補零，不切進字裡
    pre = x[max(0, s0 - int(head * sr)):s0]
    post = x[s1:s1 + int(tail * sr)]
    pre = np.concatenate([np.zeros(int(head * sr) - len(pre), np.float32), pre])
    post = np.concatenate([post, np.zeros(int(tail * sr) - len(post), np.float32)])
    fi, fo = min(int(0.01 * sr), len(pre) - 1), int(0.06 * sr)
    pre[:fi] *= np.linspace(0, 1, fi)  # 只淡入補上的留白，開口處不動（避免吃掉第一個子音）
    y = np.concatenate([pre, x[s0:s1], post]).astype(np.float32)
    y[-fo:] *= np.linspace(1, 0, fo)
    dst.parent.mkdir(parents=True, exist_ok=True)
    if af:
        with tempfile.TemporaryDirectory() as d:
            sf.write(f'{d}/i.wav', y, sr, subtype='FLOAT')
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', f'{d}/i.wav', '-af', af, '-ac', '1', '-ar', str(sr), '-c:a', 'pcm_f32le', f'{d}/o.wav'], check=True)
            y, _ = sf.read(f'{d}/o.wav', dtype='float32')
    meter = pyln.Meter(sr, block_size=0.4 if len(y) / sr > 0.5 else len(y) / sr * 0.8)
    y = y * 10 ** ((lufs - meter.integrated_loudness(y)) / 20)
    pk = np.max(np.abs(y))
    if pk > 0.89:  # 超過 -1 dBFS：只壓峰值（小聲的地方不變），整體響度幾乎不動
        y = 0.89 * np.tanh(y / 0.89)
    sf.write(dst, y.astype(np.float32), sr, subtype='PCM_16')
    return dst


RADIO_AF = 'highpass=f=400,highpass=f=400,lowpass=f=3000,lowpass=f=3000,volume=9dB,asoftclip=type=atan,volume=-9dB'
PHONE_AF = 'highpass=f=300,highpass=f=300,lowpass=f=3400,lowpass=f=3400,acompressor=threshold=-20dB:ratio=3:attack=5:release=60,volume=4dB,asoftclip=type=tanh,volume=-4dB'


# ---------- 盲聽 ----------
def run_blind(a):
    recs = {}
    f = REVIEW / 'blind.json'
    if f.exists():
        recs = json.loads(f.read_text())
    salt = 'v11voice-1205'
    mp = {}
    scene = {lid: s for lid, _, _, s in LINES}
    rubric = (REVIEW / 'rubric.md').read_text(encoding='utf-8')
    work = Path(tempfile.mkdtemp(prefix='voice_blind_'))
    jobs = []
    old = json.loads((REVIEW / 'blind_map.json').read_text()) if (REVIEW / 'blind_map.json').exists() else {}
    mp.update({k: v for k, v in old.items() if (MEDIA / f'{v}.wav').exists()})
    for c in candidates():
        aid = 'c' + hashlib.sha1((salt + c['key']).encode()).hexdigest()[:8]
        mp[aid] = c['key']
        if (aid in recs and 'error' not in recs[aid]) or c['method'] not in a.methods:
            continue
        jobs.append((aid, c))
    (REVIEW / 'blind_map.json').write_text(json.dumps(mp, ensure_ascii=False, indent=1), encoding='utf-8')

    def one(aid, c):
        d = work / aid
        d.mkdir()
        wav = finish(c['path'], d / 'n.wav')
        mp3 = d / f'{aid}.mp3'
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(wav), '-ac', '1', '-b:a', '128k', str(mp3)], check=True)
        pf = d / 'p.txt'
        words = [w for w in TAIGI_WORDS if w in c['text']]
        tg = (REVIEW / 'rubric_taigi_words.md').read_text(encoding='utf-8').replace('{WORDS}', '」「'.join(words)) if words else ''
        pf.write_text(rubric.replace('{CHAR}', CHARS[c['char']]).replace('{TEXT}', c['text']).replace('{SCENE}', scene[c['line']]).replace('{TAIGI}', tg),
                      encoding='utf-8')
        sch = REVIEW / ('schema_taigi_words.json' if words else 'schema.json')
        r = subprocess.run([str(YT / '.venv/bin/python'), str(YT / 'motion/tools/gemini_vision.py'), '--json', '--model', a.model,
                            '--schema', str(sch), '--prompt-file', str(pf), str(mp3)], capture_output=True, text=True, timeout=900)
        t = r.stdout.strip()
        um = re.search(r'USAGE (\{.*?\}) (\S*)', r.stderr)
        if um:
            log_usage('blind', um.group(2), json.loads(um.group(1)), {'id': aid})
        try:
            return aid, json.loads(t[t.index('{'):t.rindex('}') + 1]) | {'_model': um.group(2) if um else ''}
        except Exception:  # noqa: BLE001
            return aid, {'error': (r.stderr or t)[-400:]}

    with cf.ThreadPoolExecutor(a.workers) as ex:
        for aid, res in ex.map(lambda j: one(*j), jobs):
            recs[aid] = res
            cur = json.loads(f.read_text()) if f.exists() else {}  # 別的 blind 程序可能同時在寫：先讀回來再合併
            cur[aid] = res
            f.write_text(json.dumps(cur, ensure_ascii=False, indent=1), encoding='utf-8')
            print('BLIND', aid, {k: res.get(k) for k in ('character_fit', 'natural', 'taiwan', 'accuracy')}, (res.get('one_line') or res.get('error', ''))[:60], flush=True)
    print('BLIND_DONE', len(recs))


# ---------- Gemini 整段一次念（gemini_scene）----------
# 12/05：gemini 每句分開生成，阿嬤 7 句挑出來的聲紋兩兩最低只有 0.24（像不同人），盲聽也常說「太年輕」。
# 改成 7 句放在同一次生成裡念完（模型整段維持同一個人），再照停頓切開、用 SenseVoice 對回每一句。
# 3.8 flash tts 每天 100 次的上限當天用完，這裡用 gemini-2.5-pro-preview-tts（同一個 Achernar 聲音、同一份描述）。
SCENE_MODEL = 'gemini-2.5-pro-preview-tts'


def split_scene(x, sr, lines):
    """整段音檔照 ≥0.2 秒的安靜切成小段，再用動態規劃把連續小段分給每一句（SenseVoice 字錯最少）"""
    db = frames_db(x, sr)
    thr = max(np.percentile(db, 95) - 35, -55)
    on = db > thr
    segs, i = [], 0
    while i < len(on):
        if on[i]:
            j = i
            while j < len(on) and (on[j] or (j + 20 < len(on) and on[j:j + 20].any())):
                j += 1
            segs.append((i, j))
            i = j
        else:
            i += 1
    n, L = len(segs), len(lines)
    cache = {}

    def cost(a, b, li):
        if (a, b) not in cache:
            y = x[int(segs[a][0] * 0.01 * sr):int(segs[b - 1][1] * 0.01 * sr)]
            cache[(a, b)] = norm(recognize(load_arr(y, sr)))
        r = norm(lines[li])
        return edit_ops(r, cache[(a, b)])[0] / len(r)
    INF = 1e9
    D = [[INF] * (n + 1) for _ in range(L + 1)]
    B = [[0] * (n + 1) for _ in range(L + 1)]
    D[0][0] = 0
    for li in range(1, L + 1):
        for b in range(li, n + 1):
            for a in range(max(li - 1, b - 7), b):
                c = D[li - 1][a] + cost(a, b, li - 1)
                if c < D[li][b]:
                    D[li][b], B[li][b] = c, a
    out, b = [], n
    for li in range(L, 0, -1):
        a = B[li][b]
        out.append((segs[a][0] * 0.01, segs[b - 1][1] * 0.01, round(cost(a, b, li - 1), 3)))
        b = a
    return out[::-1], len(segs)


def load_arr(y, sr):
    if sr == SR:
        return y.astype(np.float32)
    idx = np.arange(0, len(y), sr / SR)
    return np.interp(idx, np.arange(len(y)), y).astype(np.float32)


def run_gemini_scene(a):
    import io
    import soundfile as sf
    key = gemini_key()
    model = a.model or SCENE_MODEL
    char = a.char or 'grandma'
    tmpl, voice = prompt_of(char, 'gemini')
    items = [(lid, t) for lid, c, t, _ in LINES if c == char]
    body_text = ('Read the following ' + str(len(items)) + ' lines in order. Each line is a separate moment in the story: '
                 'leave a clear pause of about two seconds after each line. Read exactly the words given, nothing else.\n\n'
                 + '\n\n'.join(t for _, t in items))
    prompt = tmpl.replace('{TEXT}', body_text)
    (PROMPTS / f'{char}_gemini_scene.txt').write_text(f'voice: {voice}\nmodel: {model}\n---\n{prompt}\n', encoding='utf-8')
    for k in range(1, (a.takes or 2) + 1):
        raw_p = MEDIA / 'gemini_scene' / 'raw' / f'{char}_scene_t{k}.wav'
        if not raw_p.exists():
            body = {'contents': [{'role': 'user', 'parts': [{'text': prompt}]}],
                    'generationConfig': {'responseModalities': ['AUDIO'], 'speechConfig': {'voiceConfig': {'prebuiltVoiceConfig': {'voiceName': voice}}}}}
            req = urllib.request.Request(f'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent',
                                         data=json.dumps(body).encode(), headers={'Content-Type': 'application/json', 'x-goog-api-key': key})
            r = json.loads(urllib.request.urlopen(req, timeout=600).read())
            log_usage('tts_scene', r.get('modelVersion', model), r.get('usageMetadata', {}), {'file': f'gemini_scene/raw/{raw_p.name}'})
            d = [p['inlineData'] for c in r.get('candidates', []) for p in c.get('content', {}).get('parts', []) if 'inlineData' in p][0]
            b = base64.b64decode(d['data'])
            if b[:4] == b'RIFF':
                pcm, rate = sf.read(io.BytesIO(b), dtype='float32')
            else:
                rate = int(re.search(r'rate=(\d+)', d['mimeType']).group(1))
                pcm = np.frombuffer(b, dtype='<i2').astype(np.float32) / 32768
            write_wav(raw_p, pcm, rate)
            time.sleep(a.gap)
        x, sr = sf.read(raw_p, dtype='float32')
        parts, nseg = split_scene(x, sr, [t for _, t in items])
        print('SCENE', raw_p.name, f'{len(x) / sr:.1f}s', nseg, 'segs', [(round(p[0], 2), round(p[1], 2), p[2]) for p in parts], flush=True)
        for (lid, _), (t0, t1, c) in zip(items, parts):
            a0, a1 = max(0, int((t0 - 0.12) * sr)), min(len(x), int((t1 + 0.2) * sr))
            write_wav(MEDIA / 'gemini_scene' / f'{lid}_t{k}.wav', x[a0:a1], sr)
    print('SCENE_DONE')


# ---------- Gemini 內建聲音試鏡 ----------
# 12/05 第一輪盲聽：阿嬤用 Sulafat，同一個聲音有的 take 像阿嬤（5 分）、有的「像年輕女性」（1 分）；播報員 Charon 一個 take 被說大陸播音腔。
# 同一份描述換內建聲音試，每個角色挑盲聽平均最高的，再重生那個角色的全部台詞（舊的搬到 gemini_v1/）。
AUDITION = {
    'grandma': (['Gacrux', 'Vindemiatrix', 'Achernar', 'Sulafat'], ['grandma_04', 'grandma_06']),
    'radio': (['Rasalgethi', 'Sadaltager', 'Alnilam', 'Charon'], ['radio_01']),
    'hero': (['Zephyr', 'Autonoe', 'Laomedeia', 'Leda'], ['hero_01']),
    'ming': (['Fenrir', 'Sadachbia', 'Puck'], ['ming_01']),
}


def run_audition(a):
    key = gemini_key()
    model = a.model or GEMINI_TTS
    text = {lid: t for lid, _, t, _ in LINES}
    scene = {lid: s for lid, _, _, s in LINES}
    rubric = (REVIEW / 'rubric.md').read_text(encoding='utf-8')
    f = REVIEW / 'gemini_audition.json'
    recs = json.loads(f.read_text()) if f.exists() else {}
    work = Path(tempfile.mkdtemp(prefix='voice_aud_'))
    for char, (voices, lids) in AUDITION.items():
        tmpl, _ = prompt_of(char, 'gemini')
        for v in voices:
            for lid in lids:
                out = MEDIA / 'gemini_audition' / f'{lid}_{v}.wav'
                if not out.exists():
                    body = {'contents': [{'role': 'user', 'parts': [{'text': tmpl.replace('{TEXT}', text[lid])}]}],
                            'generationConfig': {'responseModalities': ['AUDIO'], 'speechConfig': {'voiceConfig': {'prebuiltVoiceConfig': {'voiceName': v}}}}}
                    for attempt in range(4):
                        req = urllib.request.Request(f'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent',
                                                     data=json.dumps(body).encode(), headers={'Content-Type': 'application/json', 'x-goog-api-key': key})
                        try:
                            r = json.loads(urllib.request.urlopen(req, timeout=300).read())
                        except urllib.error.HTTPError as e:
                            print('AUDITION_HTTP', e.code, flush=True)
                            time.sleep(30 * (attempt + 1))
                            continue
                        log_usage('tts_audition', r.get('modelVersion', model), r.get('usageMetadata', {}), {'file': f'gemini_audition/{out.name}'})
                        aud = [p['inlineData'] for c in r.get('candidates', []) for p in c.get('content', {}).get('parts', []) if 'inlineData' in p]
                        if aud:
                            import io
                            import soundfile as sf
                            pcm, rate = sf.read(io.BytesIO(base64.b64decode(aud[0]['data'])), dtype='float32')
                            write_wav(out, pcm, rate)
                            break
                    time.sleep(a.gap)
                k = f'{lid}_{v}'
                if bscore(recs.get(k, {}).get('blind')) is None and out.exists():
                    x16 = load(out)
                    aid = 'c' + hashlib.sha1(('v11aud' + k).encode()).hexdigest()[:8]
                    d = work / aid
                    d.mkdir()
                    finish(out, d / 'n.wav')
                    mp3 = d / f'{aid}.mp3'
                    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(d / 'n.wav'), '-ac', '1', '-b:a', '128k', str(mp3)], check=True)
                    pf = d / 'p.txt'
                    pf.write_text(rubric.replace('{CHAR}', CHARS[char]).replace('{TEXT}', text[lid]).replace('{SCENE}', scene[lid]).replace('{TAIGI}', ''), encoding='utf-8')
                    r = subprocess.run([str(YT / '.venv/bin/python'), str(YT / 'motion/tools/gemini_vision.py'), '--json', '--model', BLIND_MODEL,
                                        '--schema', str(REVIEW / 'schema.json'), '--prompt-file', str(pf), str(mp3)], capture_output=True, text=True, timeout=900)
                    t = r.stdout.strip()
                    um = re.search(r'USAGE (\{.*?\}) (\S*)', r.stderr)
                    if um:
                        log_usage('blind_audition', um.group(2), json.loads(um.group(1)), {'id': aid})
                    try:
                        bl = json.loads(t[t.index('{'):t.rindex('}') + 1])
                    except Exception:  # noqa: BLE001
                        bl = {'error': (r.stderr or t)[-300:]}
                    recs[k] = {'char': char, 'voice': v, 'line': lid, 'file': f'gemini_audition/{out.name}', 'asr': recognize(x16), 'blind': bl, 'G': bscore(bl)}
                    f.write_text(json.dumps(recs, ensure_ascii=False, indent=1), encoding='utf-8')
                    print('AUDITION', k, recs[k]['G'], recs[k]['asr'], (bl.get('one_line') or bl.get('error', ''))[:70], flush=True)
    for char, (voices, _) in AUDITION.items():
        sc = {v: round(np.mean([r['G'] for r in recs.values() if r['voice'] == v and r['char'] == char and r['G'] is not None]), 2) for v in voices}
        print('AUDITION_MEAN', char, sc)


# ---------- 阿嬤整句講台語（比較版，只做 grandma_06、grandma_07）----------
def run_taigi(a):
    """OmniVoice-Taigi-SuiSiann（CC BY-SA 4.0，輸入台羅），參考音＝挑中的阿嬤聲音（描述生成的，不用模型附的真人參考音）。
    用 ~/Projects/taigi-tts/.venv/bin/python 跑（torch、omnivoice）。每句 a.takes 個 seed。"""
    import unicodedata
    sys.path.insert(0, str(Path.home() / 'Projects/taigi-tts'))
    import torch
    from taigi_tts import TaigiTTS
    tts = TaigiTTS()
    sr = tts.model.sampling_rate
    spec = json.loads((PROMPTS / 'grandma_taigi.json').read_text(encoding='utf-8'))
    for lid, it in spec.items():
        if lid.startswith('_'):
            continue
        for k in range(1, (a.takes or 4) + 1):
            out = MEDIA / 'taigi' / f'{lid}_t{k}.wav'
            if out.exists():
                continue
            torch.manual_seed(SEED_BASE['grandma'] + 70 + k)
            t0 = time.time()
            audio = tts.model.generate(text=unicodedata.normalize('NFC', it['tailo']), language='nan', ref_audio=a.ref, ref_text=a.ref_text,
                                       denoise=False, num_step=32)[0]
            write_wav(out, audio, sr)
            print('TAIGI', out.name, round(len(audio) / sr, 2), 's', round(time.time() - t0, 1), 's gen', flush=True)
    print('TAIGI_DONE')


def run_taigi_asr(a):
    """台語辨識：Breeze-ASR-26（faster-whisper，聯發科開源，台語聽成華語意思），taigi-tts 的 venv 跑。只當輔助。"""
    import glob
    from faster_whisper import WhisperModel
    m = WhisperModel(glob.glob(str(Path.home() / '.cache/huggingface/hub/models--paulpengtw--faster-whisper-Breeze-ASR-26/snapshots/*'))[0],
                     device='cpu', compute_type='int8')
    out = {}
    for p in sorted((MEDIA / 'taigi').glob('*.wav')):
        segs, _ = m.transcribe(str(p), language='zh', beam_size=5, condition_on_previous_text=False, vad_filter=False)
        out[p.stem] = ''.join(sg.text for sg in segs).strip()
        print('TAIGI_ASR', p.stem, out[p.stem], flush=True)
    (REVIEW / 'taigi_asr.json').write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding='utf-8')


def run_taigi_check(a):
    """台語版的檢查：長度、頭尾、響度、跟挑中阿嬤聲音的聲紋相似度＋Gemini 盲聽（rubric_taigi_line.md）。
    台語辨識（Breeze-ASR-26）在 taigi-tts 的 venv，另外跑（見 summary）。"""
    spec = json.loads((PROMPTS / 'grandma_taigi.json').read_text(encoding='utf-8'))
    picks = json.loads((REVIEW / 'picks.json').read_text())['picks']
    gv = np.mean([embed(load(MEDIA / f'{picks[lid]}.wav')) for lid, c, _, _ in LINES if c == 'grandma'], axis=0)
    gv /= np.linalg.norm(gv)
    scene = {lid: s for lid, _, _, s in LINES}
    f = REVIEW / 'taigi.json'
    recs = json.loads(f.read_text()) if f.exists() else {}
    rubric = (REVIEW / 'rubric_taigi_line.md').read_text(encoding='utf-8')
    work = Path(tempfile.mkdtemp(prefix='voice_taigi_'))
    for p in sorted((MEDIA / 'taigi').glob('grandma_0[67]_t*.wav')):
        lid = p.stem.rsplit('_', 1)[0]
        it = spec[lid]
        x16, xn = load(p), load(p, 24000)
        lead, tail, iss, segs = edges(xn, 24000)
        lufs, peak = loudness(p)
        rec = recs.get(p.stem, {})
        rec |= {'file': f'taigi/{p.name}', 'line': lid, 'tailo': it['tailo'], 'dur': round(len(xn) / 24000, 2), 'lead': lead, 'tail': tail, 'issues': iss,
                'lufs': lufs, 'spk_sim_to_picked_grandma': round(float(embed(x16) @ gv), 3), 'sensevoice': recognize(x16),
                'breeze_asr': (json.loads((REVIEW / 'taigi_asr.json').read_text()) if (REVIEW / 'taigi_asr.json').exists() else {}).get(p.stem)}
        if bscore(rec.get('blind')) is None:
            aid = 'c' + hashlib.sha1(('v11taigi' + p.stem).encode()).hexdigest()[:8]
            d = work / aid
            d.mkdir()
            mp3 = d / f'{aid}.mp3'
            finish(p, d / 'n.wav')
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(d / 'n.wav'), '-ac', '1', '-b:a', '128k', str(mp3)], check=True)
            pf = d / 'p.txt'
            pf.write_text(rubric.replace('{HAN}', it['han']).replace('{TAILO}', it['tailo']).replace('{ZH}', it['zh']).replace('{SCENE}', scene[lid]), encoding='utf-8')
            r = subprocess.run([str(YT / '.venv/bin/python'), str(YT / 'motion/tools/gemini_vision.py'), '--json', '--model', a.model or BLIND_MODEL,
                                '--schema', str(REVIEW / 'schema.json'), '--prompt-file', str(pf), str(mp3)], capture_output=True, text=True, timeout=900)
            t = r.stdout.strip()
            um = re.search(r'USAGE (\{.*?\}) (\S*)', r.stderr)
            if um:
                log_usage('blind_taigi', um.group(2), json.loads(um.group(1)), {'id': aid})
            try:
                rec['blind'] = json.loads(t[t.index('{'):t.rindex('}') + 1])
            except Exception:  # noqa: BLE001
                rec['blind'] = {'error': (r.stderr or t)[-400:]}
            rec['blind_id'] = aid
        rec['G'] = bscore(rec.get('blind'))
        recs[p.stem] = rec
        f.write_text(json.dumps(recs, ensure_ascii=False, indent=1), encoding='utf-8')
        print('TAIGI_CHECK', p.stem, rec['dur'], 's sim', rec['spk_sim_to_picked_grandma'], 'G', rec['G'], iss, (rec['blind'].get('one_line') or rec['blind'].get('error', ''))[:80], flush=True)
    for lid in ('grandma_06', 'grandma_07'):
        ks = [k for k in recs if recs[k]['line'] == lid and recs[k]['G'] is not None]
        if ks:
            b = max(ks, key=lambda k: (recs[k]['G'] - 0.4 * len(recs[k]['issues']), recs[k]['spk_sim_to_picked_grandma']))
            finish(MEDIA / recs[b]['file'], MEDIA / 'picked' / f'{lid}_taigi.wav')
            print('TAIGI_PICK', lid, b)


KS = ('character_fit', 'natural', 'taiwan', 'accuracy')


def bscore(b):
    return round(sum(b[k] for k in KS) / 4, 2) if b and all(isinstance(b.get(k), int) for k in KS) else None


def run_pick(a):
    checks = json.loads((REVIEW / 'checks.json').read_text())
    blind = json.loads((REVIEW / 'blind.json').read_text())
    mp = json.loads((REVIEW / 'blind_map.json').read_text())
    for aid, key in mp.items():
        if key in checks:
            checks[key]['blind'] = blind.get(aid, {})
            checks[key]['blind_id'] = aid
            checks[key]['G'] = bscore(blind.get(aid))
    for k, v in checks.items():
        # 「開頭沒有留白」不扣（Gemini 一開口就說話，辨識第一個字都對；整理時補 0.05 秒）；最後一字念錯已算在錯字裡
        pen = 0.6 * v['err'] + 0.4 * len([i for i in v['issues'] if '辨識最後一字' not in i and '開頭沒有留白' not in i]) + (0.3 if v['spk_sim'] < 0.55 else 0)
        v['score'] = round((v['G'] or 0) - pen, 2)
    force = dict(x.split('=') for x in (a.force or []))
    picks, table = {}, {}
    for char in CHARS:
        lids = [lid for lid, c, _, _ in LINES if c == char]
        table[char] = {}
        for m in METHODS:
            opts = {lid: [v for v in checks.values() if v['method'] == m and v['line'] == lid] for lid in lids}
            if any(not o for o in opts.values()):
                continue
            # 同一個角色要聽起來是同一個人：每句各挑一個 take 的所有組合裡，找「平均分數 − 3×(0.6 − 兩兩聲紋最低相似度)」最高的。
            # 12/05：每句各挑最高分，阿嬤 7 句兩兩最低只有 0.10（gemini_scene 兩次生成的聲音是兩個人，同一次生成裡 0.58–0.90）
            emb = {v['file']: embed(load(MEDIA / v['file'])) for o in opts.values() for v in o}
            best, best_obj, best_min = None, -1e9, None
            for combo in itertools.product(*opts.values()):
                sc = float(np.mean([v['score'] for v in combo]))
                es = [emb[v['file']] for v in combo]
                mn = min((float(es[i] @ es[j]) for i in range(len(es)) for j in range(i + 1, len(es))), default=1.0)
                obj = sc - 3 * max(0.0, 0.6 - mn)
                if obj > best_obj:
                    best, best_obj, best_min = combo, obj, mn
            best = dict(zip(lids, best))
            allm = [v for v in checks.values() if v['method'] == m and v['char'] == char]
            table[char][m] = {'best_mean': round(best_obj, 2), 'score_mean': round(np.mean([b['score'] for b in best.values()]), 2),
                              'min_pair_sim': round(best_min, 3),
                              'G_mean_all': round(np.mean([v['G'] for v in allm if v['G'] is not None]), 2),
                              'cer_all': round(sum(v['err'] for v in allm) / sum(len(norm(dict((l, t) for l, _, t, _ in LINES)[v['line']])) for v in allm), 3),
                              'picked_takes': {lid: b['take'] for lid, b in best.items()}}
        m = force.get(char) or max(table[char], key=lambda mm: table[char][mm]['best_mean'])
        table[char]['chosen'] = m
        for lid, take in table[char][m]['picked_takes'].items():
            picks[lid] = f'{m}/{lid}_{take}'
    # 輸出
    out = MEDIA / 'picked'
    for lid, key in picks.items():
        src = MEDIA / f'{key}.wav'
        finish(src, out / f'{lid}.wav')
        if lid.startswith('radio'):
            finish(src, out / f'{lid}_fx.wav', af=RADIO_AF)
        if lid.startswith('ming'):
            finish(src, out / f'{lid}_fx.wav', af=PHONE_AF)
    # 挑中的同一角色聲紋兩兩相似度
    for char in CHARS:
        ks = [picks[lid] for lid, c, _, _ in LINES if c == char]
        es = [embed(load(MEDIA / f'{k}.wav')) for k in ks]
        sims = [float(es[i] @ es[j]) for i in range(len(es)) for j in range(i + 1, len(es))]
        table[char]['picked_min_pair_sim'] = round(min(sims), 3) if sims else None
    for p in sorted(out.glob('*.wav')):
        lu, pk = loudness(p)
        print('PICKED', p.name, f'{len(load(p, 24000)) / 24000:.2f}s', lu, 'LUFS', pk, 'dBFS', flush=True)
    (REVIEW / 'checks_scored.json').write_text(json.dumps(checks, ensure_ascii=False, indent=1), encoding='utf-8')
    (REVIEW / 'picks.json').write_text(json.dumps({'picks': picks, 'by_char': table, 'force': force}, ensure_ascii=False, indent=1), encoding='utf-8')
    print('PICK_DONE', json.dumps({c: table[c]['chosen'] for c in CHARS}))


def run_summary(a):
    """checks_scored.json＋picks.json → summary.md 的表格部分（結論另外手寫在最後面「判斷」那節，重跑會保留）"""
    C = json.loads((REVIEW / 'checks_scored.json').read_text())
    P = json.loads((REVIEW / 'picks.json').read_text())
    keep = ''
    f = REVIEW / 'summary.md'
    if f.exists() and '\n## 判斷' in f.read_text():
        keep = f.read_text()[f.read_text().index('\n## 判斷'):]
    L = ['# v1.1 人物說話聲候選評比（2026-12-05）', '',
         '工具：tools/voice_v11.py。聲音描述在 art/prompts/v11_voice/，音檔在 ~/Projects/plusform-game-media/audio/v11/voice/（不進 git）。',
         '字錯率＝SenseVoice 辨識對原文（簡繁、它他牠、嬤媽罵當同一字）；G＝Gemini 盲聽四項平均（像角色、自然、台灣腔、念對，1–5），盲聽看不到做法。',
         '分數＝G − 0.6×錯字數 − 0.4×頭尾問題數（「開頭沒有留白」不算）− 0.3（聲紋離同角色平均 < 0.55）。',
         '同一個角色要像同一個人：每句各挑一個 take 的所有組合裡，挑「平均分數 − 3×(0.6 − 兩兩聲紋最低相似度)」最高的（3D-Speaker 聲紋）；每個角色挑這個值最高的做法。',
         'gemini_scene＝阿嬤 7 句放在同一次生成裡念完再切開（gemini-2.5-pro-preview-tts），同一次生成裡兩兩相似度 0.58–0.90，不同次只有 0.1–0.47。', '',
         '## 三種做法總表', '', '| 做法 | 候選數 | 字錯率 | 盲聽 G 平均 | 像角色 | 自然 | 台灣腔 | 念對 | 阿嬤／阿孫念成台語 |', '|---|---|---|---|---|---|---|---|---|']
    for m in METHODS:
        vs = [v for v in C.values() if v['method'] == m]
        if not vs:
            L.append(f'| {m} | 0 | — | — | — | — | — | — | — |')
            continue
        tot = sum(len(norm(dict((l, t) for l, _, t, _ in LINES)[v['line']])) for v in vs)
        g = [v for v in vs if v['G'] is not None]
        tw = [w for v in vs for w in (v.get('blind') or {}).get('taigi_words', [])]
        tws = f"{sum(w['heard_as'] == '台語念法' for w in tw)}/{len(tw)}" if tw else '—'
        L.append(f"| {m} | {len(vs)} | {sum(v['err'] for v in vs) / tot:.1%} | {np.mean([v['G'] for v in g]):.2f} | "
                 + ' | '.join(f"{np.mean([v['blind'][k] for v in g]):.2f}" for k in KS) + f' | {tws} |')
    L += ['', '## 每個角色', '']
    for char in CHARS:
        t = P['by_char'][char]
        L += [f"### {CHARS[char]} → 挑 {t['chosen']}（挑中各句聲紋兩兩最低相似度 {t.get('picked_min_pair_sim')}）", '',
              '| 做法 | 挑選值 | 挑中各句分數平均 | 挑中兩兩聲紋最低 | 全部 take 的 G 平均 | 字錯率 |', '|---|---|---|---|---|---|']
        for m in METHODS:
            if m in t:
                L.append(f"| {m} | {t[m]['best_mean']} | {t[m]['score_mean']} | {t[m]['min_pair_sim']} | {t[m]['G_mean_all']} | {t[m]['cer_all']:.1%} |")
        L.append('')
    L += ['## 每句挑中的 take', '', '| 句 | 挑中 | 長度 | 字打完 | 字錯 | G | 盲聽一句話 | 程式抓到的問題 |', '|---|---|---|---|---|---|---|---|']
    for lid, _, _, _ in LINES:
        v = C[P['picks'][lid]]
        L.append(f"| {lid} | {P['picks'][lid]} | {v['speech']:.1f}s | {v['type_s']:.1f}s | {v['err']} | {v['G']} | {(v.get('blind') or {}).get('one_line', '')} | {'；'.join(v['issues'])} |")
    L += ['', '## 全部候選', '', '| 候選 | 盲聽代號 | 字錯 | 辨識 | G | 像/自然/台灣/念對 | 阿嬤阿孫 | 嬤的音高 | 聲紋 | 分數 | 問題 |', '|---|---|---|---|---|---|---|---|---|---|---|']
    for k, v in sorted(C.items()):
        b = v.get('blind') or {}
        tw = '、'.join(f"{w['word']}:{w['heard_as']}" for w in b.get('taigi_words', []))
        mt = (v.get('ma_tone') or {}).get('contour', '')
        L.append(f"| {k} | {v.get('blind_id', '')} | {v['err']} | {v['asr']} | {v['G']} | {'/'.join(str(b.get(x, '')) for x in KS)} | {tw} | {mt} | {v['spk_sim']} | {v['score']} | {'；'.join(v['issues'] + b.get('problems', []))[:160]} |")
    f.write_text('\n'.join(L) + '\n' + keep, encoding='utf-8')
    print('SUMMARY', f)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('cmd', choices=['qwen', 'ref', 'breeze', 'gemini', 'audition', 'check', 'blind', 'pick', 'taigi', 'taigi_check', 'taigi_asr', 'summary', 'refblind', 'gemini_scene'])
    ap.add_argument('--takes', type=int)
    ap.add_argument('--refs', type=int, default=3)
    ap.add_argument('--cfg', type=float, default=4.0)
    ap.add_argument('--model')
    ap.add_argument('--workers', type=int, default=4)
    ap.add_argument('--force', nargs='*')
    ap.add_argument('--methods', nargs='*', default=list(METHODS), help='blind：只聽這幾種做法')
    ap.add_argument('--gap', type=float, default=7.0, help='gemini：每次生成後等幾秒（每分鐘上限）')
    ap.add_argument('--instruct', action='store_true', help='breeze：加聲音描述（預設不加，見 run_breeze 註解）')
    ap.add_argument('--char', help='gemini_scene：哪個角色（預設 grandma）')
    ap.add_argument('--ref', help='taigi：參考音（挑中的阿嬤聲音）')
    ap.add_argument('--ref-text', help='taigi：參考音的逐字稿')
    a = ap.parse_args()
    REVIEW.mkdir(parents=True, exist_ok=True)
    if a.cmd == 'blind':
        a.model = a.model or BLIND_MODEL
    {'qwen': run_qwen, 'ref': run_ref, 'breeze': run_breeze, 'gemini': run_gemini, 'check': run_check, 'blind': run_blind, 'pick': run_pick,
     'taigi': run_taigi, 'taigi_check': run_taigi_check, 'audition': run_audition, 'taigi_asr': run_taigi_asr, 'summary': run_summary, 'refblind': run_refblind, 'gemini_scene': run_gemini_scene}[a.cmd](a)


if __name__ == '__main__':
    main()
