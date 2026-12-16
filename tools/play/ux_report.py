"""遊戲 UX 檢查報告：讀 tools/play/ux_audit.mjs 收集的 audit.json、截圖、戰鬥錄影，對照
docs/research/game_ux_guidelines_2026-12-06.md 第三節「每次必查」6 條，寫成 report.md，
並在截圖上畫出字的範圍（紅框＝不合格）和虛擬按鍵範圍（藍框），給人工看（準則裡的「(b) 截圖人工看」）。
用法：.venv/bin/python tools/play/ux_report.py <ux_audit 的輸出資料夾>
門檻（出處見準則檔）：
- 字：任何字 ≥ 11 pt；對話、選單主文字 ≥ 17 pt（Apple）。
- 對比：一般字 ≥ 4.5:1，18 pt 以上的大字 ≥ 3:1（XAG 102、WCAG 1.4.3）。
- 虛擬按鍵：方向鍵每一臂、A/B ≥ 15 mm（XAG 107，專案門檻）；選單每列 ≥ 44 pt（Apple）。1 pt ≈ 0.166 mm。
- 閃爍：任一秒內面積 ≥ 20% 的亮暗交替不超過 3 次（XAG 118、WCAG 2.3.1）。
"""
import json, subprocess, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

MM_PER_PT = 0.166
D = Path(sys.argv[1])
A = json.loads((D / 'audit.json').read_text())
DPR = 3
VW, VH = (int(v) for v in A['size'].split('x'))


def lum(rgb):
    c = np.asarray(rgb, dtype=np.float64) / 255.0
    c = np.where(c <= 0.03928, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    return c[..., 0] * 0.2126 + c[..., 1] * 0.7152 + c[..., 2] * 0.0722


def hex_rgb(h):
    h = h.strip().lstrip('#')
    if len(h) == 3: h = ''.join(ch * 2 for ch in h)
    try: return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))
    except ValueError: return None


def contrast(im, t):
    """字的顏色（程式裡設的）對字底下的背景：框裡跟字色差很多的像素取中位數當背景。"""
    fg = hex_rgb(t['color'])
    if not fg: return None
    x0, y0 = max(0, t['x'] * DPR), max(0, t['y'] * DPR)
    x1, y1 = min(im.width, (t['x'] + t['w']) * DPR), min(im.height, (t['y'] + t['h']) * DPR)
    if x1 - x0 < 4 or y1 - y0 < 4: return None
    px = np.asarray(im.crop((x0, y0, x1, y1)).convert('RGB')).reshape(-1, 3).astype(np.int32)
    far = px[np.abs(px - np.array(fg)).sum(1) > 120]
    if len(far) < 20: return None
    bg = np.median(far, 0)
    a, b = lum(np.array(fg)), lum(bg)
    hi, lo = max(a, b), min(a, b)
    return round(float((hi + 0.05) / (lo + 0.05)), 2)


def inter(a, b):
    return not (a['x'] + a['w'] <= b['x'] or b['x'] + b['w'] <= a['x'] or a['y'] + a['h'] <= b['y'] or b['y'] + b['h'] <= a['y'])


rows = {k: [] for k in ['T1', 'C1', 'P1', 'P3', 'M1']}
for st in A['states']:
    im = Image.open(D / st['file']).convert('RGB')
    dr = ImageDraw.Draw(im)
    labels = set(st.get('menuLabels') or [])
    dlg = (st.get('dialog') or '').replace('\n', '')[:6]
    # 淡下去的按鍵（講話時的方向鍵，不透明度 0.12）不算擋到字
    pads = [c for c in st['controls'] if c['kind'] == 'pad' and c.get('opacity', 1) >= 0.3]
    for t in st['texts']:
        main = t['text'] in labels or (dlg and t['text'].replace(' ', '').startswith(dlg.replace(' ', '')))
        bad = []
        if t['size'] < 11: bad.append(f"{t['size']} pt < 11")
        elif main and t['size'] < 17: bad.append(f"主文字 {t['size']} pt < 17")
        if bad: rows['T1'].append((st['name'], t['text'], '；'.join(bad)))
        cr = contrast(im, t)
        need = 3.0 if t['size'] >= 18 else 4.5
        if cr is not None and cr < need:
            rows['C1'].append((st['name'], t['text'], f'{cr}:1 < {need}:1（字 {t["size"]} pt）'))
            bad.append('對比')
        hid = [c['name'] for c in pads if inter(t, c)]
        if hid:
            rows['P3'].append((st['name'], t['text'], '被 ' + '、'.join(hid) + ' 蓋到'))
            bad.append('被按鍵蓋到')
        dr.rectangle([t['x'] * DPR, t['y'] * DPR, (t['x'] + t['w']) * DPR, (t['y'] + t['h']) * DPR], outline=(230, 30, 30) if bad else (40, 180, 60), width=3)
    for c in st['controls']:
        dr.rectangle([c['x'] * DPR, c['y'] * DPR, (c['x'] + c['w']) * DPR, (c['y'] + c['h']) * DPR], outline=(40, 90, 230), width=3)
    # 選單：每列的間距（同一欄的主文字由上往下）、選單有沒有整個在畫面裡
    if labels:
        ys = sorted({t['y'] for t in st['texts'] if t['text'] in labels})
        gaps = [b - a for a, b in zip(ys, ys[1:]) if b - a > 16]  # 有副標的項目字往上提一點，差 16 pt 以內算同一列
        if gaps and min(gaps) < 44: rows['P1'].append((st['name'], '選單每列', f'{min(gaps)} pt < 44'))
        offs = [t['text'] for t in st['texts'] if t['text'] in labels and (t['x'] < 0 or t['y'] < 0 or t['x'] + t['w'] > VW or t['y'] + t['h'] > VH)]
        if offs: rows['M1'].append((st['name'], '、'.join(offs), '選項超出畫面'))
        if st.get('menu') is None: rows['M1'].append((st['name'], '選單', '沒有選到任何一項（游標不見）'))
    im.save(D / f"框_{st['file']}")

# 虛擬按鍵大小（每個畫面都一樣，取第一個有按鍵的畫面）
pads = next((st['controls'] for st in A['states'] if st['controls']), [])
pad_rows = []
for c in pads:
    side = c.get('target', min(c['w'], c['h']))
    mm = side * MM_PER_PT
    need = 15 if c['kind'] == 'pad' else 7.3
    pad_rows.append((c['name'], f"外觀 {c['w']:.0f}×{c['h']:.0f} pt，點擊範圍 {c.get('hitW', c['w']):.0f}×{c.get('hitH', c['h']):.0f}（判斷用 {side:.0f}）", f'{mm:.1f} mm', '✅' if mm >= need else f'❌ < {need} mm'))
    if mm < need: rows['P1'].append(('全部畫面', c['name'], f'{mm:.1f} mm < {need} mm'))

# 閃爍：錄影逐格算亮度，面積 ≥ 20% 的亮暗翻轉一秒內超過 6 次（3 次閃）就不合格
flash = None
vp = A['checks'].get('flashVideo')
if vp and Path(vp).exists():
    w, h = 211, 98
    raw = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', vp, '-vf', f'scale={w}:{h}', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'], capture_output=True).stdout
    fps = float(subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=r_frame_rate', '-of', 'csv=p=0', vp], capture_output=True, text=True).stdout.strip().split('/')[0] or 25)
    n = len(raw) // (w * h * 3)
    if n > 2:
        L = lum(np.frombuffer(raw[:n * w * h * 3], np.uint8).reshape(n, h, w, 3))
        ev = []
        for i in range(1, n):
            dL = L[i] - L[i - 1]
            darker = np.minimum(L[i], L[i - 1])
            m = (np.abs(dL) >= 0.1) & (darker < 0.8)
            if m.mean() >= 0.2: ev.append((i / fps, 1 if dL[m].mean() > 0 else -1))
        # 方向相反才算一次翻轉
        flips = [t for k, (t, sgn) in enumerate(ev) if k == 0 or sgn != ev[k - 1][1]]
        worst = max((sum(1 for u in flips if t <= u < t + 1) for t in flips), default=0)
        flash = {'frames': n, 'fps': fps, 'events': len(ev), 'worst_flips_per_sec': worst, 'ok': worst <= 6}

C = A['checks']
def mark(ok): return '✅' if ok else '❌'
t2_auto = C.get('battleAuto') or []
# 打字機一個字 28 ms，字打完才開始算停留時間
t2_fast = [x for x in t2_auto if x['ms'] < 28 * len(x['text']) + max(1100, 500 + 110 * len(x['text'])) - 150]
summary = [
    ('1 字讀得到（T1、C1）', not rows['T1'] and not rows['C1'], f"字太小 {len(rows['T1'])} 處、對比不夠 {len(rows['C1'])} 處"),
    ('2 點擊範圍夠大、不擋東西（P1、P3）', not rows['P1'] and not rows['P3'], f"太小 {len(rows['P1'])} 處、字被按鍵蓋到 {len(rows['P3'])} 處"),
    ('3 選單游標看得到（M1；方向鍵、B 鍵走得通由 e2e 的選單測試負責）', not rows['M1'], f"{len(rows['M1'])} 處"),
    # 戰鬥訊息可以自己往下，但要：停的時間照字數（500 ms＋每字 110 ms，跟 src/ui/widgets.ts 一樣）、而且能關掉計時（XAG 116）
    ('4 對話不會自己消失（T2）', bool(C.get('dialogStays', {}).get('ok')) and bool(C.get('battleManual', {}).get('ok')) and not t2_fast,
     f"地圖對話 30 秒不按鍵{'還在' if C.get('dialogStays', {}).get('ok') else '不見了'}；戰鬥訊息自己往下 {len(t2_auto)} 句，停太短 {len(t2_fast)} 句；"
     f"「等我按」打開時 10 秒{'還在' if C.get('battleManual', {}).get('ok') else '不見了（或沒測到）'}"),
    ('5 沒有危險閃爍、減少動態不晃（MO1、MO2）', bool(flash and flash['ok']) and bool(C.get('reducedMotion', {}).get('ok')),
     f"閃爍：一秒內最多翻轉 {flash['worst_flips_per_sec'] if flash else '—'} 次（上限 6）；減少動態時鏡頭晃 {C.get('reducedMotion', {}).get('shakeSamples', '—')} 次（取樣 {C.get('reducedMotion', {}).get('samples', '—')}）"),
    ('6 切走再回來不丟進度（SV2）', bool(C.get('resume', {}).get('ok')), f"走到 {C.get('resume', {}).get('moved')}，切到背景再開回來在 {C.get('resume', {}).get('back')}"),
]
L = [f"# 遊戲 UX 檢查報告（{A['size']}，{A['when'][:16]}）", '', f"網址：{A['url']}　準則：docs/research/game_ux_guidelines_2026-12-06.md 第三節", '',
     '| 必查 | 結果 | 說明 |', '|---|---|---|']
L += [f'| {a} | {mark(b)} | {c} |' for a, b, c in summary]
L += ['', '## 虛擬按鍵', '', '| 按鍵 | 大小 | 短邊 | 15 mm（XAG）|', '|---|---|---|---|'] + [f'| {a} | {b} | {c} | {d} |' for a, b, c, d in pad_rows]
for key, title in [('T1', '字太小'), ('C1', '對比不夠'), ('P1', '點擊範圍太小'), ('P3', '字被按鍵蓋到'), ('M1', '選單游標')]:
    if rows[key]:
        L += ['', f'## {title}（{len(rows[key])}）', '', '| 畫面 | 字 | 問題 |', '|---|---|---|'] + [f'| {a} | {b} | {c} |' for a, b, c in rows[key][:60]]
if t2_auto:
    L += ['', '## 戰鬥訊息自己往下（不按鍵）', '', '| 訊息 | 停了幾毫秒 | 至少要（打字＋閱讀） |', '|---|---|---|'] + [f"| {x['text'][:30]} | {x['ms']} | {28 * len(x['text']) + max(1100, 500 + 110 * len(x['text']))} |" for x in t2_auto]
L += ['', '## 原始數字', '', '```json', json.dumps({k: v for k, v in C.items() if k != 'flashVideo'} | {'flash': flash}, ensure_ascii=False, indent=1), '```', '',
      '截圖上畫了框的版本是 `框_*.png`：綠框＝字合格、紅框＝不合格、藍框＝虛擬按鍵。']
(D / 'report.md').write_text('\n'.join(L) + '\n')
print('\n'.join(L[:12]))
print('REPORT', D / 'report.md')
# 給 tools/release.py 讀（12/16）：幾條過、哪幾條沒過
print('UX_SUMMARY', f'{sum(1 for _, ok, _ in summary if ok)}/{len(summary)}', ' '.join(a.split()[0] for a, ok, _ in summary if not ok))
