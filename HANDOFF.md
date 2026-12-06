# 交接檔（2026-12-06 晚上更新）

12/06 09:42 上一個 session（id 03f4648a…）因額度中斷，Steve 換帳號重開；新的 session 補寫這份交接檔，Steve 看過說「好」。往後每做完一段就更新這份，下次換帳號直接接。
對話紀錄備份在 `~/Projects/plusform-game-media/transcripts/`（每回合結束 record_guard 自動備份）。

新 session 開頭照 CLAUDE.md 讀企劃（youtube_proj/docs/遊戲企劃_2026-12-04.md）和 docs/devlog.md 最後幾筆，再看這份。

## 現在在哪

- 線上版：**v1.1.22**（main d1924bb，tag v1.1.22）。12/06 晚上連出三版：
  - v1.1.20 系統設計準則第二批＋v1.8 隨身小物；
  - v1.1.21 不攻擊的招有用處（伸懶腰、翻肚撒嬌大幅，纏線多留一回合）＋同屬性島獸各有定位（Steve 選「只調能力和招式」）；
  - v1.1.22 茶米仔改回耐打（v1.1.21 錄影抓到劇情那場被一下打倒）。
- 三版都跑過完整自動試玩 69 項、live_smoke，也都錄了影，寫進 recordings/index.md。單元測試 223 項。
- 每版必查 1–3 已寫成單元測試（tests/system_v18.test.ts、tests/bt3_status.test.ts）；4–8 要遊玩紀錄。
- 系統設計準則現況 17 個問題已處理：#1（玩家這邊）#2 #3 #4 #5 #6 #7 #8 #9 #10 #11 #12 #15 #16。

## 接下來

1. 還沒做：對手選招的評分（不攻擊的招固定 25 分，BT5；瞪你喔只在風颱仔那場勉強有用，一起看）；每版必查 4–8 要遊玩紀錄（`window.__pf.telemetry()`）和照路線走的機器人；#13 只帶阿橘也能過、#14 附加效果看不到、#17 招式次數。
2. 教訓：自動試玩只檢查「跑得完」，劇情那隻收不收得到是錄影才看到。之後改島獸數字時，跑一下 system_v18 的「劇情茶米仔打不倒」這類檢查，必要時多加一條。
3. 其他島獸的招式動畫（plan v1.7 第 4 項）；盲測提示詞加兩份準則附錄的問題；可另錄一段隨身小物在戰鬥裡（平安符、香包）的展示片段給影片中心。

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
