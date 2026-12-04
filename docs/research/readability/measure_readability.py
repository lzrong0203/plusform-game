# 手機可讀性量測（研究一）：用 v0.1 手機截圖（844×390、3 倍像素）量角色、地形的明度與對比，
# 並輸出灰階對照圖、尺寸標註圖。只讀截圖與素材，不動遊戲程式。
# 用法：.venv/bin/python docs/research/readability/measure_readability.py
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as ndi

ROOT = Path(__file__).resolve().parents[3]
SHOTS = ROOT / 'docs/research/shots_v01_phone'
OUT = ROOT / 'docs/research/readability'
ASSET = ROOT / 'public/assets/game'
FONT = str(ROOT / 'art/fonts/jf-openhuninn-2.1.ttf')

DEV_W, DEV_H = 2532, 1170          # 截圖像素（3 倍）
CSS_H = 390
S = DEV_H / 640                    # 每個遊戲單位幾個裝置像素（1.828）
UNIT_W = round(DEV_W / S)          # 1385：手機橫放時畫布寬（遊戲單位）
PPI = 460                          # 6.1 吋、2532×1170 的手機
MM_PER_DEV = 25.4 / PPI
PT_PER_UNIT = CSS_H / 640          # 1 遊戲單位 = 0.609 pt（CSS px）
CAM_X = 45                         # 地圖比畫面窄時鏡頭置中：scrollX = -45（對位找出來的）


# ---------- 色彩 ----------
def srgb_to_lin(c):
    c = c / 255.0
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def rel_lum(rgb):
    lin = srgb_to_lin(rgb)
    return 0.2126 * lin[..., 0] + 0.7152 * lin[..., 1] + 0.0722 * lin[..., 2]


def to_lab(rgb):
    lin = srgb_to_lin(rgb)
    M = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]])
    xyz = lin @ M.T
    xyz = xyz / np.array([0.95047, 1.0, 1.08883])
    f = np.where(xyz > 216 / 24389, np.cbrt(xyz), (24389 / 27 * xyz + 16) / 116)
    L = 116 * f[..., 1] - 16
    a = 500 * (f[..., 0] - f[..., 1])
    b = 200 * (f[..., 1] - f[..., 2])
    return np.stack([L, a, b], -1)


def contrast(y1, y2):
    hi, lo = max(y1, y2), min(y1, y2)
    return (hi + 0.05) / (lo + 0.05)


# ---------- 載入 ----------
def load_shot(name):
    return np.asarray(Image.open(SHOTS / f'{name}.webp').convert('RGB')).astype(np.float32)


def world_canvas(mapname):
    m = np.asarray(Image.open(ASSET / f'{mapname}.webp').convert('RGB')).astype(np.float32)
    H, W = m.shape[:2]
    big = np.zeros((3 * H, 3 * W, 3), np.float32)
    big[H:2 * H, W:2 * W] = m
    big[H:2 * H, 0:W] = m[:, ::-1]
    big[H:2 * H, 2 * W:] = m[:, ::-1]
    big[0:H, W:2 * W] = m[::-1]
    big[2 * H:, W:2 * W] = m[::-1]
    return big, W, H


def find_scroll_y(small, big, W, H):
    best = None
    x0 = W - CAM_X
    for sy in range(0, H - 640 + 1):
        crop = big[H + sy:H + sy + 640, x0:x0 + UNIT_W]
        d = np.abs(crop - small).mean(axis=2)
        msk = np.ones_like(d, bool)
        msk[:60, UNIT_W - 140:] = False
        msk[400:, :260] = False
        msk[400:, UNIT_W - 240:] = False
        msk[460:, :] = False
        e = float(np.median(d[msk]))
        if best is None or e < best[0]:
            best = (e, sy)
    return best[1]


def sprite_rgba(tex, scale):
    im = Image.open(ASSET / f'{tex}.webp').convert('RGBA')
    w, h = round(im.width * scale), round(im.height * scale)
    return np.asarray(im.resize((w, h), Image.BOX)).astype(np.float32)


def place(canvas_rgb, alpha_acc, spr, x, y, flip=False):
    """以底部中心 (x, y)（遊戲單位、畫面座標）貼上 sprite，回傳這個 sprite 的 alpha 圖層"""
    if flip:
        spr = spr[:, ::-1]
    h, w = spr.shape[:2]
    left, top = int(round(x - w / 2)), int(round(y - h))
    a_layer = np.zeros(canvas_rgb.shape[:2], np.float32)
    ys, xs = slice(max(top, 0), min(top + h, canvas_rgb.shape[0])), slice(max(left, 0), min(left + w, canvas_rgb.shape[1]))
    sy0, sx0 = ys.start - top, xs.start - left
    sub = spr[sy0:sy0 + (ys.stop - ys.start), sx0:sx0 + (xs.stop - xs.start)]
    a = sub[..., 3:4] / 255.0
    canvas_rgb[ys, xs] = canvas_rgb[ys, xs] * (1 - a) + sub[..., :3] * a
    a_layer[ys, xs] = a[..., 0]
    alpha_acc[ys, xs] = np.maximum(alpha_acc[ys, xs], a[..., 0])
    return a_layer


def fit_sprite(small, bg, tex_options, tiles, scale, sy):
    """在候選格子與圖之間找最像截圖的那個（比對 sprite 範圍內的差）"""
    best = None
    for tex, flip in tex_options:
        spr = sprite_rgba(tex, scale)
        for tx, ty in tiles:
            x = tx * 48 + 24 + CAM_X
            y = ty * 48 + 44 - sy
            c = bg.copy()
            acc = np.zeros(bg.shape[:2], np.float32)
            a = place(c, acc, spr, x, y, flip)
            m = a > 0.5
            if m.sum() < 50:
                continue
            e = float(np.abs(c[m] - small[m]).mean())
            if best is None or e < best[0]:
                best = (e, tex, flip, tx, ty, a)
    return best


def up(mask_units):
    """遊戲單位的 alpha → 裝置像素"""
    return np.asarray(Image.fromarray((mask_units * 255).astype(np.uint8)).resize((DEV_W, DEV_H), Image.BILINEAR)) > 127


def local_mean(L, m, r):
    k = 2 * r + 1
    num = ndi.uniform_filter(L * m, k)
    den = ndi.uniform_filter(m.astype(np.float32), k)
    return num / np.maximum(den, 1e-6), den


def sprite_metrics(img, lab, Y, mask, exclude):
    ring = ndi.binary_dilation(mask, iterations=30) & ~ndi.binary_dilation(mask, iterations=4) & ~exclude
    inner = ndi.binary_erosion(mask, iterations=2)
    L = lab[..., 0]
    # 邊緣：外圈 1–6 px 與內圈 1–6 px 各取局部平均，看邊上明度差
    band_in = mask & ~ndi.binary_erosion(mask, iterations=6)
    band_out = ndi.binary_dilation(mask, iterations=6) & ~mask & ~exclude
    Lin, din = local_mean(L, band_in, 6)
    Lout, dout = local_mean(L, band_out, 6)
    edge = mask & ~ndi.binary_erosion(mask, iterations=1)
    ok = edge & (din > 0.05) & (dout > 0.05)
    dL_edge = np.abs(Lin[ok] - Lout[ok])
    ys, xs = np.where(mask)
    hp = L - ndi.gaussian_filter(L, 6)
    return {
        'px_h': int(ys.max() - ys.min() + 1), 'px_w': int(xs.max() - xs.min() + 1),
        'L': float(L[mask].mean()), 'L_ring': float(L[ring].mean()),
        'dL': float(L[mask].mean() - L[ring].mean()),
        'contrast': contrast(float(Y[mask].mean()), float(Y[ring].mean())),
        'chroma': float(np.hypot(lab[..., 1][mask], lab[..., 2][mask]).mean()),
        'chroma_ring': float(np.hypot(lab[..., 1][ring], lab[..., 2][ring]).mean()),
        'dE': float(np.linalg.norm(lab[mask].mean(0) - lab[ring].mean(0))),
        'edge_dL_median': float(np.median(dL_edge)),
        'edge_lost_pct': float((dL_edge < 10).mean() * 100),
        'detail_in': float(hp[inner].std()), 'detail_ring': float(hp[ring].std()),
        'bbox': [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())],
    }


def region_metrics(lab, Y, mask):
    L = lab[..., 0]
    hp = L - ndi.gaussian_filter(L, 6)
    return {'L': float(L[mask].mean()), 'L_sd': float(L[mask].std()), 'Y': float(Y[mask].mean()),
            'chroma': float(np.hypot(lab[..., 1][mask], lab[..., 2][mask]).mean()),
            'hue': float(np.degrees(np.arctan2(lab[..., 2][mask].mean(), lab[..., 1][mask].mean())) % 360),
            'detail': float(hp[mask].std())}


def tile_mask(tiles, sy, margin=6):
    """格子（地圖座標）→ 裝置像素遮罩，內縮 margin 個遊戲單位避開邊界"""
    m = np.zeros((DEV_H, DEV_W), bool)
    for (c0, c1, r0, r1) in tiles:
        x0 = (c0 * 48 + margin + CAM_X) * S
        x1 = ((c1 + 1) * 48 - margin + CAM_X) * S
        y0 = (r0 * 48 + margin - sy) * S
        y1 = ((r1 + 1) * 48 - margin - sy) * S
        m[max(0, int(y0)):max(0, int(y1)), max(0, int(x0)):max(0, int(x1))] = True
    return m


def ui_mask():
    m = np.zeros((DEV_H, DEV_W), bool)
    # 觸控鍵（左下方向鍵、右下 A/B）與右上「選單」
    m[int(DEV_H - (140 + 14) * 3 - 10):, : int((18 + 140) * 3 + 10)] = True
    m[int(DEV_H - (66 * 1.6 + 14) * 3 - 10):, DEV_W - int((18 + 66 * 2.15) * 3 + 10):] = True
    m[:int(70 * 3), DEV_W - int(110 * 3):] = True
    return m


# ---------- 場景 ----------
SCENES = {
    '03_village': {'map': 'map_village', 'sprites': {
        '主角': ([('hero_front', False), ('hero_side', False), ('hero_side', True), ('hero_back', False)], [(x, y) for x in range(20, 26) for y in range(5, 8)], 0.5),
        '阿橘（貓）': ([('cat_front', False), ('cat_side', False), ('cat_side', True), ('cat_back', False)], [(x, y) for x in range(20, 26) for y in range(5, 8)], 0.5),
        '阿嬤': ([('npc_grandma', False)], [(24, 6)], 0.5),
        '阿伯': ([('npc_uncle', False)], [(13, 5)], 0.5)}},
    '04_village_grass': {'map': 'map_village', 'sprites': {
        '主角': ([('hero_front', False)], [(12, 8)], 0.5),
        '阿嬤': ([('npc_grandma', False)], [(24, 6)], 0.5),
        '阿伯': ([('npc_uncle', False)], [(13, 5)], 0.5)},
        'regions': {
            '高草叢': [(12, 16, 9, 12), (19, 24, 11, 14)],
            '一般草地': [(17, 18, 9, 14), (11, 16, 13, 14), (19, 24, 9, 10), (1, 2, 1, 4)],
            '土路': [(4, 24, 6, 7)],
            '稻田': [(5, 8, 9, 11)]}},
    '05_bamboo': {'map': 'map_bamboo', 'sprites': {
        '主角': ([('hero_front', False)], [(10, 6)], 0.5),
        '阿明': ([('npc_ming', False)], [(16, 3), (15, 3), (16, 2)], 0.5)}},
    '06_temple': {'map': 'map_temple', 'sprites': {
        '主角': ([('hero_front', False)], [(12, 10)], 0.5),
        '廟公': ([('npc_keeper', False)], [(12, 6)], 0.5),
        '石獅仔（島獸）': ([('stone_lion_front', False)], [(13, 9)], 78 / 460)}},
}


def measure_overworld(name, cfg, results, debug):
    img = load_shot(name)
    small = np.asarray(Image.fromarray(img.astype(np.uint8)).resize((UNIT_W, 640), Image.BILINEAR)).astype(np.float32)
    big, W, H = world_canvas(cfg['map'])
    sy = find_scroll_y(small, big, W, H)
    bg = big[H + sy:H + sy + 640, W - CAM_X:W - CAM_X + UNIT_W].copy()
    lab, Y = to_lab(img), rel_lum(img)
    masks = {}
    for label, (texs, tiles, sc) in cfg['sprites'].items():
        b = fit_sprite(small, bg, texs, tiles, sc, sy)
        masks[label] = up(b[5])
        debug.append({'scene': name, 'sprite': label, 'tex': b[1], 'tile': [b[3], b[4]], 'fit_err': round(b[0], 1)})
    # 被別人擋住的部分不算（例如貓在主角後面）
    allspr = np.zeros((DEV_H, DEV_W), bool)
    for m in masks.values():
        allspr |= m
    excl = ui_mask()
    out = {'scrollY': sy, 'sprites': {}, 'regions': {}}
    for label, m in masks.items():
        others = np.zeros_like(m)
        for k, o in masks.items():
            if k != label:
                others |= o
        vis = m & ~ui_mask()
        if vis.sum() < 200:
            continue
        out['sprites'][label] = sprite_metrics(img, lab, Y, vis, excl | others)
    for label, tiles in cfg.get('regions', {}).items():
        rm = tile_mask(tiles, sy) & ~allspr & ~excl
        out['regions'][label] = region_metrics(lab, Y, rm)
    results[name] = out
    return img, lab, masks, sy


def measure_battle(results, debug):
    name = '08_battle_command'
    img = load_shot(name)
    lab, Y = to_lab(img), rel_lum(img)
    small = np.asarray(Image.fromarray(img.astype(np.uint8)).resize((UNIT_W, 640), Image.BILINEAR)).astype(np.float32)
    ox = round((UNIT_W - 960) / 2)
    # 背景：戰鬥背景放大蓋滿畫布、底部對齊
    bgim = Image.open(ASSET / 'battlebg_field.webp').convert('RGB')
    k = max(UNIT_W / 960, 640 / 640)
    bw, bh = round(960 * k), round(640 * k)
    bgr = np.asarray(bgim.resize((bw, bh), Image.BILINEAR)).astype(np.float32)
    left = round(480 + ox - bw / 2)
    top = 640 - bh
    bg = bgr[-top:-top + 640, -left:-left + UNIT_W] if left < 0 else bgr[:640, :UNIT_W]
    masks = {}
    for label, tex, (hx, hy), flip in [('土豆仔（島獸）', 'peanut_front', (720, 352), False), ('阿橘（戰鬥背面）', 'cat_battle_back', (250, 510), False)]:
        spr = sprite_rgba(tex, 0.5)
        best = None
        for dx in range(-6, 7, 2):
            for dy in range(-6, 7, 2):
                c = bg.copy()
                acc = np.zeros(bg.shape[:2], np.float32)
                a = place(c, acc, spr, hx + ox + dx, hy + dy)
                m = a > 0.5
                e = float(np.abs(c[m] - small[m]).mean())
                if best is None or e < best[0]:
                    best = (e, a, dx, dy)
        masks[label] = up(best[1])
        debug.append({'scene': name, 'sprite': label, 'offset': [best[2], best[3]], 'fit_err': round(best[0], 1)})
    excl = ui_mask()
    # 面板（資訊框、選單）也排除
    panel = np.zeros((DEV_H, DEV_W), bool)
    for (x, y, w, h) in [(40, 36, 380, 96), (UNIT_W - 18 - 384, 366, 384, 96), (0, 466, UNIT_W, 174)]:
        X0 = int((x + (ox if x < 500 else 0)) * S)
        panel[int(y * S):int((y + h) * S), max(0, X0):int(X0 + w * S)] = True
    out = {'sprites': {}}
    for label, m in masks.items():
        others = np.zeros_like(m)
        for k2, o in masks.items():
            if k2 != label:
                others |= o
        vis = m & ~panel & ~excl
        out['sprites'][label] = sprite_metrics(img, lab, Y, vis, excl | others | panel)
        masks[label] = vis
    results[name] = out
    return img, lab, masks


# ---------- 文字與介面尺寸 ----------
def ink_height(img, box, dark=175):
    x0, y0, x1, y1 = box
    sub = img[y0:y1, x0:x1].mean(axis=2)
    rows = np.where((sub < dark).sum(axis=1) > 0)[0]
    return int(rows.max() - rows.min() + 1) if len(rows) else 0


def sizes():
    tile_units = 48
    hero_units = 192 * 0.5
    def fmt(units):
        dev = units * S
        return {'units': units, 'pt': round(units * PT_PER_UNIT, 1), 'mm': round(dev * MM_PER_DEV, 2), 'dev_px': round(dev, 1)}
    return {
        '一格': fmt(tile_units),
        '主角身高': fmt(hero_units),
        '主角寬': fmt(78 * 0.5),
        '對話字（24）': fmt(24),
        '戰鬥選單主字（24）': fmt(24),
        '體力數字、屬性標籤字（18）': fmt(18),
        '招式副標字（屬性、剩餘次數，16）': fmt(16),
        '「體力」標籤（16）': fmt(16),
        '戰鬥指令格高（65）': fmt(65),
        '血條高（12）': fmt(12),
        '直向看到幾格': round(640 / 48, 1),
        '橫向看到幾格': round(UNIT_W / 48, 1),
    }


# ---------- 圖 ----------
def gray_img(lab):
    L = np.clip(lab[..., 0] / 100 * 255, 0, 255).astype(np.uint8)
    return Image.fromarray(L).convert('RGB')


def outline(draw_img, mask, color, width=4):
    edge = ndi.binary_dilation(mask, iterations=width) & ~mask
    arr = np.asarray(draw_img).copy()
    arr[edge] = color
    return Image.fromarray(arr)


def label_box(d, xy, text, font, fill=(255, 255, 255), bg=(20, 20, 20, 210)):
    x, y = xy
    tb = d.textbbox((x, y), text, font=font)
    d.rectangle((tb[0] - 8, tb[1] - 6, tb[2] + 8, tb[3] + 6), fill=bg)
    d.text((x, y), text, font=font, fill=fill)


def annotate_pair(name, img, lab, masks, res, title, extra_regions=None, sy=None, regions_cfg=None):
    col = Image.fromarray(img.astype(np.uint8))
    gry = gray_img(lab)
    font = ImageFont.truetype(FONT, 38)
    small_font = ImageFont.truetype(FONT, 32)
    colors = [(255, 70, 70), (70, 200, 255), (255, 210, 0), (190, 120, 255), (90, 255, 140)]
    for i, (label, m) in enumerate(masks.items()):
        c = colors[i % len(colors)]
        col = outline(col, m, c, 4)
        gry = outline(gry, m, c, 4)
    dc, dg = ImageDraw.Draw(col, 'RGBA'), ImageDraw.Draw(gry, 'RGBA')
    for i, (label, m) in enumerate(masks.items()):
        r = res['sprites'].get(label)
        if not r:
            continue
        x0, y0, x1, y1 = r['bbox']
        tx = min(x1 + 14, DEV_W - 560)
        ty = max(y0 - 10, 10)
        label_box(dc, (tx, ty), label, font, fill=colors[i % len(colors)])
        label_box(dg, (tx, ty), f"{label}  L*{r['L']:.0f}／周圍{r['L_ring']:.0f}", small_font, fill=colors[i % len(colors)])
        label_box(dg, (tx, ty + 46), f"對比 {r['contrast']:.2f}:1　邊緣明度差 {r['edge_dL_median']:.0f}", small_font)
    if regions_cfg and sy is not None:
        for label, tiles in regions_cfg.items():
            rr = res['regions'][label]
            c0, c1, r0, r1 = tiles[0]
            x = int((c0 * 48 + 8 + CAM_X) * S)
            y = int((r0 * 48 + 8 - sy) * S)
            if 0 <= y < DEV_H - 60:
                label_box(dg, (x, y), f"{label} L*{rr['L']:.0f}", small_font, fill=(255, 255, 160))
    W2 = DEV_W // 2
    col_s = col.resize((W2, DEV_H // 2), Image.LANCZOS)
    gry_s = gry.resize((W2, DEV_H // 2), Image.LANCZOS)
    head = 70
    out = Image.new('RGB', (W2 * 2 + 20, DEV_H // 2 + head), (30, 30, 30))
    out.paste(col_s, (0, head))
    out.paste(gry_s, (W2 + 20, head))
    d = ImageDraw.Draw(out)
    d.text((16, 14), title + '（左：手機畫面　右：轉成明度灰階，數字是 CIE L*，0 黑 100 白）', font=ImageFont.truetype(FONT, 30), fill=(240, 240, 240))
    out.save(OUT / f'gray_{name}.webp', quality=90, method=6)


def annotate_sizes(img_ow, sy, img_battle):
    font = ImageFont.truetype(FONT, 40)
    # 地圖：畫格線、標主角與一格
    im = Image.fromarray(img_ow.astype(np.uint8)).convert('RGBA')
    ov = Image.new('RGBA', im.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)
    for c in range(-1, 29):
        x = (c * 48 + CAM_X) * S
        d.line([(x, 0), (x, DEV_H)], fill=(255, 255, 255, 70), width=2)
    for r in range(0, 19):
        y = (r * 48 - sy) * S
        d.line([(0, y), (DEV_W, y)], fill=(255, 255, 255, 70), width=2)
    # 強調一格
    cx, cy = 14, 9
    x0, y0 = (cx * 48 + CAM_X) * S, (cy * 48 - sy) * S
    d.rectangle((x0, y0, x0 + 48 * S, y0 + 48 * S), outline=(255, 220, 0, 255), width=6)
    hx = (12 * 48 + 24 + CAM_X) * S
    hy1 = (8 * 48 + 44 - sy) * S
    hy0 = hy1 - 96 * S
    d.line([(hx + 60, hy0), (hx + 60, hy1)], fill=(255, 80, 80, 255), width=6)
    im = Image.alpha_composite(im, ov)
    d = ImageDraw.Draw(im)
    sz = sizes()
    label_box(d, (x0 + 48 * S + 16, y0 + 10), f"一格 = {sz['一格']['pt']} pt ≈ {sz['一格']['mm']} mm", font, fill=(255, 220, 0))
    label_box(d, (hx + 80, hy0 + 20), f"主角 {sz['主角身高']['pt']} pt 高 ≈ {sz['主角身高']['mm']} mm", font, fill=(255, 120, 120))
    label_box(d, (40, 30), f"直向 {sz['直向看到幾格']} 格、橫向 {sz['橫向看到幾格']} 格（6.1 吋、460 ppi 手機橫放）", font)
    im.convert('RGB').resize((DEV_W // 2, DEV_H // 2), Image.LANCZOS).save(OUT / 'size_overworld.webp', quality=90, method=6)

    im = Image.fromarray(img_battle.astype(np.uint8))
    f2 = ImageFont.truetype(FONT, 40)
    marks = [
        ((530, 881, 1262, 1002), (255, 200, 120), f"① 選項格高 65 → {65 * PT_PER_UNIT:.1f} pt（iOS 建議至少 44 pt）"),
        ((596, 888, 770, 946), (255, 230, 120), f"② 招式名稱 24 → {24 * PT_PER_UNIT:.1f} pt（iOS 預設 17 pt）"),
        ((596, 948, 800, 978), (255, 110, 110), f"③ 屬性、剩餘次數 16 → {16 * PT_PER_UNIT:.1f} pt（低於 iOS 最小 11 pt），顏色對比 3.97:1"),
        ((500, 150, 1118, 196), (120, 220, 255), f"④「體力」16 → {16 * PT_PER_UNIT:.1f} pt；血條 12 → {12 * PT_PER_UNIT:.1f} pt 高"),
    ]
    d = ImageDraw.Draw(im, 'RGBA')
    for i, (box, col, _) in enumerate(marks):
        d.rectangle(box, outline=col + (255,), width=6)
        d.text((box[2] + 10, box[1] - 6), '①②③④'[i], font=f2, fill=col)
    band = 70 * len(marks) + 30
    out = Image.new('RGB', (DEV_W, DEV_H + band), (28, 28, 28))
    out.paste(im, (0, 0))
    d = ImageDraw.Draw(out)
    for i, (_, col, txt) in enumerate(marks):
        d.text((40, DEV_H + 20 + i * 70), txt, font=f2, fill=col)
    im = out
    im.resize((im.width // 2, im.height // 2), Image.LANCZOS).save(OUT / 'size_battle.webp', quality=90, method=6)


def hue_share(img, lab, excl):
    m = ~excl
    a, b = lab[..., 1][m], lab[..., 2][m]
    C = np.hypot(a, b)
    h = np.degrees(np.arctan2(b, a)) % 360
    L = lab[..., 0][m]
    yg = ((h >= 70) & (h <= 135) & (C > 15)).mean() * 100   # 黃到黃綠（Lab 色相角）
    q1, q3 = np.percentile(L, [25, 75])
    return {'yellow_green_pct': round(float(yg), 1), 'L_IQR': [round(float(q1), 1), round(float(q3), 1)], 'chroma_median': round(float(np.median(C)), 1)}


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    results, debug = {}, []
    keep = {}
    for name, cfg in SCENES.items():
        img, lab, masks, sy = measure_overworld(name, cfg, results, debug)
        results[name]['palette'] = hue_share(img, lab, ui_mask())
        keep[name] = (img, lab, masks, sy)
        title = {'03_village': '村子', '04_village_grass': '村子與高草叢', '05_bamboo': '竹林', '06_temple': '廟埕'}[name]
        annotate_pair(name, img, lab, masks, results[name], title, sy=sy, regions_cfg=cfg.get('regions'))
    bimg, blab, bmasks = measure_battle(results, debug)
    annotate_pair('08_battle_command', bimg, blab, bmasks, results['08_battle_command'], '戰鬥')
    # 文字墨色高度（實際畫出來的字有多高）
    s02 = load_shot('02_intro_dialog')
    s09 = load_shot('09_battle_moves')
    results['text_ink_px'] = {
        '對話字（02，第一行）': ink_height(s02, (560, 890, 1500, 975)),
        '招式名稱（09「貓貓拳」）': ink_height(s09, (590, 1005, 1300, 1060)),
        '招式副標（09「平 25/25 次」）': ink_height(s09, (590, 1062, 1300, 1100)),
    }
    results['text_ink_mm'] = {k: round(v * MM_PER_DEV, 2) for k, v in results['text_ink_px'].items()}
    results['sizes'] = sizes()
    # 介面配色的對比
    def hexrgb(h):
        h = h.lstrip('#')
        return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], np.float32)
    panel = hexrgb('fbf3e2')
    results['ui_contrast'] = {
        '正文 #3b2a1c / 面板': round(contrast(rel_lum(hexrgb('3b2a1c')), rel_lum(panel)), 2),
        '副標 #8a7560 / 面板': round(contrast(rel_lum(hexrgb('8a7560')), rel_lum(panel)), 2),
        '副標 #8a7560 / 選取底色 #f4d9a6×0.8': round(contrast(rel_lum(hexrgb('8a7560')), rel_lum(panel * 0.2 + hexrgb('f4d9a6') * 0.8)), 2),
        '提示「點一下繼續」#3b2a1c 透明度 0.75 / 面板': round(contrast(rel_lum(hexrgb('3b2a1c') * 0.75 + panel * 0.25), rel_lum(panel)), 2),
    }
    img4, lab4, masks4, sy4 = keep['04_village_grass']
    annotate_sizes(img4, sy4, load_shot('09_battle_moves'))
    results['_fit'] = debug
    (OUT / 'measurements.json').write_text(json.dumps(results, ensure_ascii=False, indent=1, default=float))
    print(json.dumps(results, ensure_ascii=False, indent=1, default=float))


if __name__ == '__main__':
    main()
