"""v0.5 素材處理。挑哪張寫在 art/picks/v05.json（每張各自寫來源：codex 或 gemini）。
島獸、單人村民：去背、裁到貼邊、存成畫面高度的 2 倍（畫面縮一半顯示，Retina 才清楚）。
地圖：縮到 size（一格 96 像素）。戰鬥背景：裁成 3:2、存 1920×1280。作業頁：裁出繪畫區，縮到 height 高。最後轉 WebP、重建 manifest。
用法：.venv/bin/python tools/process_v05.py"""
import json, subprocess, sys
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))
from process_art import MEDIA, cover, remove_bg, trim  # noqa: E402

OUT = ROOT / 'public/assets/game'


def main():
    cfg = json.loads((ROOT / 'art/picks/v05.json').read_text())
    for key, (source, f, h) in cfg['monsters'].items():
        im = trim(remove_bg(Image.open(MEDIA / 'v05' / source / f).convert('RGB')))
        w = round(im.width * h * 2 / im.height)
        im.resize((w, h * 2), Image.LANCZOS).save(OUT / f'{key}.png', optimize=True)
        print('MON', key, source, w, h * 2)
    for key, c in cfg.get('npcs', {}).items():
        if key.startswith('_'): continue
        im = trim(remove_bg(Image.open(MEDIA / 'v05' / c['source'] / c['file']).convert('RGB')))
        h = c['height'] * 2; w = round(im.width * h / im.height)
        im.resize((w, h), Image.LANCZOS).save(OUT / f'{key}.png', optimize=True)
        print('NPC', key, w, h)
    for key, c in cfg.get('maps', {}).items():
        if key.startswith('_'): continue
        Image.open(MEDIA / 'v05' / c['source'] / c['file']).convert('RGB').resize(tuple(c['size']), Image.LANCZOS).save(OUT / f'{key}.png', optimize=True)
        print('MAP', key, c['size'])
    for key, c in cfg.get('battlebg', {}).items():
        if key.startswith('_'): continue
        cover(Image.open(MEDIA / 'v05' / c['source'] / c['file']).convert('RGB'), 1920, 1280).resize((1920, 1280), Image.LANCZOS).save(OUT / f'{key}.png', optimize=True)
        print('BG', key)
    for key, c in cfg.get('pages', {}).items():
        if key.startswith('_'): continue
        im = Image.open(MEDIA / 'v05' / c['source'] / c['file']).convert('RGB').crop(tuple(c['crop']))
        im = im.resize((round(im.width * c['height'] / im.height), c['height']), Image.LANCZOS)
        im.save(OUT / f'{key}.png', optimize=True)
        print('PAGE', key, im.size)
    subprocess.run([sys.executable, str(ROOT / 'tools/build_manifest.py')], check=True)


if __name__ == '__main__':
    main()
