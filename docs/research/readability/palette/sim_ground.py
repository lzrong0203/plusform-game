# 模擬「重畫地圖時把可走地面改成冷灰、比較暗」：只改廟埕石板、石階路，紋理保留
import json, sys
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
sys.path.insert(0, str(__import__('pathlib').Path(__file__).resolve().parents[1]))
from palette_eval import to_lab

def lab_to_rgb(lab):
    L, a, b = lab[..., 0], lab[..., 1], lab[..., 2]
    fy = (L + 16) / 116; fx = fy + a / 500; fz = fy - b / 200
    def finv(f): return np.where(f ** 3 > 0.008856, f ** 3, (f - 16 / 116) / 7.787)
    xyz = np.stack([finv(fx) * 0.95047, finv(fy), finv(fz) * 1.08883], -1)
    M = np.array([[3.2406, -1.5372, -0.4986], [-0.9689, 1.8758, 0.0415], [0.0557, -0.2040, 1.0570]])
    lin = np.clip(xyz @ M.T, 0, 1)
    srgb = np.where(lin <= 0.0031308, lin * 12.92, 1.055 * lin ** (1 / 2.4) - 0.055)
    return (np.clip(srgb, 0, 1) * 255 + 0.5).astype(np.uint8)

root = str(__import__('pathlib').Path(__file__).resolve().parents[4])
d = json.load(open(f'{root}/src/data/maps/temple_square.json')); T = d['tileSize']
img = np.asarray(Image.open(f'{root}/public/assets/game/map_temple.webp').convert('RGB'))
mask = np.zeros(img.shape[:2], float)
for y, row in enumerate(d['rows']):
    for x, c in enumerate(row):
        if d['legend'][c]['name'] in ('廟埕石板', '石階路'): mask[y*T:(y+1)*T, x*T:(x+1)*T] = 1
mask = ndi.gaussian_filter(mask, 3)[..., None]
lab = to_lab(img)
Lmed = np.median(lab[..., 0][mask[..., 0] > 0.99])
for target, out in [(52, sys.argv[1]), (45, sys.argv[2])]:
    new = lab.copy()
    new[..., 0] = target + (lab[..., 0] - Lmed) * 0.8
    new[..., 1] = lab[..., 1] * 0.15
    new[..., 2] = lab[..., 2] * 0.15 - 4
    rgb = lab_to_rgb(new)
    res = (img * (1 - mask) + rgb * mask).astype(np.uint8)
    Image.fromarray(res).save(out, quality=92)
    print(target, 'saved', out)
