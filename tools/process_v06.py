"""v0.6 素材處理。挑哪張寫在 art/picks/v06.json。
解謎物件（props）：去背、裁到貼邊、縮到 width 寬（遊戲裡顯示寬度的 3 倍，手機放大也清楚）。
align_with：有水的泉眼要跟乾的疊得剛好，先縮成同一張大小，再用兩張合起來的範圍一起裁。
最後轉 WebP、重建 manifest。用法：.venv/bin/python tools/process_v06.py"""
import json, subprocess, sys
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))
from process_art import MEDIA, remove_bg, split_views  # noqa: E402

OUT = ROOT / 'public/assets/game'


def bbox(im, pad=2):
    x0, y0, x1, y1 = im.getchannel('A').point(lambda v: 255 if v > 16 else 0).getbbox()
    return max(0, x0 - pad), max(0, y0 - pad), min(im.width, x1 + pad), min(im.height, y1 + pad)


def clear_holes(im, lo=236, spread=14):
    """被圍起來的白底（竹竿之間、繩圈裡面）：去背只從邊緣往內找，找不到這些。接近純白、沒什麼顏色的地方一律透明。"""
    import numpy as np
    from PIL import ImageFilter
    a = np.asarray(im).copy()
    rgb = a[..., :3].astype(int)
    white = (rgb.min(axis=2) > lo) & (rgb.max(axis=2) - rgb.min(axis=2) < spread)
    alpha = Image.fromarray(np.where(white, 0, a[..., 3]).astype(np.uint8)).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
    out = im.copy(); out.putalpha(Image.fromarray(np.minimum(np.asarray(alpha), a[..., 3])))
    print('HOLES', int(white.sum()), 'px')
    return out


def main():
    cfg = json.loads((ROOT / 'art/picks/v06.json').read_text())
    props = {k: c for k, c in cfg.get('props', {}).items() if not k.startswith('_') and c['source'] != 'PENDING'}
    cut = {k: remove_bg(Image.open(MEDIA / 'v06' / c['source'] / c['file']).convert('RGB')) for k, c in props.items()}
    for k, c in props.items():
        if c.get('holes'): cut[k] = clear_holes(cut[k])
    for key, c in props.items():
        im = cut[key]
        if c.get('align_with'):
            base = cut[c['align_with']]
            im = im.resize(base.size, Image.LANCZOS)
            a, b = bbox(base), bbox(im)
            box = (min(a[0], b[0]), min(a[1], b[1]), max(a[2], b[2]), max(a[3], b[3]))
            # 乾的那張也要用同一個範圍重存，兩張才疊得剛好
            for k2, img in ((c['align_with'], base), (key, im)):
                w = props[k2]['width']; cr = img.crop(box)
                cr.resize((w, round(cr.height * w / cr.width)), Image.LANCZOS).save(OUT / f'{k2}.png', optimize=True)
                print('PROP', k2, 'aligned', box)
            continue
        if any(v.get('align_with') == key for v in props.values()): continue  # 跟別張一起裁
        im = im.crop(bbox(im)); w = c['width']
        im.resize((w, round(im.height * w / im.width)), Image.LANCZOS).save(OUT / f'{key}.png', optimize=True)
        print('PROP', key, w)
    # 戰鬥裡站在島獸後面的訓練師（v0.5 盲測 Codex：阿明第二場進場跟野生戰鬥一樣，看不出是第二次交手）。
    # 地圖上的小人只有 165 像素高，放大到戰鬥裡會糊：從原本那張村民圖重新切、存大一點
    for key, c in cfg.get('trainers', {}).items():
        if key.startswith('_'): continue
        views = split_views(remove_bg(Image.open(MEDIA / c['file']).convert('RGB')), n=c['split'])
        v = views[c['index']]; h = c['height']
        v.resize((round(v.width * h / v.height), h), Image.LANCZOS).save(OUT / f'{key}.png', optimize=True)
        print('TRAINER', key, v.size, '->', h)
    subprocess.run([sys.executable, str(ROOT / 'tools/build_manifest.py')], check=True)


if __name__ == '__main__':
    main()
