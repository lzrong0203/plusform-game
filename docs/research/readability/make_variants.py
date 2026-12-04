# 給觀眾投票用的手機畫面改版（模擬圖，不是遊戲實機）：
# 三個看不清楚的位置（廟埕上的黃雨衣、小石獅跟地磚、竹林小路），每個位置畫 A／B／C／D 四版，
# 鏡頭和角色位置完全一樣，只有改的地方不同。844×390、3 倍像素（2532×1170）。
# 角色位置、鏡頭位置是從 ~/Projects/plusform-game-media/for_video/ep1/05_看不清楚的特寫/ 的原圖比對出來的。
# 用法：.venv/bin/python docs/research/readability/make_variants.py [--png 另存PNG的資料夾]
import argparse
import functools
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from scipy import ndimage as ndi

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.dont_write_bytecode = True
from measure_readability import (ASSET, CAM_X, DEV_H, DEV_W, FONT, OUT, ROOT, S, UNIT_W, find_scroll_y,  # noqa: E402
                                 label_box, rel_lum, sprite_metrics, to_lab)

REF_DIR = Path.home() / 'Projects/plusform-game-media/for_video/ep1/05_看不清楚的特寫'
VAR_DIR = OUT / 'variants'
T = 48
ZOOM = 1.35

SPOTS = {
    '1_黃雨衣在廟埕石板上': 'temple_square',
    '2_小石獅跟地磚': 'temple_square',
    '3_竹林小路': 'bamboo_path',
}

# 觀眾看的名字與一句話說明
VERSIONS = {
    'A': {'name': '現在', 'say': '現在的樣子。',
          'zoom': 1.0, 'hires': False, 'shadow': (34, 10, 0.18)},
    'B': {'name': '鏡頭拉近', 'say': '鏡頭拉近、畫面畫得更細：人物變大，但一次看到的範圍變小。',
          'zoom': ZOOM, 'hires': True, 'shadow': (34, 10, 0.18)},
    'C': {'name': '拉近＋人物描邊', 'say': '再幫人物和島獸描一圈深色邊，腳下的影子加深。',
          'zoom': ZOOM, 'hires': True, 'shadow': (42, 14, 0.38), 'shadow_blur': 1.5, 'outline': 2.0},
    'D': {'name': '拉近＋描邊＋背景淡一點', 'say': '再把背景的顏色調淡、調暗一點，讓人物更跳出來。',
          'zoom': ZOOM, 'hires': True, 'shadow': (42, 14, 0.38), 'shadow_blur': 1.5, 'outline': 2.0, 'sat': 0.75, 'bright': 0.92},
}


def load_map(mid):
    m = json.loads((ROOT / f'src/data/maps/{mid}.json').read_text())
    img = Image.open(ASSET / f"{m['art']['map']}.webp").convert('RGB')
    return m, img


def walkable(m, x, y):
    if not (0 <= y < len(m['rows']) and 0 <= x < len(m['rows'][0])):
        return False
    return bool(m['legend'].get(m['rows'][y][x], {}).get('walk'))


@functools.lru_cache(maxsize=None)
def tex_img(tex):
    return Image.open(ASSET / f'{tex}.webp').convert('RGBA')


def actor_scale(a):
    im = tex_img(a['tex'])
    return a['height'] / im.height if a.get('height') else 0.5


# ---------- 比對：從原圖找出鏡頭、主角、貓、村民的位置 ----------
def composite_units(bg, actors, scroll):
    """在遊戲單位畫布上照深度畫角色（不含影子），回傳畫面與每個角色的 alpha"""
    c = bg.copy()
    alphas = {}
    for a in sorted(actors, key=lambda a: (a['ty'], a['order'])):
        im = tex_img(a['tex'])
        sc = actor_scale(a)
        im = im.resize((max(1, round(im.width * sc)), max(1, round(im.height * sc))), Image.BOX)
        if a.get('flip'):
            im = im.transpose(Image.FLIP_LEFT_RIGHT)
        arr = np.asarray(im).astype(np.float32)
        h, w = arr.shape[:2]
        x = a['tx'] * T + T / 2 - scroll[0]
        y = a['ty'] * T + T - 4 - scroll[1]
        left, top = int(round(x - w / 2)), int(round(y - h))
        al = np.zeros(c.shape[:2], np.float32)
        ys, xs = slice(max(top, 0), min(top + h, c.shape[0])), slice(max(left, 0), min(left + w, c.shape[1]))
        if ys.stop <= ys.start or xs.stop <= xs.start:
            alphas[a['id']] = al
            continue
        sub = arr[ys.start - top:ys.stop - top, xs.start - left:xs.stop - left]
        k = sub[..., 3:4] / 255
        c[ys, xs] = c[ys, xs] * (1 - k) + sub[..., :3] * k
        al[ys, xs] = k[..., 0]
        alphas[a['id']] = al
    return c, alphas


def fit_spot(ref, m, mimg):
    small = np.asarray(Image.fromarray(ref.astype(np.uint8)).resize((UNIT_W, 640), Image.BILINEAR)).astype(np.float32)
    W, H = mimg.size
    big = np.zeros((3 * H, 3 * W, 3), np.float32)
    a = np.asarray(mimg).astype(np.float32)
    big[H:2 * H, W:2 * W] = a
    big[H:2 * H, :W] = a[:, ::-1]
    big[H:2 * H, 2 * W:] = a[:, ::-1]
    big[:H, W:2 * W] = a[::-1]
    big[2 * H:, W:2 * W] = a[::-1]
    sy = find_scroll_y(small, big, W, H)
    bg = big[H + sy:H + sy + 640, W - CAM_X:W - CAM_X + UNIT_W]
    scroll = (-CAM_X, sy)

    def err(actors, target):
        c, al = composite_units(bg, actors, scroll)
        msk = al[target] > 0.5
        if msk.sum() < 40:
            return 1e9
        return float(np.abs(c[msk] - small[msk]).mean())

    # 村民：照地圖 JSON（可能在原位或換過位置）
    npcs = []
    for i, n in enumerate(m.get('npcs', [])):
        best = None
        spots = [(n['x'], n['y'])] + ([(n['moved']['x'], n['moved']['y'])] if n.get('moved') else [])
        for (x, y) in spots:
            act = {'id': n['id'], 'tex': n['sprite'], 'tx': x, 'ty': y, 'order': i, 'height': n.get('height'), 'talk': bool(n.get('script') or n.get('trainer'))}
            e = err([act], n['id'])
            if best is None or e < best[0]:
                best = (e, act)
        npcs.append(best[1])
    # 主角：畫面上所有能走的格子 × 四種朝向
    best = None
    x0, x1 = 0, len(m['rows'][0])
    y0, y1 = max(0, sy // T), min(len(m['rows']), (sy + 640) // T + 2)
    for ty in range(y0, y1):
        for tx in range(x0, x1):
            if not walkable(m, tx, ty):
                continue
            for tex, flip in [('hero_front', False), ('hero_back', False), ('hero_side', False), ('hero_side', True)]:
                act = {'id': 'hero', 'tex': tex, 'flip': flip, 'tx': tx, 'ty': ty, 'order': 50}
                e = err(npcs + [act], 'hero')
                if best is None or e < best[0]:
                    best = (e, act)
    hero = best[1]
    hero_err = best[0]
    # 貓：主角旁邊四格或同一格；跟主角一起畫（主角可能擋住牠）
    best = None
    for dx, dy in [(0, 0), (0, -1), (0, 1), (-1, 0), (1, 0)]:
        tx, ty = hero['tx'] + dx, hero['ty'] + dy
        if not walkable(m, tx, ty):
            continue
        for tex, flip in [('cat_front', False), ('cat_back', False), ('cat_side', False), ('cat_side', True)]:
            act = {'id': 'cat', 'tex': tex, 'flip': flip, 'tx': tx, 'ty': ty, 'order': 60}
            c, al = composite_units(bg, npcs + [hero, act], scroll)
            vis = al['cat'] > 0.5
            # 只算看得到的部分（被主角擋住的不算），再加上整個角色範圍一起比
            region = vis | (al['hero'] > 0.5)
            e = float(np.abs(c[region] - small[region]).mean())
            if best is None or e < best[0]:
                best = (e, act)
    cat = best[1]
    return {'scrollY': sy, 'actors': npcs + [hero, cat], 'hero_fit_err': round(hero_err, 1)}


# ---------- 重畫 ----------
def process_bg(img, sat=1.0, bright=1.0):
    a = np.asarray(img).astype(np.float32)
    gray = a.mean(axis=2, keepdims=True)
    out = (gray + (a - gray) * sat) * bright
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))


def render(m, mimg, actors, scrollY, cfg):
    Z, hires = cfg['zoom'], cfg['hires']
    k = (S if hires else 1.0) * Z
    cw, ch = (DEV_W, DEV_H) if hires else (UNIT_W, 640)
    vw, vh = cw / k, ch / k
    mw, mh = mimg.size
    hero = next(a for a in actors if a['id'] == 'hero')
    hx, hy = hero['tx'] * T + T / 2, hero['ty'] * T + T - 4
    if Z == 1 and not hires:
        left, top = -CAM_X, scrollY
    else:
        left = (mw - vw) / 2 if vw >= mw else min(max(hx - vw / 2, 0), mw - vw)
        top = (mh - vh) / 2 if vh >= mh else min(max(hy - 30 - vh / 2, 0), mh - vh)
    bg = mimg
    if cfg.get('sat', 1) != 1 or cfg.get('bright', 1) != 1:
        bg = process_bg(bg, cfg.get('sat', 1), cfg.get('bright', 1))
    big = Image.new('RGB', (mw * 3, mh * 3))
    big.paste(bg, (mw, mh))
    big.paste(bg.transpose(Image.FLIP_LEFT_RIGHT), (0, mh))
    big.paste(bg.transpose(Image.FLIP_LEFT_RIGHT), (2 * mw, mh))
    big.paste(bg.transpose(Image.FLIP_TOP_BOTTOM), (mw, 0))
    big.paste(bg.transpose(Image.FLIP_TOP_BOTTOM), (mw, 2 * mh))
    canvas = big.transform((cw, ch), Image.AFFINE, (1 / k, 0, left + mw, 0, 1 / k, top + mh), resample=Image.BILINEAR).convert('RGBA')
    masks = {}
    # 影子先畫（深度 y-1，比所有角色都低）
    sw, sh, sa = cfg['shadow']
    sh_img = Image.new('RGBA', canvas.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(sh_img)
    for a in actors:
        fx, fy = (a['tx'] * T + T / 2 - left) * k, (a['ty'] * T + T - 4 - top) * k
        w = (sw if a['id'] != 'cat' else sw - 4) * k / 2
        d.ellipse((fx - w, fy - 2 * k - sh * k / 2, fx + w, fy - 2 * k + sh * k / 2), fill=(30, 20, 10, int(255 * sa)) if cfg.get('outline') else (0, 0, 0, int(255 * sa)))
    if cfg.get('shadow_blur'):
        sh_img = sh_img.filter(ImageFilter.GaussianBlur(cfg['shadow_blur'] * k))
    canvas = Image.alpha_composite(canvas, sh_img)
    for a in sorted(actors, key=lambda a: (a['ty'], a['order'])):
        im = tex_img(a['tex'])
        sc = actor_scale(a) * k
        w, h = max(1, round(im.width * sc)), max(1, round(im.height * sc))
        im = im.resize((w, h), Image.LANCZOS if hires else Image.BOX)
        if a.get('flip'):
            im = im.transpose(Image.FLIP_LEFT_RIGHT)
        fx, fy = (a['tx'] * T + T / 2 - left) * k, (a['ty'] * T + T - 4 - top) * k
        x0, y0 = round(fx - w / 2), round(fy - h)
        layer = Image.new('RGBA', canvas.size, (0, 0, 0, 0))
        if cfg.get('outline'):
            r = max(1, round(cfg['outline'] * k))
            base = np.pad(np.asarray(im)[..., 3] > 100, r)
            dil = ndi.binary_dilation(base, iterations=r)
            ol = np.zeros(dil.shape + (4,), np.uint8)
            ol[dil] = (43, 29, 18, 230)
            oli = Image.fromarray(ol)
            layer.paste(oli, (x0 - r, y0 - r), oli)
        layer.paste(im, (x0, y0), im)
        canvas = Image.alpha_composite(canvas, layer)
        al = np.zeros((ch, cw), bool)
        aa = np.asarray(im)[..., 3] > 128
        ys, xs = slice(max(y0, 0), min(y0 + h, ch)), slice(max(x0, 0), min(x0 + w, cw))
        if ys.stop > ys.start and xs.stop > xs.start:
            al[ys, xs] = aa[ys.start - y0:ys.stop - y0, xs.start - x0:xs.stop - x0]
        # 後畫的角色會蓋住先畫的
        for kk in masks:
            masks[kk] &= ~al
        masks[a['id']] = al
    out = canvas.convert('RGB')
    if not hires:
        out = out.resize((DEV_W, DEV_H), Image.BILINEAR)
        masks = {kk: np.asarray(Image.fromarray(v.astype(np.uint8) * 255).resize((DEV_W, DEV_H), Image.BILINEAR)) > 127 for kk, v in masks.items()}
    return draw_controls(out), masks


def draw_controls(img):
    """觸控鍵與「選單」：照 style.css、index.html 的尺寸與透明度畫（手機橫放 390 高時方向鍵 140px、A/B 66px）"""
    SS = 3  # 超取樣，邊緣平滑
    u = 3 * SS
    ov = Image.new('RGBA', (DEV_W * SS, DEV_H * SS), (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)
    dp = 140.4 * u
    ox, oy = 18 * u, (390 - 14) * u - dp
    s = dp / 100

    def P(x, y):
        return (ox + x * s, oy + y * s)
    cross = [P(*p) for p in [(33, 2), (67, 2), (67, 33), (98, 33), (98, 67), (67, 67), (67, 98), (33, 98), (33, 67), (2, 67), (2, 33), (33, 33)]]
    d.polygon(cross, fill=(16, 22, 19, 82), outline=(255, 255, 255, 140), width=round(1.6 * s))
    for tri in [[(50, 9), (58, 21), (42, 21)], [(50, 91), (58, 79), (42, 79)], [(9, 50), (21, 42), (21, 58)], [(91, 50), (79, 42), (79, 58)]]:
        d.polygon([P(*p) for p in tri], fill=(255, 255, 255, 204))
    btn = 66.3 * u
    abw, abh = btn * 2.15, btn * 1.6
    ar, ab = (844 - 18) * u, (390 - 14) * u
    font = ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial Bold.ttf', round(btn * 0.36)) if Path('/System/Library/Fonts/Supplemental/Arial Bold.ttf').exists() else ImageFont.truetype(FONT, round(btn * 0.36))
    for lbl, cx, cy, col in [('A', ar - btn / 2, ab - abh + btn / 2, (242, 193, 78, 217)), ('B', ar - abw + btn / 2, ab - btn / 2, (255, 255, 255, 140))]:
        d.ellipse((cx - btn / 2, cy - btn / 2, cx + btn / 2, cy + btn / 2), fill=(16, 22, 19, 82), outline=col, width=2 * u)
        d.text((cx, cy), lbl, font=font, fill=(255, 255, 255, 230), anchor='mm')
    mf = ImageFont.truetype(FONT, 15 * u)
    tw = d.textlength('選單', font=mf)
    mw_, mh_ = tw + 28 * u + 4 * u, 36 * u
    mx1, my0 = (844 - 18) * u, 10 * u
    d.rounded_rectangle((mx1 - mw_, my0, mx1, my0 + mh_), radius=mh_ / 2, fill=(16, 22, 19, 97), outline=(255, 255, 255, 128), width=2 * u)
    d.text((mx1 - mw_ / 2, my0 + mh_ / 2), '選單', font=mf, fill=(255, 255, 255, 255), anchor='mm')
    ov = ov.resize((DEV_W, DEV_H), Image.LANCZOS)
    return Image.alpha_composite(img.convert('RGBA'), ov).convert('RGB')


NAMES = {'hero': '主角', 'cat': '阿橘', 'keeper': '廟公', 'lion': '石獅仔', 'ming': '阿明'}


def ui_exclude():
    m = np.zeros((DEV_H, DEV_W), bool)
    m[DEV_H - 480:, :520] = True
    m[DEV_H - 400:, DEV_W - 520:] = True
    m[:150, DEV_W - 330:] = True
    return m


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--png', help='另外存一份 PNG 到這個資料夾（剪影片用）')
    args = ap.parse_args()
    VAR_DIR.mkdir(parents=True, exist_ok=True)
    report = {'versions': {k: {'name': v['name'], 'say': v['say']} for k, v in VERSIONS.items()}, 'spots': {}}
    head_font = ImageFont.truetype(FONT, 40)
    for spot, mid in SPOTS.items():
        ref = np.asarray(Image.open(REF_DIR / f'{spot}.png').convert('RGB')).astype(np.float32)
        m, mimg = load_map(mid)
        fit = fit_spot(ref, m, mimg)
        actors = fit['actors']
        info = {'scrollY': fit['scrollY'], 'hero_fit_err': fit['hero_fit_err'],
                'actors': {a['id']: {'tex': a['tex'], 'tile': [a['tx'], a['ty']], 'flip': bool(a.get('flip'))} for a in actors}, 'versions': {}}
        tiles = []
        for key, cfg in VERSIONS.items():
            img, masks = render(m, mimg, actors, fit['scrollY'], cfg)
            if key == 'A':
                diff = np.abs(np.asarray(img).astype(np.float32) - ref).mean(axis=2)
                info['A_vs_reference_abs_diff'] = {'median': round(float(np.median(diff[~ui_exclude()])), 2), 'mean': round(float(diff[~ui_exclude()].mean()), 2), 'p90': round(float(np.percentile(diff[~ui_exclude()], 90)), 2)}
            fname = f"{key}_{cfg['name']}_{spot}"
            img.save(VAR_DIR / f'{fname}.webp', quality=95, method=6)
            if args.png:
                Path(args.png).mkdir(parents=True, exist_ok=True)
                img.save(Path(args.png) / f'{fname}.png')
            arr = np.asarray(img).astype(np.float32)
            lab, Y = to_lab(arr), rel_lum(arr)
            allm = np.zeros((DEV_H, DEV_W), bool)
            for v in masks.values():
                allm |= v
            mets = {}
            for aid, mk in masks.items():
                if mk.sum() < 300:
                    continue
                r = round(cfg.get('outline', 0) * S * cfg['zoom'])
                mm = ndi.binary_dilation(mk, iterations=r) if r else mk
                mm &= ~ui_exclude()
                if mm.sum() < 300:
                    continue
                res = sprite_metrics(arr, lab, Y, mm, (allm & ~mk & ~mm) | ui_exclude())
                mets[NAMES.get(aid, aid)] = {kk: round(res[kk], 2) for kk in ('L', 'L_ring', 'contrast', 'edge_dL_median', 'edge_lost_pct', 'chroma', 'chroma_ring', 'dE')} | {'height_pt': round(res['px_h'] / 3, 1)}
            info['versions'][key] = mets
            t = img.resize((DEV_W // 2, DEV_H // 2), Image.LANCZOS)
            strip = Image.new('RGB', (t.width, t.height + 64), (28, 28, 28))
            strip.paste(t, (0, 64))
            ImageDraw.Draw(strip).text((18, 10), f"{key}：{cfg['name']}", font=head_font, fill=(245, 240, 225))
            tiles.append(strip)
        tw, th = tiles[0].size
        grid = Image.new('RGB', (tw * 2 + 12, th * 2 + 12), (28, 28, 28))
        for i, t in enumerate(tiles):
            r, c = divmod(i, 2)
            grid.paste(t, (c * (tw + 12), r * (th + 12)))
        grid.save(VAR_DIR / f'比較_{spot}.webp', quality=90, method=6)
        report['spots'][spot] = info
    (VAR_DIR / 'variants.json').write_text(json.dumps(report, ensure_ascii=False, indent=1))
    print(json.dumps(report, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()
