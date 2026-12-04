"""v0.1 素材處理（畫風 12/04 定案：繪本風・Codex 畫）。挑哪張寫在 art/picks/v01.json。
- 地圖：縮成 1296×864（27×18 格、一格 48）
- 戰鬥背景：裁成 3:2、縮成 960×640
- 島獸：去背、裁到貼邊、存成畫面高度的 2 倍（畫面縮一半顯示，Retina 才清楚）
- 標題插畫：裁成 3:2、存 1440×960
- 村民：一張四個人，去背後照空白縫切開，四個人用同一個倍率（保留高矮），最高的人存成地圖上高度的 2 倍
輸出到 public/assets/game/，最後重建 manifest。
用法：.venv/bin/python tools/process_v01.py
"""
import json, subprocess, sys
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))
from process_art import MEDIA, cover, remove_bg, split_views, trim  # noqa: E402

OUT = ROOT / 'public/assets/game'


def main():
    cfg = json.loads((ROOT / 'art/picks/v01.json').read_text())
    src = MEDIA / 'v01' / cfg['source']
    for key, f in cfg['maps'].items():
        Image.open(src / f).convert('RGB').resize((1296, 864), Image.LANCZOS).save(OUT / f'{key}.png', optimize=True)
        print('MAP', key)
    for key, f in cfg['battlebg'].items():
        cover(Image.open(src / f).convert('RGB'), 960, 640).resize((960, 640), Image.LANCZOS).save(OUT / f'{key}.png', optimize=True)
        print('BG', key)
    for key, (f, h) in cfg['monsters'].items():
        im = trim(remove_bg(Image.open(src / f).convert('RGB')))
        w = round(im.width * h * 2 / im.height)
        im.resize((w, h * 2), Image.LANCZOS).save(OUT / f'{key}.png', optimize=True)
        print('MON', key, w, h * 2)
    if 'title' in cfg:  # 標題插畫：存 1.5 倍（1440×960），手機橫放時會裁上下
        cover(Image.open(src / cfg['title']).convert('RGB'), 1440, 960).resize((1440, 960), Image.LANCZOS).save(OUT / 'title.png', optimize=True)
        print('TITLE')
    sheet = cfg['npcs']
    views = split_views(remove_bg(Image.open(src / sheet['file']).convert('RGB')), n=len(sheet['names']))
    # 同一個倍率：最高的人在地圖上是 height px，其他人照原圖比例（小孩比較矮）
    f = sheet['height'] * 2 / max(v.height for v in views)
    for key, v in zip(sheet['names'], views):
        v.resize((round(v.width * f), round(v.height * f)), Image.LANCZOS).save(OUT / f'{key}.png', optimize=True)
        print('NPC', key, round(v.width * f), round(v.height * f))
    subprocess.run([sys.executable, str(ROOT / 'tools/build_manifest.py')], check=True)


if __name__ == '__main__':
    main()
