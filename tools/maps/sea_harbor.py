"""海邊漁港的格子（v0.5，docs/design/v05_設計.md 第 2、4、5 節）。用程式挖出來，比手打 20 列字串不容易錯。
用法：python3 tools/maps/sea_harbor.py → 寫 src/data/maps/sea_harbor.json 的 rows（其他欄位保留）。
格子字：, 防風林缺口的草叢、w 潮間帶（兩種都會遇到島獸）、X 消波塊、C 木麻黃、F 曬魚乾的架子、G 警鐘、d 燈塔的門。
由左往右走：小貨車、魚市場、漁港（阿伯在綁船）→ 防風林（缺一棵的地方是草叢）→ 潮間帶、消波塊 → 堤防（曬魚乾的竹竿倒在路上）→ 燈塔和警鐘。"""
import json
from pathlib import Path

W, H = 30, 20
g = [['.'] * W for _ in range(H)]


def fill(x0, y0, x1, y1, c):
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            g[y][x] = c


# 外框：上面是海，左、右、下是海邊的矮樹叢
fill(0, 0, W - 1, 4, '~')
fill(0, H - 1, W - 1, H - 1, 'T')
fill(0, 5, 0, H - 1, 'T')
fill(W - 1, 5, W - 1, H - 1, 'T')
# 漁港：左上是港內的水，兩艘漁船靠在碼頭邊
fill(0, 5, 11, 7, '~')
fill(12, 5, 12, 7, 'C')
fill(2, 7, 3, 7, 'B'); fill(7, 7, 9, 7, 'B')
fill(1, 8, 11, 8, '=')  # 碼頭（水泥）
# 魚市場：鐵門拉下來（正式圖的屋頂從第 9 列就開始了，那一列也不能走，不然腳踩在屋頂上）
fill(2, 9, 7, 12, 'H'); g[12][4] = 'D'
# 小貨車停在左下（正式圖畫在第 17 列、三格寬，格子跟著圖走）
fill(1, 17, 3, 17, 'V')
# 防風林：一整排木麻黃，中間有路穿過去；缺一棵的地方長了草叢（木麻黃仔在這裡）
fill(13, 5, 17, 18, 'C')
fill(13, 13, 17, 14, '=')
fill(14, 9, 16, 12, ',')
# 右邊：海邊沙地、潮間帶、消波塊
fill(18, 5, 23, 5, 'X')
fill(18, 6, 22, 9, 'w')
g[7][20] = 'X'
fill(18, 10, 28, 18, '.')
# 堤防：從防風林出來往右，再往上走到燈塔；右邊是海
fill(18, 13, 25, 14, '=')
fill(24, 5, 25, 12, '=')
fill(26, 5, 28, 12, '~')
# 堤防左邊一整排消波塊：只能從下面的路口上堤防（竹竿倒在路口上面，繞不過去）
fill(23, 6, 23, 12, 'X')
# 曬魚乾的架子：在堤防路口旁邊，竹竿就是從這裡倒下去的
fill(26, 13, 28, 15, 'F')
# 燈塔：在海上的一塊岬角，門朝下；警鐘在門的右邊
fill(24, 1, 28, 4, '.')
fill(25, 1, 27, 3, 'L'); g[3][26] = 'd'
g[3][28] = 'G'
g[1][24] = 'r'; g[1][28] = 'r'; g[2][28] = 'r'

rows = [''.join(r) for r in g]
p = Path(__file__).resolve().parents[2] / 'src/data/maps/sea_harbor.json'
m = json.loads(p.read_text()) if p.exists() else {}
m['rows'] = rows
m['width'], m['height'] = W, H
p.write_text(json.dumps(m, ensure_ascii=False, indent=1) + '\n')
print('\n'.join(f'{y:2d} {r}' for y, r in enumerate(rows)))
