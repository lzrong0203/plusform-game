"""v1.1.17 漁港高草叢的入口（盲測 Codex 四次點名「入口不明顯」，v1.1.15 圖 26）。
地圖格子本來就通：草叢最下面一排接堤防。但畫裡草叢下緣是一條直線，直接撞上高起的水泥堤防，左右又是兩排防風林，
看起來整片被圍住。做法跟 v1.1 颱風準備（tools/storm_props.py）一樣：從遊戲裡現在的地圖（調過色的）裁下草叢下緣＋堤防那一塊，
請 Gemini、Codex「只在草叢和堤防交界畫草梗垂到堤防上、堤防邊緣踩出缺口，其他不動」，生回來縮回原大小，
只取允許範圍、邊緣羽化，存成修補圖；grade_maps.py 調完色以後照 art/picks/map_patches.json 貼上去。
允許範圍會蓋到兩邊防風林的邊（Gemini 畫的草梗垂得比草叢寬，範圍抓太緊會把草梗切斷），所以 build 最後重跑 make_occluders.py，
前景從修補後的地圖重切，前景和地圖才不會對不上。
用法：.venv/bin/python tools/harbor_entrance.py check    → 每張候選的框外色差、改動面積（art/review/v117_harbor/auto.md）
      .venv/bin/python tools/harbor_entrance.py review   → 盲審：Gemini、Codex 看疊回地圖的樣子，順序打亂（review.md）
      .venv/bin/python tools/harbor_entrance.py build    → 照 art/picks/v117_harbor.json 輸出修補圖、寫進 map_patches.json、重跑 grade_maps.py sea_harbor
"""
import json, random, subprocess, sys, tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))
from storm_props import lab  # noqa: E402

ART = Path.home() / 'Projects/plusform-game-media/art'
MEDIA = ART / 'v117/harbor_entrance'
REVIEW = ROOT / 'art/review/v117_harbor'
PATCHES = ROOT / 'art/picks/map_patches.json'
KEY = 'map_sea_harbor'
# 裁切範圍（地圖 2 倍圖的像素，一格 96）：格子 x 10.5–18、y 8.5–14.5，5:4
BOX = (1008, 816, 1728, 1392)
# 允許改的範圍（裁切圖的比例座標 x0, y0, x1, y1）：格子 x 12.55–17.0、y 11.1–13.5，草叢下半、堤防上緣、兩邊防風林的邊
# （第一版抓 x 13–16、y 12–13.3 避開前景方框，Gemini 兩張的草梗都被切斷，12/06 對照圖）
ALLOW = (0.273, 0.433, 0.867, 0.833)
FEATHER = 8


def candidates():
    return sorted((MEDIA / 'gemini').glob('*.png')) + sorted((MEDIA / 'codex').glob('*.png'))


def analyse(path: Path):
    ref = Image.open(MEDIA / 'ref/ref_entrance.png').convert('RGB')
    ed = Image.open(path).convert('RGB').resize(ref.size, Image.LANCZOS)
    A = np.asarray(ref.filter(ImageFilter.GaussianBlur(1.2)), dtype=float)
    B = np.asarray(ed.filter(ImageFilter.GaussianBlur(1.2)), dtype=float)
    de = np.linalg.norm(lab(A) - lab(B), axis=-1)
    H, W = de.shape
    x0, y0, x1, y1 = (int(ALLOW[0] * W), int(ALLOW[1] * H), int(ALLOW[2] * W), int(ALLOW[3] * H))
    allow = np.zeros_like(de, dtype=bool); allow[y0:y1, x0:x1] = True
    outside = float(np.median(de[~allow])); outside_p90 = float(np.percentile(de[~allow], 90))
    # 有變的面積：允許範圍裡色差 > 10 的比例（佔允許範圍）
    area = float(((de > 10) & allow).sum() / allow.sum())
    # 允許範圍的邊上（羽化帶）跟原圖差多少：差太多貼回去會看到一條接縫
    ring = np.zeros_like(allow); ring[y0:y1, x0:x1] = True
    ring[y0 + FEATHER:y1 - FEATHER, x0 + FEATHER:x1 - FEATHER] = False
    seam = float(np.median(de[ring]))
    rect = np.zeros_like(de); rect[y0 + FEATHER:y1 - FEATHER, x0 + FEATHER:x1 - FEATHER] = 255
    alpha = Image.fromarray(rect.astype(np.uint8)).filter(ImageFilter.GaussianBlur(FEATHER / 2))
    over = ed.convert('RGBA'); over.putalpha(alpha)
    # 判定：框外幾乎沒變（中位數 ΔE < 6、九成 < 14），接縫帶 < 8，有改到東西（允許範圍的 8%–90%）
    ok = outside < 6 and outside_p90 < 14 and seam < 8 and 0.08 <= area <= 0.90
    r = {'file': str(path.relative_to(MEDIA)), 'outside_median': round(outside, 1), 'outside_p90': round(outside_p90, 1),
         'seam': round(seam, 1), 'area': round(area, 3), 'ok': ok}
    return r, ref, ed, over


def composite(ref, over):
    comp = ref.convert('RGBA'); comp.alpha_composite(over); return comp.convert('RGB')


def check():
    REVIEW.mkdir(parents=True, exist_ok=True); (MEDIA / 'review').mkdir(exist_ok=True)
    lines = ['# v1.1.17 漁港高草叢入口：程式檢查（tools/harbor_entrance.py check）', '',
             '框外色差：允許改的範圍外面，跟遊戲裡現在的地圖比 ΔE（中位數、九成），生圖整張重畫、偏色、挪位置時會變大。',
             '接縫帶：允許範圍最外圈 8 像素（羽化的地方）的色差中位數。改動面積：允許範圍裡色差 > 10 的比例。', '',
             '| 候選 | 框外色差（中位數／九成） | 接縫帶 | 改動面積 | 過 |', '|---|---|---|---|---|']
    for p in candidates():
        r, ref, ed, over = analyse(p)
        S = 2; w, h = ref.size  # 對照圖：原圖｜生回來的｜只取允許範圍貼回去（放媒體資料夾，不進 git）
        sheet = Image.new('RGB', (w * 3 * S + 20, h * S), 'white')
        for k, im in enumerate([ref, ed, composite(ref, over)]):
            sheet.paste(im.resize((w * S, h * S), Image.LANCZOS), (k * (w * S + 10), 0))
        sheet.save(MEDIA / 'review' / f'cmp_{p.parent.name}_{p.stem}.jpg', quality=85)
        lines.append(f"| {r['file']} | {r['outside_median']}／{r['outside_p90']} | {r['seam']} | {r['area']:.0%} | {'✓' if r['ok'] else '✗'} |")
    (REVIEW / 'auto.md').write_text('\n'.join(lines) + '\n')
    print('\n'.join(lines))


PROMPT = """You are reviewing art for an original hand-painted Taiwanese countryside RPG (gouache/watercolor map seen from a high top-down three-quarter angle).
Image 1 is a small piece of the ORIGINAL map: a patch of tall grass (where wild creatures can be found) between two rows of casuarina trees, above a raised grey concrete seawall slab. Players walk on the slab. Playtesters said they could not tell the tall grass can be entered from the slab.
The other images are candidates: the same piece after an artist repainted only the line where the grass meets the slab, to show a way in. Players see it on a phone, quite small.
The candidates are labelled in order: {labels}.
For each candidate give scores 1–5:
- seamless: does the repainted part look painted by the same hand in the same pass as the rest (brush texture, palette, light, edges), with no visible seam, colour shift or pasted-on rectangle? 5 = cannot tell it was repainted.
- readable: at small phone size, is it immediately clear that you can walk from the grey slab into the tall grass here? 5 = obvious at a glance.
- natural: is it believable and well drawn (sensible perspective, no glitches, melted shapes or floating bits)? 5 = convincing.
List concrete problems (short), and pick the single best candidate.
Answer in Traditional Chinese (Taiwan) for the problems text."""


def review():
    from art_review import codex_review, gemini_review
    from storm_review import schema
    REVIEW.mkdir(parents=True, exist_ok=True)
    sch = REVIEW / 'schema.json'; sch.write_text(json.dumps(schema(), ensure_ascii=False, indent=1) + '\n')
    cands = [p for p in candidates() if analyse(p)[0]['ok']]
    order = cands[:]; random.Random(1206).shuffle(order)
    labels = [chr(65 + i) for i in range(len(order))]
    with tempfile.TemporaryDirectory() as d:
        imgs = []
        for i, p in enumerate(order):
            r, ref, ed, over = analyse(p)
            f = Path(d) / f'{i + 2}_{labels[i]}.png'; composite(ref, over).resize((ref.width * 2, ref.height * 2), Image.LANCZOS).save(f); imgs.append(f)
        f0 = Path(d) / '1_original.png'; ref.resize((ref.width * 2, ref.height * 2), Image.LANCZOS).save(f0)
        prompt = PROMPT.format(labels=', '.join(f'image {i + 2} = {l}' for i, l in enumerate(labels)))
        res = {who: fn(prompt, [f0, *imgs], sch) for who, fn in (('gemini', gemini_review), ('codex', codex_review))}
    key = {l: str(p.relative_to(MEDIA)) for l, p in zip(labels, order)}
    (REVIEW / 'review.json').write_text(json.dumps({'labels': key, **res}, ensure_ascii=False, indent=1) + '\n')
    lines = ['# v1.1.17 漁港高草叢入口：盲審（tools/harbor_entrance.py review）', '',
             '第 1 張是遊戲裡現在的地圖那一塊，後面是程式檢查過的候選貼回去的樣子，順序打亂、只標字母。分數 1–5：看不出重畫（seamless）、手機上一眼看出走得進去（readable）、像真的（natural）。', '',
             '| 候選 | 檔案 | Gemini（無縫／看懂／像真的） | Codex（無縫／看懂／像真的） |', '|---|---|---|---|']
    for l in labels:
        def sc(who):
            c = next((c for c in res[who].get('candidates', []) if c.get('label') == l), None)
            return f"{c['seamless']}／{c['readable']}／{c['natural']}" if c else '—'
        lines.append(f'| {l} | {key[l]} | {sc("gemini")} | {sc("codex")} |')
    for who in ('gemini', 'codex'):
        lines += ['', f"{who} 選 {res[who].get('best', '—')}：{res[who].get('why', res[who].get('error', ''))}"]
        for c in res[who].get('candidates', []):
            lines.append(f"- {c.get('label')}：{c.get('problems', '')}")
    (REVIEW / 'review.md').write_text('\n'.join(lines) + '\n')
    print('\n'.join(lines))


def build():
    pick = json.loads((ROOT / 'art/picks/v117_harbor.json').read_text())
    r, ref, ed, over = analyse(MEDIA / pick['file'])
    out = MEDIA / 'patch_entrance.png'
    over.save(out, optimize=True)
    patches = json.loads(PATCHES.read_text()) if PATCHES.exists() else {}
    patches[KEY] = [{'file': str(out.relative_to(ART)), 'x': BOX[0], 'y': BOX[1], 'why': 'v1.1.17 漁港高草叢入口（tools/harbor_entrance.py）'}]
    PATCHES.write_text(json.dumps(patches, ensure_ascii=False, indent=1) + '\n')
    print('PATCH_BUILT', pick['file'], '✓' if r['ok'] else '✗', out)
    subprocess.run([sys.executable, str(ROOT / 'tools/grade_maps.py'), 'sea_harbor'], check=True)
    subprocess.run([sys.executable, str(ROOT / 'tools/make_occluders.py')], check=True)
    subprocess.run([sys.executable, str(ROOT / 'tools/build_manifest.py')], check=True)


if __name__ == '__main__':
    {'check': check, 'review': review, 'build': build}[sys.argv[1]]()
