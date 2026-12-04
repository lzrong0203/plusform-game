#!/usr/bin/env bash
# 用 Gemini 生一組候選圖：主體提示＋畫風提示合併後交給 youtube_proj 的 gemini_image.py（金鑰只在那邊讀）。
# 用法：tools/gen_gemini.sh <輸出檔 .png> <主體提示檔> <畫風提示檔> [其他 gemini_image.py 參數...]
# 候選圖存在 ~/Projects/plusform-game-media/art/（不進 git），同名 .json 記模型、完整提示、參考圖、耗時。
set -euo pipefail
out=$1; body=$2; style=$3; shift 3
tmp=$(mktemp)
cat "$body" "$style" > "$tmp"
cd "${YT_PROJ:-$HOME/Projects/youtube_proj}"
.venv/bin/python motion/tools/gemini_image.py "$out" --prompt-file "$tmp" --model "${GEMINI_IMAGE_MODEL:-gemini-3-pro-image}" --size 2K "$@"
rm -f "$tmp"
