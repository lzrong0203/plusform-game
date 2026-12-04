"""把 record.mjs 錄的畫面合上配樂，轉成 16:9 與直式（9:16）mp4。
Playwright 錄影沒有聲音：照 log.json 的 bgm 時間表（每首配樂開始的秒數），從 public/assets/game/audio/ 拿同一首循環接起來。
換曲時從頭放（跟遊戲一樣：換曲才重頭，同一首接著放）。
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
        wide = out.with_name(out.name + '_16x9.mp4')
        ff('-i', str(raw), '-i', music, '-map', '0:v', '-map', '1:a', '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p',
           '-r', '30', '-c:a', 'aac', '-b:a', '160k', '-shortest', '-movflags', '+faststart', str(wide))
        tall = out.with_name(out.name + '_9x16.mp4')
        ff('-i', str(wide), '-filter_complex',
           '[0:v]split[a][b];[a]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,gblur=sigma=40,eq=brightness=-0.12[bg];'
           '[b]scale=1080:-2[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2[v]',
           '-map', '[v]', '-map', '0:a', '-c:v', 'libx264', '-preset', 'medium', '-crf', '21', '-pix_fmt', 'yuv420p', '-c:a', 'copy', '-movflags', '+faststart', str(tall))
    print('RECORDING_OK', wide, tall, f'{total:.1f} 秒', '配樂段數', len(segs))


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
