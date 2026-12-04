"""字型只留遊戲用到的字（完整中文字型 3–5 MB，子集只要幾十 KB）。改了任何文字都要重跑：npm run fonts
來源字型在 art/fonts/（授權檔在旁邊），輸出 public/fonts/*.woff2。"""
import re, subprocess, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
chars = set()
for pat in ('src/**/*.ts', 'src/**/*.json', 'index.html'):
    for f in ROOT.glob(pat):
        chars |= set(f.read_text(encoding='utf-8'))
chars |= set(''.join(chr(c) for c in range(0x20, 0x7f)))
chars |= set('，。、！？：；「」『』（）…—～▶▼◀▲／　０１２３４５６７８９％')
chars = {c for c in chars if c.isprintable() or c == '　'}
text = ''.join(sorted(chars))
# 字表也存一份：tests/fonts.test.ts 拿來檢查程式裡新增的中文字有沒有包進字型（漏了畫面會改用系統字型，不會報錯）
(ROOT / 'public/fonts/chars.txt').write_text(text, encoding='utf-8')
(ROOT / 'public/fonts').mkdir(parents=True, exist_ok=True)
for src, out in (('jf-openhuninn-2.1.ttf', 'huninn-subset.woff2'), ('Cubic_11.ttf', 'cubic11-subset.woff2')):
    subprocess.run([str(ROOT / '.venv/bin/pyftsubset'), str(ROOT / 'art/fonts' / src), f'--text={text}', '--flavor=woff2',
                    f'--output-file={ROOT / "public/fonts" / out}', '--layout-features=*'], check=True)
    print('FONT_OK', out, (ROOT / 'public/fonts' / out).stat().st_size, 'bytes', len(chars), 'chars')
