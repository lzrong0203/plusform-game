"""燈塔裡的格子（v1.0，docs/design/v10_設計.md 第 3 節）。用法：python3 tools/maps/lighthouse.py → 寫 src/data/maps/lighthouse.json 的 rows（其他欄位保留）。
三層樓由下往上疊在同一張圖上：一樓（下）倉庫、二樓（中）守塔人的房間、三樓（上）值班室，頂上是通往陽台的門。
樓梯：一樓→二樓在右邊、二樓→三樓在左邊。三樓中間是兩排機器夾出來的走道，陽台的門開著一條縫，陣風從門口往下灌。
格子字：# 塔牆、~ 塔外（暗的海和礁石）、s 樓梯、P 中間的柱子（放鐘錘的）、c 木箱、o 油桶、b 床、t 桌子、k 櫃子、m 燈的機器、h 值班室的椅子、r 牆上掛的繩子和雨衣、W 窗、d 陽台的門、e 一樓的門。"""
import json
from pathlib import Path

W, H = 21, 31
g = [['~'] * W for _ in range(H)]


def fill(x0, y0, x1, y1, c):
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            g[y][x] = c


# 12/05 改成照 Gemini 那張圖（art/picks/v10.json 的 map_lighthouse）走：畫出來的牆比配置圖厚，
# 房間左右兩邊的內牆面各佔一格（x=4、x=16），上下的牆面也各佔一格；樓梯、家具照圖上的位置。
# 塔身：外牆 x=3–4、x=16–17，上下 y=0、y=29–30；樓層之間的牆 y=9–10、y=19–20
fill(3, 0, 17, 30, '#')
fill(5, 3, 15, 8, '.')    # 三樓（上面兩排是燈的機器和門洞）
fill(9, 3, 11, 4, '.')
g[2][10] = '.'            # 門洞，門往裡開
fill(5, 11, 15, 18, '.')  # 二樓
fill(5, 21, 15, 28, '.')  # 一樓
g[29][10] = '.'           # 一樓門口
# 窗：每層左右牆上各一扇，圖上畫在外牆跟內牆面之間；站在旁邊的地板面向牆看得到
for y in (5, 14, 24):
    g[y][4] = 'W'; g[y][16] = 'W'
# 門
g[1][10] = 'd'   # 陽台：門洞裡面那格
g[30][10] = 'e'  # 一樓出去
# 樓梯：一樓→二樓（右）、二樓→三樓（左），穿過樓層之間的牆
fill(14, 18, 15, 21, 's')
fill(5, 8, 6, 11, 's')
# 一樓：倉庫
fill(5, 21, 8, 23, 'c')
fill(13, 26, 15, 28, 'o')
fill(10, 24, 10, 25, 'P')
# 二樓：守塔人的房間
fill(12, 11, 15, 12, 'b')
fill(5, 14, 6, 15, 't')
fill(8, 11, 11, 11, 'k')
g[11][7] = 'r'  # v1.1.11 換 Codex 那張圖（art/picks/v13.json）：櫃子左邊牆上掛著繩子、浮球、雨衣，浮球垂到地上，站上去像踩在上面
fill(10, 14, 10, 15, 'P')
# 三樓：值班室。中間 x=9–11 是走道，兩邊是燈的機器；右邊窗下一個紅木箱，椅子在它下面（存檔點）
fill(5, 1, 8, 4, 'm')
fill(12, 1, 15, 4, 'm')
g[5][15] = 'c'
g[7][15] = 'h'; g[8][15] = 'h'

rows = [''.join(r) for r in g]
p = Path(__file__).resolve().parents[2] / 'src/data/maps/lighthouse.json'
m = json.loads(p.read_text()) if p.exists() else {}
m['rows'] = rows
m['width'], m['height'] = W, H
p.write_text(json.dumps(m, ensure_ascii=False, indent=1) + '\n')
print('\n'.join(f'{y:2d} {r}' for y, r in enumerate(rows)))
