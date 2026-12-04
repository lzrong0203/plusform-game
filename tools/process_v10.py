"""v1.0 素材處理。挑哪張寫在 art/picks/v10.json。
風颱仔（wisp）：整隻是一團風，照一般去背，被風帶圍住的白色中心會變成一塊不透明白底，放在暗的天空前像一朵雲。
改成「越白越透明」：白紙的地方透明、淡藍的風帶半透明、眼睛和葉子不透明；被圍住的中心留一層薄霧（haze），看得出是一團。
三個表情（害怕、睜大眼、放心）用同一個範圍裁，疊起來位置剛好。
地圖：縮到 size（一格 96 像素）。戰鬥背景：裁成 3:2、存 1920×1280。
用法：.venv/bin/python tools/process_v10.py"""
import json, subprocess, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))
from process_art import MEDIA, cover, remove_bg, split_views, trim  # noqa: E402

OUT = ROOT / 'public/assets/game'


def shape_of(im: Image.Image) -> np.ndarray:
    """整團風的範圍（被風帶圍住的中心也算），邊緣柔一點"""
    shape = np.asarray(remove_bg(im).getchannel('A'))
    return np.asarray(Image.fromarray(shape).filter(ImageFilter.GaussianBlur(6))).astype(float) / 255


def wisp(im: Image.Image, gain=3.2, haze=0.38, shape=None) -> Image.Image:
    """shape：中心那層霧用哪個範圍。三個表情都用害怕那張的（放心那張風帶比較鬆，中心跟外面的白紙連在一起，
    自己算會整個被當成背景，連笑眼都被切掉：12/05 第一次處理）。"""
    rgb = np.asarray(im.convert('RGB')).astype(float)
    ink = np.clip((255 - rgb.min(axis=2)) * gain / 255, 0, 1)  # 離白色多遠
    own = shape_of(im)
    sh = own if shape is None else np.maximum(own, shape)
    # 夠深的筆觸（眼睛、葉子）不管在不在範圍裡都留；淡的只留在範圍裡（白紙的紋路不要變成一層灰）
    a = np.maximum(np.where(ink > 0.25, ink, ink * (sh > 0.02)), sh * haze)
    out = im.convert('RGBA'); out.putalpha(Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)))
    return out


def bbox(im, pad=4):
    x0, y0, x1, y1 = im.getchannel('A').point(lambda v: 255 if v > 20 else 0).getbbox()
    return max(0, x0 - pad), max(0, y0 - pad), min(im.width, x1 + pad), min(im.height, y1 + pad)


def main():
    cfg = json.loads((ROOT / 'art/picks/v10.json').read_text())
    for group, c in cfg.get('wisps', {}).items():
        if group.startswith('_'): continue
        srcs = {k: v for k, v in c['frames'].items() if v['source'] != 'PENDING'}
        raw = {}
        for k, v in srcs.items():
            im = Image.open(MEDIA / 'v10' / v['source'] / v['file']).convert('RGB')
            raw[k] = im if im.size == (1024, 1024) else im.resize((1024, 1024), Image.LANCZOS)
        base = shape_of(raw[c['base']]) if c.get('base') in raw else None
        cut = {k: wisp(im, c.get('gain', 3.2), c.get('haze', 0.38), base) for k, im in raw.items()}
        boxes = [bbox(im) for im in cut.values()]
        box = (min(b[0] for b in boxes), min(b[1] for b in boxes), max(b[2] for b in boxes), max(b[3] for b in boxes))
        for k, im in cut.items():
            im = im.crop(box)
            h = c['height'] * 2; w = round(im.width * h / im.height)
            im.resize((w, h), Image.LANCZOS).save(OUT / f'{k}.png', optimize=True)
            print('WISP', k, srcs[k]['source'], w, h)
    for key, c in cfg.get('sprites', {}).items():
        if key.startswith('_') or c.get('source') == 'PENDING': continue
        src = Image.open(MEDIA / c['source'] / c['file']).convert('RGB')
        im = split_views(remove_bg(src))[c['view']] if 'view' in c else remove_bg(src)
        im = trim(im)
        h = c['height'] * 2; w = round(im.width * h / im.height)
        im.resize((w, h), Image.LANCZOS).save(OUT / f'{key}.png', optimize=True)
        print('SPRITE', key, w, h)
    for key, c in cfg.get('pages', {}).items():
        if key.startswith('_'): continue
        im = Image.open(MEDIA / c['source'] / c['file']).convert('RGB').crop(tuple(c['crop']))
        im = im.resize((round(im.width * c['height'] / im.height), c['height']), Image.LANCZOS)
        im.save(OUT / f'{key}.png', optimize=True)
        print('PAGE', key, im.size)
    for key, c in cfg.get('maps', {}).items():
        if key.startswith('_'): continue
        Image.open(MEDIA / 'v10' / c['source'] / c['file']).convert('RGB').resize(tuple(c['size']), Image.LANCZOS).save(OUT / f'{key}.png', optimize=True)
        print('MAP', key, c['size'])
    for key, c in cfg.get('battlebg', {}).items():
        if key.startswith('_'): continue
        cover(Image.open(MEDIA / 'v10' / c['source'] / c['file']).convert('RGB'), 1920, 1280).resize((1920, 1280), Image.LANCZOS).save(OUT / f'{key}.png', optimize=True)
        print('BG', key)
    for key, c in cfg.get('ill', {}).items():
        if key.startswith('_'): continue
        # 插畫卡：16:9，縮到 1920×1080（手機橫放會再裁一點，src/ui/card.ts 鋪滿置中）
        cover(Image.open(MEDIA / 'v10' / c['source'] / c['file']).convert('RGB'), 1920, 1080).resize((1920, 1080), Image.LANCZOS).save(OUT / f'{key}.png', optimize=True)
        print('ILL', key)
    subprocess.run([sys.executable, str(ROOT / 'tools/build_manifest.py')], check=True)


if __name__ == '__main__':
    main()
