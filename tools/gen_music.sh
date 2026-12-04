#!/usr/bin/env bash
# 用 Lyria（youtube_proj/motion/tools/lyria_gen.py，金鑰只在那邊讀）生配樂候選。提示在 art/music/<round>/<曲名>.txt＋_common.txt。
# 用法：tools/gen_music.sh <round> <每首幾個候選> [曲名…]   輸出 ~/Projects/plusform-game-media/music/<round>/<曲名>_<n>.wav
set -u
ROOT=$(cd "$(dirname "$0")/.." && pwd); YT=${YT_PROJ:-$HOME/Projects/youtube_proj}
RND=$1; N=$2; shift 2
OUT=$HOME/Projects/plusform-game-media/music/$RND; mkdir -p "$OUT"
NAMES=${*:-$(cd "$ROOT/art/music/$RND" && ls *.txt | grep -v '^_' | sed 's/\.txt$//')}
run() {
  local name=$1 i=$2 f="$OUT/${1}_${2}.wav"
  [ -s "$f" ] && { echo "SKIP $f"; return; }
  local prompt; prompt="$(cat "$ROOT/art/music/$RND/$name.txt") $(cat "$ROOT/art/music/$RND/_common.txt")"
  echo "$prompt" > "$OUT/${name}_${i}.prompt.txt"
  "$YT/.venv/bin/python" "$YT/motion/tools/lyria_gen.py" "$f" "$prompt" 2>&1 | tail -2
}
for name in $NAMES; do for i in $(seq 1 "$N"); do run "$name" "$i" & done; wait; done
echo MUSIC_DONE
