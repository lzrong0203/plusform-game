# 地形分不分得出來（v1.1.5 盲測 Gemini：山上茶園、漁港整片暗綠，茶樹、草地、高草叢在手機上分不出哪裡能走、哪裡會遇到島獸）。
# 直接量地圖原圖：照地圖格子把每一格歸成三類——能走的地面、會遇到島獸的高草叢、不能走的（樹、茶樹、牆、水）——
# 每格取中間 60% 的平均 L*（明度）和 a*b*（顏色），再看三類之間差多少。
# 判斷：兩類的明度中位數差 ΔL < 8、顏色差 ΔE < 12 就算「手機上分不太出來」（村子、竹林這兩張盲測沒人抱怨，拿來當對照）。
# 用法：.venv/bin/python docs/research/readability/terrain_contrast.py [地圖 id ...]
import json, sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from palette_eval import to_lab  # noqa: E402

ROOT = Path(__file__).resolve().parents[3]
ASSET = ROOT / 'public/assets/game'
MAPS = ROOT / 'src/data/maps'


def tiles(mid: str):
    m = json.loads((MAPS / f'{mid}.json').read_text())
    im = Image.open(ASSET / f"{m['art']['map']}.webp").convert('RGB')
    rows = m['rows']; H, W = len(rows), len(rows[0])
    im = im.resize((W * 32, H * 32), Image.LANCZOS)
    lab = to_lab(np.asarray(im))
    out = {'ground': [], 'grass': [], 'blocked': []}
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            t = m['legend'][ch]
            cell = lab[y * 32 + 6:y * 32 + 26, x * 32 + 6:x * 32 + 26].reshape(-1, 3).mean(0)
            k = 'grass' if t.get('encounter') else 'ground' if t.get('walk') else 'blocked'
            out[k].append(cell)
    return {k: np.array(v) for k, v in out.items() if v}


def compare(mid: str):
    t = tiles(mid)
    med = {k: np.median(v, axis=0) for k, v in t.items()}
    res = {'map': mid, 'n': {k: len(v) for k, v in t.items()}, 'L': {k: round(float(v[0]), 1) for k, v in med.items()}}
    pairs = [('ground', 'grass'), ('ground', 'blocked'), ('grass', 'blocked')]
    for a, b in pairs:
        if a in med and b in med:
            dL = abs(med[a][0] - med[b][0]); dE = float(np.linalg.norm(med[a] - med[b]))
            res[f'{a}-{b}'] = {'dL': round(float(dL), 1), 'dE': round(dE, 1), 'ok': bool(dL >= 8 or dE >= 12)}
    return res


if __name__ == '__main__':
    ids = sys.argv[1:] or [p.stem for p in sorted(MAPS.glob('*.json'))]
    for mid in ids:
        try:
            r = compare(mid)
        except (KeyError, FileNotFoundError) as e:
            print('SKIP', mid, e); continue
        cells = '  '.join(f"{k} ΔL {v['dL']:>4} ΔE {v['dE']:>4} {'✓' if v['ok'] else '✗'}" for k, v in r.items() if isinstance(v, dict) and 'dL' in v)
        print(f"{mid:15s} L {r['L']}  {cells}")
