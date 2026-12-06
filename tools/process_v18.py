"""v1.8 隨身小物：地圖上的小布包（prop_pouch）。去白底、裁邊、長邊 160（跟 v11 失物同一套，tools/process_v11.py）。
挑選理由在 art/review/v18/picks.md；原始候選圖在 ~/Projects/plusform-game-media/art/v18/props/。
用法：.venv/bin/python tools/process_v18.py && npm run manifest"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage
sys.path.insert(0, str(Path(__file__).parent))
from process_art import trim  # noqa: E402
from process_v11 import PROP_SIZE, remove_bg_holes  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
MEDIA = Path.home() / 'Projects/plusform-game-media/art/v18'
PICK = MEDIA / 'props/gemini/prop_pouch_2.png'

im = trim(remove_bg_holes(Image.open(PICK).convert('RGB')))
a = np.asarray(im.getchannel('A')) > 128
lab, n_all = ndimage.label(a, structure=np.ones((3, 3)))
sizes = ndimage.sum(a, lab, index=range(1, n_all + 1)) if n_all else []
n = sum(1 for sz in sizes if sz >= a.sum() * 0.02)
f = PROP_SIZE / max(im.size)
out = im.resize((max(1, round(im.width * f)), max(1, round(im.height * f))), Image.LANCZOS)
out.save(ROOT / 'public/assets/game/prop_pouch.png', optimize=True)
print('PROP prop_pouch', PICK.name, out.size, f'主體 {n} 塊', '✓' if n <= 3 else '✗')
