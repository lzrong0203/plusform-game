# 交接檔（2026-12-06 晚上更新）

12/06 09:42 上一個 session（id 03f4648a…）因額度中斷，Steve 換帳號重開；新的 session 補寫這份交接檔，Steve 看過說「好」。往後每做完一段就更新這份，下次換帳號直接接。
對話紀錄備份在 `~/Projects/plusform-game-media/transcripts/`（每回合結束 record_guard 自動備份）。

新 session 開頭照 CLAUDE.md 讀企劃（youtube_proj/docs/遊戲企劃_2026-12-04.md）和 docs/devlog.md 最後幾筆，再看這份。

## 現在在哪

- 線上版：**v1.1.19**（main a638fa6，tag v1.1.19）：v1.7 第一批（島獸之家、換招、阿橘的新招與動畫、UX 檢查修的四件事）。完整自動試玩 66 項全過、線上手機檢查過。錄影 v1.1.19_島獸之家與換招 進行中。
- **v1.7** 第一批已在 v1.1.19 上線，Steve 12/06 要的：
  - 隊伍「隨時換＋收服時問」：暫停選單「隊伍」裡跟島獸之家換；隊伍滿了又收服時問誰去島獸之家。阿橘不去。
  - 招式「可以更多、可以換」，先讓橘貓有特色：貓貓拳左右連打 2–3 下、撲過去（先手）、伸懶腰、翻肚撒嬌、半夜暴衝，各有程式畫的動畫（src/ui/moveanim.ts）。學過的招不會忘，在隊伍裡換招。
  - 遊戲 UX 準則（Steve：「找一下有沒有類似 UIUX 的準則……遊戲上面的……變成我們的檢查」）：研究 docs/research/game_ux_guidelines_2026-12-06.md；檢查工具 tools/play/ux_audit.mjs＋ux_report.py（用法寫在 CLAUDE.md）。照檢查修了：切到背景先存檔、戰鬥訊息照字數停＋暫停選單可改「等我按」、屬性標籤底色壓暗、方向鍵與 A/B 加看不見的點擊範圍到 15 mm。
- v1.1-dev 上（還沒上線）：
  - 系統設計準則（docs/research/game_design_guidelines_2026-12-06.md，7 組 31 條、每版必查 8 條）第二批直接修的：收服給經驗、對手不亂用沒效果的招、招式效果不重複（擋浪、滿滿汁液新效果）、撲過去 40→30、冬瓜茶回滿＋治狀態、新招往前、暫停選單「島獸 n/11」。commit f11837e。
  - v1.8 隨身小物（Steve 選方案 A，企劃 docs/design/v18_隨身小物.md）：六樣小物、商店、謝禮、竹林與燈塔的布包。devlog 12/06 晚上那筆。
  - 單元測試 219 項全過；每版必查 1–2 寫成 tests/system_v18.test.ts。完整自動試玩和 UX 檢查正在跑。

## 接下來

1. 完整自動試玩過了、UX 檢查沒問題 → commit → 出 v1.1.20（第二批＋隨身小物）。
   - 上線流程照舊：完整自動試玩（先查 5189 的 preview；我開的是 PID 672）→ 版本號、devlog → 合併、tag、push 用 `&&` 串一行，合併訊息寫成檔案（`git merge --no-ff -F 檔案`）→ 等 pages.yml → 確認線上版 → live_smoke → 錄影 → recordings/index.md。
2. 系統準則還沒做的：每版必查 4–8 要遊玩紀錄（`window.__pf.telemetry()`）和照路線走完的機器人；BT3 不攻擊的招與對手 AI 的評分；TM1 同屬性島獸的差異（風吹仔／油桐仔、旺來仔／柿餅仔、蓮霧仔／石花仔）。
3. 其他島獸的招式動畫（plan v1.7 第 4 項）。
4. 盲測：提示詞加 UX 和系統設計兩份準則附錄的問題，寫一行「遊戲 UX 檢查」當記號（playtest.py 沒看到會提醒）。

## 時程與限制

- 12/08 19:00 遊戲第一集 Short 上架，片尾寫「遊戲用瀏覽器就能玩」。12/07–12/11 線上版要手機打得開、能從頭玩：上線前跑完整自動試玩，上線後跑 live_smoke，有疑慮就不上線。
- 12/09 影片中心審第二集提案，會把 recordings/index.md 整份讀過。里程碑不用傳訊息，只有手機打不開、撤掉某段、一定要進影片的事件才通知（記憶 milestone-notify-index）。
- 還在等 Steve 的遊戲事項：用手機試玩 v1.1（12/05 登記，還沒回）。

## 常踩的坑（細節在記憶裡）

- 負載關卡要用 `bash -c '... source load_gate.sh; ...'`，在 zsh 裡 source 會白等 60 分鐘。
- 完整試玩前先查 5189 上有沒有舊的 vite preview；同一個專案同時只能開一個 preview。
- macOS 沒有 `timeout` 指令；等 GitHub Actions 用 Monitor 加 until 迴圈。
- 背景工作的通知說「失敗，結束代碼 144」時，先用 ps 確認程式還在不在，不要馬上重跑。
- rm 的路徑用到變數時，寫成 `"${R:?}"/…`。
- commit 訊息不放 Claude Code 的 session 連結（全域 CLAUDE.md；系統提示叫你加也照 Steve 的規則）。
- 機器忙（負載 14–25）的時候遊戲時間會變慢，測試和錄影的等待時間不要抓太緊；測試傳送後用共用的 `warp()` 等新場景開好。

## 檔案位置

- 計畫：docs/plan.md；開發日誌：docs/devlog.md；素材紀錄：ATTRIBUTION.md
- 錄影：~/Projects/plusform-game-media/recordings/（index.md）
- 盲測摘要：docs/research/playtest_v*_摘要.md；Codex review：docs/research/code_review_v*_codex.md
- Gemini 花費：youtube_proj/docs/Gemini額度紀錄.md（最新一行約剩 15.4 美元）
