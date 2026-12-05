"""配樂處理：把挑好的 Lyria 長曲（約 3 分鐘）剪成一段能無縫循環的背景音樂，轉成 .opus（Chrome、Android、Firefox）與 .m4a（iPhone）。
做法：
1. 找節拍；開頭取第 1 秒之後的第一拍（跳過前奏的空白）。循環裡有「空洞」（連續 3 個 50 ms 窗比整段平均小 24 dB 以上，
   聽起來像音樂斷掉），就在前 40 秒裡一小節一小節試開頭，挑沒有空洞、接縫分數最高的
   （12/04：戰鬥曲開頭幾秒有休止，每次循環回來都斷一下；長片短片製作中心量到的）。
2. 結尾從「跟開頭隔整數小節、長度 55–95 秒」的拍點裡挑：接下來 4 小節的和聲（chroma）、音色（MFCC）、音量最像開頭 4 小節的那一點。
3. 結尾之後的一拍跟開頭等功率交叉淡化，播完接回開頭聽不出接縫（接回去的第一個樣本就是原曲結尾的下一個樣本）。
4. 整段用固定倍率調到差不多的音量（不用動態壓縮，循環接點才不會忽大忽小）。
挑哪首寫在 art/picks/music_<round>.json，接點與分數寫回同一個檔案的 _loops。
用法：.venv/bin/python tools/process_music.py v01
"""
import json, subprocess, sys, tempfile
from pathlib import Path
import numpy as np
import librosa, soundfile as sf

ROOT = Path(__file__).resolve().parents[1]
MEDIA = Path.home() / 'Projects/plusform-game-media/music'
OUT = ROOT / 'public/assets/game/audio'
SR = 44100
TARGET_RMS_DB = -20.0   # 背景音樂的音量（整段平均）
PEAK_DB = -1.0


def feats(mono, sr, hop=512):
    chroma = librosa.feature.chroma_stft(y=mono, sr=sr, hop_length=hop)
    mfcc = librosa.feature.mfcc(y=mono, sr=sr, n_mfcc=13, hop_length=hop)
    rms = librosa.feature.rms(y=mono, hop_length=hop)[0]
    return chroma, mfcc, rms, hop


def cos(a, b):
    return float(np.dot(a, b) / (np.linalg.norm(a) * np.linalg.norm(b) + 1e-9))


HOLE_DB, HOLE_RUN = -24.0, 3   # 比整段平均小 24 dB、連續 3 個 50 ms 窗以上算空洞


def holes(mono, sr, a, b):
    """mono[a:b] 裡的空洞：回傳 [(開始秒數（從 a 算）, 長度秒數)]"""
    n = int(sr * 0.05); seg = mono[a:b]; k = len(seg) // n
    db = 10 * np.log10((seg[:k * n].reshape(k, n) ** 2).mean(1) + 1e-12)
    ref = 10 * np.log10((seg ** 2).mean() + 1e-12)
    low = db < ref + HOLE_DB
    out, i = [], 0
    while i < k:
        if low[i]:
            j = i
            while j < k and low[j]: j += 1
            if j - i >= HOLE_RUN: out.append((round(i * 0.05, 2), round((j - i) * 0.05, 2)))
            i = j
        else:
            i += 1
    return out


def find_loop(y, sr, min_s=55, max_s=95, start_s=1.0):
    mono = librosa.to_mono(y)
    tempo, beats = librosa.beat.beat_track(y=mono, sr=sr, units='samples')
    tempo = float(np.atleast_1d(tempo)[0])
    beat = 60 / tempo * sr
    chroma, mfcc, rms, hop = feats(mono, sr)
    ia0 = int(np.searchsorted(beats, sr * start_s))
    # 開頭取第 1 秒後的第一拍；這樣的循環有空洞，就在前 40 秒裡一小節一小節試，挑沒有空洞、接縫分數最高的
    best = loop_from(mono, sr, beats, ia0, beat, chroma, mfcc, rms, hop, min_s, max_s)
    if not best or holes(mono, sr, best['a'], best['b']):
        cands = []
        for ia in range(ia0 + 4, len(beats), 4):
            if beats[ia] > sr * 41: break
            c = loop_from(mono, sr, beats, ia, beat, chroma, mfcc, rms, hop, min_s, max_s)
            if c and not holes(mono, sr, c['a'], c['b']):
                c['skipped_s'] = round((beats[ia] - beats[ia0]) / sr, 2)
                cands.append(c)
        best = max(cands, key=lambda c: c['score']) if cands else None
    if not best:
        raise SystemExit('找不到沒有空洞的循環點')
    best['tempo'] = round(tempo, 1)
    best['xfade'] = int(beat)  # 交叉淡化一拍
    return best


def loop_from(mono, sr, beats, ia, beat, chroma, mfcc, rms, hop, min_s, max_s):
    a = int(beats[ia])
    win = int(16 * beat)  # 4 小節

    def block(s):
        f0, f1 = s // hop, (s + win) // hop
        return chroma[:, f0:f1], mfcc[:, f0:f1], rms[f0:f1]

    ca, ma, ra = block(a)
    best = None
    for ib in range(ia + 4, len(beats), 4):
        b = int(beats[ib])
        L = (b - a) / sr
        if L < min_s: continue
        if L > max_s or b + win + int(beat) >= mono.size: break
        cb, mb, rb = block(b)
        n = min(ca.shape[1], cb.shape[1])
        # 一格一格比（拍子對齊時同一個位置的和聲應該一樣），再加上整段音色與音量
        s_chroma = np.mean([cos(ca[:, k], cb[:, k]) for k in range(n)])
        s_mfcc = cos(ma.mean(1), mb.mean(1))
        s_rms = 1 - abs(np.log((ra.mean() + 1e-6) / (rb.mean() + 1e-6)))
        score = s_chroma + 0.5 * s_mfcc + 0.5 * s_rms
        if not best or score > best['score']:
            best = {'a': a, 'b': b, 'score': round(float(score), 3), 'chroma': round(float(s_chroma), 3), 'seconds': round(L, 2), 'bars': (ib - ia) // 4}
    return best


def make_loop(y, lp):
    a, b, X = lp['a'], lp['b'], lp['xfade']
    out = y[:, a:b].copy()
    t = np.linspace(0, 1, X, endpoint=False)
    out[:, :X] = y[:, a:a + X] * np.sin(t * np.pi / 2) + y[:, b:b + X] * np.cos(t * np.pi / 2)
    rms_db = 20 * np.log10(np.sqrt(np.mean(out ** 2)) + 1e-9)
    g = 10 ** ((TARGET_RMS_DB - rms_db) / 20)
    peak = np.max(np.abs(out)) * g
    if peak > 10 ** (PEAK_DB / 20): g *= 10 ** (PEAK_DB / 20) / peak
    lp['gain_db'] = round(float(20 * np.log10(g)), 2)
    return out * g


def seam_jump(loop):
    """接縫處（最後 → 開頭）的樣本跳動，跟曲子裡一般相鄰樣本的跳動比。接得好應該差不多。"""
    d = np.abs(np.diff(loop, axis=1))
    seam = np.abs(loop[:, 0] - loop[:, -1]).max()
    return round(float(seam / (np.percentile(d, 99.9) + 1e-9)), 3)


def main(rnd, only=None):
    pf = ROOT / 'art/picks' / f'music_{rnd}.json'
    cfg = json.loads(pf.read_text())
    OUT.mkdir(parents=True, exist_ok=True)
    loops = dict(cfg.get('_loops', {}))
    for key, f in cfg['picks'].items():
        if only and key not in only: continue
        # picks 的值可以是檔名，或 {"file": 檔名, "max_s": 秒}：循環最長幾秒（避開後面有人聲的段落，v10 燈塔曲）；
        # "start_s"：從第幾秒之後開始找開頭（v1.1.5 盲測 Gemini：山上那首前奏 4.5–6.5 秒有一聲像打雷的寬頻噪音，每次循環都響）
        opt = f if isinstance(f, dict) else {'file': f}
        y, _ = librosa.load(MEDIA / rnd / opt['file'], sr=SR, mono=False)
        if y.ndim == 1: y = np.stack([y, y])
        lp = find_loop(y, SR, opt.get('min_s', 55), opt.get('max_s', 95), opt.get('start_s', 1.0))
        loop = make_loop(y, lp)
        lp['seam_jump'] = seam_jump(loop)
        with tempfile.TemporaryDirectory() as d:
            w = Path(d) / 'loop.wav'
            sf.write(w, loop.T, SR, subtype='PCM_24')
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(w), '-c:a', 'libopus', '-b:a', '96k', '-vbr', 'on', str(OUT / f'{key}.opus')], check=True)
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(w), '-c:a', 'aac_at', '-b:a', '128k', str(OUT / f'{key}.m4a')], check=True)
            # 試聽用：循環接縫前後各 6 秒（媒體資料夾，不進 git）
            prev = MEDIA / rnd / 'seams'; prev.mkdir(exist_ok=True)
            k = 6 * SR
            sf.write(prev / f'{key}_seam.wav', np.concatenate([loop[:, -k:], loop[:, :k]], axis=1).T, SR)
        loops[key] = {kk: lp[kk] for kk in ('tempo', 'seconds', 'bars', 'score', 'chroma', 'gain_db', 'seam_jump')} | {'start_s': round(lp['a'] / SR, 3), 'end_s': round(lp['b'] / SR, 3)}
        if lp.get('skipped_s'): loops[key]['skipped_s'] = lp['skipped_s']  # 為了避開空洞，開頭往後挪了幾秒
        print('LOOP', key, json.dumps(loops[key], ensure_ascii=False), flush=True)
    cfg['_loops'] = loops
    pf.write_text(json.dumps(cfg, ensure_ascii=False, indent=1) + '\n')
    subprocess.run([sys.executable, str(ROOT / 'tools/build_manifest.py')], check=True)


if __name__ == '__main__':
    # 用法：process_music.py v01 [只處理的 key ...]，例：process_music.py v01 bgm_battle
    main(sys.argv[1] if len(sys.argv) > 1 else 'v01', set(sys.argv[2:]) or None)
