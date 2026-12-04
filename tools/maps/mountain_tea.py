"""山上茶園的格子（v0.5，docs/design/v05_設計.md 第 2、4、5 節）。用程式挖出來，比手打 30 列字串不容易錯。
用法：python3 tools/maps/mountain_tea.py → 寫 src/data/maps/mountain_tea.json 的 rows（其他欄位保留）。
由下往上爬：山腳（工寮、坍方）→ 下茶園（左岔路油桐樹、右岔路曬柿場）→ 上茶園（乾掉的山泉）→ 阿明 → 山頂。"""
import json
from pathlib import Path

W, H = 24, 30
g = [['T'] * W for _ in range(H)]


def fill(x0, y0, x1, y1, c):
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            g[y][x] = c


# 山頂觀景台（第四張作業在這裡）
fill(7, 1, 16, 3, '.')
# 阿明擋路的那一段：一格寬、兩邊是山壁，阿明打完退到右邊的小平台
fill(11, 4, 11, 8, '=')
fill(9, 4, 10, 8, '#'); fill(12, 4, 14, 8, '#')
fill(12, 5, 13, 5, '.')
# 上茶園：三排茶樹、中間是走道；左上角是乾掉的山泉、旁邊一片高草叢（泉水流出來以後茶米仔才肯出來）
fill(2, 9, 21, 14, '.')
for y in (10, 12):
    fill(4, y, 9, y, 't'); fill(14, y, 20, y, 't')
fill(2, 6, 6, 8, '.')
fill(2, 6, 3, 7, 'O')  # 泉眼：2×2 的小水池（一格的話主角站前面就整個擋住了）
fill(2, 9, 6, 12, ',')
fill(11, 9, 12, 14, '=')
# 下茶園：路的兩邊是高草叢
fill(8, 15, 15, 20, ',')
fill(11, 15, 12, 21, '=')
# 左岔路：油桐樹下
fill(3, 18, 10, 18, '=')
fill(1, 14, 6, 20, ';')
fill(2, 14, 4, 16, 'U')
fill(3, 18, 6, 18, '=')
# 右岔路：曬柿場
fill(13, 17, 20, 17, '=')
fill(17, 14, 22, 20, ':')
fill(18, 14, 21, 15, 'R')
fill(17, 17, 22, 17, '=')
# 坍方：路只有兩格寬，兩邊是山壁
fill(9, 21, 10, 23, '#'); fill(13, 21, 14, 23, '#')
fill(11, 22, 12, 23, '=')
# 山腳：工寮（左）、路口
fill(2, 24, 17, 28, '.')
fill(3, 24, 7, 26, 'H'); g[26][5] = 'D'
fill(11, 24, 12, 28, '=')
fill(11, 29, 12, 29, 'V')  # 阿伯的小貨車停在路口（不能走上去，對著按 A 坐車下山）
fill(14, 26, 16, 27, 'r')

rows = [''.join(r) for r in g]
p = Path(__file__).resolve().parents[2] / 'src/data/maps/mountain_tea.json'
m = json.loads(p.read_text()) if p.exists() else {}
m['rows'] = rows
m['width'], m['height'] = W, H
p.write_text(json.dumps(m, ensure_ascii=False, indent=1) + '\n')
print('\n'.join(f'{y:2d} {r}' for y, r in enumerate(rows)))
