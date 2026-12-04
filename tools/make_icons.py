"""網頁圖示（加到主畫面用）：旺來仔放在米色圓角底上。畫風定了之後換成正式版本再跑一次。
用法：.venv/bin/python tools/make_icons.py [畫風套]"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw
ROOT = Path(__file__).resolve().parents[1]
s = sys.argv[1] if len(sys.argv) > 1 else 'ehon-gemini'
src = Image.open(ROOT / f'public/assets/styletest/{s}/wanglai_front.png').convert('RGBA')
src = src.crop(src.getbbox())
out = ROOT / 'public/icons'

def icon(size, pad, rounded):
    im = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if rounded: d.rounded_rectangle([0, 0, size - 1, size - 1], radius=size // 5, fill=(251, 243, 226, 255))
    else: d.rectangle([0, 0, size, size], fill=(251, 243, 226, 255))
    box = int(size * (1 - 2 * pad))
    k = box / max(src.size)
    m = src.resize((max(1, int(src.width * k)), max(1, int(src.height * k))), Image.LANCZOS)
    im.alpha_composite(m, ((size - m.width) // 2, (size - m.height) // 2 + int(size * 0.02)))
    return im

icon(192, 0.1, True).save(out / 'icon-192.png')
icon(512, 0.1, True).save(out / 'icon-512.png')
icon(512, 0.2, False).save(out / 'icon-maskable-512.png')  # 可裁切版：主體留在中間 60%
icon(180, 0.1, False).convert('RGB').save(out / 'icon-180.png')  # 主畫面圖示：系統自己會裁圓角
print('ICONS_OK', s)
