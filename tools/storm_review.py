"""v1.1 颱風準備貼圖的盲審（tools/storm_props.py 的候選）：每樣東西一題，Gemini、Codex 都審。
附圖第 1 張是地圖原圖那一塊，後面是候選疊回地圖的樣子（跟遊戲裡一樣），順序打亂、只標 A、B、C，不說誰畫的。
問三件事：看不看得出是後來貼上去的、手機上一眼看不看得出「釘了木板／綁了繩子」、像不像真的。
用法：.venv/bin/python tools/storm_review.py   結果：art/review/v11_storm/review_<東西>.json、review.md
"""
import json, random, sys, tempfile
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))
from art_review import codex_review, gemini_review  # noqa: E402
from storm_props import NAMES, analyse, candidates  # noqa: E402

REVIEW = ROOT / 'art/review/v11_storm'
SCHEMA = REVIEW / 'schema.json'
WHAT = {
    'window': 'two wooden planks nailed across a window (typhoon preparation)',
    'bench_l': 'a hemp rope tying down a wooden bench under a banyan tree (typhoon preparation)',
    'bench_r': 'a hemp rope tying down a wooden bench under a banyan tree (typhoon preparation)',
    'post': 'a hemp rope tying a wooden sign board to its post (typhoon preparation)',
}
PROMPT = """You are reviewing art for an original hand-painted Taiwanese countryside RPG (gouache/watercolor map seen from a high top-down three-quarter angle).
Image 1 is a small piece of the ORIGINAL map painting. The other images are candidates: the same piece of map after an artist painted in {what}. In the game the change is laid on top of the map, and players see it on a phone, quite small.
The candidates are labelled in order: {labels}.
For each candidate give scores 1–5:
- seamless: does the new part look painted by the same hand in the same pass as the rest of the map (brush texture, palette, light, edges), with no visible seam, colour shift or pasted-on look? 5 = cannot tell it was added.
- readable: at small phone size, is it immediately clear what was done ({what})? 5 = obvious at a glance.
- natural: is it believable and well drawn (sensible placement, perspective, physics, no glitches or melted shapes)? 5 = convincing.
List concrete problems (short), and pick the single best candidate.
Answer in Traditional Chinese (Taiwan) for the problems text."""


def schema():
    cand = {'type': 'object', 'additionalProperties': False, 'required': ['label', 'seamless', 'readable', 'natural', 'problems'],
            'properties': {'label': {'type': 'string'}, 'seamless': {'type': 'integer'}, 'readable': {'type': 'integer'},
                           'natural': {'type': 'integer'}, 'problems': {'type': 'string'}}}
    return {'type': 'object', 'additionalProperties': False, 'required': ['candidates', 'best', 'why'],
            'properties': {'candidates': {'type': 'array', 'items': cand}, 'best': {'type': 'string'}, 'why': {'type': 'string'}}}


def main():
    SCHEMA.write_text(json.dumps(schema(), ensure_ascii=False, indent=1) + '\n')
    lines = ['# v1.1 颱風準備貼圖：盲審（tools/storm_review.py）', '',
             '每樣東西一題：第 1 張是地圖原圖，後面是候選疊回地圖的樣子，順序打亂、只標字母。分數 1–5：看不出貼上去（seamless）、手機上一眼看懂（readable）、像真的（natural）。', '']
    rng = random.Random(1205)
    for name in NAMES:
        cands = candidates(name)
        order = cands[:]; rng.shuffle(order)
        labels = [chr(65 + i) for i in range(len(order))]
        with tempfile.TemporaryDirectory() as d:
            imgs = []
            for i, p in enumerate(order):
                r, ref, ed, over = analyse(name, p)
                comp = ref.convert('RGBA'); comp.alpha_composite(over)
                f = Path(d) / f'{i + 2}_{labels[i]}.png'; comp.convert('RGB').resize((ref.width * 3, ref.height * 3), Image.LANCZOS).save(f); imgs.append(f)
            f0 = Path(d) / '1_original.png'; ref.convert('RGB').resize((ref.width * 3, ref.height * 3), Image.LANCZOS).save(f0)
            prompt = PROMPT.format(what=WHAT[name], labels=', '.join(f'image {i + 2} = {l}' for i, l in enumerate(labels)))
            res = {}
            for who, fn in (('gemini', gemini_review), ('codex', codex_review)):
                res[who] = fn(prompt, [f0, *imgs], SCHEMA)
        key = {l: str(p.relative_to(p.parents[1])) for l, p in zip(labels, order)}
        out = {'labels': key, **res}
        (REVIEW / f'review_{name}.json').write_text(json.dumps(out, ensure_ascii=False, indent=1) + '\n')
        lines += [f'## {name}', '', '| 候選 | 檔案 | Gemini（無縫／看懂／像真的） | Codex（無縫／看懂／像真的） |', '|---|---|---|---|']
        for l in labels:
            def sc(who):
                c = next((c for c in res[who].get('candidates', []) if c.get('label') == l), None)
                return f"{c['seamless']}／{c['readable']}／{c['natural']}" if c else '—'
            lines.append(f'| {l} | {key[l]} | {sc("gemini")} | {sc("codex")} |')
        lines += ['', f"Gemini 選 {res['gemini'].get('best', '—')}：{res['gemini'].get('why', res['gemini'].get('error', ''))}",
                  f"Codex 選 {res['codex'].get('best', '—')}：{res['codex'].get('why', res['codex'].get('error', ''))}", '']
        print('REVIEWED', name, 'gemini', res['gemini'].get('best'), 'codex', res['codex'].get('best'))
    (REVIEW / 'review.md').write_text('\n'.join(lines) + '\n')


if __name__ == '__main__':
    main()
