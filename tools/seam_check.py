"""循環接縫檢查（2026-12-04）。
為什麼要量：請 Gemini 聽接縫前後 12 秒，連故意硬切、切在拍子中間的對照組都給 5 分（滿分），聽不出來，所以改用量的。
循環是「播到 b 就接回 a」，所以拿原曲 a 之後 8 拍跟 b 之後 8 拍比（接得好，兩段應該幾乎一樣）：
- phase：兩段的起音（onset）錯開幾分之幾拍。0 是拍子完全對齊，0.5 是差半拍（聽起來會絆一下）。
- onset_corr：拍子對齊時兩段起音的相關係數（節奏型態像不像，1 最像）。
- chroma：兩段和聲逐格相似度（1 最像；接縫處交叉淡化一拍，和聲不同會打架）。
- seam_jump：做好的循環檔頭尾樣本跳動，跟曲子裡一般相鄰樣本比（>1.5 可能有爆音）。
- through（第二個量法，直接量做好的循環檔）：接縫前的拍點推算接縫後的拍點，實際差幾分之幾拍。
- ok：through ≤ 0.1、phase ≤ 0.1、seam_jump ≤ 1.5。實際接點跟「差半拍」對照組的 phase 都 ≥ 0.4 時，第一個量法分不出來，只看 through。
  12/04 驗證：六首實際接點全過；18 個「差半拍、差 1/4 拍、硬切」對照組抓到 17 個（漏掉的是標題曲的差半拍：八分音符為主，差半拍兩個量法都一樣）。
量不出來的：小節錯位（「早兩拍接」對照組拍子是對的，數字跟正常的分不開）。這點靠 process_music.py 的做法保證：開頭與結尾隔整數小節、和聲最像。
八分音符為主的曲子（標題、村子），差半拍也會被當成對齊。
對照組（同一首故意剪壞）：差半拍、差 1/4 拍、早兩拍接（拍子對但小節錯位）、硬切（隨便挑一點、不淡化）。
用法：.venv/bin/python tools/seam_check.py v01 → 印出每首與對照組的數字，寫進 art/review/music_<round>/seams.json
"""
import json, sys
from pathlib import Path
import numpy as np
import librosa

sys.path.insert(0, str(Path(__file__).parent))
from process_music import MEDIA, SR, ROOT, make_loop  # noqa: E402

HOP = 256


def cos(u, v):
    return float(np.dot(u, v) / (np.linalg.norm(u) * np.linalg.norm(v) + 1e-9))


def measure(mono, a, b, beat):
    n = int(8 * beat)
    if b + n > mono.size: n = mono.size - b
    ya, yb = mono[a:a + n], mono[b:b + n]
    ea = librosa.onset.onset_strength(y=ya, sr=SR, hop_length=HOP)
    eb = librosa.onset.onset_strength(y=yb, sr=SR, hop_length=HOP)
    m = min(ea.size, eb.size); ea, eb = ea[:m] - ea[:m].mean(), eb[:m] - eb[:m].mean()
    L = max(2, int(round(beat / HOP)))
    lags = list(range(-(L // 2), L // 2 + 1))

    def xc(k):
        u, v = (ea[k:], eb[:m - k]) if k >= 0 else (ea[:m + k], eb[-k:])
        return cos(u, v)
    cs = [xc(k) for k in lags]
    i = int(np.argmax(cs))
    ca = librosa.feature.chroma_stft(y=ya, sr=SR, hop_length=512)
    cb = librosa.feature.chroma_stft(y=yb, sr=SR, hop_length=512)
    k = min(ca.shape[1], cb.shape[1])
    c0, cb_ = cs[lags.index(0)], cs[i]
    return {'phase': round(abs(lags[i]) / L, 3), 'onset_corr': round(c0, 3), 'onset_best': round(cb_, 3),
            # 拍子對齊：不錯開時的相關要接近最好的那個錯開量（八分音符為主的曲子，差半拍也會一樣高，分不出來）
            'aligned': bool(c0 >= 0.85 * cb_ and c0 > 0.15),
            'chroma': round(float(np.mean([cos(ca[:, j], cb[:, j]) for j in range(k)])), 3)}


def through(y, a, b, tempo, xfade=True):
    """第二個量法，直接量做好的循環檔：把循環轉半圈讓接縫在正中間，接縫前、後 12 秒各自找拍點，
    用接縫前的拍點推算接縫後應該在哪，看實際拍點差幾分之幾拍（0 = 拍子一路接下去；0.5 = 接縫處差半拍）。"""
    lp = {'a': a, 'b': b, 'xfade': int(60 / tempo * SR) if xfade else 0}
    loop = make_loop(y[None, :], lp)[0]
    s = loop.size // 2
    r = np.roll(loop, s)
    W = int(12 * SR)
    _, bl = librosa.beat.beat_track(y=r[s - W:s], sr=SR, start_bpm=tempo, units='time')
    _, br = librosa.beat.beat_track(y=r[s:s + W], sr=SR, start_bpm=tempo, units='time')
    if len(bl) < 6 or len(br) < 6: return None
    P = float(np.median(np.diff(bl[-8:])))
    t_last = bl[-1] - W / SR  # 接縫前最後一拍（以接縫為 0）
    res = [((t - t_last) / P) % 1 for t in br[:6]]
    res = [min(x, 1 - x) for x in res]
    return round(float(np.median(res)), 3)


def jump(left, right):
    """left 的最後一個樣本接 right 的第一個樣本，跳動跟一般相鄰樣本比"""
    d = np.abs(np.diff(np.concatenate([left[-SR:], right[:SR]])))
    return round(float(abs(right[0] - left[-1]) / (np.percentile(d, 99.9) + 1e-9)), 3)


def main(rnd):
    cfg = json.loads((ROOT / 'art/picks' / f'music_{rnd}.json').read_text())
    out = {}
    rng = np.random.default_rng(1204)
    for key, f in cfg['picks'].items():
        lp = cfg['_loops'][key]
        f = f['file'] if isinstance(f, dict) else f  # picks 的值可以是 {file, max_s}（process_music.py）
        y, _ = librosa.load(MEDIA / rnd / f, sr=SR, mono=True)
        beat = 60 / lp['tempo'] * SR
        a, b = int(round(lp['start_s'] * SR)), int(round(lp['end_s'] * SR))
        res = {'實際接點': measure(y, a, b, beat) | {'seam_jump': lp['seam_jump'], 'through': through(y, a, b, lp['tempo'])}}
        for name, bb in [('對照：差半拍', b + int(beat / 2)), ('對照：差 1/4 拍', b + int(beat / 4)), ('對照：早兩拍接', b - int(2 * beat))]:
            res[name] = measure(y, a, bb, beat) | {'through': through(y, a, bb, lp['tempo'])}
        cut = int(b - beat * (3 + rng.random() * 8))  # 硬切：不在拍點、不淡化
        res['對照：硬切'] = measure(y, a, cut, beat) | {'seam_jump': jump(y[a:cut], y[a:]), 'through': through(y, a, cut, lp['tempo'], xfade=False)}
        # 判定：第二個量法（through）≤ 0.1，第一個量法（phase）≤ 0.1，接縫不爆音（seam_jump ≤ 1.5）。
        # 例外：實際接點與「差半拍」對照組的 phase 都 ≥ 0.4 時，代表這首的起音每半拍就重複一次，第一個量法分不出來，只看第二個。
        excuse = res['實際接點']['phase'] >= 0.4 and res['對照：差半拍']['phase'] >= 0.4
        for r in res.values():
            th = r.get('through')
            r['ok'] = (th is not None and th <= 0.1) and (r['phase'] <= 0.1 or excuse) and r.get('seam_jump', 0) <= 1.5
        res['_第一個量法分不出差半拍'] = excuse
        out[key] = res
        for name, r in res.items():
            if isinstance(r, dict): print(f'{key:12s} {name:10s} ' + '  '.join(f'{k}={v}' for k, v in r.items()), flush=True)
    p = ROOT / 'art/review' / f'music_{rnd}' / 'seams.json'
    p.write_text(json.dumps(out, ensure_ascii=False, indent=1) + '\n')
    print('SEAMS', p)


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'v01')
