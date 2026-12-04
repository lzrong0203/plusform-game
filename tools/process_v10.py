"""v1.0 素材處理。挑哪張寫在 art/picks/v10.json。
風颱仔（wisp）：整隻是一團風，照一般去背，被風帶圍住的白色中心會變成一塊不透明白底，放在暗的天空前像一朵雲。
改成「越白越透明」：白紙的地方透明、淡藍的風帶半透明、眼睛和葉子不透明；被圍住的中心留一層薄霧（haze），看得出是一團。
三個表情（害怕、睜大眼、放心）用同一個範圍裁，疊起來位置剛好。
用法：.venv/bin/python tools/process_v10.py"""
import json, subprocess, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))
from process_art import MEDIA, remove_bg  # noqa: E402

OUT = ROOT / 'public/assets/game'


def wisp(im: Image.Image, gain=3.2, haze=0.38) -> Image.Image:
    rgb = np.asarray(im.convert('RGB')).astype(float)
    ink = (255 - rgb.min(axis=2)) * gain / 255  # 離白色多遠
    shape = np.asarray(remove_bg(im).getchannel('A')).astype(float) / 255
    shape = np.asarray(Image.fromarray((shape * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(6))).astype(float) / 255
    a = np.clip(np.maximum(ink, shape * haze), 0, 1) * (shape > 0.02)
    out = im.convert('RGBA'); out.putalpha(Image.fromarray((a * 255).astype(np.uint8)))
    return out


def bbox(im, pad=4):
    x0, y0, x1, y1 = im.getchannel('A').point(lambda v: 255 if v > 20 else 0).getbbox()
    return max(0, x0 - pad), max(0, y0 - pad), min(im.width, x1 + pad), min(im.height, y1 + pad)


def main():
    cfg = json.loads((ROOT / 'art/picks/v10.json').read_text())
    for group, c in cfg.get('wisps', {}).items():
        if group.startswith('_'): continue
        srcs = {k: v for k, v in c['frames'].items() if v['source'] != 'PENDING'}
        cut = {}
        for k, v in srcs.items():
            im = Image.open(MEDIA / 'v10' / v['source'] / v['file']).convert('RGB')
            if im.size != (1024, 1024): im = im.resize((1024, 1024), Image.LANCZOS)
            cut[k] = wisp(im, c.get('gain', 3.2), c.get('haze', 0.38))
        boxes = [bbox(im) for im in cut.values()]
        box = (min(b[0] for b in boxes), min(b[1] for b in boxes), max(b[2] for b in boxes), max(b[3] for b in boxes))
        for k, im in cut.items():
            im = im.crop(box)
            h = c['height'] * 2; w = round(im.width * h / im.height)
            im.resize((w, h), Image.LANCZOS).save(OUT / f'{k}.png', optimize=True)
            print('WISP', k, srcs[k]['source'], w, h)
    subprocess.run([sys.executable, str(ROOT / 'tools/build_manifest.py')], check=True)


if __name__ == '__main__':
    main()
