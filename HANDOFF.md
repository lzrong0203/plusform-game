# 交接檔（2026-12-06 10:55 更新）

12/06 09:42 上一個 session（id 03f4648a…）因額度中斷，Steve 換帳號重開；新的 session 補寫這份交接檔，Steve 看過說「好」，照著做完了第 1–4 項。往後每做完一段就更新這份，下次換帳號直接接。
對話紀錄備份在 `~/Projects/plusform-game-media/transcripts/`（每回合結束 record_guard 自動備份）。

新 session 開頭照 CLAUDE.md 讀企劃（youtube_proj/docs/遊戲企劃_2026-12-04.md）和 docs/devlog.md 最後幾筆，再看這份。

## 現在在哪

- 線上版：**v1.1.17**（main ab6ea45，tag v1.1.17）：片尾交代島獸的家。手機檢查過（iPhone 3.2 秒、Android 2.5 秒），錄影 v1.1.17_片尾島獸的家 做完、寫進 recordings/index.md。
- v1.1-dev 比 main 多：5596ca2 漁港高草叢的入口（plan v1.6 第 6 項：Gemini 局部重畫，堤防邊緣崩一塊、草梗垂到堤防上；tools/harbor_entrance.py，grade_maps.py 會照 art/picks/map_patches.json 貼上；前景照新地圖重切）。
- 正在跑：v1.1-dev 的完整自動試玩（10:55 開始，約 27 分鐘，輸出 `/private/tmp/claude-501/s/924250986182/scratchpad/e2e_v1118.txt`）。

## 接下來

1. 完整自動試玩全過 → 出 v1.1.18：`src/version.ts`、devlog → 合併到 main → tag → push → 等 pages.yml → 確認線上版標題 → `node tools/play/live_smoke.mjs`。
   - **合併、tag、push 用 `&&` 串在同一行，合併訊息寫成檔案**（`git merge --no-ff -F 檔案`）。v1.1.17 時用 `-F -` 失敗，另起一行的 `git tag` 照樣跑，把 tag 打錯還 push 上去（記憶 release-chain-commands）。
2. 錄影：照 `/private/tmp/claude-501/s/924250986182/scratchpad/rec_v1117.sh` 改版號和檔名（v1.1.18_漁港入口），錄線上版；抽格看漁港那段（約 670–690 秒）的入口，寫進 recordings/index.md＋devlog。
3. 盲測 v1.1.18（`tools/play/playtest.py v1118 <錄影資料夾> <成品 mp4>`，提示詞跟 v1.1.15 同一份、只改版號），看片尾島獸的家和漁港入口有沒有被感覺到；照慣例逐點對過截圖，摘要寫 docs/research/playtest_v1118_摘要.md。
4. 之後：v1.1.15 盲測先不改的（阿明第二場的勝負、作業漩渦太淡），看下一輪盲測還有沒有人提。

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
