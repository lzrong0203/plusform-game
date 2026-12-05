"""v1.1 前景（12/05，Steve 截圖：主角站在電線桿上、貼在大樹上）。
地圖是一整張畫，人物畫在上面；電線桿、樹冠、屋簷畫到「可以走的格子」上時，主角走到它們後面還是畫在前面。
這裡把這些高的東西從地圖原圖切出來，遊戲裡照腳的位置決定誰蓋誰：腳在 base 以北（在後面）就被蓋住。

物件清單在 art/occluders.json：每個物件幾個格子方框（含頭尾）和 base（腳那條線，格子單位，可以有小數）；細的東西可以加 scanfill。
方框裡哪些像素算物件：
- 可以走的格子：跟這種地面的中位數顏色差很多的像素（樹冠、電線桿蓋過來的地方）。
- 不能走的格子：整塊都算（方框只框物件本身）。
- 只切人物蓋得到的範圍：站在可以走的格子上，從腳往上 1.9 格、左右多 0.25 格。
- 只留跟不能走的格子連在一起（8 像素以內）的那幾塊（地上的花、草的紋路不算），補洞、去雜點、邊緣羽化。
輸出：public/assets/game/occ_<地圖>_<名字>.png（再跑 build_manifest.py 轉 WebP），地圖 JSON 的 occluders；
檢查圖：~/Projects/plusform-game-media/art/v11/occluders/<地圖>.png（紅色是切出來的範圍）。
程式檢查：主角站在任何一格可以走的格子上，頭（上面 40%）被蓋掉不超過一半、全身不超過 75%（不然看起來像消失）。
用法：.venv/bin/python tools/make_occluders.py
"""
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'public/assets/game'
CHECK = Path.home() / 'Projects/plusform-game-media/art/v11/occluders'
TH_WALK = 62    # 可以走的格子：跟同一種地面差多少算「上面畫了東西」
REACH_UP = 1.9  # 人物從腳往上蓋得到幾格（主角 1.6 格高，留一點）
REACH_SIDE = 0.25


def main():
    cfg = json.loads((ROOT / 'art/occluders.json').read_text())
    CHECK.mkdir(parents=True, exist_ok=True)
    report = []
    warn = []
    for mid, objs in cfg.items():
        if mid.startswith('_'): continue
        mp = ROOT / f'src/data/maps/{mid}.json'
        d = json.loads(mp.read_text())
        img = Image.open(OUT / f"{d['art']['map']}.webp").convert('RGB')
        a = np.asarray(img).astype(np.float32)
        W, H = d['width'], d['height']; t = img.width / W
        walk = np.array([[bool(d['legend'][c].get('walk')) for c in row] for row in d['rows']])
        # 每種地面的中位數顏色
        med = {}
        for ch in {c for row in d['rows'] for c in row if d['legend'][c].get('walk')}:
            ys, xs = np.nonzero(np.array([[c == ch for c in row] for row in d['rows']]))
            px = np.concatenate([a[int(y * t):int((y + 1) * t):3, int(x * t):int((x + 1) * t):3].reshape(-1, 3) for y, x in zip(ys, xs)])
            med[ch] = np.median(px, axis=0)
        meds = np.stack(list(med.values()))
        # 每個像素：屬於哪一格、那格能不能走、跟地面差多少
        gy = (np.arange(img.height) / t).astype(int).clip(0, H - 1)
        gx = (np.arange(img.width) / t).astype(int).clip(0, W - 1)
        walk_px = walk[gy][:, gx]
        ch_px = np.array([[d['rows'][y][x] for x in range(W)] for y in range(H)])[gy][:, gx]
        own = np.zeros(a.shape[:2], np.float32)
        for ch, m in med.items():
            sel = ch_px == ch
            own[sel] = np.linalg.norm(a[sel] - m, axis=1)
        # 人物蓋得到的範圍：可以走的格子往上擴 REACH_UP 格、左右擴 REACH_SIDE 格
        band = walk_px.copy()
        for k in range(1, int(REACH_UP * t) + 1):
            band[:-k] |= walk_px[k:]
        band = ndimage.binary_dilation(band, structure=np.ones((1, int(REACH_SIDE * t) * 2 + 1), bool))
        overview = img.convert('RGBA')
        tint = Image.new('RGBA', img.size, (0, 0, 0, 0))
        entries = []
        for o in objs:
            region = np.zeros(walk_px.shape, bool)
            for x0, y0, x1, y1 in o['tiles']:
                region[int(y0 * t):int((y1 + 1) * t), int(x0 * t):int((x1 + 1) * t)] = True
            spill = region & walk_px & (own > TH_WALK)
            block = region & ~walk_px
            m = (spill | block) & band
            # 電線桿這種細東西：顏色跟路很像，只抓得到外框。scanfill [x0, x1]（格子單位）：這個範圍裡每一列從最左填到最右
            if 'scanfill' in o:
                c0, c1 = int(o['scanfill'][0] * t), int(o['scanfill'][1] * t)
                sub = m[:, c0:c1]
                rows = np.nonzero(sub.any(axis=1))[0]
                for r in rows:
                    xs = np.nonzero(sub[r])[0]
                    sub[r, xs[0]:xs[-1] + 1] = True
                m[:, c0:c1] = sub & band[:, c0:c1] & region[:, c0:c1]
            m = ndimage.binary_closing(m, iterations=3)
            m = ndimage.binary_opening(m, iterations=2) & region
            # 只留跟不能走的格子（物件本體）連在一起的
            lab, n = ndimage.label(m, structure=np.ones((3, 3), bool))
            # 細的東西（電線桿）在格子交界常常斷一兩個像素：離物件的格子 8 像素以內就算連著
            near = ndimage.binary_dilation(region & ~walk_px, iterations=8)
            seeds = set(np.unique(lab[m & near])) - {0}
            keep = np.isin(lab, list(seeds)) if seeds else m
            keep = ndimage.binary_fill_holes(keep) & region
            if not keep.any():
                report.append(f'{mid}/{o["name"]}：切不出東西'); continue
            ys, xs = np.nonzero(keep)
            y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
            alpha = Image.fromarray((keep[y0:y1, x0:x1] * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2))
            piece = img.crop((x0, y0, x1, y1)).convert('RGBA'); piece.putalpha(alpha)
            key = f"occ_{mid}_{o['name']}"
            piece.save(OUT / f'{key}.png', optimize=True)
            entries.append({'art': key, 'x': round(x0 / t, 4), 'y': round(y0 / t, 4), 'w': round((x1 - x0) / t, 4), 'h': round((y1 - y0) / t, 4), 'base': o['base']})
            spill_tiles = int(((keep & walk_px).sum()) / (t * t) * 100) / 100
            report.append(f'{mid}/{o["name"]}：{x1 - x0}×{y1 - y0} 像素，蓋在可以走的格子上 {spill_tiles} 格的面積，base {o["base"]}')
            tint.paste(Image.new('RGBA', (x1 - x0, y1 - y0), (255, 0, 60, 120)), (x0, y0), Image.fromarray((keep[y0:y1, x0:x1] * 255).astype(np.uint8)))
            # 檢查：主角（寬 0.8 格、高 1.6 格，腳在格子底邊往上 0.08 格）站在每一格可以走、又在這塊後面的格子上，被蓋掉多少
            for ty in range(H):
                for tx in range(W):
                    foot = ty + 1 - 0.08
                    if not walk[ty, tx] or foot >= o['base']: continue
                    bx0, bx1 = int((tx + 0.1) * t), int((tx + 0.9) * t)
                    by0, by1 = int((foot - 1.6) * t), int(foot * t)
                    box = keep[max(by0, 0):by1, bx0:bx1]
                    cov, head = box.mean(), box[: int(box.shape[0] * 0.4)].mean()
                    if head > o.get('maxHead', 0.5) or cov > 0.75:
                        warn.append(f'{mid}/{o["name"]}：主角站在 ({tx},{ty}) 會被蓋掉 {cov:.0%}（頭 {head:.0%}）')
                    elif cov > 0.3:
                        report.append(f'　站在 ({tx},{ty}) 被蓋掉 {cov:.0%}（頭 {head:.0%}）')
        d['occluders'] = entries
        mp.write_text(json.dumps(d, ensure_ascii=False, indent=1) + '\n')
        ov = Image.alpha_composite(overview, tint).convert('RGB')
        ov.resize((ov.width // 2, ov.height // 2)).save(CHECK / f'{mid}.png')
    print('\n'.join(report))
    if warn:
        print('\n'.join(warn))
        raise SystemExit('有格子會把主角蓋掉一大半：那格多半該改成不能走（地圖格子跟畫對不上），或縮小方框')
    print('OCCLUDERS_OK')


if __name__ == '__main__':
    main()
