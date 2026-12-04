"""把遊戲裡全部的對話整理成一份 Markdown，給 AI 試玩員（Codex）讀（v0.5 起用程式產生，v0.3 以前是手改）。
用法：python3 tools/dump_dialogue.py v0.5 > docs/research/dialogue_v05.md
來源：src/data/scripts.json（照檔案裡的順序）、地圖的互動點、對手的台詞、作業頁、結尾。過場用一句括號描述（沒有字的動畫）。"""
import json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ver = sys.argv[1] if len(sys.argv) > 1 else 'v?'
S = json.loads((ROOT / 'src/data/scripts.json').read_text())['scripts']
CUT = {
    'wind': '一陣會轉圈的怪風捲過來，把主角攤在門口的暑假作業吹上天，大部分飛走',
    'pages': '撿到的作業並排攤開，角落的漩渦一張一張浮出來、跳一下，圖慢慢變淡，只剩漩渦清楚',
    'peek': '旁邊的高草叢晃一下，露出島獸的葉子和眼睛，又縮回去',
    'night': '天黑了，阿嬤家的門和窗戶亮著燈',
    'tv': '客廳的電視滑進畫面：颱風的路徑一直轉，下面跑馬燈',
    'swirl': '窗戶旁邊一團小小的風探頭偷看，轉的方向跟電視上的颱風一樣',
    'chase': '阿橘追出去，被一陣風吹回來撞到門',
    'summit_look': '山頂上，一小團風在轉',
    'ming_catch': '阿明衝過去，用好紙傘把小風罩住；風縮成一小團，打了兩次雷',
    'ming_release': '阿明把傘拿起來，小風一溜煙飛走',
    'summit_back': '阿明走回來，站到旁邊的小平台讓路',
    'bell_wind': '鏡頭移到警鐘：一小團風纏在繩子上，一拉，鐘噹噹響兩下',
}
kid = dict(re.findall(r"(page\d+): '([^']*)'", (ROOT / 'src/ui/page.ts').read_text()))
items = {i['id']: i['name'] for i in json.loads((ROOT / 'src/data/items.json').read_text())['items']} if (ROOT / 'src/data/items.json').exists() else {}

out = [f'# 遊戲裡全部的對話（{ver} 試玩版）', '', '## 劇情腳本（照腳本檔的順序，大約是遊戲進行的順序）', '']
for sid, steps in S.items():
    for st in steps:
        if 'say' in st and 'page' not in st:
            out += [f'[{sid}] {l}' for l in st['say']]
        elif 'page' in st:
            out.append(f'[{sid}] （畫面攤開一張作業：{st["page"]}）')
            out += [f'[{sid}] {l}' for l in st['say']]
        elif 'cutscene' in st:
            out.append(f'[{sid}] （沒有字的小過場：{CUT.get(st["cutscene"], st["cutscene"])}）')
        elif 'choose' in st:
            out.append(f'[{sid}] （問玩家）{st["choose"]}　選項：' + '／'.join(o['label'] for o in st['options']))
        elif 'shop' in st:
            out.append(f'[{sid}] （開店：' + '、'.join(items.get(i, i) for i in st['shop']) + '）')
        elif 'give' in st and not st.get('quiet'):
            out.append(f'[{sid}] 拿到了{items.get(st["give"], st["give"])} ×{st.get("n", 1)}')
        elif 'help' in st:
            out.append(f'[{sid}] （地圖上幫忙的動畫：{st["help"]}，由 {st["by"]} 來）')
        elif 'battle' in st:
            out.append(f'[{sid}] （開始對戰：{st["battle"]}）')
        elif 'goto' in st:
            out.append(f'[{sid}] （換到地圖 {st["goto"]}）')
        elif 'ending' in st:
            out.append(f'[{sid}] （結尾畫面，見最後一節）')

out += ['', '## 地圖上可以調查的東西', '']
for f in sorted((ROOT / 'src/data/maps').glob('*.json')):
    m = json.loads(f.read_text())
    for it in m.get('interactions', []):
        if it.get('text'): out.append(f'[{m["id"]} ({it["x"]},{it["y"]})] ' + '／'.join(it['text']))
    for o in m.get('obstacles', []):
        if o.get('text'): out.append(f'[{m["id"]} 擋路的東西] ' + '／'.join(o['text']))

out += ['', '## 對手的台詞', '']
for t in json.loads((ROOT / 'src/data/trainers.json').read_text())['trainers']:
    for k in ('intro', 'lose', 'win'):
        if t.get(k): out.append(f'[{t["id"]} {k}] ' + '／'.join(t[k] if isinstance(t[k], list) else [t[k]]))

out += ['', '## 作業頁（主角暑假前畫的「我的家鄉」圖畫日記，頁底是小孩寫的一句）', '']
for k, v in sorted(kid.items()):
    out.append(f'[{k}] {v}')

ov = (ROOT / 'src/scenes/Overworld.ts').read_text()
m = re.search(r"\[`── \$\{VERSION\} 到這裡 ──`, '([^']*)', '([^']*)'\]", ov) or re.search(r"── \$\{VERSION\} 到這裡 ──`?,\s*'([^']*)',\s*'([^']*)'", ov)
out += ['', '## 結尾', '']
if m: out.append(f'── {ver} 到這裡 ──／' + '／'.join(m.groups()))
print('\n'.join(out))
