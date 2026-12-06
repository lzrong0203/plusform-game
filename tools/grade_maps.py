"""v1.3：會遇到島獸的高草叢調色，讓手機上一眼分得出「草地／高草叢／樹林」（v1.1.5 盲測 Gemini：山上茶園整片暗綠）。
量測：docs/research/readability/terrain_contrast.py。茶園的高草叢跟樹林、茶樹幾乎一樣暗（L* 31 對 28），
油桐樹下、曬柿場邊的草叢又跟草地差不多亮（44–46 對 51）；漁港防風林缺口的草叢跟樹叢一樣暗（35 對 34.5）。
做法：從原圖重新縮一次（不疊兩次壓縮），只動名字有「草」的 encounter 格子（潮間帶是濕沙地，不動）：
每種草叢的明度中位數拉到「樹林」和「最常見的地面」的中間，再偏黃一點（b* +B_SHIFT，像葉尖照到光）。
格子邊緣羽化，畫裡的草叢本來就沒有完全對齊格子。
process_v05.py 重跑地圖以後要再跑這支。
用法：.venv/bin/python tools/grade_maps.py [地圖 id ...]（預設 mountain_tea、sea_harbor）
村子、竹林試過、不調：那兩張的高草叢四周是亮的草地，「草叢比草地暗」本身就分得出來，調亮反而跟草地接近（12/05 對照圖）。
茶園、漁港的高草叢旁邊是深色的樹、茶樹，才需要調亮。
"""
import json, subprocess, sys
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
MEDIA = Path.home() / 'Projects/plusform-game-media/art'
OUT = ROOT / 'public/assets/game'
B_SHIFT = 7.0
MAX_SHIFT = 10.0
MAX_DARKEN = 3.0
WHITE = np.array([0.95047, 1.0, 1.08883])
M = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]])


def to_lab(rgb):
    c = rgb.astype(np.float32) / 255.0
    lin = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    xyz = lin @ M.T.astype(np.float32) / WHITE.astype(np.float32)
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


def from_lab(lab):
    fy = (lab[..., 0] + 16) / 116
    fx = fy + lab[..., 1] / 500
    fz = fy - lab[..., 2] / 200
    f = np.stack([fx, fy, fz], -1)
    xyz = np.where(f ** 3 > 0.008856, f ** 3, (f - 16 / 116) / 7.787) * WHITE.astype(np.float32)
    lin = np.clip(xyz @ np.linalg.inv(M).T.astype(np.float32), 0, 1)
    c = np.where(lin <= 0.0031308, lin * 12.92, 1.055 * lin ** (1 / 2.4) - 0.055)
    return np.clip(np.round(c * 255), 0, 255).astype(np.uint8)


def source_of(art_key: str):
    """v0.5 的地圖從原圖重新縮；v0.2 的地圖（村子、竹林、廟埕）在 process_v02.py 已經照格子調過色，
    從那份結果開始調：第一次跑時把遊戲裡現在的圖存一份到 plusform-game-media/art/v12/maps_base/，之後都從這份開始，重跑不會疊兩次。"""
    pf = ROOT / 'art/picks/v05.json'
    c = json.loads(pf.read_text()).get('maps', {}).get(art_key)
    if c: return MEDIA / 'v05' / c['source'] / c['file'], tuple(c['size'])
    base = MEDIA / 'v12/maps_base' / f'{art_key}.png'
    if not base.exists():
        base.parent.mkdir(parents=True, exist_ok=True)
        Image.open(OUT / f'{art_key}.webp').convert('RGB').save(base)
        print('BASE', art_key, '→', base)
    im = Image.open(base)
    return base, im.size


PATCHES = ROOT / 'art/picks/map_patches.json'


def apply_patches(key: str, out: Image.Image) -> Image.Image:
    """調完色再貼上局部重畫的修補圖（去背 PNG，放在 plusform-game-media/art）。
    v1.1.17 漁港高草叢入口：tools/harbor_entrance.py build 產生、寫進 art/picks/map_patches.json。"""
    if not PATCHES.exists(): return out
    for p in json.loads(PATCHES.read_text()).get(key, []):
        patch = Image.open(MEDIA / p['file']).convert('RGBA')
        out = out.convert('RGBA'); out.alpha_composite(patch, (p['x'], p['y'])); out = out.convert('RGB')
        print('PATCH', key, p['file'], p['x'], p['y'])
    return out


def grade(mid: str):
    m = json.loads((ROOT / 'src/data/maps' / f'{mid}.json').read_text())
    key = m['art']['map']
    src, size = source_of(key)
    im = Image.open(src).convert('RGB').resize(size, Image.LANCZOS)
    rows = m['rows']; H, W = len(rows), len(rows[0])
    T = size[0] // W
    lab = to_lab(np.asarray(im))
    def cells(pred):
        return [lab[y * T + T // 5:(y + 1) * T - T // 5, x * T + T // 5:(x + 1) * T - T // 5, 0].mean()
                for y, row in enumerate(rows) for x, c in enumerate(row) if pred(c)]
    lg = m['legend']
    # 目標明度：樹林（不能走、名字有樹或林）和最常見的地面（能走、不會遇到島獸）的中間
    veg = float(np.median(cells(lambda c: not lg[c].get('walk') and ('樹' in lg[c]['name'] or '林' in lg[c]['name']))))
    counts = {}
    for row in rows:
        for c in row:
            if lg[c].get('walk') and not lg[c].get('encounter'): counts[c] = counts.get(c, 0) + 1
    ground_ch = max(counts, key=counts.get)
    ground = float(np.median(cells(lambda c: c == ground_ch)))
    target = (veg + ground) / 2
    print('TARGET', mid, f'樹林 L {veg:.1f}', f'{lg[ground_ch]["name"]} L {ground:.1f}', f'→ 草叢 L {target:.1f}')
    shifts = {}
    for ch, t in lg.items():
        # 只調草叢（潮間帶是濕沙地，不是草，不偏黃綠）
        if not t.get('encounter') or '草' not in t['name']: continue
        v = cells(lambda c: c == ch)
        if not v: continue
        med = float(np.median(v))
        # 比目標亮的（畫成草地樣子的草叢，油桐樹下、曬柿場邊）只壓一點：壓太多整片變成髒髒的橄欖色（12/05 對照圖）
        shifts[ch] = (float(np.clip(target - med, -MAX_DARKEN, MAX_SHIFT)), round(med, 1), t['name'])
    dL = np.zeros((H, W), np.float32); on = np.zeros((H, W), np.float32)
    for y, row in enumerate(rows):
        for x, c in enumerate(row):
            if c in shifts: dL[y, x] = shifts[c][0]; on[y, x] = 1
    def up(a):
        from scipy import ndimage
        return ndimage.gaussian_filter(np.repeat(np.repeat(a, T, 0), T, 1), T * 0.12).astype(np.float32)
    dLf, onf = up(dL), up(on)
    # 只調綠色的像素：格子邊緣滲到的水泥、沙地、草叢裡的白花不動（12/05 對照圖：堤防的水泥泛黃）
    chroma = np.hypot(lab[..., 1], lab[..., 2])
    green = np.clip((-lab[..., 1] - 3) / 6, 0, 1) * np.clip((chroma - 6) / 8, 0, 1)
    lab[..., 0] += dLf * green
    lab[..., 2] += B_SHIFT * onf * green
    out = apply_patches(key, Image.fromarray(from_lab(lab)))
    out.save(OUT / f'{key}.png', optimize=True)
    for ch, (d, med, name) in shifts.items():
        print('GRADE', mid, ch, name, f'L {med} → {med + d:.1f}', f'b +{B_SHIFT}')
    return key


if __name__ == '__main__':
    for mid in sys.argv[1:] or ['mountain_tea', 'sea_harbor']:
        grade(mid)
    subprocess.run([sys.executable, str(ROOT / 'tools/build_manifest.py')], check=True)
