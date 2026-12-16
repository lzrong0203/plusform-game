#!/usr/bin/env python3
"""上線腳本（2026-12-16）：上線的每一步照順序跑，哪一步沒過就停，結果記下來，下一段只認上一段過了的同一個 commit。

為什麼：Steve 12/16「這個狀況太慘了吧，趕快把流程中的問題全部整理過該變成 skill 或是 hook 的都趕快試試看」。
之前每次上線十幾步靠手打，坑寫在筆記裡：5189 舊預覽被沿用（12/05）、沒在本機 build 就合併（v1.1.26）、
測試後又改註解字型少字（v1.0、v1.1.29）、merge -F - 失敗但 tag 照打照推（v1.1.17）、push 完沒對 tag。
手動打 merge／tag／push main 會被 .claude/hooks/pre_tool_guard.py 擋下，一律走這支。步驟說明在 .claude/skills/release/SKILL.md。

用法（專案根目錄，python3 tools/release.py …）：
  check <版> [--e2e-grep 文字] [--e2e-last-failed] [--ux-waiver 理由] [--trial]
      v1.1-dev 乾淨、src/version.ts 是這一版、tag 還沒用過 → 關掉 5189 上本資料夾的舊預覽 → 單元測試 → npm run build
      → 完整自動試玩（過負載關卡、用 bash）→ 自己開預覽跑 UX 檢查 → 記下 commit。
      完整自動試玩要半小時到兩小時，請用背景跑。同一個 commit 已經全過的自動試玩會沿用，不重跑。
      --e2e-last-failed：上一輪完整跑有幾項沒過、修好（同一個 commit 不可能修好，所以通常是測試卡住重跑）時只重跑那幾項。
      --e2e-grep：只跑名字有這段字的測試，結果標成「不完整」，ship 不認（試跑腳本用）。
      --ux-waiver：UX 沒 6/6 也要上的理由（同一段話要寫進 devlog）。
      --trial：試跑腳本本身，tag 已經存在也照跑，結果存在 <版>_trial，ship 不認。
  ship <版> [--dry-run] [--msg-file 檔]
      check 全過而且是現在這個 commit → gh 帳號 lzrong0203 → 合併到 main（--no-ff -F 檔）→ 確認合併對了
      → tag → 一次 push main、tag、v1.1-dev（--atomic，要嘛全上要嘛全不上）→ ls-remote 對過 → 回到 v1.1-dev。
      push 失敗會把本機的 tag 和 main 退回原樣，可以直接重跑。
  live <版> [--trial]
      等 GitHub 部署（失敗就印錯誤）→ 線上程式檔版號對上 → live_smoke、rotate_check、zoom_check。
  status [<版>]
每一步印一行 RELEASE_STEP，最後一行 RELEASE_OK 或 RELEASE_FAIL <步驟>：<原因>。
紀錄：~/Projects/plusform-game-media/release/<版>/（state.json、各步驟的 log、ux/）。
"""
import argparse, json, os, re, shlex, shutil, signal, subprocess, sys, time, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MEDIA = Path(os.environ.get('PF_RELEASE_MEDIA') or Path.home() / 'Projects' / 'plusform-game-media')  # 測試時換到 scratchpad
GATE = Path.home() / 'Projects' / 'youtube_proj' / 'motion' / 'tools' / 'pipeline' / 'load_gate.sh'
LIVE = 'https://lzrong0203.github.io/plusform-game/'
DEV, MAIN, ACCOUNT, PORT = 'v1.1-dev', 'main', 'lzrong0203', 5189


class Fail(Exception):
    pass


def step(name, note=''):
    print(f"RELEASE_STEP {time.strftime('%H:%M:%S')} {name}{'　' + note if note else ''}", flush=True)


def fail(name, why):
    raise Fail(f'{name}：{why}')


def git(*a, check=False):
    r = subprocess.run(['git', *a], cwd=ROOT, capture_output=True, text=True)
    if check and r.returncode != 0:
        fail('git', f"git {' '.join(a)} → {(r.stderr or r.stdout).strip()[:400]}")
    return r


def out(*a):
    return git(*a).stdout.strip()


def tail(path, n=25):
    try:
        return '\n'.join(Path(path).read_text(errors='replace').splitlines()[-n:])
    except OSError:
        return ''


# ---------- 紀錄 ----------
def rdir(ver, trial=False):
    d = MEDIA / 'release' / (ver + ('_trial' if trial else ''))
    d.mkdir(parents=True, exist_ok=True)
    return d


def load(ver, trial=False):
    p = rdir(ver, trial) / 'state.json'
    return json.loads(p.read_text()) if p.exists() else {}


def save(ver, st, trial=False):
    (rdir(ver, trial) / 'state.json').write_text(json.dumps(st, ensure_ascii=False, indent=1))


# ---------- 共用的檢查 ----------
def preflight(ver, trial=False):
    step('preflight')
    br = out('branch', '--show-current')
    if br != DEV:
        fail('preflight', f'現在在 {br}，要在 {DEV}')
    dirty = out('status', '--porcelain')
    if dirty:
        fail('preflight', '還有沒 commit 的改動（上線的是 commit，不是工作區）：\n' + dirty[:600])
    m = re.search(r"VERSION\s*=\s*'([^']+)'", (ROOT / 'src' / 'version.ts').read_text())
    if not m or m.group(1) != ver:
        fail('preflight', f"src/version.ts 是 {m.group(1) if m else '讀不到'}，不是 {ver}")
    if not trial:
        if git('rev-parse', '-q', '--verify', f'refs/tags/{ver}').returncode == 0:
            fail('preflight', f'本機已經有 tag {ver}')
        if out('ls-remote', '--tags', 'origin', f'refs/tags/{ver}'):
            fail('preflight', f'GitHub 上已經有 tag {ver}')
    return out('rev-parse', 'HEAD')


def port_pids():
    r = subprocess.run(['lsof', f'-tiTCP:{PORT}', '-sTCP:LISTEN'], capture_output=True, text=True)
    return [int(x) for x in r.stdout.split()]


def pid_cwd(pid):
    r = subprocess.run(['lsof', '-a', '-p', str(pid), '-d', 'cwd', '-Fn'], capture_output=True, text=True)
    return next((l[1:] for l in r.stdout.splitlines() if l.startswith('n')), '')


def free_port():
    """5189 上有預覽：本資料夾的 vite 就關掉（Playwright 會沿用它、測到舊的打包檔）；別的資料夾的不碰，停下來。
    同一個專案資料夾同時只能開一個 vite preview（command lock），所以本資料夾其他 port 的 preview 也關。"""
    victims = []
    for pid in port_pids():
        cmd = subprocess.run(['ps', '-o', 'command=', '-p', str(pid)], capture_output=True, text=True).stdout.strip()
        if pid_cwd(pid) == str(ROOT) and 'vite' in cmd:
            victims.append(pid)
        else:
            fail('port', f'{PORT} 被別的程序佔著：PID {pid}（{pid_cwd(pid)}）{cmd[:120]}；確認是誰的再處理')
    for line in subprocess.run(['pgrep', '-f', 'vite preview'], capture_output=True, text=True).stdout.split():
        pid = int(line)
        if pid_cwd(pid) == str(ROOT) and pid not in victims:
            victims.append(pid)
    for pid in victims:
        step('port', f'關掉本資料夾的舊預覽 PID {pid}')
        try:
            os.kill(pid, signal.SIGTERM)
        except ProcessLookupError:
            pass
    for _ in range(40):
        if not port_pids():
            return
        time.sleep(0.5)
    fail('port', f'{PORT} 關不掉')


def run_log(name, args, log, env=None):
    step(name)
    with open(log, 'w') as f:
        return subprocess.run(args, cwd=ROOT, stdout=f, stderr=subprocess.STDOUT, text=True, env=env).returncode


def gated(script):
    """負載關卡一定用 bash（zsh 裡 source 拿不到鎖，12/04 白等 20 多分鐘）。"""
    return ['bash', '-c', f'GATE_KIND=render source "{GATE}"; cd "{ROOT}"; {script}']


def e2e_counts(log):
    t = Path(log).read_text(errors='replace')
    n = lambda w: sum(int(x) for x in re.findall(rf'^\s*(\d+) {w}\b', t, re.M))
    return {'passed': n('passed'), 'failed': n('failed'), 'flaky': n('flaky'), 'skipped': n('skipped')}


# ---------- check ----------
def check(a):
    sha = preflight(a.ver, a.trial)
    d = rdir(a.ver, a.trial)
    st = load(a.ver, a.trial)
    old = st.get('check', {}) if st.get('check', {}).get('sha') == sha else {}
    c = {'sha': sha, 'started': time.strftime('%Y-%m-%d %H:%M:%S')}
    st['check'] = c
    save(a.ver, st, a.trial)

    free_port()
    if run_log('unit', ['npx', 'vitest', 'run'], d / 'unit.log'):
        hint = '（字型子集少字：npm run fonts，再 commit）' if re.search(r'fonts?\.test|字型', tail(d / 'unit.log', 80)) else ''
        fail('unit', f'單元測試沒過{hint}\n' + tail(d / 'unit.log'))
    c['unit'] = {'ok': True}
    if run_log('build', ['npm', 'run', 'build'], d / 'build.log'):
        fail('build', 'npm run build 沒過（tsc 連 e2e 一起查）\n' + tail(d / 'build.log'))
    c['build'] = {'ok': True}
    save(a.ver, st, a.trial)

    prev = old.get('e2e', {})
    if prev.get('ok') and not prev.get('partial') and not a.e2e_grep:
        step('e2e', f"同一個 commit 已經全過（{prev.get('passed')} 項），沿用")
        c['e2e'] = prev
    else:
        free_port()
        extra, partial, note = '', False, ''
        if a.e2e_grep:
            extra, partial = f"-g {shlex.quote(a.e2e_grep)}", True
        elif a.e2e_last_failed:
            if not (prev.get('failed') and not prev.get('partial')):
                fail('e2e', '--e2e-last-failed 要先有同一個 commit 的完整一輪（有沒過的項目）')
            extra, note = '--last-failed', f"完整一輪 {prev['passed']} 過 {prev['failed']} 沒過，重跑沒過的"
        log = d / ('e2e_rerun.log' if a.e2e_last_failed else 'e2e.log')
        rc = run_log('e2e', gated(f'npx playwright test {extra} 2>&1'), log)
        cnt = e2e_counts(log)
        if a.e2e_last_failed:
            ok = rc == 0 and cnt['failed'] == 0
            c['e2e'] = {**prev, 'ok': ok, 'rerun': cnt, 'note': note}
        else:
            c['e2e'] = {'ok': rc == 0 and cnt['failed'] == 0, 'partial': partial, **cnt, 'grep': a.e2e_grep or ''}
        save(a.ver, st, a.trial)
        if not c['e2e']['ok']:
            fail('e2e', f"自動試玩沒過（{cnt}），log：{log}\n" + tail(log, 40))
    free_port()

    # UX：自己開預覽、跑完關掉
    step('ux')
    ux = d / 'ux'
    if ux.exists():
        shutil.rmtree(ux)
    plog = open(d / 'preview.log', 'w')
    pv = subprocess.Popen(['npm', 'run', 'preview'], cwd=ROOT, stdout=plog, stderr=subprocess.STDOUT, start_new_session=True)
    try:
        for _ in range(120):
            if pv.poll() is not None:
                fail('ux', '預覽開不起來（同一個資料夾已經有別的 vite preview？）\n' + tail(d / 'preview.log'))
            try:
                urllib.request.urlopen(f'http://localhost:{PORT}/', timeout=2)
                break
            except Exception:
                time.sleep(0.5)
        else:
            fail('ux', '預覽 60 秒還沒起來')
        url = f'http://localhost:{PORT}/'
        rc = subprocess.run(gated(f'node tools/play/ux_audit.mjs {url} "{ux}"'), cwd=ROOT, stdout=open(d / 'ux_audit.log', 'w'),
                            stderr=subprocess.STDOUT).returncode
        if rc:
            fail('ux', 'ux_audit 沒跑完\n' + tail(d / 'ux_audit.log'))
    finally:
        try:
            os.killpg(pv.pid, signal.SIGTERM)
        except ProcessLookupError:
            pass
        pv.wait(timeout=30)
    r = subprocess.run([str(ROOT / '.venv' / 'bin' / 'python'), 'tools/play/ux_report.py', str(ux)], cwd=ROOT, capture_output=True, text=True)
    (d / 'ux_report.log').write_text(r.stdout + r.stderr)
    m = re.search(r'^UX_SUMMARY (\d+)/(\d+)\s*(.*)$', r.stdout, re.M)
    if not m:
        fail('ux', 'ux_report 沒印 UX_SUMMARY\n' + (r.stdout + r.stderr)[-800:])
    passed, total, bad = int(m.group(1)), int(m.group(2)), m.group(3).strip()
    c['ux'] = {'ok': passed == total or bool(a.ux_waiver), 'score': f'{passed}/{total}', 'failed': bad,
               'waiver': a.ux_waiver or '', 'report': str(ux / 'report.md')}
    save(a.ver, st, a.trial)
    if not c['ux']['ok']:
        fail('ux', f"UX {passed}/{total}，沒過的：{bad}。照報告修，或用 --ux-waiver 寫理由（也寫進 devlog）：{ux / 'report.md'}")
    c['done'] = time.strftime('%Y-%m-%d %H:%M:%S')
    save(a.ver, st, a.trial)
    print(f"RELEASE_CHECK {a.ver} {sha[:7]} 單元測試、build、自動試玩 {c['e2e'].get('passed')} 項、UX {c['ux']['score']}"
          + ('（試跑，ship 不認）' if a.trial or c['e2e'].get('partial') else ''))


# ---------- ship ----------
def gh_login():
    return subprocess.run(['gh', 'api', 'user', '-q', '.login'], capture_output=True, text=True).stdout.strip()


def ship(a):
    sha = preflight(a.ver)
    st = load(a.ver)
    c = st.get('check', {})
    step('check-result')
    if c.get('sha') != sha:
        fail('ship', f"check 跑的是 {c.get('sha', '（沒跑過）')[:7]}，現在是 {sha[:7]}：重跑 check")
    for k in ('unit', 'build', 'e2e', 'ux'):
        if not c.get(k, {}).get('ok'):
            fail('ship', f'check 的 {k} 沒過')
    if c['e2e'].get('partial'):
        fail('ship', '自動試玩只跑了一部分（--e2e-grep），要完整一輪')
    if not c.get('done'):
        fail('ship', 'check 沒跑完')

    if a.msg_file:
        msg = Path(a.msg_file)
    else:
        subj = re.sub(r'^v[\d.]+[：:]\s*', '', out('log', '-1', '--format=%s', f'{sha}'))
        msg = rdir(a.ver) / 'merge_msg.txt'
        msg.write_text(f'{a.ver}：{subj}\n')
    step('main', '對 GitHub 上的 main')
    git('fetch', '-q', 'origin', check=True)
    om = out('rev-parse', '-q', '--verify', f'refs/remotes/origin/{MAIN}')
    lm = out('rev-parse', '-q', '--verify', f'refs/heads/{MAIN}')
    if not om:
        fail('main', 'GitHub 上找不到 main')
    if lm != om and not a.dry_run:
        if not lm or git('merge-base', '--is-ancestor', lm, om).returncode == 0:
            git('branch', '-f', MAIN, om, check=True)  # 本機沒有或落後：快轉到 GitHub 上的
        else:
            fail('main', f'本機 main {lm[:7]} 跟 GitHub 上的 {om[:7]} 分岔了，先查清楚')
    main_before = om
    plan = [f'gh 帳號 {ACCOUNT}（現在 {gh_login() or "讀不到"}）', f'git checkout {MAIN}', f'git merge --no-ff -F {msg} {DEV}',
            f'確認合併 commit 的兩個 parent：{main_before[:7]}、{sha[:7]}', f'git tag {a.ver}',
            f'git push --atomic origin {MAIN} {a.ver} {DEV}', 'git ls-remote 對 main、tag', f'git checkout {DEV}']
    if a.dry_run:
        print('合併訊息：' + msg.read_text().strip())
        for i, p in enumerate(plan, 1):
            print(f'  {i}. {p}')
        print('RELEASE_DRYRUN 沒有動任何東西')
        return

    prev = gh_login()
    if prev != ACCOUNT:
        step('gh', f'切到 {ACCOUNT}（原本 {prev}）')
        if subprocess.run(['gh', 'auth', 'switch', '-u', ACCOUNT], capture_output=True).returncode:
            fail('gh', f'切不到 {ACCOUNT}')
    try:
        step('merge')
        git('checkout', '-q', MAIN, check=True)
        r = git('merge', '--no-ff', '-q', '-F', str(msg), DEV)
        if r.returncode:
            git('merge', '--abort')
            fail('merge', (r.stderr or r.stdout).strip()[:400])
        p1, p2 = out('rev-parse', 'HEAD^1'), out('rev-parse', 'HEAD^2')
        if (p1, p2) != (main_before, sha):
            fail('merge', f'合併結果不對：parents {p1[:7]} {p2[:7]}，應該是 {main_before[:7]} {sha[:7]}')
        merged = out('rev-parse', 'HEAD')
        step('tag')
        git('tag', a.ver, merged, check=True)
        step('push')
        r = git('push', '--atomic', '-q', 'origin', MAIN, f'refs/tags/{a.ver}', DEV)
        if r.returncode:
            git('tag', '-d', a.ver)
            git('reset', '-q', '--hard', main_before)  # 在 main 上：把本機的合併退回去，可以直接重跑
            fail('push', '推不上去，本機的 tag 和 main 已退回：' + (r.stderr or r.stdout).strip()[:400])
        step('verify')
        remote = dict(reversed(l.split('\t')) for l in out('ls-remote', 'origin', f'refs/heads/{MAIN}', f'refs/tags/{a.ver}', f'refs/heads/{DEV}').splitlines())
        want = {f'refs/heads/{MAIN}': merged, f'refs/tags/{a.ver}': merged, f'refs/heads/{DEV}': sha}
        bad = {k: (remote.get(k, '沒有')[:7], v[:7]) for k, v in want.items() if remote.get(k) != v}
        if bad:
            fail('verify', f'GitHub 上的跟本機對不上：{bad}')
        st['ship'] = {'ok': True, 'main': merged, 'dev': sha, 'time': time.strftime('%Y-%m-%d %H:%M:%S'), 'msg': msg.read_text().strip()}
        save(a.ver, st)
        print(f'RELEASE_SHIP {a.ver} main {merged[:7]}（GitHub 上已對過）')
    finally:
        git('checkout', '-q', DEV)
        if prev and prev != ACCOUNT:
            subprocess.run(['gh', 'auth', 'switch', '-u', prev], capture_output=True)


# ---------- live ----------
def live(a):
    st = load(a.ver, a.trial)
    if a.trial:
        main_sha = out('rev-parse', MAIN)
    else:
        if not st.get('ship', {}).get('ok'):
            fail('live', '這一版還沒 ship')
        main_sha = st['ship']['main']
    d = rdir(a.ver, a.trial)

    step('deploy', f'等 GitHub 部署 main {main_sha[:7]}')
    t0 = time.time()
    while True:
        r = subprocess.run(['gh', 'run', 'list', '--workflow', 'pages.yml', '--branch', MAIN, '--limit', '10',
                            '--json', 'headSha,status,conclusion,databaseId'], cwd=ROOT, capture_output=True, text=True)
        runs = [x for x in json.loads(r.stdout or '[]') if x['headSha'] == main_sha]
        if runs and runs[0]['status'] == 'completed':
            if runs[0]['conclusion'] != 'success':
                logf = subprocess.run(['gh', 'run', 'view', str(runs[0]['databaseId']), '--log-failed'], cwd=ROOT,
                                      capture_output=True, text=True).stdout
                (d / 'deploy_failed.log').write_text(logf)
                fail('deploy', f"GitHub 部署 {runs[0]['conclusion']}：\n" + '\n'.join(logf.splitlines()[-25:]))
            break
        if time.time() - t0 > 1500:
            fail('deploy', '25 分鐘還沒部署完')
        time.sleep(20)

    step('live-version', f'線上程式檔要有 {a.ver}')
    t0 = time.time()
    while True:
        try:
            html = urllib.request.urlopen(f'{LIVE}?nocache={int(time.time())}', timeout=20).read().decode()
            js = re.search(r'assets/index-[^"\']+\.js', html)
            if js and a.ver.encode() in urllib.request.urlopen(LIVE + js.group(0), timeout=30).read():
                break
        except Exception:
            pass
        if time.time() - t0 > 900:
            fail('live-version', '15 分鐘線上還不是這一版（CDN？）')
        time.sleep(20)

    results = {}
    for name, script, okre in [('live_smoke', 'node tools/play/live_smoke.mjs', None),
                               ('rotate_check', 'node tools/play/rotate_check.mjs', r'^ROTATE_OK'),
                               ('zoom_check', 'node tools/play/zoom_check.mjs', None)]:
        log = d / f'{name}.log'
        rc = run_log(name, gated(f'{script} {LIVE} 2>&1'), log)
        ok = rc == 0 and (okre is None or re.search(okre, Path(log).read_text(errors='replace'), re.M))
        results[name] = bool(ok)
        if not ok:
            st['live'] = {'ok': False, **results}
            save(a.ver, st, a.trial)
            fail(name, f'沒過，log：{log}\n' + tail(log))
    st['live'] = {'ok': True, **results, 'time': time.strftime('%Y-%m-%d %H:%M:%S')}
    save(a.ver, st, a.trial)
    print(f'RELEASE_LIVE {a.ver} 線上版號對上；live_smoke、rotate_check、zoom_check 過。下一步：里程碑錄影（見 SKILL.md）')


def status(a):
    base = MEDIA / 'release'
    vers = [a.ver] if a.ver else sorted((p.name for p in base.glob('*') if p.is_dir()), key=lambda s: [int(x) if x.isdigit() else x for x in re.split(r'(\d+)', s)])[-3:]
    head = out('rev-parse', 'HEAD')
    for v in vers:
        st = json.loads((base / v / 'state.json').read_text()) if (base / v / 'state.json').exists() else {}
        c = st.get('check', {})
        print(f"{v}: check {c.get('sha', '—')[:7]}{'（不是現在的 HEAD）' if c.get('sha') and c['sha'] != head else ''} "
              f"unit={c.get('unit', {}).get('ok')} build={c.get('build', {}).get('ok')} "
              f"e2e={c.get('e2e', {}).get('ok')}({c.get('e2e', {}).get('passed')}{'，不完整' if c.get('e2e', {}).get('partial') else ''}) "
              f"ux={c.get('ux', {}).get('score')} ｜ ship={st.get('ship', {}).get('ok')} ｜ live={st.get('live', {}).get('ok')}")


def main():
    ap = argparse.ArgumentParser(description='上線：check → ship → live')
    sub = ap.add_subparsers(dest='cmd', required=True)
    p = sub.add_parser('check'); p.add_argument('ver'); p.add_argument('--e2e-grep'); p.add_argument('--e2e-last-failed', action='store_true')
    p.add_argument('--ux-waiver'); p.add_argument('--trial', action='store_true')
    p = sub.add_parser('ship'); p.add_argument('ver'); p.add_argument('--dry-run', action='store_true'); p.add_argument('--msg-file')
    p = sub.add_parser('live'); p.add_argument('ver'); p.add_argument('--trial', action='store_true')
    p = sub.add_parser('status'); p.add_argument('ver', nargs='?')
    a = ap.parse_args()
    if getattr(a, 'ver', None) and not re.fullmatch(r'v\d+(\.\d+)+', a.ver):
        print(f'RELEASE_FAIL args：版號要像 v1.1.35，收到 {a.ver}'); sys.exit(2)
    try:
        {'check': check, 'ship': ship, 'live': live, 'status': status}[a.cmd](a)
        print('RELEASE_OK')
    except Fail as e:
        print(f'RELEASE_FAIL {e}')
        sys.exit(1)


if __name__ == '__main__':
    main()
