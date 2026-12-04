"""燈塔裡的格子（v1.0，docs/design/v10_設計.md 第 3 節）。用法：python3 tools/maps/lighthouse.py → 寫 src/data/maps/lighthouse.json 的 rows（其他欄位保留）。
三層樓由下往上疊在同一張圖上：一樓（下）倉庫、二樓（中）守塔人的房間、三樓（上）值班室，頂上是通往陽台的門。
樓梯：一樓→二樓在右邊、二樓→三樓在左邊。三樓中間是兩排機器夾出來的走道，陽台的門開著一條縫，陣風從門口往下灌。
格子字：# 塔牆、~ 塔外（暗的海和礁石）、s 樓梯、P 中間的柱子（放鐘錘的）、c 木箱、o 油桶、b 床、t 桌子、k 櫃子、m 燈的機器、h 值班室的椅子、W 窗、d 陽台的門、e 一樓的門。"""
import json
from pathlib import Path

W, H = 21, 31
g = [['~'] * W for _ in range(H)]


def fill(x0, y0, x1, y1, c):
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            g[y][x] = c


# 塔身：外牆 x=3、x=17，上下 y=0、y=30；樓層之間的牆 y=9、y=19
fill(3, 0, 17, 30, '#')
fill(4, 1, 16, 8, '.')    # 三樓
fill(4, 10, 16, 18, '.')  # 二樓
fill(4, 20, 16, 29, '.')  # 一樓
# 窗：每層左右牆上各一扇（窗外的大雲一層比一層近，畫在地圖上）
for y in (5, 14, 24):
    g[y][3] = 'W'; g[y][17] = 'W'
# 門
g[0][10] = 'd'   # 陽台
g[30][10] = 'e'  # 一樓出去
# 樓梯：一樓→二樓（右）、二樓→三樓（左），穿過樓層之間的牆
fill(14, 18, 15, 21, 's')
fill(5, 8, 6, 11, 's')
# 一樓：倉庫
fill(4, 21, 6, 23, 'c')
fill(13, 26, 15, 28, 'o')
g[25][10] = 'P'
# 二樓：守塔人的房間
fill(12, 11, 15, 12, 'b')
fill(7, 14, 8, 15, 't')
fill(8, 10, 12, 10, 'k')
g[14][10] = 'P'
# 三樓：值班室。中間 x=9–11 是走道，兩邊是燈的機器；椅子在右邊（存檔點）
fill(4, 1, 8, 3, 'm')
fill(12, 1, 16, 3, 'm')
g[5][15] = 'h'

rows = [''.join(r) for r in g]
p = Path(__file__).resolve().parents[2] / 'src/data/maps/lighthouse.json'
m = json.loads(p.read_text()) if p.exists() else {}
m['rows'] = rows
m['width'], m['height'] = W, H
p.write_text(json.dumps(m, ensure_ascii=False, indent=1) + '\n')
print('\n'.join(f'{y:2d} {r}' for y, r in enumerate(rows)))
