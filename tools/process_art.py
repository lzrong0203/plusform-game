"""把挑好的候選圖處理成遊戲用的素材（2026-12-04 畫風實測）。
- 角色／怪獸：去背（從四邊 flood fill）、三視圖切成三張（找直向的空白縫）、裁到貼邊。
- 像素風：一律重新對齊成真的像素格（每格取出現最多的顏色、限制調色盤），再整數倍放大。生成模型畫的「像素圖」格子大小不一，不處理會糊。
- 繪本風：縮到遊戲要的大小（存 2 倍，畫面縮一半顯示，Retina 螢幕才清楚）。
用法：.venv/bin/python tools/process_art.py styletest
輸出：public/assets/<round>/<set>/*.png 與 public/assets/<round>/manifest.json；處理記錄寫進 art/picks/<round>.json。
"""
import json, sys
from collections import Counter
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
MEDIA = Path.home() / 'Projects/plusform-game-media/art'
sys.path.insert(0, str(ROOT / 'tools'))
from art_check import bg_mask  # noqa: E402

PX = 3  # 像素風放大倍率：一個像素 = 畫面 3 px
# 各素材在畫面上的大小（邏輯像素，遊戲畫面 960×640、一格 48）
SIZE = {
    'map': (1296, 864),
    'battlebg': (960, 640),
    'hero_h': 96,          # 主角正面高度（2 格）
    'cat_h': 50,           # 橘貓（坐姿正面）高度
    'monster_h': 200,      # 戰鬥中敵方島獸高度
    'cat_back_h': 210,     # 戰鬥中我方橘貓背面高度
}


def remove_bg(im: Image.Image, soft=True) -> Image.Image:
    """回傳 RGBA。邊緣羽化 1px（繪本風），像素風不羽化。"""
    a = np.asarray(im.convert('RGB'))
    bg, _, _ = bg_mask(a, tol=24)
    alpha = np.where(bg, 0, 255).astype(np.uint8)
    am = Image.fromarray(alpha)
    if soft:
        am = am.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
    out = im.convert('RGBA'); out.putalpha(am)
    return out


def trim(im: Image.Image, pad=2) -> Image.Image:
    bb = im.getchannel('A').point(lambda v: 255 if v > 16 else 0).getbbox()
    if not bb: return im
    x0, y0, x1, y1 = bb
    return im.crop((max(0, x0 - pad), max(0, y0 - pad), min(im.width, x1 + pad), min(im.height, y1 + pad)))


def split_views(im: Image.Image, n=3) -> list:
    """三視圖：先找前景欄位之間的空白縫；視角之間黏在一起（尾巴、傘尖碰到隔壁）時，
    在最寬那一段的中間 60% 找前景最少的那一欄切開，直到切成 n 段。"""
    a = np.asarray(im.getchannel('A')) > 40
    cnt = a.sum(axis=0)
    W = len(cnt)
    segs, x = [], 0
    while x < W:
        if cnt[x] > 0:
            s0 = x
            while x < W and cnt[x] > 0: x += 1
            if x - s0 > W * 0.03: segs.append([s0, x])
        else:
            x += 1
    while len(segs) < n:
        i = max(range(len(segs)), key=lambda k: segs[k][1] - segs[k][0])
        s0, s1 = segs[i]; w = s1 - s0
        lo, hi = s0 + int(w * 0.2), s0 + int(w * 0.8)
        cut = lo + int(np.argmin(cnt[lo:hi]))
        segs[i:i + 1] = [[s0, cut], [cut, s1]]
    if len(segs) > n:
        raise SystemExit(f'三視圖切出 {len(segs)} 段，預期 {n}')
    return [trim(im.crop((s0, 0, s1, im.height))) for s0, s1 in segs]


def pixelize(im: Image.Image, w: int, h: int, colors=32, alpha=True) -> Image.Image:
    """縮到 w×h 的真像素格：每格取出現最多的顏色（保住描邊），再限制調色盤，最後放大 PX 倍。"""
    k = 4
    big = im.convert('RGBA').resize((w * k, h * k), Image.NEAREST)
    a = np.asarray(big).reshape(h, k, w, k, 4).transpose(0, 2, 1, 3, 4).reshape(h, w, k * k, 4)
    q = (a[..., :3] >> 3).astype(np.int32)
    code = (q[..., 0] << 10) | (q[..., 1] << 5) | q[..., 2]
    out = np.zeros((h, w, 4), np.uint8)
    for y in range(h):
        for x in range(w):
            al = a[y, x, :, 3]
            opaque = al > 127
            if alpha and opaque.sum() < (k * k) / 2:
                continue
            cs = code[y, x][opaque] if opaque.any() else code[y, x]
            c = Counter(cs.tolist()).most_common(1)[0][0]
            idx = np.nonzero(code[y, x] == c)[0][0]
            out[y, x, :3] = a[y, x, idx, :3]; out[y, x, 3] = 255
    img = Image.fromarray(out, 'RGBA')
    rgb = img.convert('RGB').quantize(colors=colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert('RGB')
    res = rgb.convert('RGBA'); res.putalpha(img.getchannel('A') if alpha else Image.new('L', img.size, 255))
    return res.resize((w * PX, h * PX), Image.NEAREST)


def cover(im: Image.Image, w: int, h: int) -> Image.Image:
    """裁成 w:h（保留中間偏下，戰鬥背景的地面在下面）"""
    r = w / h
    if im.width / im.height > r:
        nw = round(im.height * r); x0 = (im.width - nw) // 2
        return im.crop((x0, 0, x0 + nw, im.height))
    nh = round(im.width / r); y0 = im.height - nh
    return im.crop((0, y0, im.width, y0 + nh))


def scale_h(im: Image.Image, h: int) -> Image.Image:
    return im.resize((max(1, round(im.width * h / im.height)), h), Image.LANCZOS)


def process_set(rnd, key, style, src, picks, outdir):
    outdir.mkdir(parents=True, exist_ok=True)
    files = {}
    P = lambda name: MEDIA / rnd / src / picks[name]
    pix = style == 'pixel'
    # 地圖
    mw, mh = SIZE['map']
    m = Image.open(P('map')).convert('RGB')
    if pix:
        out = pixelize(m.convert('RGBA'), mw // PX, mh // PX, colors=48, alpha=False)
    else:
        out = m.resize((mw, mh), Image.LANCZOS)
    out.convert('RGB').save(outdir / 'map.png', optimize=True); files['map'] = 'map.png'
    # 戰鬥背景
    bw, bh = SIZE['battlebg']
    b = cover(Image.open(P('battlebg')).convert('RGB'), bw, bh)
    out = pixelize(b.convert('RGBA'), bw // PX, bh // PX + 1, colors=48, alpha=False).crop((0, 0, bw, bh)) if pix else b.resize((bw, bh), Image.LANCZOS)
    out.convert('RGB').save(outdir / 'battlebg.png', optimize=True); files['battlebg'] = 'battlebg.png'
    # 角色三視圖：同一張圖的三個視角用同一個縮放倍率
    for who, hk in (('hero', 'hero_h'), ('cat', 'cat_h')):
        views = split_views(remove_bg(Image.open(P(who)).convert('RGB'), soft=not pix))
        f = SIZE[hk] / views[0].height
        for name, v in zip(('front', 'side', 'back'), views):
            tw, th = max(1, round(v.width * f)), max(1, round(v.height * f))
            if pix:
                o = trim(pixelize(v, max(1, round(tw / PX)), max(1, round(th / PX)), colors=24), pad=0)
            else:
                o = v.resize((tw * 2, th * 2), Image.LANCZOS)
            o.save(outdir / f'{who}_{name}.png', optimize=True); files[f'{who}_{name}'] = f'{who}_{name}.png'
        # 戰鬥用的大張背面（我方）
        if who == 'cat':
            v = views[2]; th = SIZE['cat_back_h']; tw = round(v.width * th / v.height)
            o = trim(pixelize(v, round(tw / PX), round(th / PX), colors=24), pad=0) if pix else v.resize((tw * 2, th * 2), Image.LANCZOS)
            o.save(outdir / 'cat_battle_back.png', optimize=True); files['cat_battle_back'] = 'cat_battle_back.png'
            v = views[0]; tw = round(v.width * th / v.height)
            o = trim(pixelize(v, round(tw / PX), round(th / PX), colors=24), pad=0) if pix else v.resize((tw * 2, th * 2), Image.LANCZOS)
            o.save(outdir / 'cat_battle_front.png', optimize=True); files['cat_battle_front'] = 'cat_battle_front.png'
    # 島獸
    mon = trim(remove_bg(Image.open(P('monster')).convert('RGB'), soft=not pix))
    th = SIZE['monster_h']; tw = round(mon.width * th / mon.height)
    o = trim(pixelize(mon, round(tw / PX), round(th / PX), colors=24), pad=0) if pix else mon.resize((tw * 2, th * 2), Image.LANCZOS)
    o.save(outdir / 'wanglai_front.png', optimize=True); files['wanglai_front'] = 'wanglai_front.png'
    # 地圖上的小隻（遇敵前在草叢晃的樣子先不做）
    return files


def main(rnd):
    cfg = json.loads((ROOT / 'art/picks' / f'{rnd}.json').read_text())
    manifest = {'round': rnd, 'sets': []}
    for s in cfg['sets']:
        outdir = ROOT / 'public/assets' / rnd / s['key']
        files = process_set(rnd, s['key'], s['style'], s['source'], s['picks'], outdir)
        manifest['sets'].append({'key': s['key'], 'label': s['label'], 'style': s['style'], 'source': s['source'],
                                 'pixelArt': s['style'] == 'pixel', 'hiDpi': s['style'] != 'pixel',
                                 'files': {k: f'assets/{rnd}/{s["key"]}/{v}' for k, v in files.items()}})
        print('SET_OK', s['key'], len(files), 'files')
    (ROOT / 'public/assets' / rnd / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'styletest')
