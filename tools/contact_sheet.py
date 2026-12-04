"""把一組候選圖排成一張對照圖（給 Claude 看、也給 Steve 挑）。
用法：.venv/bin/python tools/contact_sheet.py <out.png> <欄數> <每格寬> 圖1:標籤 圖2:標籤 ..."""
import sys
from PIL import Image, ImageDraw, ImageFont
out, cols, cw = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
items = [a.rsplit(':', 1) for a in sys.argv[4:]]
ims = []
for p, lab in items:
    im = Image.open(p).convert('RGB'); im.thumbnail((cw, cw * 2)); ims.append((im, lab))
ch = max(i.height for i, _ in ims)
rows = (len(ims) + cols - 1) // cols
try:
    font = ImageFont.truetype('/System/Library/Fonts/PingFang.ttc', 22)
except Exception:
    font = ImageFont.load_default()
sheet = Image.new('RGB', (cols * cw, rows * (ch + 34)), 'white'); d = ImageDraw.Draw(sheet)
for k, (im, lab) in enumerate(ims):
    x, y = (k % cols) * cw, (k // cols) * (ch + 34)
    sheet.paste(im, (x, y + 34)); d.text((x + 8, y + 4), lab, fill='black', font=font)
sheet.save(out); print(out, sheet.size)
