"""v1.3：颱風前一晚的電視改成手繪的電視框（v1.1.5 盲測 Gemini：電視是扁平色塊，跟手繪的畫面不搭）。
做法：去白底；螢幕是中間偏左一大塊純黑（提示詞要求），找最大的一塊暗色、填洞，挖成透明，遊戲在洞後面畫新聞
（台灣、颱風、標題、跑馬燈）。螢幕在圖上的位置（0–1 的比例）寫進 src/ui/tv_frame.json。
檢查：螢幕要夠大（佔電視 25% 以上）、要像長方形（填滿外框 85% 以上），去背後主體只有一塊。
用法：.venv/bin/python tools/process_v12.py <候選圖，plusform-game-media/art 底下的相對路徑>
"""
import json, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage

ROOT = Path(__file__).resolve().parents[1]
MEDIA = Path.home() / 'Projects/plusform-game-media/art'
OUT = ROOT / 'public/assets/game'
sys.path.insert(0, str(ROOT / 'tools'))
from process_art import remove_bg  # noqa: E402

W_OUT = 760  # 遊戲裡畫 380 寬，存 2 倍


def screen_mask(rgb: np.ndarray) -> np.ndarray:
    """最大的一塊暗色（亮度 < 50），填掉裡面的小洞"""
    dark = rgb.astype(int).mean(axis=2) < 50
    lab, n = ndimage.label(dark)
    if not n: raise SystemExit('找不到螢幕（沒有暗色區塊）')
    sizes = ndimage.sum(dark, lab, index=range(1, n + 1))
    return ndimage.binary_fill_holes(lab == int(np.argmax(sizes)) + 1)


def check(src: Path):
    im = Image.open(src).convert('RGB')
    rgba = np.asarray(remove_bg(im)).copy()
    body = rgba[..., 3] > 128
    m = screen_mask(rgba[..., :3]) & body
    ys, xs = np.nonzero(m)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    rect_fill = m.sum() / ((x1 - x0) * (y1 - y0))
    lab, n = ndimage.label(body, structure=np.ones((3, 3)))
    sizes = ndimage.sum(body, lab, index=range(1, n + 1)) if n else []
    pieces = sum(1 for sz in sizes if sz >= body.sum() * 0.02)
    by, bx = np.nonzero(body)
    share = m.sum() / body.sum()
    return dict(rgba=rgba, m=m, rect=(x0, y0, x1, y1), body=(bx.min(), by.min(), bx.max() + 1, by.max() + 1),
                rect_fill=round(float(rect_fill), 3), share=round(float(share), 3), pieces=pieces)


def main(rel: str):
    src = MEDIA / rel
    r = check(src)
    ok = r['share'] >= 0.25 and r['rect_fill'] >= 0.85 and r['pieces'] == 1
    print('TV', rel, f"螢幕佔電視 {r['share']:.0%}", f"像長方形 {r['rect_fill']:.0%}", f"主體 {r['pieces']} 塊", '✓' if ok else '✗')
    if not ok: raise SystemExit('檢查沒過，不處理')
    a = r['rgba']
    # 挖空螢幕：往外擴 1px 把黑色的鋸齒邊一起挖掉，邊緣羽化
    hole = ndimage.binary_dilation(r['m'], iterations=1)
    soft = np.asarray(Image.fromarray((hole * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.8))) / 255
    a[..., 3] = (a[..., 3] * (1 - soft)).astype(np.uint8)
    bx0, by0, bx1, by1 = r['body']
    pad = 4
    bx0, by0, bx1, by1 = max(0, bx0 - pad), max(0, by0 - pad), min(a.shape[1], bx1 + pad), min(a.shape[0], by1 + pad)
    out = Image.fromarray(a, 'RGBA').crop((bx0, by0, bx1, by1))
    w, h = out.size
    x0, y0, x1, y1 = r['rect']
    screen = {'x': round((x0 - bx0) / w, 4), 'y': round((y0 - by0) / h, 4), 'w': round((x1 - x0) / w, 4), 'h': round((y1 - y0) / h, 4)}
    f = W_OUT / w
    out = out.resize((W_OUT, round(h * f)), Image.LANCZOS)
    out.save(OUT / 'tv_frame.png', optimize=True)
    (ROOT / 'src/ui/tv_frame.json').write_text(json.dumps({'_說明': '電視框（public/assets/game/tv_frame）螢幕挖空的位置，0–1 是佔整張圖的比例。tools/process_v12.py 產生', 'source': rel, 'screen': screen}, ensure_ascii=False, indent=1) + '\n')
    print('TV_OK', out.size, screen)


if __name__ == '__main__':
    if len(sys.argv) > 1 and sys.argv[1] == '--check':
        for rel in sys.argv[2:]:
            r = check(MEDIA / rel)
            print('CHECK', rel, f"螢幕佔電視 {r['share']:.0%}", f"像長方形 {r['rect_fill']:.0%}", f"主體 {r['pieces']} 塊")
    else:
        main(sys.argv[1])
