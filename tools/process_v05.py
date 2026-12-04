"""v0.5 素材處理：六隻新島獸。挑哪張寫在 art/picks/v05.json（每隻各自寫來源：codex 或 gemini）。
島獸：去背、裁到貼邊、存成畫面高度的 2 倍（畫面縮一半顯示，Retina 才清楚），最後轉 WebP、重建 manifest。
用法：.venv/bin/python tools/process_v05.py"""
import json, subprocess, sys
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))
from process_art import MEDIA, remove_bg, trim  # noqa: E402

OUT = ROOT / 'public/assets/game'


def main():
    cfg = json.loads((ROOT / 'art/picks/v05.json').read_text())
    for key, (source, f, h) in cfg['monsters'].items():
        im = trim(remove_bg(Image.open(MEDIA / 'v05' / source / f).convert('RGB')))
        w = round(im.width * h * 2 / im.height)
        im.resize((w, h * 2), Image.LANCZOS).save(OUT / f'{key}.png', optimize=True)
        print('MON', key, source, w, h * 2)
    subprocess.run([sys.executable, str(ROOT / 'tools/build_manifest.py')], check=True)


if __name__ == '__main__':
    main()
