# 色系評估：問題出在原圖（地圖、人物的顏色本來就太近），還是後製（描邊、調淡）補得回來？
# 直接量原圖，不用截圖：每張地圖「可以走的地面」跟主角、島獸的明度差、色相差，地面上的光斑多不多。
# 用法：.venv/bin/python docs/research/readability/palette_eval.py  → 輸出 palette_eval.json
#       .venv/bin/python docs/research/readability/palette_eval.py --check <地圖 json> <候選圖>  → 檢查一張候選地圖（重畫規則，palette_eval.md）
#       .venv/bin/python docs/research/readability/palette_eval.py --battle <候選戰鬥背景>  → 島獸站的地面夠不夠暗
import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

ROOT = Path(__file__).resolve().parents[3]
ASSET = ROOT / 'public/assets/game'
MAPS = ROOT / 'src/data/maps'
OUT = Path(__file__).resolve().parent


def srgb_to_lin(c):
    c = c / 255.0
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def to_lab(rgb):
    lin = srgb_to_lin(rgb.astype(np.float64))
    M = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]])
    xyz = lin @ M.T / np.array([0.95047, 1.0, 1.08883])
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    L = 116 * f[..., 1] - 16
    a = 500 * (f[..., 0] - f[..., 1])
    b = 200 * (f[..., 1] - f[..., 2])
    return np.stack([L, a, b], -1)


def lum(L):
    """L* → 相對亮度 Y，用來算 WCAG 對比"""
    f = (L + 16) / 116
    return np.where(L > 8, f ** 3, L / 903.3)


def contrast(L1, L2):
    y1, y2 = lum(L1), lum(L2)
    return (max(y1, y2) + 0.05) / (min(y1, y2) + 0.05)


def hue(lab):
    return float(np.degrees(np.arctan2(np.median(lab[..., 2]), np.median(lab[..., 1]))) % 360)


def chroma(lab):
    return float(np.median(np.hypot(lab[..., 1], lab[..., 2])))


def sprite_stats(name):
    im = np.asarray(Image.open(ASSET / f'{name}.webp').convert('RGBA'))
    a = im[..., 3] > 200
    lab = to_lab(im[..., :3])[a]
    # 外圈（靠輪廓 6 像素內）：決定「輪廓看不看得出來」
    edge = a & ~ndi.binary_erosion(a, iterations=6)
    lab_e = to_lab(im[..., :3])[edge]
    return {'L': float(np.median(lab[:, 0])), 'L_edge': float(np.median(lab_e[:, 0])), 'hue': hue(lab), 'chroma': chroma(lab)}


def map_stats(mapfile, image=None):
    d = json.load(open(MAPS / mapfile))
    T = d['tileSize']
    src = Image.open(image) if image else Image.open(ASSET / f"{d['art']['map']}.webp")
    img = np.asarray(src.convert('RGB').resize((d['width'] * T, d['height'] * T), Image.LANCZOS))
    lab = to_lab(img)
    L = lab[..., 0]
    # 每一格依 legend 分類；只取每格中間 70%，避開格線附近的過渡
    groups = {}
    for y, row in enumerate(d['rows']):
        for x, c in enumerate(row):
            t = d['legend'][c]
            m = int(T * 0.15)
            key = t['name']
            groups.setdefault(key, {'walk': t.get('walk', False), 'encounter': t.get('encounter', False), 'px': []})
            groups[key]['px'].append(lab[y * T + m:(y + 1) * T - m, x * T + m:(x + 1) * T - m].reshape(-1, 3))
    # 光斑：跟附近（半徑約一顆頭，12 像素）的中位數差超過 12 的像素比例
    med = ndi.median_filter(L, size=25)
    speck = np.abs(L - med) > 12
    out = {}
    for k, g in groups.items():
        px = np.concatenate(g['px'])
        sp = []
        for y, row in enumerate(d['rows']):
            for x, c in enumerate(row):
                if d['legend'][c]['name'] == k:
                    sp.append(speck[y * T:(y + 1) * T, x * T:(x + 1) * T])
        out[k] = {
            'walk': g['walk'], 'encounter': g['encounter'], 'tiles': len(g['px']),
            'L': float(np.median(px[:, 0])), 'L_spread': float(np.percentile(px[:, 0], 90) - np.percentile(px[:, 0], 10)),
            'hue': hue(px), 'chroma': chroma(px), 'speckle': float(np.mean(np.concatenate([s.ravel() for s in sp]))),
        }
    return d['name'] if 'name' in d else mapfile, out


def main():
    sprites = {n: sprite_stats(n) for n in ['hero_front', 'hero_back', 'cat_front', 'npc_grandma', 'npc_keeper', 'npc_ming', 'npc_uncle', 'stone_lion_front', 'wanglai_front']}
    maps = {}
    for f in ['village_road.json', 'temple_square.json', 'bamboo_path.json']:
        name, st = map_stats(f)
        maps[f.replace('.json', '')] = st
    # 主角站在每一種可以走的地面上：明度差、對比、色相差
    pairs = []
    hero = sprites['hero_front']
    for mname, st in maps.items():
        for gname, g in st.items():
            if not g['walk']:
                continue
            dh = abs((hero['hue'] - g['hue'] + 180) % 360 - 180)
            pairs.append({'map': mname, 'ground': gname, 'tiles': g['tiles'],
                          'dL_body': round(hero['L'] - g['L'], 1), 'dL_edge': round(hero['L_edge'] - g['L'], 1),
                          'contrast_edge': round(contrast(hero['L_edge'], g['L']), 2), 'dHue': round(dh, 1),
                          'ground_speckle': round(g['speckle'], 3)})
    res = {'sprites': sprites, 'maps': maps, 'hero_on_ground': pairs}
    (OUT / 'palette_eval.json').write_text(json.dumps(res, ensure_ascii=False, indent=1))
    print('角色（L 中位數／輪廓外圈 L／色相／彩度）')
    for n, s in sprites.items():
        print(f"  {n:18s} L {s['L']:5.1f}  外圈 {s['L_edge']:5.1f}  色相 {s['hue']:5.1f}  彩度 {s['chroma']:5.1f}")
    print('地圖（格數／L／L 散布 P90-P10／色相／彩度／光斑比例）')
    for m, st in maps.items():
        for k, g in st.items():
            print(f"  {m:14s} {k:6s} {'可走' if g['walk'] else '    '} {g['tiles']:4d} 格  L {g['L']:5.1f}  散布 {g['L_spread']:5.1f}  色相 {g['hue']:5.1f}  彩度 {g['chroma']:5.1f}  光斑 {g['speckle']:.2f}")
    print('主角站在可走地面上（身體 ΔL／外圈 ΔL／外圈對比／色相差）')
    for p in pairs:
        print(f"  {p['map']:14s} {p['ground']:6s} {p['tiles']:4d} 格  ΔL {p['dL_body']:6.1f}  外圈 ΔL {p['dL_edge']:6.1f}  對比 {p['contrast_edge']:4.2f}  色相差 {p['dHue']:5.1f}  地面光斑 {p['ground_speckle']:.2f}")


MIN_DL, MIN_DAB = 20, 25
MIN_GRASS = 12


def ab(stat):
    h = np.radians(stat['hue'])
    return np.array([np.cos(h), np.sin(h)]) * stat['chroma']


def check(mapfile, image):
    """重畫規則：主角站在每一種可走地面（高草叢除外，那裡本來就要暗）上，明度差 ≥ 20、顏色差 ≥ 25。
    顏色差是 Lab 的 a、b 兩軸的距離。不用色相角度：地面接近灰色時，色相沒有意義，一點雜訊就會亂跳。"""
    hero = sprite_stats('hero_front')
    _, st = map_stats(mapfile, image)
    ok = True
    for gname, g in st.items():
        if not g['walk'] or g['encounter']:
            continue
        dl = hero['L_edge'] - g['L']
        dh = abs((hero['hue'] - g['hue'] + 180) % 360 - 180)
        dab = float(np.linalg.norm(ab(hero) - ab(g)))
        good = abs(dl) >= MIN_DL and dab >= MIN_DAB
        ok &= good
        print(f"  {'OK  ' if good else 'FAIL'} {gname:6s} {g['tiles']:4d} 格  地面 L {g['L']:5.1f}  明度差 {dl:6.1f}  顏色差 {dab:5.1f}（色相差 {dh:5.1f}）  對比 {contrast(hero['L_edge'], g['L']):4.2f}  光斑 {g['speckle']:.2f}")
    # 高草叢（會遇到島獸）要跟其他可走地面分得開：明度差或顏色差至少 12
    enc = {k: g for k, g in st.items() if g['walk'] and g['encounter']}
    for ename, e in enc.items():
        for gname, g in st.items():
            if not g['walk'] or g['encounter']:
                continue
            dl = abs(e['L'] - g['L']); dab = float(np.linalg.norm(ab(e) - ab(g)))
            good = max(dl, dab) >= MIN_GRASS
            ok &= good
            print(f"  {'OK  ' if good else 'FAIL'} {ename} 對 {gname}：明度差 {dl:5.1f}  顏色差 {dab:5.1f}")
    print('PALETTE_OK' if ok else 'PALETTE_FAIL')
    return ok


# 戰鬥背景：島獸站的兩塊地面（座標是 960×640 的設計座標，跟 src/scenes/Battle.ts 的 home 一樣）
BATTLE_SPOTS = {'enemy': (720, 352, 230, 60), 'player': (250, 510, 300, 70)}  # 腳底 x、y，量的寬、高（腳底上下各一半）
BATTLE_MONS = ['wanglai_front', 'peanut_front', 'wax_apple_front', 'kite_front', 'cat_battle_back', 'cat_battle_front']
MIN_BATTLE_DL, MIN_BATTLE_DL_ALONE = 12, 20


def check_battle(image):
    """戰鬥背景：島獸站的地面要比島獸暗。明度差 ≥ 12，而且顏色差 ≥ 25（或明度差 ≥ 20，顏色像也分得開）。
    比地圖的規則（明度差 20）寬一點：戰鬥畫面的島獸畫得大（約 200 像素高），不像地圖上的主角只有一格。
    門檻在看候選圖之前定好（12/04），不照候選圖調。
    石獅仔本來就是灰石頭，只在廟埕出現，另外列出來參考，不算及格與否。"""
    from process_art import cover
    img = np.asarray(cover(Image.open(image).convert('RGB'), 960, 640).resize((960, 640), Image.LANCZOS))
    lab = to_lab(img)
    mons = {n: sprite_stats(n) for n in BATTLE_MONS + ['stone_lion_front']}
    ok = True
    for spot, (x, y, w, h) in BATTLE_SPOTS.items():
        px = lab[y - h // 2:y + h // 2, x - w // 2:x + w // 2].reshape(-1, 3)
        g = {'L': float(np.median(px[:, 0])), 'hue': hue(px), 'chroma': chroma(px)}
        sp = float(np.percentile(px[:, 0], 90) - np.percentile(px[:, 0], 10))
        print(f"  {spot:6s} 地面 L {g['L']:5.1f}  散布 {sp:5.1f}  色相 {g['hue']:5.1f}  彩度 {g['chroma']:5.1f}")
        for n, m in mons.items():
            dl = m['L_edge'] - g['L']; dab = float(np.linalg.norm(ab(m) - ab(g)))
            good = dl >= MIN_BATTLE_DL and (dab >= MIN_DAB or dl >= MIN_BATTLE_DL_ALONE)
            ref = n == 'stone_lion_front'
            if not ref:
                ok &= good
            print(f"    {'參考' if ref else ('OK  ' if good else 'FAIL')} {n:18s} 外圈 L {m['L_edge']:5.1f}  明度差 {dl:6.1f}  顏色差 {dab:5.1f}  對比 {contrast(m['L_edge'], g['L']):4.2f}")
    print('BATTLE_OK' if ok else 'BATTLE_FAIL')
    return ok


if __name__ == '__main__':
    import sys
    sys.path.insert(0, str(ROOT / 'tools'))
    if '--battle' in sys.argv:
        sys.exit(0 if check_battle(sys.argv[sys.argv.index('--battle') + 1]) else 1)
    if '--check' in sys.argv:
        i = sys.argv.index('--check')
        sys.exit(0 if check(sys.argv[i + 1], sys.argv[i + 2]) else 1)
    main()
