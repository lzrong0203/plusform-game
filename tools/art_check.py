"""候選圖的自動檢查（2026-12-04，Steve：「圖好不好你要有檢核機制」）。
第一道關：量得出來的東西用程式量，不靠眼睛。第二道是另一家模型盲審（art_review.py），第三道是 Claude 自己看。

用法：
  .venv/bin/python tools/art_check.py sprite <圖.png> [--expect 3]        角色／怪獸：背景能不能乾淨去掉、主體幾塊、佔畫面多少
  .venv/bin/python tools/art_check.py pixel  <圖.png>                     像素圖：格子一不一致（重建誤差）、估計的像素大小
  .venv/bin/python tools/art_check.py map    <圖.png> <地圖.json> [--overlay out.png]
                                                                          地圖：畫出來的東西有沒有對上格子（可走／不可走放錯的格子數）
每種都印一行 ART_CHECK {...json...}，pass 為 false 時附 reasons。
"""
import json, sys
from collections import deque
import numpy as np
from PIL import Image, ImageDraw


def out(kind, path, ok, reasons, **m):
    print('ART_CHECK', json.dumps({'kind': kind, 'file': path, 'pass': ok, 'reasons': reasons, **m}, ensure_ascii=False))
    return ok


def bg_mask(a, tol=28):
    """從四邊往內 flood fill，跟邊緣主色差不多的連通區域當背景。回傳 (背景遮罩, 邊緣主色, 邊緣色差)。"""
    h, w, _ = a.shape
    edge = np.concatenate([a[0], a[-1], a[:, 0], a[:, -1]]).astype(int)
    ref = np.median(edge, axis=0)
    edge_dev = float(np.abs(edge - ref).sum(axis=1).mean())
    close = np.abs(a.astype(int) - ref).sum(axis=2) < tol * 3
    seen = np.zeros((h, w), bool)
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            if close[y, x] and not seen[y, x]: seen[y, x] = True; q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if close[y, x] and not seen[y, x]: seen[y, x] = True; q.append((y, x))
    while q:
        y, x = q.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and close[ny, nx] and not seen[ny, nx]:
                seen[ny, nx] = True; q.append((ny, nx))
    return seen, ref, edge_dev


def components(fg, min_frac=0.01):
    """前景連通塊（小於全部前景 1% 的不算，例如飄落的葉子）。"""
    h, w = fg.shape
    lab = np.zeros((h, w), int); n = 0; sizes = []
    for y0 in range(h):
        for x0 in range(w):
            if fg[y0, x0] and not lab[y0, x0]:
                n += 1; lab[y0, x0] = n; q = deque([(y0, x0)]); s = 0
                while q:
                    y, x = q.popleft(); s += 1
                    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        ny, nx = y + dy, x + dx
                        if 0 <= ny < h and 0 <= nx < w and fg[ny, nx] and not lab[ny, nx]:
                            lab[ny, nx] = n; q.append((ny, nx))
                sizes.append(s)
    tot = sum(sizes) or 1
    return [s for s in sizes if s / tot >= min_frac]


def check_sprite(path, expect=1):
    im = Image.open(path).convert('RGB')
    small = im.copy(); small.thumbnail((400, 400))
    a = np.asarray(small)
    bg, ref, edge_dev = bg_mask(a)
    fg = ~bg
    # 小洞補起來：被前景包住的背景色（眼白、白襯衫）不算背景
    frac = float(fg.mean())
    comps = components(fg)
    reasons = []
    bright = float(ref.mean())
    if edge_dev > 18: reasons.append(f'背景不是單色（邊緣色差 {edge_dev:.0f}），去背會髒')
    if bright < 200: reasons.append(f'背景不是淺色（亮度 {bright:.0f}）')
    if not 0.12 <= frac <= 0.75: reasons.append(f'主體佔畫面 {frac:.0%}，太小或太滿')
    if len(comps) != expect: reasons.append(f'主體有 {len(comps)} 塊，預期 {expect} 塊（多了可能是多畫了東西或字）')
    ys, xs = np.nonzero(fg)
    touch = bool(len(xs)) and (xs.min() <= 1 or ys.min() <= 1 or xs.max() >= a.shape[1] - 2 or ys.max() >= a.shape[0] - 2)
    if touch: reasons.append('主體碰到圖邊，可能被裁掉')
    return out('sprite', path, not reasons, reasons, size=im.size, bg_dev=round(edge_dev, 1), fg_frac=round(frac, 3), parts=len(comps))


def grid_fit(e, lo=6.0, hi=64.0):
    """一維邊緣能量 e：找格子大小與起點，讓能量最集中在格線上（扣掉隨機會落在線上的比例）。"""
    n = len(e); tot = e.sum() + 1e-9; best = (0.0, lo, 0.0, 0.0)
    xs = np.arange(n)
    for c in np.arange(lo, hi, 0.25):
        for ph in np.arange(0, c, 0.5):
            dist = np.abs(((xs - ph + c / 2) % c) - c / 2)
            frac = float(e[dist <= 1.0].sum() / tot)
            sc = frac - 3.0 / c
            if sc > best[0]: best = (sc, float(c), float(ph), frac)
    return best


def check_pixel(path):
    """生成的「像素圖」常常格子大小不一、邊緣有漸層，處理成真的像素格會糊或亂。
    量法：顏色變化（邊緣）應該都落在等距的格線上。找出最集中的格子大小，看有多少比例的邊緣落在格線上。"""
    im = Image.open(path).convert('RGB')
    a = np.asarray(im).astype(float)
    gx = np.abs(np.diff(a, axis=1)).sum(axis=2).sum(axis=0)   # 每一欄的左右色差
    gy = np.abs(np.diff(a, axis=0)).sum(axis=2).sum(axis=1)
    sx, cx, px, fx = grid_fit(gx); sy, cy, py, fy = grid_fit(gy)
    cell = (cx + cy) / 2
    on_grid = (fx + fy) / 2
    reasons = []
    if abs(cx - cy) > 0.75: reasons.append(f'橫向格子 {cx}px、直向 {cy}px 不一樣')
    if on_grid < 0.6: reasons.append(f'只有 {on_grid:.0%} 的邊緣落在格線上（<60%，不是真的像素格，處理後會亂）')
    return out('pixel', path, not reasons, reasons, cell=round(cell, 2), on_grid=round(on_grid, 3),
               grid=(round(im.width / cell), round(im.height / cell)))


GROUP = {'.': 'lawn', ',': 'tall', '=': 'dirt', '-': 'dirt', 'B': 'dirt', '~': 'water', 'p': 'paddy',
         'T': 'tree', 'H': 'house', 'D': 'house', 'S': None, 'b': None, 'o': None}


def tile_feats(a, T):
    h, w, _ = a.shape
    H, W = h // T, w // T
    m = T // 5
    f = np.zeros((H, W, 6))
    for y in range(H):
        for x in range(W):
            t = a[y * T + m:(y + 1) * T - m, x * T + m:(x + 1) * T - m].reshape(-1, 3)
            f[y, x, :3] = t.mean(0); f[y, x, 3:] = t.std(0)
    return f


def check_map(path, mjson, overlay=None):
    """畫好的地圖能不能當這張格子地圖的背景。
    每一格取顏色與紋理，跟其他格子比（留一法 k 近鄰，用格子 JSON 的標記當答案）：照配置畫的圖，每格都會最像同類的格子；
    水圳畫歪、房子畫大，那些格子就會像別類。只算「可走 / 不可走」被看反的格子（會走進牆裡、或看得到路卻走不過去）。
    緊鄰真正那一類的格子算「邊緣」（樹冠、屋簷本來就會蓋過一點），不在旁邊的才算「錯位」。"""
    m = json.load(open(mjson))
    T = 24
    im = Image.open(path).convert('RGB').resize((m['width'] * T, m['height'] * T), Image.LANCZOS)
    f = tile_feats(np.asarray(im).astype(float), T)
    rows = m['rows']; leg = m['legend']
    pts = [(x, y, c) for y, r in enumerate(rows) for x, c in enumerate(r) if c not in 'DSbo']
    F = np.array([f[y, x] for x, y, c in pts]); F = (F - F.mean(0)) / (F.std(0) + 1e-6)
    lab = [c for x, y, c in pts]
    cnt = {c: lab.count(c) for c in set(lab)}
    small = {c for c, n in cnt.items() if n < 4}   # 小橋這種只有兩三格的類別，樣本太少，不評也不當答案
    D = np.abs(F[:, None, :] - F[None, :, :]).sum(2); np.fill_diagonal(D, 1e9)
    nn = np.argsort(D, axis=1)[:, :5]
    def near(x, y, ch):
        return any(0 <= y + dy < len(rows) and 0 <= x + dx < len(rows[0]) and rows[y + dy][x + dx] == ch
                   for dy in (-1, 0, 1) for dx in (-1, 0, 1))
    edge, hard, wrong = [], [], 0
    for i, (x, y, c) in enumerate(pts):
        votes = {}
        if c in small: continue
        for j in nn[i]:
            if lab[j] not in small: votes[lab[j]] = votes.get(lab[j], 0) + 1
        if not votes: continue
        p = max(votes, key=votes.get)
        if p == c: continue
        wrong += 1
        if leg[c]['walk'] != leg[p]['walk'] and votes[p] >= 3:
            (edge if near(x, y, p) else hard).append((x, y, c, p))
    acc = 1 - wrong / len(pts)
    reasons = []
    if len(hard) > 10: reasons.append(f'{len(hard)} 格錯位（可走／不可走看反、旁邊也沒有那類東西）：' + '、'.join(f'({x},{y}) 該是{leg[c]["name"]}卻像{leg[p]["name"]}' for x, y, c, p in hard[:6]))
    if len(edge) > 40: reasons.append(f'{len(edge)} 格邊緣不清（>40）')
    if overlay:
        ov = Image.open(path).convert('RGB').resize((m['width'] * 48, m['height'] * 48))
        d = ImageDraw.Draw(ov)
        for x, y, c, p in edge: d.rectangle([x * 48 + 3, y * 48 + 3, x * 48 + 44, y * 48 + 44], outline=(255, 200, 0), width=3)
        for x, y, c, p in hard: d.rectangle([x * 48 + 2, y * 48 + 2, x * 48 + 45, y * 48 + 45], outline=(255, 0, 0), width=4)
        ov.save(overlay)
    return out('map', path, not reasons, reasons, tile_match=round(acc, 3), edge_flips=len(edge), hard_flips=len(hard),
               hard=[f'{x},{y}:{leg[c]["name"]}->{leg[p]["name"]}' for x, y, c, p in hard][:20])


if __name__ == '__main__':
    kind, path = sys.argv[1], sys.argv[2]
    if kind == 'sprite':
        exp = int(sys.argv[sys.argv.index('--expect') + 1]) if '--expect' in sys.argv else 1
        ok = check_sprite(path, exp)
    elif kind == 'pixel':
        ok = check_pixel(path)
    elif kind == 'map':
        ov = sys.argv[sys.argv.index('--overlay') + 1] if '--overlay' in sys.argv else None
        ok = check_map(path, sys.argv[3], ov)
    else:
        sys.exit('kind 要是 sprite / pixel / map')
    sys.exit(0 if ok else 1)
