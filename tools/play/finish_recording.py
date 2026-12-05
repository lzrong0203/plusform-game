"""把 record.mjs 錄的畫面合上配樂，轉成 16:9 與直式（9:16）mp4。
Playwright 錄影沒有聲音：照 log.json 的 bgm 時間表（每首配樂開始的秒數），從 public/assets/game/audio/ 拿同一首循環接起來。
換曲時從頭放（跟遊戲一樣：換曲才重頭，同一首接著放）。
v1.1 起 log.json 有 audioLog 的話，音效、說話聲也照時間合進去（音效用 record.mjs 存的 sfx/<名字>.wav，說話聲用 public 裡的 vo_*.opus），
音量照遊戲裡的比例（配樂 0.45、說話時配樂再乘 0.4、說話聲 0.9、音效照各自的倍率），最後整段調到 -16 LUFS。舊的 log 照舊只合配樂。
v1.1.12 起還有風雨的環境音：audio 裡的 amb:<名字> 是換強度的時間，用 sfx/amb_<名字>.wav 循環接起來，換的地方 0.6 秒交叉淡化；說話時跟配樂一樣壓小（遊戲裡乘 0.5）。
用法：python3 tools/play/finish_recording.py <錄影資料夾> <輸出檔名開頭，例 ~/Projects/plusform-game-media/recordings/v0.1_全程自動試玩>
"""
import json, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
AUDIO = ROOT / 'public/assets/game/audio'


def ff(*a):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *a], check=True)


def duration(f):
    return float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', str(f)], capture_output=True, text=True, check=True).stdout)


RATE = 48000
MUSIC_VOL, DUCK, TARGET_LUFS = 0.45, 0.4, -16.0  # 跟 src/audio.ts 一樣


def decode(f):
    """任何聲音檔 → 48 kHz 單聲道 float32"""
    import numpy as np
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(f), '-f', 'f32le', '-ac', '1', '-ar', str(RATE), '-'], capture_output=True, check=True)
    return np.frombuffer(r.stdout, dtype=np.float32)


def fx_track(rec, events, total, path):
    """音效、說話聲照時間放進一條單聲道音軌；說話聲被下一句打斷（stop:）就切掉。回傳說話聲響的區間（配樂要壓小）和找不到檔案的名字"""
    import numpy as np
    from scipy.io import wavfile
    buf = np.zeros(int((total + 1) * RATE), dtype=np.float32)
    cache, spans, missing = {}, [], set()
    for i, e in enumerate(events):
        k = e['k']
        if k.startswith(('stop:', 'amb:')): continue
        f = AUDIO / f'{k}.opus' if k.startswith('vo_') else rec / 'sfx' / f'{k}.wav'
        if not f.exists(): missing.add(k); continue
        if k not in cache: cache[k] = decode(f)
        x = cache[k] * float(e['v'])
        if k.startswith('vo_'):
            for g in events[i + 1:]:
                if g['k'] == k: break  # 同一句又念了一次：前一次是自己念完的
                if g['k'] == f'stop:{k}': x = x[:max(0, int((g['t'] - e['t']) * RATE))]; break
            spans.append((e['t'], e['t'] + len(x) / RATE))
        a = int(e['t'] * RATE)
        if a < 0 or a >= len(buf): continue
        n = min(len(x), len(buf) - a)
        buf[a:a + n] += x[:n]
    wavfile.write(path, RATE, buf)
    return spans, missing


AMB_DUCK, AMB_FADE = 0.5, 0.6  # 跟 src/ambience.ts 一樣（GLIDE 0.6 秒）


def loop_to(x, n, xf):
    """把一段聲音循環接到 n 個樣本長，每個接縫交叉淡化 xf 個樣本（陣風的大小接不上會跳一下）"""
    import numpy as np
    if n <= len(x): return x[:n].copy()
    step = len(x) - xf
    out = np.zeros(n + len(x), dtype=np.float32)
    up, down = np.linspace(0, 1, xf, dtype=np.float32), np.linspace(1, 0, xf, dtype=np.float32)
    for k, a in enumerate(range(0, n, step)):
        seg = x.astype(np.float32).copy()
        if k > 0: seg[:xf] *= up
        seg[-xf:] *= down
        out[a:a + len(x)] += seg
    return out[:n]


def amb_track(rec, events, total, path):
    """風雨的環境音：每一段照 amb:<名字> 換，段跟段之間交叉淡化。回傳（實際合進去的段數, 找不到 wav 的強度）"""
    import numpy as np
    from scipy.io import wavfile
    n = int((total + 1) * RATE)
    buf = np.zeros(n, dtype=np.float32)
    marks = [(e['t'], e['k'][4:]) for e in events if e['k'].startswith('amb:')]
    if not any(k != 'none' for _, k in marks): return 0, set()
    cache, f, used, missing = {}, int(AMB_FADE * RATE), 0, set()
    for i, (t, k) in enumerate(marks):
        if k == 'none': continue
        src = rec / 'sfx' / f'amb_{k}.wav'
        if not src.exists(): missing.add(k); continue
        if k not in cache: cache[k] = decode(src)
        x = cache[k]
        a = max(0, int(t * RATE)); b = min(n, int(marks[i + 1][0] * RATE) + f if i + 1 < len(marks) else n)
        if b <= a: continue
        seg = loop_to(x, b - a, RATE)  # 循環接到需要的長度，接縫交叉淡化 1 秒
        ramp = np.ones(b - a, dtype=np.float32)
        m = min(f, (b - a) // 2)
        ramp[:m] = np.linspace(0, 1, m)
        if i + 1 < len(marks): ramp[-m:] = np.linspace(1, 0, m)
        buf[a:b] += seg * ramp
        used += 1
    wavfile.write(path, RATE, buf)
    return used, missing


def loudness(f):
    r = subprocess.run(['ffmpeg', '-hide_banner', '-i', str(f), '-af', 'ebur128', '-f', 'null', '-'], capture_output=True, text=True)
    lines = [l for l in r.stderr.splitlines() if l.strip().startswith('I:')]
    return float(lines[-1].split()[1])


def mix_audio(rec, log, total, music, d):
    """配樂＋音效＋說話聲 → 一條立體聲音軌，回傳路徑和說明"""
    fx = f'{d}/fx.wav'
    spans, missing = fx_track(rec, log.get('audio', []), total, fx)
    duck = '+'.join(f'between(t,{a:.2f},{b:.2f})' for a, b in spans)
    mf = f'volume={MUSIC_VOL}' + (f",volume='if({duck},{DUCK},1)':eval=frame" if duck else '')
    mix = f'{d}/mix.wav'
    amb = f'{d}/amb.wav'
    n_amb, amb_missing = amb_track(rec, log.get('audio', []), total, amb)
    if n_amb:
        af = f",volume='if({duck},{AMB_DUCK},1)':eval=frame" if duck else ''
        ff('-i', music, '-i', fx, '-i', amb, '-filter_complex',
           f'[0:a]{mf}[m];[1:a]pan=stereo|c0=c0|c1=c0[f];[2:a]anull{af},pan=stereo|c0=c0|c1=c0[b];[m][f][b]amix=inputs=3:normalize=0:duration=first[a]',
           '-map', '[a]', '-c:a', 'pcm_f32le', mix)
    else:
        ff('-i', music, '-i', fx, '-filter_complex', f'[0:a]{mf}[m];[1:a]pan=stereo|c0=c0|c1=c0[f];[m][f]amix=inputs=2:normalize=0:duration=first[a]',
           '-map', '[a]', '-c:a', 'pcm_f32le', mix)
    lufs = loudness(mix)
    final = f'{d}/final.wav'
    ff('-i', mix, '-af', f'volume={TARGET_LUFS - lufs:.2f}dB,alimiter=limit=0.89:level=disabled', '-ar', '48000', final)
    n_vo = sum(1 for e in log.get('audio', []) if e['k'].startswith('vo_'))
    n_fx = sum(1 for e in log.get('audio', []) if not e['k'].startswith(('vo_', 'stop:', 'amb:')))
    note = f'音效 {n_fx} 次、說話聲 {n_vo} 句、風雨 {n_amb} 段（原本 {lufs:.1f} LUFS，調到 {TARGET_LUFS}）' + (f'；找不到：{"、".join(sorted(missing))}' if missing else '') + (f'；風雨找不到：{"、".join(sorted(amb_missing))}' if amb_missing else '')
    return final, note


def main(rec, out):
    rec, out = Path(rec), Path(out).expanduser()
    out.parent.mkdir(parents=True, exist_ok=True)
    log = json.loads((rec / 'log.json').read_text())
    raw = rec / 'raw.webm'
    total = duration(raw)
    bgm = [b for b in log.get('bgm', [])]
    segs = []
    for i, b in enumerate(bgm):
        start = b['t']
        end = bgm[i + 1]['t'] if i + 1 < len(bgm) else total
        if end - start > 0.05: segs.append((start, end, b['key']))
    with tempfile.TemporaryDirectory() as d:
        parts = []
        cursor = 0.0
        for j, (s0, s1, k) in enumerate(segs):
            if s0 > cursor + 0.01:  # 前面沒有音樂的空白
                f = f'{d}/s{j}a.wav'; ff('-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-t', f'{s0 - cursor:.3f}', f); parts.append(f)
            dur = s1 - s0
            f = f'{d}/s{j}.wav'
            src = AUDIO / f'{k}.opus'
            if k and src.exists():
                fade = min(0.3, dur / 4)
                ff('-stream_loop', '-1', '-i', str(src), '-t', f'{dur:.3f}', '-ar', '48000', '-ac', '2',
                   '-af', f'afade=t=in:d={fade:.2f},afade=t=out:st={max(0, dur - fade):.3f}:d={fade:.2f}', f)
            else:
                ff('-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-t', f'{dur:.3f}', f)
            parts.append(f)
            cursor = s1
        lst = f'{d}/list.txt'
        Path(lst).write_text(''.join(f"file '{x}'\n" for x in parts))
        music = f'{d}/music.wav'
        ff('-f', 'concat', '-safe', '0', '-i', lst, '-c', 'copy', music)
        note = ''
        if log.get('audioLog'):
            music, note = mix_audio(rec, log, total, music, d)
        wide = out.with_name(out.name + '_16x9.mp4')
        ff('-i', str(raw), '-i', music, '-map', '0:v', '-map', '1:a', '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p',
           '-r', '30', '-c:a', 'aac', '-b:a', '160k', '-shortest', '-movflags', '+faststart', str(wide))
        tall = out.with_name(out.name + '_9x16.mp4')
        ff('-i', str(wide), '-filter_complex',
           '[0:v]split[a][b];[a]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,gblur=sigma=40,eq=brightness=-0.12[bg];'
           '[b]scale=1080:-2[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2[v]',
           '-map', '[v]', '-map', '0:a', '-c:v', 'libx264', '-preset', 'medium', '-crf', '21', '-pix_fmt', 'yuv420p', '-c:a', 'copy', '-movflags', '+faststart', str(tall))
    print('RECORDING_OK', wide, tall, f'{total:.1f} 秒', '配樂段數', len(segs), note)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
