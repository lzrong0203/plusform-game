"""v0.2 地圖重畫的處理（挑哪張、調不調色寫在 art/picks/v02.json）。
- 地圖存 2 倍：2592×1728（27×18 格、遊戲裡一格 48，圖上一格 96），存 PNG 到 public/assets/game/，最後跑 build_manifest.py 轉 WebP
- 戰鬥背景存 1920×1280（設計尺寸 960×640 的 2 倍）
- 作業頁：裁出繪畫區，縮到 680 高（遊戲裡約 336 高，2 倍）
- grade（調色）：一串調整，每組只套在列出的那幾種格子上（邊緣羽化 4 像素；tiles 寫 "*" 是整張）。
  每組可以有 lift_ev（暗部提亮）、ev（整體曝光）、sat（飽和度倍率）、b_shift（往黃 + 或藍 −），why 寫為什麼調
用法：.venv/bin/python tools/process_v02.py
"""
import json, subprocess, sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

ROOT = Path(__file__).resolve().parents[1]
MEDIA = Path.home() / 'Projects/plusform-game-media/art/v02'
OUT = ROOT / 'public/assets/game'
sys.path.insert(0, str(ROOT / 'docs/research/readability'))
from palette_eval import to_lab  # noqa: E402
sys.path.insert(0, str(ROOT / 'tools'))
from process_art import cover, remove_bg, split_views, trim  # noqa: E402


MAP_SCALE = 2


def lab_to_rgb(lab):
    L, a, b = lab[..., 0], lab[..., 1], lab[..., 2]
    fy = (L + 16) / 116; fx = fy + a / 500; fz = fy - b / 200
    finv = lambda f: np.where(f ** 3 > 0.008856, f ** 3, (f - 16 / 116) / 7.787)
    xyz = np.stack([finv(fx) * 0.95047, finv(fy), finv(fz) * 1.08883], -1)
    M = np.array([[3.2406, -1.5372, -0.4986], [-0.9689, 1.8758, 0.0415], [0.0557, -0.2040, 1.0570]])
    lin = np.clip(xyz @ M.T, 0, 1)
    srgb = np.where(lin <= 0.0031308, lin * 12.92, 1.055 * lin ** (1 / 2.4) - 0.055)
    return (np.clip(srgb, 0, 1) * 255 + 0.5).astype(np.uint8)


def tile_mask(mapdef, names, shape):
    k = shape[1] // (mapdef['width'] * mapdef['tileSize'])  # 地圖存 2 倍時，一格是 2T 像素、羽化也加倍
    T = mapdef['tileSize'] * k
    m = np.zeros(shape, float)
    for y, row in enumerate(mapdef['rows']):
        for x, c in enumerate(row):
            if '*' in names or mapdef['legend'][c]['name'] in names:
                m[y * T:(y + 1) * T, x * T:(x + 1) * T] = 1
    return ndi.gaussian_filter(m, 4 * k)[..., None]


def adjust(img, op):
    """一組調色：lift_ev 暗部提亮（線性亮度乘 2^ev，越亮乘得越少）、ev 整體曝光、sat 飽和度倍率、b_shift 往黃（+）或藍（−）拉"""
    rgb = img.astype(np.float64) / 255
    lin = np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)
    if 'lift_ev' in op:
        lin = lin * (1 + (2 ** op['lift_ev'] - 1) * (1 - lin))
    if 'ev' in op:
        lin = lin * 2 ** op['ev']
    lin = np.clip(lin, 0, 1)
    s = np.where(lin <= 0.0031308, lin * 12.92, 1.055 * lin ** (1 / 2.4) - 0.055)
    lab = to_lab(s * 255)
    lab[..., 1:] *= op.get('sat', 1)
    lab[..., 2] += op.get('b_shift', 0)
    return lab_to_rgb(lab).astype(np.float64)


def grade(img, mapdef, ops):
    out = img.astype(np.float64)
    for op in ops:
        m = tile_mask(mapdef, set(op['tiles']), img.shape[:2])
        out = out * (1 - m) + adjust(out, op) * m
    return np.clip(out + 0.5, 0, 255).astype(np.uint8)


def grade_ground(img, op):
    """戰鬥背景的地面（畫面下方，從高度 from 往下）套一組調色，交界上下羽化 feather（佔畫面高度的比例）"""
    h = img.shape[0]
    y = np.arange(h)[:, None, None] / h
    m = np.clip((y - op['from'] + op.get('feather', 0.08)) / (2 * op.get('feather', 0.08)), 0, 1)
    out = img.astype(np.float64) * (1 - m) + adjust(img, op) * m
    return np.clip(out + 0.5, 0, 255).astype(np.uint8)


def main():
    cfg = json.loads((ROOT / 'art/picks/v02.json').read_text())
    maps = {json.loads(p.read_text())['art']['map']: json.loads(p.read_text()) for p in (ROOT / 'src/data/maps').glob('*.json')}
    for key, c in cfg['maps'].items():
        # 存 2 倍（2592×1728，一格 96 像素）：人物本來就是 2 倍，地圖 1 倍在手機上會比人物糊
        img = np.asarray(Image.open(MEDIA / c['file']).convert('RGB').resize((1296 * MAP_SCALE, 864 * MAP_SCALE), Image.LANCZOS))
        if 'grade' in c:
            img = grade(img, maps[key], c['grade'])
        Image.fromarray(img).save(OUT / f'{key}.png', optimize=True)
        print('MAP', key, c['file'], '調色' if 'grade' in c else '')
    # 戰鬥背景：裁成 3:2（保留中間偏下，地面在下面），存 2 倍（1920×1280），手機橫放才不會糊
    for key, c in cfg.get('battlebg', {}).items():
        img = np.asarray(cover(Image.open(MEDIA / c['file']).convert('RGB'), 1920, 1280).resize((1920, 1280), Image.LANCZOS))
        if 'ground' in c:
            img = grade_ground(img, c['ground'])
        Image.fromarray(img).save(OUT / f'{key}.png', optimize=True)
        print('BG', key, c['file'], '地面調暗' if 'ground' in c else '')
    # 道具（一張原圖有好幾個樣子，例：傘打開、收起）：去背、照空白縫切開，全部用同一個倍率（第一個樣子寬 open_width）
    for key, c in cfg.get('props', {}).items():
        views = [trim(v) for v in split_views(remove_bg(Image.open(MEDIA / c['file']).convert('RGB')), n=len(c['views']))]
        f = c['open_width'] / views[0].width
        for name, v in zip(c['views'], views):
            v.resize((round(v.width * f), round(v.height * f)), Image.LANCZOS).save(OUT / f'{name}.png', optimize=True)
            print('PROP', name, round(v.width * f), round(v.height * f))
    # 作業頁：裁出繪畫區（印好的框裡面），縮到 height 高
    for key, c in cfg.get('pages', {}).items():
        if key.startswith('_'):
            continue
        im = Image.open(MEDIA / c['file']).convert('RGB').crop(tuple(c['crop']))
        im = im.resize((round(im.width * c['height'] / im.height), c['height']), Image.LANCZOS)
        im.save(OUT / f'{key}.png', optimize=True)
        print('PAGE', key, im.size)
    subprocess.run([sys.executable, str(ROOT / 'tools/build_manifest.py')], check=True)


if __name__ == '__main__':
    main()
