#!/usr/bin/env bash
# 說話聲試做：挑中的聲音（plusform-game-media/audio/v11/voice/picked/，tools/voice_v11.py 生的）轉成遊戲用的
# public/assets/game/audio/vo_<id>.opus（Chrome、Firefox）和 .m4a（Safari）。收音機、電話那幾句用濾過的 _fx 版。
# 用法：tools/voice_assets.sh，再跑 .venv/bin/python tools/build_manifest.py
set -euo pipefail
P="$HOME/Projects/plusform-game-media/audio/v11/voice/picked"
OUT="$(cd "$(dirname "$0")/.." && pwd)/public/assets/game/audio"
for id in hero_01 grandma_01 grandma_02 grandma_03 grandma_04 grandma_05 grandma_06 grandma_07 radio_01 radio_02 ming_01 grandma_06_taigi grandma_07_taigi; do
  src="$P/$id.wav"
  [ -f "$P/${id}_fx.wav" ] && src="$P/${id}_fx.wav"
  ffmpeg -v error -y -i "$src" -ac 1 -c:a libopus -b:a 40k -vbr on "$OUT/vo_$id.opus"
  ffmpeg -v error -y -i "$src" -ac 1 -c:a aac_at -b:a 64k "$OUT/vo_$id.m4a"
  echo "VO $id ← $(basename "$src")"
done
