# 手機可讀性改法的模擬圖（不是遊戲實機）：用地圖與角色原圖，照手機橫放（844×390、3 倍像素）重畫村子一角，
# 比較「目前」與 A／B／C 三種改法，並量主角、村民的明度對比。
# 用法：.venv/bin/python docs/research/readability/mockup_readability.py
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from scipy import ndimage as ndi

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.dont_write_bytecode = True
from measure_readability import (ASSET, CAM_X, DEV_H, DEV_W, FONT, OUT, ROOT, S, UNIT_W, contrast, label_box,  # noqa: E402
                                 load_shot, rel_lum, sprite_metrics, to_lab)

MAP = json.loads((ROOT / 'src/data/maps/village_road.json').read_text())
MAP_IMG = Image.open(ASSET / 'map_village.webp').convert('RGB')
T = 48


def grass_mask_world():
    """高草叢（會遇到島獸的格子）在地圖圖上的遮罩"""
    m = np.zeros((MAP_IMG.height, MAP_IMG.width), np.float32)
    for r, row in enumerate(MAP['rows']):
        for c, ch in enumerate(row):
            if MAP['legend'].get(ch, {}).get('encounter'):
                m[r * T:(r + 1) * T, c * T:(c + 1) * T] = 1
    return m


def process_bg(img, sat=1.0, bright=1.0, keep_sat_mask=None):
    """跟 Phaser ColorMatrix 一樣的算法：saturate(v) 的飽和倍率 = 1+v，brightness(b) 直接乘"""
    a = np.asarray(img).astype(np.float32)
    gray = a.mean(axis=2, keepdims=True)
    out = gray + (a - gray) * sat
    if keep_sat_mask is not None:
        k = keep_sat_mask[..., None]
        out = out * (1 - k) + a * k
    out = out * bright
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))


def sprite(tex):
    return Image.open(ASSET / f'{tex}.webp').convert('RGBA')


def render(cfg):
    """cfg：zoom、hires、sat、bright、outline、shadow、grass_cue、bubble、hero、cat"""
    Z = cfg['zoom']
    hires = cfg['hires']
    # 先在「畫布像素」上畫：目前版畫布 = 1385×640（再被瀏覽器放大到 2532×1170）；hires 直接畫在 2532×1170
    k = (S if hires else 1.0) * Z            # 每個世界單位幾個畫布像素
    cw, ch = (DEV_W, DEV_H) if hires else (UNIT_W, 640)
    view_w, view_h = cw / k, ch / k            # 看得到幾個世界單位
    hx, hy = cfg['hero'][0] * T + T / 2, cfg['hero'][1] * T + T - 4
    mw, mh = MAP_IMG.width, MAP_IMG.height
    if view_w >= mw:
        left = (mw - view_w) / 2 if Z == 1 else (mw - view_w) / 2
    else:
        left = min(max(hx - view_w / 2, 0), mw - view_w)
    if view_h >= mh:
        top = (mh - view_h) / 2
    else:
        top = min(max(hy - 30 - view_h / 2, 0), mh - view_h)
    if Z == 1 and not hires:
        left = -CAM_X
    # 地圖（含左右鏡像）
    bg = MAP_IMG
    keep = grass_mask_world() if cfg.get('grass_cue') else None
    if cfg.get('sat', 1) != 1 or cfg.get('bright', 1) != 1:
        bg = process_bg(bg, cfg.get('sat', 1), cfg.get('bright', 1), keep)
    big = Image.new('RGB', (mw * 3, mh * 3))
    big.paste(bg, (mw, mh))
    big.paste(bg.transpose(Image.FLIP_LEFT_RIGHT), (0, mh))
    big.paste(bg.transpose(Image.FLIP_LEFT_RIGHT), (2 * mw, mh))
    big.paste(bg.transpose(Image.FLIP_TOP_BOTTOM), (mw, 0))
    big.paste(bg.transpose(Image.FLIP_TOP_BOTTOM), (mw, 2 * mh))
    crop = big.transform((cw, ch), Image.AFFINE, (1 / k, 0, left + mw, 0, 1 / k, top + mh), resample=Image.BILINEAR)
    canvas = crop.convert('RGBA')

    def to_canvas(wx, wy):
        return (wx - left) * k, (wy - top) * k

    people = []
    # 村民
    for npc in MAP['npcs']:
        people.append((npc['y'], npc['sprite'], npc['x'], npc['y'], npc['id']))
    people.append((cfg['cat'][1], 'cat_back' if cfg['cat'][1] > cfg['hero'][1] else 'cat_front', cfg['cat'][0], cfg['cat'][1], 'cat'))
    people.append((cfg['hero'][1] + 0.01, 'hero_front', cfg['hero'][0], cfg['hero'][1], 'hero'))
    people.sort()
    masks = {}
    grass_world = grass_mask_world()
    for _, tex, tx, ty, pid in people:
        im = sprite(tex)
        sc = 0.5 * k
        w, h = max(1, round(im.width * sc)), max(1, round(im.height * sc))
        im = im.resize((w, h), Image.LANCZOS if hires else Image.BOX)
        fx, fy = to_canvas(tx * T + T / 2, ty * T + T - 4)
        x0, y0 = round(fx - w / 2), round(fy - h)
        # 影子（站在高草叢裡就不畫，腳已經被草蓋住）
        in_grass = cfg.get('grass_cue') and grass_world[int(ty * T + T / 2), int(tx * T + T / 2)] > 0
        sw, sh, sa = cfg['shadow']
        if in_grass:
            sa = 0
        sh_img = Image.new('RGBA', canvas.size, (0, 0, 0, 0))
        d = ImageDraw.Draw(sh_img)
        ew, eh = sw * k / 2, sh * k / 2
        d.ellipse((fx - ew, fy - 2 * k - eh, fx + ew, fy - 2 * k + eh), fill=(30, 20, 10, int(255 * sa)))
        if cfg.get('shadow_blur'):
            sh_img = sh_img.filter(ImageFilter.GaussianBlur(cfg['shadow_blur'] * k))
        canvas = Image.alpha_composite(canvas, sh_img)
        layer = Image.new('RGBA', canvas.size, (0, 0, 0, 0))
        spr = im
        a = np.asarray(spr)[..., 3].astype(np.float32) / 255
        # 走進高草叢：腳（下面 24 單位）半透明，像被草蓋住
        if in_grass:
            cut = round(24 * k)
            a[-cut:] *= 0.35
            arr = np.asarray(spr).copy()
            arr[..., 3] = (a * 255).astype(np.uint8)
            spr = Image.fromarray(arr)
        if cfg.get('outline'):
            r = max(1, round(cfg['outline'] * k))
            r2 = round(cfg.get('halo', 0) * k)
            R = r + r2
            base = np.asarray(im)[..., 3] > 100
            if in_grass:
                base[-round(24 * k):] = False
            pb = np.pad(base, R)
            dil = ndi.binary_dilation(pb, iterations=r)
            ol = np.zeros(dil.shape + (4,), np.uint8)
            if r2:
                # 外圈再一層淺色（深色描邊在深色草叢、樹蔭裡會不見）
                halo = ndi.binary_dilation(pb, iterations=R) & ~dil
                ol[halo] = (255, 246, 224, int(255 * cfg.get('halo_alpha', 0.6)))
            ol[dil] = cfg.get('outline_rgba', (43, 29, 18, int(255 * 0.9)))
            layer.paste(Image.fromarray(ol), (x0 - R, y0 - R), Image.fromarray(ol))
        layer.paste(spr, (x0, y0), spr)
        canvas = Image.alpha_composite(canvas, layer)
        m = np.zeros((ch, cw), np.float32)
        aa = (np.asarray(spr)[..., 3] > 128).astype(np.float32)
        ys, xs = slice(max(y0, 0), min(y0 + h, ch)), slice(max(x0, 0), min(x0 + w, cw))
        m[ys, xs] = aa[ys.start - y0:ys.start - y0 + (ys.stop - ys.start), xs.start - x0:xs.start - x0 + (xs.stop - xs.start)]
        masks[pid] = m
        # 可以對話的人：頭上一個「…」泡泡
        if cfg.get('bubble') and pid in ('uncle', 'grandma'):
            bw, bh = 34 * k, 22 * k
            bx, by = fx + 8 * k, y0 - bh - 4 * k
            d = ImageDraw.Draw(canvas)
            d.rounded_rectangle((bx, by, bx + bw, by + bh), radius=8 * k, fill=(255, 250, 240, 245), outline=(59, 42, 28, 255), width=max(2, round(2 * k)))
            d.polygon([(bx + 6 * k, by + bh), (bx + 14 * k, by + bh), (bx + 4 * k, by + bh + 7 * k)], fill=(255, 250, 240, 245), outline=(59, 42, 28, 255))
            for i in range(3):
                cx = bx + bw * (0.28 + 0.22 * i)
                d.ellipse((cx - 2.6 * k, by + bh / 2 - 2.6 * k, cx + 2.6 * k, by + bh / 2 + 2.6 * k), fill=(59, 42, 28, 255))
    out = canvas.convert('RGB')
    if not hires:
        out = out.resize((DEV_W, DEV_H), Image.BILINEAR)
        masks = {k2: np.asarray(Image.fromarray((v * 255).astype(np.uint8)).resize((DEV_W, DEV_H), Image.BILINEAR)) > 127 for k2, v in masks.items()}
    else:
        masks = {k2: v > 0.5 for k2, v in masks.items()}
    out = draw_controls(out)
    return out, masks, (left, top, k)


def draw_controls(img):
    """觸控鍵：照 style.css 的大小畫個近似（方向鍵 140 px、A/B 66 px，半透明）"""
    im = img.convert('RGBA')
    ov = Image.new('RGBA', im.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)
    u = 3  # CSS px → 裝置像素
    dp, edge_l, edge_b = 140 * u, 18 * u, 14 * u
    x0, y1 = edge_l, DEV_H - edge_b
    y0 = y1 - dp
    t = dp / 3
    for (a, b, c, e) in [(x0 + t, y0, x0 + 2 * t, y1), (x0, y0 + t, x0 + dp, y0 + 2 * t)]:
        d.rounded_rectangle((a, b, c, e), radius=14, fill=(16, 22, 19, 82), outline=(255, 255, 255, 140), width=5)
    btn = 66 * u
    rx = DEV_W - 18 * u
    for cx, cy, col in [(rx - btn / 2, DEV_H - edge_b - 1.6 * btn + btn / 2, (242, 193, 78, 217)), (rx - 2.15 * btn + btn / 2, DEV_H - edge_b - btn / 2, (255, 255, 255, 140))]:
        d.ellipse((cx - btn / 2, cy - btn / 2, cx + btn / 2, cy + btn / 2), fill=(16, 22, 19, 82), outline=col, width=6)
    return Image.alpha_composite(im, ov).convert('RGB')


VARIANTS = {
    '1_目前': {'title': '目前（v0.1）', 'zoom': 1.0, 'hires': False, 'shadow': (34, 10, 0.18)},
    '2_鏡頭拉近': {'title': '鏡頭拉近：解析度對齊手機＋放大 1.35 倍', 'zoom': 1.35, 'hires': True, 'shadow': (34, 10, 0.18)},
    '3_拉近描邊背景淡': {'title': '拉近＋人物描邊＋影子加深＋背景飽和度 −25%、亮度 −8%', 'zoom': 1.35, 'hires': True,
                   'shadow': (42, 14, 0.38), 'shadow_blur': 1.5, 'outline': 2.0, 'sat': 0.75, 'bright': 0.92},
    # 「…」泡泡（bubble: True）規則是主角 2 格內才出現；這個畫面阿伯在 4 格外、頭在畫面外，所以不畫
    '4_加提示': {'title': '再加提示：高草叢保留原色、走進去腳被草蓋住', 'zoom': 1.35, 'hires': True,
              'shadow': (42, 14, 0.38), 'shadow_blur': 1.5, 'outline': 2.0, 'sat': 0.75, 'bright': 0.92, 'grass_cue': True},
}

NAMES = {'hero': '主角', 'cat': '阿橘', 'grandma': '阿嬤', 'uncle': '阿伯'}


def main():
    # 先確認模擬器畫「目前版」跟真的截圖一樣（主角在 12,8、貓在主角後面）
    sim, _, _ = render({**VARIANTS['1_目前'], 'hero': (12, 8), 'cat': (12, 7)})
    real = load_shot('04_village_grass')
    diff = np.abs(np.asarray(sim).astype(np.float32) - real).mean(axis=2)
    ok = np.ones_like(diff, bool)
    ok[700:, :600] = False
    ok[700:, -600:] = False
    ok[:220, -360:] = False
    fidelity = float(np.median(diff[ok]))

    results = {'fidelity_median_abs_diff_vs_real_screenshot': round(fidelity, 2), 'variants': {}}
    font = ImageFont.truetype(FONT, 44)
    tiles = []
    def measure(cfg):
        img, masks, _ = render(cfg)
        arr = np.asarray(img).astype(np.float32)
        lab, Y = to_lab(arr), rel_lum(arr)
        allm = np.zeros((DEV_H, DEV_W), bool)
        for m in masks.values():
            allm |= m
        res = {}
        for pid, m in masks.items():
            if m.sum() < 300:
                continue
            others = allm & ~m
            # 描邊算進角色：量「角色＋描邊」跟背景的邊緣
            mm = ndi.binary_dilation(m, iterations=round(cfg.get('outline', 0) * S * cfg['zoom'])) if cfg.get('outline') else m
            r = sprite_metrics(arr, lab, Y, mm, others & ~mm)
            res[NAMES[pid]] = {kk: round(v, 2) if isinstance(v, float) else v for kk, v in r.items()}
        return img, lab, res

    for key, cfg in VARIANTS.items():
        # 畫面：主角站在高草叢最上排（下半身在草裡），阿橘在左邊一格
        cfg = {**cfg, 'hero': (13, 9), 'cat': (12, 9)}
        img, lab, res = measure(cfg)
        # 另外量主角站在亮的土路上、整個站在暗的高草叢裡
        _, _, on_road = measure({**cfg, 'hero': (12, 7), 'cat': (11, 7)})
        _, _, in_grass = measure({**cfg, 'hero': (14, 10), 'cat': (13, 10)})
        pick = lambda r: {k2: r['主角'][k2] for k2 in ('L', 'L_ring', 'contrast', 'edge_dL_median', 'edge_lost_pct')}
        results['variants'][key] = {'title': cfg['title'], 'metrics': res,
                                    'hero_on_road': pick(on_road), 'hero_in_tall_grass': pick(in_grass),
                                    'tiles_visible': [round(DEV_W / (S * cfg['zoom']) / T, 1), round(DEV_H / (S * cfg['zoom']) / T, 1)],
                                    'tile_pt': round(T * 390 / 640 * cfg['zoom'], 1), 'hero_pt': round(96 * 390 / 640 * cfg['zoom'], 1)}
        lab_img = img.copy()
        d = ImageDraw.Draw(lab_img, 'RGBA')
        label_box(d, (30, 24), cfg['title'], font)
        lab_img.save(OUT / f'村子模擬_{key}.webp', quality=90)
        tiles.append(lab_img)
        g = Image.fromarray(np.clip(lab[..., 0] / 100 * 255, 0, 255).astype(np.uint8)).convert('RGB')
        dg = ImageDraw.Draw(g, 'RGBA')
        label_box(dg, (30, 24), cfg['title'] + '（明度灰階）', font)
        rr, gg = results['variants'][key]['hero_on_road'], results['variants'][key]['hero_in_tall_grass']
        label_box(dg, (30, 96), f"主角邊緣明度差：站在土路 {rr['edge_dL_median']:.0f}、站在高草叢 {gg['edge_dL_median']:.0f}", font)
        tiles.append(g)
    # 2 欄：左彩色、右灰階；四列
    tw, th = DEV_W // 2, DEV_H // 2
    grid = Image.new('RGB', (tw * 2 + 16, (th + 16) * 4), (30, 30, 30))
    for i, t in enumerate(tiles):
        r, c = divmod(i, 2)
        grid.paste(t.resize((tw, th), Image.LANCZOS), (c * (tw + 16), r * (th + 16)))
    grid.save(OUT / '村子模擬_比較.webp', quality=90, method=6)
    (OUT / '村子模擬_量測.json').write_text(json.dumps(results, ensure_ascii=False, indent=1))
    print(json.dumps(results, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()
