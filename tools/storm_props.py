"""v1.1 第二天的颱風準備（窗戶釘木板、長椅和木牌綁繩子）：原本是程式畫的平塗色塊、粗黑邊（v1.0 盲測 Codex）。
做法：從地圖原圖裁一小塊（art/v11/storm/ref/ref_<名>.png，5:4），請 Gemini、Codex「只加木板／繩子，其他不動」，
這支把生回來的圖縮回原大小、跟原圖逐像素比，只留有變的地方（羽化邊緣）存成去背貼圖，第二天疊在地圖上。
程式檢查（寫進 art/review/v11_storm/auto.md）：
- 其他地方有沒有跟著變（框外的平均色差：生圖常常整張重畫、偏色、挪位置）
- 變的地方是不是在該在的位置（窗戶、長椅、木牌附近的框裡）、面積合不合理
用法：.venv/bin/python tools/storm_props.py check   → 所有候選的檢查表和對照圖
      .venv/bin/python tools/storm_props.py build   → 照 art/picks/v11_storm.json 輸出 public/assets/game/storm_<名>.png
"""
import json, sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage

ROOT = Path(__file__).resolve().parents[1]
MEDIA = Path.home() / 'Projects/plusform-game-media/art/v11/storm'
REVIEW = ROOT / 'art/review/v11_storm'
OUT = ROOT / 'public/assets/game'
NAMES = ['window', 'bench_l', 'bench_r', 'post']
# 允許改的範圍（裁切圖的比例座標 x0, y0, x1, y1）：窗框、長椅（含旁邊的樹根）、木牌附近
ALLOW = {
    'window': (0.20, 0.25, 0.76, 0.80),
    'bench_l': (0.20, 0.30, 0.98, 0.95),
    'bench_r': (0.10, 0.30, 0.90, 0.95),
    'post': (0.18, 0.35, 0.80, 0.98),
}

# 最少要變多少面積才算有加東西：木板 2%；繩子只有幾個像素寬、顏色又跟木頭接近，0.2%
MIN_AREA = {'window': 0.02, 'bench_l': 0.002, 'bench_r': 0.002, 'post': 0.002}

def lab(a: np.ndarray) -> np.ndarray:
    """sRGB 0–255 → CIELAB（D65）"""
    c = a / 255.0
    c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    m = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]])
    xyz = c @ m.T / np.array([0.95047, 1.0, 1.08883])
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


def candidates(name: str):
    out = []
    for p in sorted((MEDIA / 'gemini').glob(f'storm_{name}_*.png')) + sorted((MEDIA / 'codex').glob(f'storm_{name}.png')):
        out.append(p)
    return out


def analyse(name: str, path: Path):
    ref = Image.open(MEDIA / 'ref' / f'ref_{name}.png').convert('RGB')
    ed = Image.open(path).convert('RGB').resize(ref.size, Image.LANCZOS)
    A = np.asarray(ref.filter(ImageFilter.GaussianBlur(1.2)), dtype=float)
    B = np.asarray(ed.filter(ImageFilter.GaussianBlur(1.2)), dtype=float)
    de = np.linalg.norm(lab(A) - lab(B), axis=-1)
    H, W = de.shape
    x0, y0, x1, y1 = ALLOW[name]
    allow = np.zeros_like(de, dtype=bool)
    allow[int(y0 * H):int(y1 * H), int(x0 * W):int(x1 * W)] = True
    outside = float(np.median(de[~allow]))
    outside_p90 = float(np.percentile(de[~allow], 90))
    # 有變的面積：允許範圍裡色差 > 10（不做 opening：繩子只有幾個像素寬）
    changed = (de > 10) & allow
    area = float(changed.mean())
    # 貼回去的範圍：整個允許範圍，邊緣羽化 8 像素。只取有變的像素會把木板切碎（木板跟灰牆顏色太近、繩子太細），
    # 框外幾乎沒變（ΔE 2 左右）的話，整塊貼回去接縫看不出來，木板下面的陰影也會跟著
    feather = 8
    rect = np.zeros_like(de)
    rect[int(y0 * H) + feather:int(y1 * H) - feather, int(x0 * W) + feather:int(x1 * W) - feather] = 255
    alpha = Image.fromarray(rect.astype(np.uint8)).filter(ImageFilter.GaussianBlur(feather / 2))
    over = ed.convert('RGBA'); over.putalpha(alpha)
    # 判定：框外幾乎沒變（中位數 ΔE < 6、九成 < 14），有改到東西（面積 MIN_AREA–30%）
    ok = outside < 6 and outside_p90 < 14 and MIN_AREA[name] <= area <= 0.30
    return {'file': str(path.relative_to(MEDIA)), 'outside_median': round(outside, 1), 'outside_p90': round(outside_p90, 1),
            'area': round(area, 3), 'ok': ok}, ref, ed, over


def check():
    REVIEW.mkdir(parents=True, exist_ok=True)
    rows, sheets = [], []
    for name in NAMES:
        for p in candidates(name):
            r, ref, ed, over = analyse(name, p)
            rows.append((name, r))
            S = 2  # 對照圖放大兩倍：原圖｜生回來的｜只取有變的地方疊回原圖
            comp = ref.convert('RGBA'); comp.alpha_composite(over)
            w, h = ref.size
            sheet = Image.new('RGB', (w * 3 * S + 20, h * S), 'white')
            for k, im in enumerate([ref, ed, comp.convert('RGB')]):
                sheet.paste(im.resize((w * S, h * S), Image.LANCZOS), (k * (w * S + 10), 0))
            sheets.append(sheet)
            (MEDIA / 'review').mkdir(exist_ok=True)  # 對照圖放媒體資料夾，不進 git
            sheet.save(MEDIA / 'review' / f"cmp_{p.stem}_{p.parent.name}.jpg", quality=85)
    lines = ['# v1.1 第二天的颱風準備：程式檢查（tools/storm_props.py check）', '',
             '框外色差：允許改的範圍外面，跟地圖原圖的 ΔE（中位數、九成）。生圖整張重畫或偏色時會變大。',
             '有變的面積：允許範圍裡色差 > 10 的比例（佔整張裁切圖）。貼回地圖的是整個允許範圍，邊緣羽化 8 像素。', '',
             '| 東西 | 候選 | 框外色差（中位數／九成） | 有變的面積 | 過 |', '|---|---|---|---|---|']
    for name, r in rows:
        lines.append(f"| {name} | {r['file']} | {r['outside_median']}／{r['outside_p90']} | {r['area']:.1%} | {'✓' if r['ok'] else '✗'} |")
    (REVIEW / 'auto.md').write_text('\n'.join(lines) + '\n')
    print('\n'.join(lines))


def build():
    picks = json.loads((ROOT / 'art/picks/v11_storm.json').read_text())
    for name, pick in picks.items():
        if name.startswith('_'): continue
        r, ref, ed, over = analyse(name, MEDIA / pick['file'])
        bbox = over.getchannel('A').getbbox()
        over.save(OUT / f'storm_{name}.png', optimize=True)
        print('STORM', name, pick['file'], over.size, 'bbox', bbox, '✓' if r['ok'] else '✗')


if __name__ == '__main__':
    {'check': check, 'build': build}[sys.argv[1]]()
