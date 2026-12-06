# 交接檔（2026-12-06 晚上更新）

12/06 09:42 上一個 session（id 03f4648a…）因額度中斷，Steve 換帳號重開；新的 session 補寫這份交接檔，Steve 看過說「好」。往後每做完一段就更新這份，下次換帳號直接接。
對話紀錄備份在 `~/Projects/plusform-game-media/transcripts/`（每回合結束 record_guard 自動備份）。

新 session 開頭照 CLAUDE.md 讀企劃（youtube_proj/docs/遊戲企劃_2026-12-04.md）和 docs/devlog.md 最後幾筆，再看這份。

## 現在在哪

- 線上版：**v1.1.20**（main b7a0297，tag v1.1.20）：系統設計準則第二批＋v1.8 隨身小物。完整自動試玩 69 項、UX 檢查 6 條全過，live_smoke 過，錄影 v1.1.20_隨身小物 完成、寫進 recordings/index.md。
- v1.1-dev 上還沒上線（aad1048）：每版必查 3「不攻擊的招有舞台」寫成模擬測試（tests/bt3_status.test.ts）；伸懶腰、翻肚撒嬌改大幅（±2）；纏線讓快飄走的油桐仔多留一回合；招式說明標點不放行首；買東西錢包當下更新。單元測試 221 項全過。
- 系統設計準則（docs/research/game_design_guidelines_2026-12-06.md）現況 17 個問題已處理：#1（玩家這邊）#2 #3 #4 #6 #7 #8 #9 #10 #12 #15 #16。

## 接下來

1. TM1 同屬性島獸太像（7 組沒過門檻：風三隻、雨三隻、旺來仔／柿餅仔、阿橘／土豆仔，能力比例差 2–5%、招式效果重疊 67–75%）。兩條路：只調能力和招式（直接做）；或加上「習性收服後也有作用」（新系統，要 Steve 挑）。12/06 晚上問 Steve 中。
2. 還沒做：對手選招的評分（不攻擊的招固定 25 分，BT5）；每版必查 4–8 要遊玩紀錄（`window.__pf.telemetry()`）和照路線走的機器人；#11 後面地區的島獸沒比較強、#13 只帶阿橘也能過、#14 附加效果看不到、#17 招式次數。
3. 下一版（v1.1.21）上線：dev 上的改動加上 TM1 的結果，照舊完整自動試玩 → 合併、tag、push 一行 → pages.yml → live_smoke → 錄影 → recordings/index.md。
4. 其他島獸的招式動畫（plan v1.7 第 4 項）；盲測提示詞加兩份準則附錄的問題。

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
