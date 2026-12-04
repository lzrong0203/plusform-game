"""把地圖格子 JSON 畫成色塊配置圖，給生圖模型當「照這個配置畫」的參考（2026-12-04）。
用法：.venv/bin/python tools/map_guide.py src/data/maps/<id>.json <out.png> [--grid]
--grid 會疊格線與座標，給人對照碰撞用；給模型的版本不要加。"""
import json, sys, random
from PIL import Image, ImageDraw
src, out = sys.argv[1], sys.argv[2]
m = json.load(open(src))
T = m['tileSize']; W, H = m['width'], m['height']; rows = m['rows']
img = Image.new('RGB', (W*T, H*T), '#8fc46a'); d = ImageDraw.Draw(img)
rnd = random.Random(1)
C = {'.':'#8fc46a', ',':'#3f8a3a', '=':'#d2b07a', '-':'#b8955e', 'B':'#9a7448', '~':'#4aa3d8', 'p':'#9fd3a0',
     'T':'#2f5e2a', 'H':'#c0503a', 'D':'#5a3a22', 'S':'#e8c24a', 'b':'#8a5a2b', 'o':'#777777',
     'K':'#4f8f3a', 'r':'#9a9a92', 'P':'#d9d2c0', 'L':'#a8a8a0', 'M':'#c8402e',
     # v0.5 山上：茶樹、山壁、油桐樹下／曬柿場邊的草叢（顏色跟一般草叢分得出來）、油桐樹、曬柿子的竹篩、泉眼（程式另外畫）
     't':'#8fc46a', '#':'#8a7a66', ';':'#5a9a4a', ':':'#7a9a3a', 'U':'#8fc46a', 'R':'#8fc46a', 'O':'#8fc46a', 'V':'#d2b07a'}
# v0.5 海邊：沙地、水泥碼頭和堤防、潮間帶（濕沙）、防風林缺口的草叢、木麻黃、消波塊、曬魚乾的架子、警鐘、燈塔的門（同一個字在別張地圖意思不同的，只在海邊改顏色）
C.update({'C':'#2f5a3a', 'X':'#9a9a96', 'w':'#8f9a88', 'F':'#d8c89a', 'G':'#d8c89a', 'd':'#d8c89a'})
if m['id'] == 'sea_harbor':
    C.update({'.':'#d8c89a', '=':'#b9b4a8', 'T':'#3f6a3a', 'B':'#4aa3d8'})
def at(x, y): return rows[y][x] if 0 <= x < W and 0 <= y < H else 'T'
if m['id'] == 'lighthouse':
    # v1.0 燈塔裡：字跟別張地圖重疊、意思不同，整張另外畫（木地板、石牆、樓梯、家具都是簡單色塊）
    LC = {'.': '#b89a72', 's': '#c8a878', '#': '#6a6460', '~': '#243446', 'W': '#9ab8d0', 'P': '#8a8278', 'c': '#9a7448',
          'o': '#4f6474', 'b': '#d8cbb0', 't': '#8a6a4a', 'k': '#6e4f33', 'm': '#7f9090', 'h': '#a0522d', 'd': '#4a2e1a', 'e': '#4a2e1a'}
    for y in range(H):
        for x in range(W):
            c = rows[y][x]; x0, y0 = x*T, y*T
            d.rectangle([x0, y0, x0+T-1, y0+T-1], fill=LC.get(c, '#b89a72'))
            if c == '.':
                d.line([x0, y0+T-1, x0+T, y0+T-1], fill='#a08458', width=2)
            if c == 's':
                for k in range(4): d.line([x0+2, y0+6+k*12, x0+T-2, y0+6+k*12], fill='#8a6a42', width=3)
            if c == '#':
                for k in range(3): d.line([x0, y0+10+k*14, x0+T, y0+10+k*14], fill='#5a5450', width=2)
            if c == 'W':
                d.rectangle([x0+8, y0+6, x0+T-8, y0+T-6], fill='#c8dcea', outline='#4a3a2a', width=3)
            if c == 'P':
                d.ellipse([x0+4, y0+4, x0+T-4, y0+T-4], fill='#a8a090', outline='#5a5450', width=3)
            if c in 'ckm':
                d.rectangle([x0+3, y0+3, x0+T-3, y0+T-3], outline='#3a2a1a', width=2)
            if c == 'o':
                d.ellipse([x0+6, y0+6, x0+T-6, y0+T-6], fill='#6a8090', outline='#2a3a44', width=2)
            if c == 'h':
                d.rectangle([x0+10, y0+10, x0+T-10, y0+T-6], fill='#b0643a', outline='#3a2a1a', width=2)
            if c in 'de':
                d.rectangle([x0+6, y0, x0+T-6, y0+T-1], fill='#6a4428', outline='#2a1a0a', width=3)
    if '--grid' in sys.argv:
        for x in range(W + 1): d.line([x*T, 0, x*T, H*T], fill='#00000040', width=1)
        for y in range(H + 1): d.line([0, y*T, W*T, y*T], fill='#00000040', width=1)
    img.save(out); print('GUIDE', out, img.size); sys.exit(0)
for y in range(H):
    for x in range(W):
        c = rows[y][x]; x0, y0 = x*T, y*T
        base = c if c not in 'TbodSrL' else ('P' if c in 'bL' and 'P' in ''.join(rows) else '.')
        if c in 'DS': base = '.'
        d.rectangle([x0, y0, x0+T-1, y0+T-1], fill=C.get(base, C['.']))
        if c == ',':
            for _ in range(6):
                px, py = x0 + rnd.randint(4, T-8), y0 + rnd.randint(8, T-4)
                d.line([px, py, px-3, py-9], fill='#2a6a2a', width=3); d.line([px, py, px+3, py-9], fill='#2a6a2a', width=3)
        if c == 'p':
            for k in range(4):
                d.line([x0+4, y0+6+k*12, x0+T-4, y0+6+k*12], fill='#5fa860', width=3)
        if c == 'K':  # 竹林：深淺綠直條
            for k in range(4):
                d.rectangle([x0+4+k*11, y0, x0+8+k*11, y0+T-1], fill='#2f6a2a' if k % 2 else '#6aa84a')
        if c == 'P':  # 廟埕石板：格線
            d.rectangle([x0, y0, x0+T-1, y0+T-1], outline='#b8ae98', width=2)
        if c == '~':
            d.line([x0+8, y0+T//2, x0+T-8, y0+T//2], fill='#9ad0f0', width=2)
        if c in ';:':  # 岔路的草叢：草＋小花（白的是油桐花、橘的是柿子）
            for _ in range(5):
                px, py = x0 + rnd.randint(4, T-8), y0 + rnd.randint(8, T-4)
                d.line([px, py, px-3, py-9], fill='#2a6a2a', width=3); d.line([px, py, px+3, py-9], fill='#2a6a2a', width=3)
            for _ in range(3):
                px, py = x0 + rnd.randint(6, T-6), y0 + rnd.randint(6, T-6)
                d.ellipse([px-3, py-3, px+3, py+3], fill='#f4f1e6' if c == ';' else '#e08a3a')
        if c == 't':  # 茶樹：一排圓圓的矮樹叢
            d.rounded_rectangle([x0+1, y0+6, x0+T-2, y0+T-4], radius=14, fill='#2e6b3a', outline='#1f4a28', width=2)
            d.line([x0+8, y0+16, x0+T-8, y0+16], fill='#4f9a4a', width=3)
        if c == 'w':  # 潮間帶：濕沙上一小攤一小攤的水、小石頭
            for _ in range(2):
                px, py = x0 + rnd.randint(8, T-8), y0 + rnd.randint(8, T-8)
                d.ellipse([px-8, py-4, px+8, py+4], fill='#6f9ab0')
            px, py = x0 + rnd.randint(6, T-6), y0 + rnd.randint(6, T-6); d.ellipse([px-3, py-3, px+3, py+3], fill='#5a5a52')
        if c == 'C':  # 木麻黃：細長的深綠樹，一叢一叢針葉
            d.ellipse([x0-2, y0-10, x0+T+2, y0+T], fill='#2f5a3a', outline='#1c3a24', width=2)
            for k in range(4): d.line([x0+8+k*10, y0, x0+4+k*10, y0+T-10], fill='#4a7a4a', width=2)
        if c == 'X':  # 消波塊：灰色三叉的水泥塊
            cx, cy = x0+T//2, y0+T//2
            for ang in ((0, -16), (-15, 10), (15, 10)): d.line([cx, cy, cx+ang[0], cy+ang[1]], fill='#7a7a76', width=12)
            d.ellipse([cx-8, cy-8, cx+8, cy+8], fill='#b0b0aa')
        if c == 'F':  # 曬魚乾的架子：竹竿框，上面掛一排小魚乾
            d.rectangle([x0+2, y0+10, x0+T-2, y0+T-10], outline='#8a6a3a', width=3)
            for k in range(4): d.ellipse([x0+6+k*10, y0+16, x0+12+k*10, y0+28], fill='#c0a070')
        if c == 'G':  # 警鐘：木柱上掛一口銅鐘
            d.rectangle([x0+T//2-3, y0+2, x0+T//2+3, y0+T-2], fill='#6b4a2a')
            d.rectangle([x0+8, y0+4, x0+T-8, y0+9], fill='#6b4a2a')
            d.pieslice([x0+12, y0+8, x0+T-12, y0+34], 180, 360, fill='#c99a3a', outline='#7a5a1a', width=2)
            d.rectangle([x0+12, y0+20, x0+T-12, y0+26], fill='#c99a3a')
        if c == '#':  # 山壁：一層一層的岩石
            for k in range(3):
                d.line([x0, y0+10+k*14, x0+T, y0+6+k*14], fill='#6a5c4c', width=2)
# 房子：上 3/5 屋頂、下 2/5 牆（3/4 俯視）
def blocks(ch):
    seen = set(); res = []
    for y in range(H):
        for x in range(W):
            if rows[y][x] in ch and (x, y) not in seen:
                x1 = x
                while x1+1 < W and rows[y][x1+1] in ch: x1 += 1
                y1 = y
                while y1+1 < H and all(rows[y1+1][k] in ch for k in range(x, x1+1)): y1 += 1
                for yy in range(y, y1+1):
                    for xx in range(x, x1+1): seen.add((xx, yy))
                res.append((x, y, x1, y1))
    return res
temple = any('M' in r for r in rows)
for i, (x0, y0, x1, y1) in enumerate(blocks('HMD')):
    roof = '#c0503a' if i == 0 else '#8aa0b0'
    wall = '#efe2c4' if i == 0 else '#c9cfd2'
    if temple: roof, wall = '#d0602a', '#b8342a'  # 廟：橘紅屋頂、紅牆
    ry = y0 + (y1-y0+1)*3//5
    d.rectangle([x0*T, y0*T, (x1+1)*T-1, ry*T-1], fill=roof, outline='#40302a', width=3)
    d.rectangle([x0*T, ry*T, (x1+1)*T-1, (y1+1)*T-1], fill=wall, outline='#40302a', width=3)
for y in range(H):
    for x in range(W):
        c = rows[y][x]; x0, y0 = x*T, y*T
        if c == 'D': d.rectangle([x0+6, y0+4, x0+T-6, y0+T-1], fill=C['D'])
        if c == 'S': d.rectangle([x0+4, y0+8, x0+T-4, y0+30], fill=C['S'], outline='#40302a', width=2); d.line([x0+T//2, y0+30, x0+T//2, y0+T-2], fill='#40302a', width=4)
        if c == 'b': d.rectangle([x0+4, y0+18, x0+T-4, y0+34], fill=C['b'])
        if c == 'r': d.ellipse([x0+4, y0+8, x0+T-4, y0+T-4], fill=C['r'], outline='#5a5a52', width=2)
        if c == 'L': d.rectangle([x0+6, y0+10, x0+T-6, y0+T-2], fill=C['L'], outline='#5a5a52', width=3)
        if c == 'o': d.rectangle([x0+T//2-4, y0-30, x0+T//2+4, y0+T-4], fill=C['o'])
        if c == 'T': d.ellipse([x0-4, y0-6, x0+T+4, y0+T+2], fill=C['T'], outline='#1f3e1c', width=2)
        if c == 'R':  # 曬柿子的竹篩：圓竹篩上一顆一顆橘色柿餅
            d.ellipse([x0+3, y0+8, x0+T-3, y0+T-6], fill='#c9a86a', outline='#8c7a45', width=2)
            for k in range(3): d.ellipse([x0+9+k*11, y0+18, x0+17+k*11, y0+26], fill='#d9772e')
# 燈塔：白色圓塔、紅色兩圈，門朝下（d 那格）
for (x0, y0, x1, y1) in blocks('Ld'):
    d.rounded_rectangle([x0*T+6, y0*T-12, (x1+1)*T-6, (y1+1)*T-2], radius=30, fill='#f2efe6', outline='#5a5a52', width=3)
    for k in (0.3, 0.62): yy = int(y0*T + (y1-y0+1)*T*k); d.rectangle([x0*T+8, yy, (x1+1)*T-8, yy+12], fill='#c0402e')
for y in range(H):
    for x in range(W):
        if rows[y][x] == 'd': d.rectangle([x*T+10, y*T+12, x*T+T-10, y*T+T-2], fill='#3a2a1a')
# 漁船：從上面看的船身（白色、藍色船舷）
for (x0, y0, x1, y1) in blocks('B'):
    d.rounded_rectangle([x0*T+2, y0*T+6, (x1+1)*T-2, (y1+1)*T-6], radius=16, fill='#f2f2ec', outline='#2f5a8a', width=4)
    d.rectangle([x0*T+14, y0*T+14, x0*T+30, (y1+1)*T-14], fill='#c0402e')
# 小貨車：白色車頭＋藍色車斗（從上面看）
for (x0, y0, x1, y1) in blocks('V'):
    d.rectangle([x0*T+4, y0*T+4, (x1+1)*T-4, (y1+1)*T-2], fill='#5a7fa8', outline='#2f3e50', width=3)
    d.rectangle([x0*T+4, y0*T+4, (x1+1)*T-4, y0*T+20], fill='#eef0f0', outline='#2f3e50', width=3)
# 油桐樹：一棵大樹，樹冠上一片白花
for (x0, y0, x1, y1) in blocks('U'):
    d.ellipse([x0*T-10, y0*T-16, (x1+1)*T+10, (y1+1)*T-8], fill='#3f7a3a', outline='#1f3e1c', width=3)
    for _ in range(40):
        px, py = rnd.randint(x0*T, (x1+1)*T), rnd.randint(y0*T-6, (y1+1)*T-20)
        d.ellipse([px-4, py-4, px+4, py+4], fill='#f4f1e6')
    cx = (x0+x1+1)*T//2; d.rectangle([cx-12, (y1+1)*T-14, cx+12, (y1+1)*T-1], fill='#6b4a2a')
# 榕樹樹冠：大塊
for (x0, y0, x1, y1) in blocks('T'):
    if x1-x0 >= 3 and y1-y0 >= 2 and 0 < y0:
        d.ellipse([x0*T-20, y0*T-20, (x1+1)*T+20, (y1+1)*T+10], fill='#2a5526', outline='#1f3e1c', width=3)
        cx = (x0+x1+1)*T//2; d.rectangle([cx-22, (y1+1)*T-10, cx+22, (y1+2)*T-4], fill='#6b4a2a')
if '--grid' in sys.argv:
    for x in range(W+1): d.line([x*T, 0, x*T, H*T], fill=(0, 0, 0), width=1)
    for y in range(H+1): d.line([0, y*T, W*T, y*T], fill=(0, 0, 0), width=1)
    for y in range(H):
        for x in range(W): d.text((x*T+2, y*T+2), f'{x},{y}', fill=(255, 255, 255))
img.save(out); print('GUIDE_OK', out, img.size)
