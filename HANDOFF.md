# 交接檔（2026-12-08 更新）

12/06 09:42 上一個 session（id 03f4648a…）因額度中斷，Steve 換帳號重開；新的 session 補寫這份交接檔，Steve 看過說「好」。往後每做完一段就更新這份，下次換帳號直接接。
對話紀錄備份在 `~/Projects/plusform-game-media/transcripts/`（每回合結束 record_guard 自動備份）。

新 session 開頭照 CLAUDE.md 讀企劃（youtube_proj/docs/遊戲企劃_2026-12-04.md）和 docs/devlog.md 最後幾筆，再看這份。

## 現在在哪

- 線上版：**v1.1.26**（main 3a5af0f，tag v1.1.26 在 2d3cac1：之後只補了 e2e 型別）。12/06 晚上連出五版：
  - v1.1.20 系統設計準則第二批＋v1.8 隨身小物；
  - v1.1.21 不攻擊的招有用處＋同屬性島獸各有定位；
  - v1.1.22 茶米仔改回耐打；
  - v1.1.23 **iPhone 打不開**：Phaser 特效備用畫布讓 WebKit 顯示記憶體 1.2 GB（直拿 2.2 GB）。修法是 `disablePreFX`／`disablePostFX`、手機關 `antialiasGL`、直拿時畫布照橫的 3:2 排，降到約 0.4–0.7 GB。
- v1.1.24：iPhone 轉了幾次畫面放大（Phaser 3.90 orientationchange 時用舊外框尺寸重排又不再檢查），src/main.ts 每 0.3 秒比畫布和外框修掉；e2e/iphone_rotate.spec.ts（WebKit）來回轉檢查。
- v1.1.25（12/07）：iPhone 商店裡「突然變大」是 Safari 點兩下放大整頁（截圖裡網頁方向鍵也跟著大；CSS touch-action 在 iPhone 擋不住）。src/zoomGuard.ts：按鍵 touchstart 取消預設動作、gesturestart 沒放大時擋、viewport 不准縮放、放大時顯示「兩隻手指往內捏」提示。等 Steve 真機試（yt.py steve iphone_zoom_v1125）；本機沒有 iOS 模擬器。
- Steve 12/06 20:40 iPhone Safari 確認 v1.1.23 **打得開、能玩**，已回報影片中心（文案不用改）。v1.1.24 等他再轉轉看（yt.py steve iphone_rotate_v1124）；又打不開才需要通知影片中心。
- 每版都跑過完整自動試玩（現在 74 項）、live_smoke（現在量 WebKit 實際記憶體，含直拿）、錄影寫進 recordings/index.md。單元測試 229 項。
- 每版必查 1–3 已寫成單元測試；4–8 要遊玩紀錄。

## 接下來

1. v1.1.25 AI 全程盲測做完（docs/research/playtest_v1125_摘要.md）：成立的四點 v1.1.26 修了。摘要「先不改」那張表是下一輪的候選：「平」看不懂、相剋在做決定的畫面看不到、打中沒手感、最後一場重複、撐傘動畫長、柑仔店看不到頭家娘、風吹仔太晚出場。
   錄影程式要補：某一場打開招式選單停一下（D1、D2 才問得了）；查最後一場打完到放線之間為什麼等 75 秒。
2. 還沒做：對手選招的評分（不攻擊的招固定 25 分，BT5；瞪你喔只在風颱仔那場勉強有用，一起看）；每版必查 4–8 要遊玩紀錄（`window.__pf.telemetry()`）和照路線走的機器人；#13 只帶阿橘也能過、#14 附加效果看不到、#17 招式次數。
3. 教訓：自動試玩只檢查「跑得完」，劇情那隻收不收得到是錄影才看到。之後改島獸數字時，跑一下 system_v18 的「劇情茶米仔打不倒」這類檢查，必要時多加一條。
4. 其他島獸的招式動畫（plan v1.7 第 4 項）；盲測提示詞加兩份準則附錄的問題；可另錄一段隨身小物在戰鬥裡（平安符、香包）的展示片段給影片中心。

## 時程與限制

- 12/08 19:00 遊戲第一集 Short 上架，片尾寫「遊戲用瀏覽器就能玩」。12/07–12/11 線上版要手機打得開、能從頭玩：上線前跑完整自動試玩，上線後跑 live_smoke，有疑慮就不上線。
- 12/09 影片中心審第二集提案，會把 recordings/index.md 整份讀過。里程碑不用傳訊息，只有手機打不開、撤掉某段、一定要進影片的事件才通知（記憶 milestone-notify-index）。
- Steve 12/08：「我覺得你跟試玩AI處理就好，全程 AI 試玩也是亮點」→ 不再請他從頭試玩，交給 Gemini、Codex 盲測（game_v02_play 結案）。還在等他的只剩 iphone_zoom_v1125（真機才看得出來）。
- 12/08 中午前 Steve 院內分享影片優先：開錄影、完整試玩、算繪前先看它的配音算繪有沒有在跑（記憶 yield-agmu-1208）。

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
