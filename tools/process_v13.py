"""v1.4 素材處理：燈塔室內重畫（v1.1.7 盲測 Gemini：「燈塔內部的場景繪製相對平庸」）。挑哪張寫在 art/picks/v13.json。
地圖存 2 倍（一格 96 像素），lighthouse 是 21×31 格 → 2016×2976。
floor_lamp_tame：檯燈照在地板上的暖光壓一點（Codex 評審：「桌旁的橙黃燈光偏亮，會削弱黃色雨衣角色與地板的對比」），
只動能走的格子、只動偏暖偏亮的像素，往周圍地板的顏色拉。
用法：.venv/bin/python tools/process_v13.py"""
import json, subprocess, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
MEDIA = Path.home() / 'Projects/plusform-game-media/art/v13'
OUT = ROOT / 'public/assets/game'


def tame_lamp(im: Image.Image, mjson: dict, amount: float) -> Image.Image:
    rows = mjson['rows']; lg = mjson['legend']
    H, W = len(rows), len(rows[0]); T = im.width // W
    a = np.asarray(im).astype(np.float32)
    walk = np.zeros((H * T, W * T), np.float32)
    for y, r in enumerate(rows):
        for x, c in enumerate(r):
            if lg[c].get('walk'): walk[y * T:(y + 1) * T, x * T:(x + 1) * T] = 1
    walk = np.asarray(Image.fromarray((walk * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(T * 0.3))).astype(np.float32) / 255
    floor = a[walk > 0.99]
    ref = np.median(floor, axis=0)  # 地板的典型顏色
    lum = a.mean(axis=2); warm = a[..., 0] - a[..., 2]
    # 比典型地板亮、又偏暖的地方才算燈光
    k = np.clip((lum - ref.mean() - 6) / 30, 0, 1) * np.clip((warm - (ref[0] - ref[2]) - 4) / 25, 0, 1) * walk * amount
    out = a + (ref - a) * k[..., None] * 0.6
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))


def main():
    cfg = json.loads((ROOT / 'art/picks/v13.json').read_text())
    for key, c in cfg.get('maps', {}).items():
        if key.startswith('_'): continue
        im = Image.open(MEDIA / c['source'] / c['file']).convert('RGB').resize(tuple(c['size']), Image.LANCZOS)
        if c.get('floor_lamp_tame'):
            m = json.loads((ROOT / 'src/data/maps' / f"{c['map']}.json").read_text())
            im = tame_lamp(im, m, c['floor_lamp_tame'])
        im.save(OUT / f'{key}.png', optimize=True)
        print('MAP', key, im.size)
    subprocess.run([sys.executable, str(ROOT / 'tools/build_manifest.py')], check=True)


if __name__ == '__main__':
    main()
