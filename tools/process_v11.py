"""v1.1 走路動畫（12/05，Steve：「人物跟貓走路的時候感覺沒有走路的動作，只有貼圖晃動」）。
每個方向一排四個動作（站、跨步、腳併攏、跨步），全部從同一張圖切出來：
- 同一張圖的四格用同一個縮放倍率，站姿（第 0 格）縮到跟舊圖一樣高。
- 四格放進一樣大的畫布：腳底對齊畫布底、頭的中心（阿橘用身體）對齊畫布中線，走路時圖不會左右跳。
- 程式檢查（寫進 art/review/v11/auto_walk.md）：切得出四格、四格高度差多少、原圖裡腳底對不對齊、
  主角頭頂有沒有黃色（雨衣帽子被看成黃頭髮，Steve 問過）。
輸出 public/assets/game/<hero|cat>_<front|side|back>.png（站姿）與 _w1、_w2、_w3（走路），再跑 build_manifest.py 轉 WebP。
用法：.venv/bin/python tools/process_v11.py
"""
import colorsys, json, sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))
from process_art import remove_bg, split_views  # noqa: E402

MEDIA = Path.home() / 'Projects/plusform-game-media/art/v11'
OUT = ROOT / 'public/assets/game'
PICKS = json.loads((ROOT / 'art/picks/v11.json').read_text())
# 站姿的高度（遊戲裡存 2 倍：主角 96 → 192）。阿橘從坐姿改成站姿，正面、背面用側面走路的高度
HEIGHT = {('hero', 'front'): 192, ('hero', 'side'): 190, ('hero', 'back'): 192,
          ('cat', 'front'): 96, ('cat', 'side'): 96, ('cat', 'back'): 96}


def anchor_x(a: np.ndarray, who: str) -> float:
    """對齊用的中心：主角用頭（上面 30%），阿橘用身體（35%–70% 那一段）。"""
    rows = np.nonzero(a.any(axis=1))[0]
    top, bot = rows[0], rows[-1]; h = bot - top + 1
    lo, hi = (top, top + int(h * 0.30)) if who == 'hero' else (top + int(h * 0.35), top + int(h * 0.70))
    ys, xs = np.nonzero(a[lo:hi])
    return float(xs.mean())


def yellow_on_head(im: Image.Image) -> float:
    """頭頂（上面 18%）有多少比例是雨衣的黃色"""
    a = np.asarray(im.convert('RGBA'))
    al = a[..., 3] > 128
    rows = np.nonzero(al.any(axis=1))[0]
    band = slice(rows[0], rows[0] + int((rows[-1] - rows[0]) * 0.18))
    px = a[band][al[band]][:, :3] / 255.0
    if len(px) == 0: return 0.0
    hsv = np.array([colorsys.rgb_to_hsv(*p) for p in px[:: max(1, len(px) // 4000)]])
    yel = (hsv[:, 0] > 0.10) & (hsv[:, 0] < 0.17) & (hsv[:, 1] > 0.45) & (hsv[:, 2] > 0.6)
    return float(yel.mean())


def process(who: str, view: str, src: Path) -> dict:
    sheet = remove_bg(Image.open(src).convert('RGB'))
    frames = split_views(sheet, n=4)  # 切不出四格會直接停
    a_sheet = np.asarray(sheet.getchannel('A')) > 40
    xs = np.nonzero(a_sheet.any(axis=0))[0]
    hs = [f.height for f in frames]
    f = HEIGHT[(who, view)] / frames[0].height
    # 原圖的腳底：四格平均分在畫面上，每一段取最下面的前景像素
    seg_bottoms = []
    edges = np.linspace(xs[0], xs[-1] + 1, 5).astype(int)
    for i in range(4):
        sub = a_sheet[:, edges[i]:edges[i + 1]]
        r = np.nonzero(sub.any(axis=1))[0]
        seg_bottoms.append(int(r[-1]) if len(r) else 0)
    # 放進一樣大的畫布：腳底貼底、中心對齊中線
    sc = [fr.resize((max(1, round(fr.width * f)), max(1, round(fr.height * f))), Image.LANCZOS) for fr in frames]
    ax = [anchor_x(np.asarray(s.getchannel('A')) > 40, who) for s in sc]
    half = int(np.ceil(max(max(x, s.width - x) for x, s in zip(ax, sc)))) + 2
    W, H = 2 * half, max(s.height for s in sc) + 2
    names = [f'{who}_{view}'] + [f'{who}_{view}_w{k}' for k in (1, 2, 3)]
    for s, x, n in zip(sc, ax, names):
        c = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        c.alpha_composite(s, (round(half - x), H - s.height))
        c.save(OUT / f'{n}.png', optimize=True)
    rec = {
        'who': who, 'view': view, 'src': str(src.relative_to(MEDIA)), 'size': [W, H],
        'height_ratio': round(max(hs) / min(hs), 3),
        'baseline_spread': round((max(seg_bottoms) - min(seg_bottoms)) / max(hs), 3),
        'yellow_on_head': round(yellow_on_head(sc[0]), 4) if who == 'hero' else None,
    }
    reasons = []
    if rec['height_ratio'] > 1.12: reasons.append(f"四格高度差 {rec['height_ratio']:.2f} 倍")
    if rec['baseline_spread'] > 0.04: reasons.append(f"腳底高低差 {rec['baseline_spread']:.0%}")
    if who == 'hero' and rec['yellow_on_head'] > 0.01: reasons.append(f"頭頂有黃色 {rec['yellow_on_head']:.1%}")
    rec['pass'] = not reasons; rec['reasons'] = reasons
    return rec


def main():
    recs = []
    for who in ('hero', 'cat'):
        for view in ('front', 'side', 'back'):
            src = MEDIA / PICKS[f'{who}_{view}']['file']
            r = process(who, view, src)
            recs.append(r)
            print('WALK', who, view, '✓' if r['pass'] else '✗ ' + '；'.join(r['reasons']), r['size'], f"高度差 {r['height_ratio']}", f"腳底差 {r['baseline_spread']}", f"頭頂黃 {r['yellow_on_head']}")
    lines = ['# v1.1 走路動畫：程式檢查', '',
             '每個方向一排四格。高度差＝四格裡最高÷最矮（跨步時頭會低一點，1.12 以內算過）；腳底差＝原圖四格腳底的高低差÷人物高度（4% 以內）；',
             '頭頂黃＝主角站姿頭頂 18% 裡雨衣黃色的比例（1% 以內，Steve 問過側面頭髮後面的黃色）。', '',
             '| 角色 | 方向 | 來源 | 畫布 | 高度差 | 腳底差 | 頭頂黃 | 結果 |', '|---|---|---|---|---|---|---|---|']
    for r in recs:
        lines.append(f"| {r['who']} | {r['view']} | {r['src']} | {r['size'][0]}×{r['size'][1]} | {r['height_ratio']} | {r['baseline_spread']:.1%} | {'' if r['yellow_on_head'] is None else f'{r['yellow_on_head']:.1%}'} | {'✓' if r['pass'] else '✗ ' + '；'.join(r['reasons'])} |")
    d = ROOT / 'art/review/v11'; d.mkdir(parents=True, exist_ok=True)
    (d / 'auto_walk.md').write_text('\n'.join(lines) + '\n', encoding='utf-8')
    print('PROCESS_V11_OK')


if __name__ == '__main__':
    main()
