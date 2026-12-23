#!/usr/bin/env python3
"""讓 Codex 直接聽音檔（codex exec 沒有附音檔的參數，要走 app-server 的 localAudio）
用法：python3 codex_listen.py <音檔> "<問題>" [思考程度 low|medium|high] [逾時秒數]
音檔用 wav／mp3／m4a，25 MB 以內。唯讀、不准跑指令；只要它想用工具就印出來，才分得出是聽到的還是量出來的。"""
import json, os, subprocess, sys, tempfile, threading
path, ask = os.path.abspath(sys.argv[1]), sys.argv[2]; effort = sys.argv[3] if len(sys.argv) > 3 else 'low'; limit = float(sys.argv[4]) if len(sys.argv) > 4 else 100
p = subprocess.Popen(['codex', 'app-server'], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, bufsize=1)
timer = threading.Timer(limit, p.kill); timer.start(); n = 0; text = []; tools = []; code = 1
def send(method, params, req=True):
    global n
    m = {'method': method, 'params': params}
    if req: n += 1; m['id'] = n
    p.stdin.write(json.dumps(m) + '\n'); p.stdin.flush(); return n
def wait(i):
    for line in p.stdout:
        m = json.loads(line)
        if m.get('id') == i and 'method' not in m:
            if 'error' in m: sys.exit('錯誤 ' + json.dumps(m['error'], ensure_ascii=False))
            return m['result']
    sys.exit('逾時或中斷')
wait(send('initialize', {'clientInfo': {'name': 'local-listen', 'title': 'local-listen', 'version': '1'}})); send('initialized', {}, False)
t = wait(send('thread/start', {'cwd': tempfile.mkdtemp(), 'sandbox': 'read-only', 'approvalPolicy': 'never', 'ephemeral': True}))
send('turn/start', {'threadId': t['thread']['id'], 'effort': effort, 'input': [{'type': 'localAudio', 'path': path}, {'type': 'text', 'text': ask + '\n\nAnswer only from what you hear in the attached audio. Do not run commands or use tools. If no audio reached you, answer exactly: CANNOT HEAR.'}]})
for line in p.stdout:
    m = json.loads(line); k = m.get('method', ''); q = m.get('params', {})
    if 'error' in m: print('錯誤', json.dumps(m['error'], ensure_ascii=False)[:600]); break
    if k == 'error': print('錯誤', json.dumps(q, ensure_ascii=False)[:600])
    if k == 'item/completed':
        it = q['item']
        if it['type'] == 'agentMessage': text.append(it['text'])
        elif it['type'] not in ('userMessage', 'reasoning'): tools.append(it['type'])
    if k == 'turn/completed': code = 0 if q['turn'].get('status') == 'completed' else 1; break
timer.cancel(); p.terminate(); print('模型', t.get('model'), '｜用了工具：', tools or '沒有'); print('\n'.join(text)); sys.exit(code)
