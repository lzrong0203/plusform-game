#!/usr/bin/env bash
# 用 Codex（codex exec 的生圖工具）生一張候選圖，當 Gemini 之外的第二來源。
# 用法：tools/gen_codex.sh <輸出資料夾> <檔名.png> <比例說明，例 square / landscape 16:9 / landscape 3:2> <主體提示檔> <畫風提示檔> [參考圖...]
# 完整提示另存 <檔名>.prompt.txt，log 存 <檔名>.log（ATTRIBUTION 用）。
set -euo pipefail
dir=$1; name=$2; aspect=$3; body=$4; style=$5; shift 5
mkdir -p "$dir"
p="$dir/${name%.png}.prompt.txt"
{
  echo "Use your image generation tool. Generate exactly one image ($aspect) and save it in the current directory as $name. Do not write or run any code, do not crop or edit the image afterwards; just generate it and save it."
  [ $# -gt 0 ] && echo "The attached image is a reference; follow the instructions below about how to use it."
  echo
  cat "$body"; echo; cat "$style"
} > "$p"
args=()
for r in "$@"; do args+=(-i "$r"); done
cd "$dir"
codex exec --sandbox workspace-write --skip-git-repo-check "$(cat "$p")" ${args[@]+"${args[@]}"} < /dev/null > "${name%.png}.log" 2>&1 || echo "CODEX_FAIL $name"
[ -f "$name" ] && echo "CODEX_IMAGE_OK $dir/$name" || echo "CODEX_NO_IMAGE $name"
