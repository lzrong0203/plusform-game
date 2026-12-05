"""候選圖三道檢核（2026-12-04，Steve：「也可以用 codex 生圖，看看哪一個好，圖好不好你要有檢核機制」）。
1. 程式自動檢查（tools/art_check.py）：去背、主體塊數、像素格子、地圖對不對得上格子。
2. 盲審：Gemini 與 Codex 都審每一張，不告訴它是誰畫的，照 art/review/rubric.md 打分、回 JSON（art/review/schema.json）。
   兩家都審，是為了不讓「自己畫自己評」；同一張圖兩家的分數並列。
3. Claude 自己看：summary 只是幫忙排序，入選與理由寫進 art/review/<round>/picks.md 與 ATTRIBUTION。

用法：.venv/bin/python tools/art_review.py <round>   例：styletest、v01
  畫風實測：~/Projects/plusform-game-media/art/styletest/{gemini,codex}/<素材>_<畫風>[_n].png，提示在 art/prompts/styletest/<素材>_body.txt
  定案以後（v01 起，畫風固定繪本風）：<round>/codex/<種類>_<名字>.png（map_bamboo、mon_kite、npcs…），提示在 art/prompts/<round>/<檔名>_body.txt
  畫風在 _style_<畫風>.txt；地圖對照的格子 JSON 用 art.map 等於檔名的那張，配置參考圖是 <round>/<地圖 id>_guide.png
  結果：art/review/<round>/<來源>__<檔名>.json（每張一份，已審過的不重審），art/review/<round>/summary.md
"""
import json, os, re, subprocess, sys, tempfile, concurrent.futures as cf
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
YT = Path(os.environ.get('YT_PROJ', Path.home() / 'Projects/youtube_proj'))
MEDIA = Path.home() / 'Projects/plusform-game-media/art'
sys.path.insert(0, str(ROOT / 'tools'))
import art_check  # noqa: E402

KIND = {
    'monster': ('a single creature illustration, used as the battle sprite (background will be removed)', 1),
    'hero': ('a character turnaround sheet with exactly three views (front, side, back); the views will be cut apart and used as a paper-doll sprite', 3),
    'cat': ('a companion-animal turnaround sheet with exactly three views (front, side, back); the views will be cut apart and used as a paper-doll sprite', 3),
    'map': ('a full top-down game map background that must follow the attached layout plan (the SECOND attached image) tile for tile', 0),
    'battlebg': ('a battle-screen background painting (side view) with an open, uncluttered lower area where two creatures stand', 0),
    'title': ('a title-screen illustration for the game; the upper-middle sky must stay calm and fairly plain because the game logo will be placed there', 0),
    'npcs': ('a character sheet with four different villagers standing side by side, each in full-body front view; each will be cut out and used as a small map sprite', 4),
    'npc': ('a single villager in full-body front view on a white background; it will be cut out and used as a small map sprite', 1),
    'back': ('a single character in full-body BACK view on a white background; it will be cut out and placed in a cutscene beside the main character seen from behind. The SECOND attached image is the same character from the front (identity reference: it must clearly be the same person); the THIRD is the main character from behind (match its style, scale and back-view framing)', 1),
    'walk': ("a walk-cycle sheet: exactly four poses of the same character in ONE direction (standing, step, passing, step), to be cut apart and played in a loop as the walking animation of a small map sprite. The SECOND attached image is the existing character model sheet: the character must match it exactly (face, hair, outfit, colors, proportions, painting style). Check that all four poses face the direction the brief asks for, the legs clearly show a walk at small size, and the poses share one scale and one foot baseline so the animation will not jitter", 4),
    'ill': ("a full-screen story-card illustration (16:9) shown at an emotional moment of the story; a dialogue box will cover the bottom quarter. The SECOND attached image is the game's title illustration: it must look like the same artist painted both, and the characters (girl in a yellow raincoat, orange tabby cat, grandma, the boy) must match. It must NOT contain any dark band, bar or frame", 0),
    'diary': ("one page of a child's summer-homework picture diary (the drawing area will be cropped and shown in the game). The SECOND attached image is an earlier page of the same diary: it must look like the same child drew both. It must look genuinely drawn by a child, not by an adult imitating a child", 0),
    'prop': ('a single puzzle object on a white background; it will be cut out and laid on top of the top-down map at the spot shown in the SECOND attached image (that image is the map, for style, angle and scale only)', 1),
}
PREFIX = {'back': 'back', 'map': 'map', 'battlebg': 'battlebg', 'mon': 'monster', 'npcs': 'npcs', 'npc': 'npc', 'title': 'title', 'prop': 'prop'}


def parse(name, rnd='styletest'):
    """回傳（素材種類、畫風、提示檔名）"""
    if rnd == 'styletest':
        m = re.match(r'([a-z]+)_(ehon|pixel)(?:_([a-z0-9]+))?\.png$', name)
        return (m.group(1), m.group(2), m.group(1)) if m and m.group(1) in KIND else (None, None, None)
    m = re.match(r'(map|battlebg|mon|npcs|npc|title|prop)(?:_([a-z_]+?))?(?:_v\d+)?(?:_\d+)?\.png$', name)
    # v10：人物背面（ming_back）。參考圖：ref/<人>_ref.png（正面）、ref/hero_back_ref.png
    if not m and re.match(r'[a-z]+_back(?:_\d+)?\.png$', name): return 'back', 'sprite', re.sub(r'_\d+$', '', name[:-4])
    # v10：第五張作業（diary/ 底下）。畫風 _style_kid5.txt，參考圖 ref/diary_mountain_ref.png（第四張）
    # v10：插畫卡（ill/ 底下）。畫風 _style_ill.txt，參考圖 ref/title_ref.png
    if not m and re.match(r'ill_[a-z]+(?:_\d+)?\.png$', name): return 'ill', 'ill', re.sub(r'_\d+$', '', name[:-4])
    # v11：走路動畫（hero_walk_front…）。畫風 _style_sprite.txt，參考圖 ref/<hero|cat>_ref.png（原本的三視圖）
    if not m and re.match(r'(hero|cat)_walk_(front|side|back)(?:_\d+)?\.png$', name): return 'walk', 'sprite', re.sub(r'_\d+$', '', name[:-4])
    if not m and re.match(r'diary_[a-z]+(?:_\d+)?\.png$', name): return 'diary', 'kid5', re.sub(r'_\d+$', '', name[:-4])
    if not m: return (None, None, None)
    # v06 起：擋路的物件（prop_*）畫風另寫在 _style_prop.txt；Gemini 一次兩張的檔名尾巴 _1、_2 不算提示檔名
    body = re.sub(r'_\d+$', '', name[:-4].split('_v')[0])
    return PREFIX[m.group(1)], 'prop' if m.group(1) == 'prop' else 'ehon', body


def map_json(stem, rnd):
    if rnd == 'styletest': return ROOT / 'src/data/maps/village_road.json'
    for f in (ROOT / 'src/data/maps').glob('*.json'):
        if json.loads(f.read_text()).get('art', {}).get('map') == stem: return f
    raise SystemExit(f'找不到 art.map 是 {stem} 的地圖 JSON')


def prompt_for(rnd, asset, style, body=None):
    P = ROOT / 'art/prompts' / rnd
    brief = (P / f'{body or asset}_body.txt').read_text().strip()
    style_txt = (P / f'_style_{style}.txt').read_text().strip()
    extra = 'The second attached image is the flat color-block layout plan; check that every element is in the same place and size.' if asset == 'map' else ''
    r = (ROOT / 'art/review/rubric.md').read_text()
    return r.replace('{KIND}', KIND[asset][0]).replace('{STYLE}', style_txt).replace('{BRIEF}', brief).replace('{EXTRA}', extra)


def auto(path, asset, style, rnd, body=None):
    import io, contextlib
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        if asset in ('monster', 'hero', 'cat', 'walk'):
            art_check.check_sprite(str(path), KIND[asset][1])
            if style == 'pixel': art_check.check_pixel(str(path))
        elif asset == 'map':
            art_check.check_map(str(path), str(map_json(body or path.stem, rnd)), str(MEDIA / rnd / 'check' / (path.stem + f'.{path.parent.name}.overlay.png')))
        elif asset in ('npcs', 'npc', 'prop', 'back'):
            art_check.check_sprite(str(path), KIND[asset][1])
        elif style == 'pixel':
            art_check.check_pixel(str(path))
    return [json.loads(l[10:]) for l in buf.getvalue().splitlines() if l.startswith('ART_CHECK ')]


def gemini_review(prompt, imgs, schema=None):
    with tempfile.NamedTemporaryFile('w', suffix='.txt', delete=False) as f:
        f.write(prompt); pf = f.name
    r = subprocess.run([str(YT / '.venv/bin/python'), str(YT / 'motion/tools/gemini_vision.py'), '--json', '--model', 'gemini-flash-latest', '--schema', str(schema or ROOT / 'art/review/schema.json'), '--prompt-file', pf, *map(str, imgs)],
                       capture_output=True, text=True, timeout=900)
    os.unlink(pf)
    txt = r.stdout.strip()
    try:
        j = json.loads(txt[txt.index('{'):txt.rindex('}') + 1])
    except Exception:
        return {'error': (r.stderr or txt)[-600:]}
    j['_model'] = (r.stderr.strip().split()[-1] if r.stderr.strip() else '')
    return j


def codex_review(prompt, imgs, schema=None):
    with tempfile.TemporaryDirectory() as d:
        out = Path(d) / 'out.json'
        args = ['codex', 'exec', '--sandbox', 'read-only', '--skip-git-repo-check', '--ephemeral', '-C', d,
                '-c', 'web_search="disabled"', '--disable', 'browser_use', '--disable', 'browser_use_external', '--disable', 'in_app_browser',
                '--disable', 'computer_use', '--disable', 'apps', '--disable', 'plugins', '--disable', 'image_generation',
                '--output-schema', str(schema or ROOT / 'art/review/schema.json'), '-o', str(out),
                prompt + '\n\nDo not read files or run commands; just look at the attached image(s) and answer.']
        for i in imgs: args += ['-i', str(i)]
        r = subprocess.run(['nice', '-n', '10', *args], stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=1200)
        try:
            return json.loads(out.read_text())
        except Exception:
            return {'error': (r.stdout + r.stderr)[-600:]}


KEYS = ('matches_brief', 'style_fit', 'game_ready', 'appeal')


def score(rv):
    if not rv or 'error' in rv or not all(isinstance(rv.get(k), (int, float)) for k in KEYS): return None
    return round(sum(rv[k] for k in ('matches_brief', 'style_fit', 'game_ready', 'appeal')) / 4, 2)


def main(rnd):
    outdir = ROOT / 'art/review' / rnd; outdir.mkdir(parents=True, exist_ok=True)
    (MEDIA / rnd / 'check').mkdir(parents=True, exist_ok=True)
    def guide(rec):
        if rnd == 'styletest': return MEDIA / rnd / 'village_road_guide.png'
        return MEDIA / rnd / (map_json(rec['body'], rnd).stem + '_guide.png')
    jobs = []
    for src in ('gemini', 'codex', 'diary/gemini', 'diary/codex', 'ill/gemini', 'ill/codex', 'props/gemini', 'props/codex'):
        for p in sorted((MEDIA / rnd / src).glob('*.png')) if (MEDIA / rnd / src).exists() else []:
            asset, style, body = parse(p.name, rnd)
            if not asset: continue
            jobs.append((src, p, asset, style, body))
    results = {}
    for src, p, asset, style, body in jobs:
        f = outdir / f"{src.split('/')[-1]}__{p.stem}.json"
        results[f] = json.loads(f.read_text()) if f.exists() else {'source': src.split('/')[-1], 'file': str(p.relative_to(MEDIA)), 'asset': asset, 'style': style, 'body': body}
        if 'auto' not in results[f]: results[f]['auto'] = auto(p, asset, style, rnd, body)

    def run(which, f, rec):
        imgs = [MEDIA / rec['file']] + ([guide(rec)] if rec['asset'] == 'map' else [])
        if rec['asset'] == 'prop':  # 放的位置那一塊地圖：prop_spring_dry → ref/ref_spring_spot.png
            imgs.append(MEDIA / rnd / 'ref' / f"ref_{rec['body'].split('_')[1]}_spot.png")
        if rec['asset'] == 'ill':
            imgs.append(MEDIA / rnd / 'ref' / 'title_ref.png')
        if rec['asset'] == 'walk':
            imgs.append(MEDIA / rnd / 'ref' / f"{rec['body'].split('_')[0]}_ref.png")
        if rec['asset'] == 'diary':
            imgs.append(MEDIA / rnd / 'ref' / 'diary_mountain_ref.png')
        if rec['asset'] == 'back':
            imgs += [MEDIA / rnd / 'ref' / f"{rec['body'].split('_')[0]}_ref.png", MEDIA / rnd / 'ref' / 'hero_back_ref.png']
        pr = prompt_for(rnd, rec['asset'], rec['style'], rec.get('body'))
        return which, f, (gemini_review if which == 'gemini' else codex_review)(pr, imgs)

    todo = [(w, f, r) for f, r in results.items() for w in ('gemini', 'codex') if score(r.get(w)) is None]
    print(f'REVIEW {len(results)} 張，要審 {len(todo)} 次', flush=True)
    with cf.ThreadPoolExecutor(3) as gpool, cf.ThreadPoolExecutor(2) as cpool:
        futs = [(gpool if w == 'gemini' else cpool).submit(run, w, f, r) for w, f, r in todo]
        for fu in cf.as_completed(futs):
            try:
                w, f, rv = fu.result()
            except Exception as e:
                print('REVIEW_FAIL', e, flush=True); continue
            results[f][w] = rv
            f.write_text(json.dumps(results[f], ensure_ascii=False, indent=1))
            print('REVIEWED', w, f.name, score(rv), rv.get('verdict'), (rv.get('one_line') or rv.get('error', ''))[:80], flush=True)
    for f, r in results.items(): f.write_text(json.dumps(r, ensure_ascii=False, indent=1))
    # summary
    lines = [f'# {rnd} 候選圖檢核', '', '分數＝符合提示、畫風、能直接用、吸引力四項平均（1–5）。G＝Gemini 審、C＝Codex 審；審的人不知道是誰畫的。',
             '自動檢查：✓ 過、✗ 沒過（原因附後）。字／logo、像現有作品（high）任何一家抓到就列出來。', '']
    for asset in KIND:
        rows = [(f, r) for f, r in results.items() if r['asset'] == asset]
        if not rows: continue
        lines += [f'## {asset}', '', '| 候選 | 畫的人 | 自動檢查 | G 分 | C 分 | G 判定 | C 判定 | 紅旗 | 摘要 |', '|---|---|---|---|---|---|---|---|---|']
        def key(fr):
            g, c = score(fr[1].get('gemini')), score(fr[1].get('codex'))
            return -((g or 0) + (c or 0))
        for f, r in sorted(rows, key=key):
            au = r.get('auto', [])
            aok = '✓' if all(a['pass'] for a in au) else '✗ ' + '；'.join(x for a in au for x in a['reasons'])[:120]
            extra = []
            for a in au:
                if a['kind'] == 'pixel': extra.append(f"格線 {a['on_grid']:.0%}")
                if a['kind'] == 'map': extra.append(f"對格 {a['tile_match']:.0%}、錯位 {a['hard_flips']}")
            if extra: aok += '（' + '，'.join(extra) + '）'
            flags = []
            for w in ('gemini', 'codex'):
                v = r.get(w) or {}
                if v.get('has_text_or_logo'): flags.append(f'{w[0].upper()}:有字')
                if v.get('originality_risk') in ('medium', 'high'): flags.append(f"{w[0].upper()}:像{v.get('resembles') or '現有作品'}({v['originality_risk']})")
            g, c = r.get('gemini') or {}, r.get('codex') or {}
            one = (g.get('one_line') or '') + (' ／ ' + c['one_line'] if c.get('one_line') else '')
            lines.append(f"| {Path(r['file']).stem if rnd != 'styletest' else r['style'] + ' ' + Path(r['file']).stem} | {r['source']} | {aok} | {score(g) or '—'} | {score(c) or '—'} | {g.get('verdict', '—')} | {c.get('verdict', '—')} | {'、'.join(flags) or ''} | {one.replace('|', '／')[:160]} |")
        lines.append('')
    (outdir / 'summary.md').write_text('\n'.join(lines), encoding='utf-8')
    print('SUMMARY', outdir / 'summary.md')


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'styletest')
