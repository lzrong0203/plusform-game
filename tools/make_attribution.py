"""從 art/picks/<round>.json 與審圖結果產生 ATTRIBUTION.md 的素材表（每次換圖後重跑，把輸出貼進 ATTRIBUTION.md 對應的那一節）。
用法：.venv/bin/python tools/make_attribution.py styletest|v01"""
import json, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
rnd = sys.argv[1] if len(sys.argv) > 1 else 'styletest'
picks = json.loads((ROOT / 'art/picks' / f'{rnd}.json').read_text())
TOOL = {'gemini': 'Gemini Nano Banana Pro（gemini-3-pro-image，2K）', 'codex': 'Codex（codex exec 內建生圖工具）'}
ASSET = {'map': '地圖', 'battlebg': '戰鬥背景', 'hero': '主角三視圖', 'cat': '橘貓三視圖', 'monster': '旺來仔（鳳梨小獸）'}
OUTF = {'map': 'map.png', 'battlebg': 'battlebg.png', 'hero': 'hero_front/side/back.png', 'cat': 'cat_front/side/back.png、cat_battle_back/front.png', 'monster': 'wanglai_front.png'}
def review_score(src, stem):
    rv = ROOT / 'art/review' / rnd / f"{src}__{stem}.json"
    if not rv.exists(): return '—'
    r = json.loads(rv.read_text())
    ks = ('matches_brief', 'style_fit', 'game_ready', 'appeal')
    avg = lambda v: f"{sum(v[k] for k in ks) / 4:.2f}" if v and all(k in v for k in ks) else '—'
    return f"{avg(r.get('gemini'))}／{avg(r.get('codex'))}"


if 'sets' not in picks:  # v01 起：畫風定案後，一輪一個來源
    src = picks['source']
    WHO = 'Claude（照三道檢核挑；畫風由 Steve 挑）'
    rows = [(f'{k}.png', '地圖', f) for k, f in picks['maps'].items()]
    rows += [(f'{k}.png', '戰鬥背景', f) for k, f in picks['battlebg'].items()]
    rows += [(f'{k}.png', '島獸', f) for k, (f, _) in picks['monsters'].items()]
    rows += [('、'.join(f'{n}.png' for n in picks['npcs']['names']), '村民四人（一張切開）', picks['npcs']['file'])]
    if 'title' in picks: rows.append(('title.png', '標題插畫', picks['title']))
    lines = [f'### {rnd}（2026-12-04，畫風定案：繪本風・Codex 畫）', '',
             '| 遊戲裡的檔案（public/assets/game/） | 素材 | 生成工具 | 原始候選圖 | 提示詞 | 誰挑的 | 盲審分數（Gemini／Codex） |', '|---|---|---|---|---|---|---|']
    for out, what, f in rows:
        stem = Path(f).stem
        lines.append(f"| {out} | {what} | {TOOL[src]}，風格參考圖是畫風實測選中的 Codex 主角與地圖 | plusform-game-media/art/{rnd}/{src}/{f} | art/prompts/{rnd}/{stem}_body.txt＋_style_ehon.txt（Codex 實際送出的完整提示：art/prompts/v01/codex/） | {WHO} | {review_score(src, stem)} |")
    lines.append('| map_village.png、battlebg_field.png、hero_*.png、cat_*.png、wanglai_front.png | 村子地圖、田野戰鬥背景、主角、橘貓、旺來仔 | 同 styletest 的「繪本風・Codex 畫」那套（直接沿用） | 見上一節 | 見上一節 | Steve 選畫風 | 見上一節 |')
    print('\n'.join(lines))
    raise SystemExit

lines = [f'### {rnd}（2026-12-04）', '',
         '| 遊戲裡的檔案 | 素材 | 生成工具 | 原始候選圖 | 提示詞 | 誰挑的 | 盲審分數（Gemini／Codex） |', '|---|---|---|---|---|---|---|']
for s in picks['sets']:
    for a, f in s['picks'].items():
        style = s['style']
        rv = ROOT / 'art/review' / rnd / f"{s['source']}__{Path(f).stem}.json"
        sc = '—'
        if rv.exists():
            r = json.loads(rv.read_text())
            def avg(v):
                ks = ('matches_brief', 'style_fit', 'game_ready', 'appeal')
                return f"{sum(v[k] for k in ks) / 4:.2f}" if v and all(k in v for k in ks) else '—'
            sc = f"{avg(r.get('gemini'))}／{avg(r.get('codex'))}"
        prompt = f'art/prompts/{rnd}/{a}_body.txt＋_style_{style}.txt' + ('（Codex 實際送出的完整提示：art/prompts/styletest/codex/）' if s['source'] == 'codex' else '')
        lines.append(f"| public/assets/{rnd}/{s['key']}/{OUTF[a]} | {ASSET[a]}（{s['label']}） | {TOOL[s['source']]} | plusform-game-media/art/{rnd}/{s['source']}/{f} | {prompt} | Claude（照三道檢核挑；畫風由 Steve 挑） | {sc} |")
print('\n'.join(lines))
