"""正式素材清單：public/assets/game/ 底下的圖轉成 WebP（手機載入快很多，地圖 2.4 MB → 約 0.3 MB），寫成 manifest.json（Boot 照這份載入）。
處理腳本（process_v01.py 等）先輸出 PNG，這裡轉檔後刪掉 PNG；原始候選圖都在 plusform-game-media，可以重做。
加了新素材就重跑：npm run manifest"""
import json
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
G = ROOT / 'public/assets/game'
for p in sorted(G.glob('*.png')):
    im = Image.open(p)
    alpha = im.mode in ('RGBA', 'LA') or 'transparency' in im.info
    im.convert('RGBA' if alpha else 'RGB').save(p.with_suffix('.webp'), 'WEBP', quality=90 if alpha else 88, method=6)
    p.unlink()
images = {p.stem: f'assets/game/{p.name}' for p in sorted(G.glob('*.webp'))}
# 音樂：同名的 .opus 與 .m4a 一組（opus 在前，瀏覽器放不了才用 m4a）
audio = {}
for p in sorted((G / 'audio').glob('*.opus')) + sorted((G / 'audio').glob('*.m4a')):
    audio.setdefault(p.stem, []).append(f'assets/game/audio/{p.name}')
(G / 'manifest.json').write_text(json.dumps({'images': images, 'audio': audio}, ensure_ascii=False, indent=1) + '\n')
print('MANIFEST_OK', len(images), 'images', len(audio), 'audio')
