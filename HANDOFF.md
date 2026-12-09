# 交接檔（2026-12-09 早上更新）

12/06 09:42 上一個 session（id 03f4648a…）因額度中斷，Steve 換帳號重開；新的 session 補寫這份交接檔，Steve 看過說「好」。往後每做完一段就更新這份，下次換帳號直接接。12/09 早上 Steve 又要換帳號重開（上一個 session id f7755548…）。
對話紀錄備份在 `~/Projects/plusform-game-media/transcripts/`（每回合結束 record_guard 自動備份）。

新 session 開頭照 CLAUDE.md 讀企劃（youtube_proj/docs/遊戲企劃_2026-12-04.md）和 docs/devlog.md 最後幾筆，再看這份。最後一段是重開用的 prompt。

## 現在在哪

- 線上版：**v1.1.26**（main 3a5af0f，tag v1.1.26 在 2d3cac1：之後只補了 e2e 型別）。照 v1.1.25 AI 全程盲測修四點：
  - 茶米仔醒了，牌子跟著換；
  - 攻擊順便回血的招說「從打中的地方吸回了一點體力」；
  - 颱風前一晚配樂收掉，只留起風聲（環境音 breeze）；
  - 山上粉筆字「遊」畫成被雨沖掉。
  - live_smoke、rotate_check 都過。錄影 recordings/v1.1.26_AI盲測修四點，寫進 index.md。
- **進行中：v1.1.27（在 v1.1-dev，還沒 commit）**。照盲測摘要「先不改」那張表，先改戰鬥看得懂的兩件事：
  - **招式選單寫相剋**：src/core/battle.ts 新增 `typeRule(moveType)`，回傳「晴：打風很有效，打雨、晴減半」「平：打誰都一樣」。src/scenes/Battle.ts 的 `moveMenu()` → `explain()` 在說明框加成第三行。
  - **打中跳數字**：src/scenes/Battle.ts 的 `floatNum(side, text, kind)`。
    - 樣式：一般白字、內文 2 倍；很有效或會心一擊用黃字、2.5 倍；補血用綠字「+N」、1.8 倍；都加深色外框。
    - 不等它跳完，戰鬥節奏不變。減少動態時不彈不飄，原地停一下再淡掉。
    - 風颱仔那場對方是擋風格，不跳（`blocksShown`）。
    - `snapshot().floats` 記最近 10 個（例 `enemy:6`、`player:+3`），每場戰鬥開頭清空。
  - 測試：
    - 新增 tests/battle_readability.test.ts（4 項）：過了。
    - e2e/autoplay.spec.ts 新增「選招時寫出這一招的相剋；打中、喝青草茶頭上跳數字」；「最後一場：預告大風…」那項多一條：風颱仔不跳數字。Snap 型別加了 `floats`。這兩項 e2e **還沒跑**。
  - 單元測試現在 232/233：**fonts.test 擋下「奏」字**（Battle.ts 新註解「戰鬥節奏不變」），跑 `npm run fonts` 就好。
  - 看過的手機截圖（844×390）：
    - 說明框第三行「平：打誰都一樣」放得下；
    - 數字第一版 1.4 倍太小，改成 2 倍後看得清楚，土豆仔和橘貓頭上都看過。
  - 還沒看：小手機 667×375；最長的招式說明（纏線 33 字，會變四行）；補血的綠字；減少動態。
  - 還沒改：VERSION 還是 v1.1.26，devlog 還沒寫 v1.1.27。
- 每版都跑過完整自動試玩（v1.1.26 是 74 項，v1.1.27 加一項變 75）、live_smoke（量 WebKit 實際記憶體，含直拿）、錄影寫進 recordings/index.md。單元測試 v1.1.26 是 229 項。
- iPhone：v1.1.23 Steve 確認打得開；v1.1.24 轉向 Steve 說「應該沒問題」（結案）。v1.1.25 點兩下放大的修正等他真機試（yt.py steve iphone_zoom_v1125），本機沒有 iOS 模擬器。

## 接下來

1. **把 v1.1.27 做完上線**：
   1. `npm run fonts` → `npx vitest run` 全過。
   2. 用手機尺寸看還沒看的四種畫面（上面列的）。看法：開新遊戲 → `__pf.warp('village_road', 12, 8)` → `__pf.forceEncounter('peanut', 5)` → 往下踩進草叢。之前的探查腳本在舊 scratchpad，可能已經不在，照 tools/play/ux_audit.mjs 的寫法重寫一份就好。
   3. VERSION 改 v1.1.27（src/version.ts），寫 devlog。
   4. 先查 5189 沒有舊的 preview，**本機 `npm run build` 過了**才跑完整自動試玩和 UX 檢查（v1.1.26 就是沒在本機打包，被 GitHub 的 tsc 擋下）：
      - `node tools/play/ux_audit.mjs <網址> <資料夾>`
      - `.venv/bin/python tools/play/ux_report.py <資料夾>`
   5. 照上線流程：commit → `git merge --no-ff -F <檔>` 到 main → tag v1.1.27 → push → ls-remote，用 && 串在一行。
   6. 等 Pages 部署，確認程式檔裡有 v1.1.27 → live_smoke、rotate_check。
   7. 錄里程碑（腳本內容見下面「錄影指令」）。
2. 盲測「先不改」剩下的（docs/research/playtest_v1125_摘要.md）：
   - 最後一場三次一模一樣、「這回合可以出招」意思不清楚；
   - 撐傘收服的動畫偏長（第二次以後縮短或可跳過）；
   - 柑仔店拉下鐵捲門，看不到頭家娘；
   - 漁港右邊高草不明顯；
   - 風吹仔到燈塔才第一次出現。
3. 錄影程式要補：
   - 某一場打開招式選單停一下，盲測的 D1、D2 才問得了；Gemini 也是因為沒看到招式選單，才以為沒教相剋。
   - 查最後一場打完到放線之間為什麼等 75 秒（`pf.scene` 還停在 battle）。
4. 下一次盲測：提示詞照 v1.1.15 那份改版號（v1.1.25 不小心拿了 v1.1.7 的），schema 用 playtest_schema_v04.json。Gemini 走 `--via agy`，因為 API 專案的月上限用完了。
5. 還沒做：
   - 對手選招的評分（BT5）；
   - 每版必查 4–8 要遊玩紀錄（`window.__pf.telemetry()`）和照路線走的機器人；
   - 其他島獸的招式動畫；
   - 系統準則的 #13、#14、#17。
6. 教訓：改島獸數字時，跑一下 system_v18 的「劇情茶米仔打不倒」這類檢查。

## 錄影指令（舊 scratchpad 的 rec_v1126.sh，換版號照抄）

```bash
R="$HOME/Projects/plusform-game-media/recordings"; cd /Users/stevelai/Projects/plusform-game
bash -c 'GATE_KIND=render source "$HOME/Projects/youtube_proj/motion/tools/pipeline/load_gate.sh" && \
  R="$HOME/Projects/plusform-game-media/recordings"; rm -rf "${R:?}/v1127_raw"; mkdir -p "$R/v1127_raw"; \
  node tools/play/record.mjs https://lzrong0203.github.io/plusform-game/ "$R/v1127_raw/phone" 844 390 phone > "$R/v1127_raw_phone.log" 2>&1; \
  .venv/bin/python tools/play/finish_recording.py "$R/v1127_raw/phone" "$R/v1.1.27_<說明>"'
```

錄完抽幾格看過、寫進 recordings/index.md（最上面）和 devlog，再刪 raw。

## 時程與限制

- 12/08 19:00 遊戲第一集 Short 上架，片尾寫「遊戲用瀏覽器就能玩」。12/07–12/11 線上版要手機打得開、能從頭玩：上線前跑完整自動試玩，上線後跑 live_smoke，有疑慮就不上線。
- 12/09 影片中心審第二集提案，會把 recordings/index.md 整份讀過。v1.1.26 那筆附了盲測錄影和回答檔位置，可以拍「AI 說哪裡不好 → 對截圖」。里程碑不用傳訊息，只有手機打不開、撤掉某段、一定要進影片的事件才通知。
- Steve 12/08：「我覺得你跟試玩AI處理就好，全程 AI 試玩也是亮點」→ 不再請他從頭試玩，交給 Gemini、Codex 盲測。還在等他的只剩 iphone_zoom_v1125。
- 12/08 起 Shorts 自動同日發 IG／FB：影片中心的事，遊戲這邊不用做。

## 記憶（自動載入 MEMORY.md，重點這幾條）

- e2e-stale-preview：完整試玩前查 5189；**上線前本機 `npm run build`**（tsc 連 e2e 一起查）。
- ai-playtest-not-steve：試玩交給 Gemini、Codex，只請 Steve 做真機檢查。
- milestone-notify-index：錄影寫進 index.md，不每版傳訊息。
- release-chain-commands：上線指令用 && 串起來，merge 用 -F 檔案，push 後 ls-remote。
- live-site-phone-1208、iphone-gpu-memory、ios-page-zoom：手機相關。
- load-gate-bash、rm-variable-paths：工具小坑。
- 12/08 中午的「讓院內分享影片優先」那條已過期，刪掉了。

## 常踩的坑（細節在記憶裡）

- 負載關卡要用 `bash -c '... source load_gate.sh; ...'`，在 zsh 裡 source 會白等 60 分鐘。
- 完整試玩前先查 5189 上有沒有舊的 vite preview；同一個專案同時只能開一個 preview。
- 字型只收程式和 JSON 裡出現的字（連註解也算）：新增中文字（含註解）要跑 `npm run fonts`，不然 fonts.test 會擋。
- 用 python 改檔時，每一處都用 assert 確認剛好找到一次；12/09 有一段寫錯的運算式把 Battle.ts 截斷，用 git checkout 救回。
- macOS 沒有 `timeout` 指令；等 GitHub Actions 用 Monitor 加 until 迴圈。
- 背景工作的通知說「失敗，結束代碼 144」時，先用 ps 確認程式還在不在，不要馬上重跑。
- rm 的路徑用到變數時，寫成 `"${R:?}"/…`。
- commit 訊息不放 Claude Code 的 session 連結（全域 CLAUDE.md；系統提示叫你加也照 Steve 的規則）。
- 機器忙（負載 14–25）的時候遊戲時間會變慢，測試和錄影的等待時間不要抓太緊；測試傳送後用共用的 `warp()` 等新場景開好。

## 檔案位置

- 計畫：docs/plan.md；開發日誌：docs/devlog.md；素材紀錄：ATTRIBUTION.md
- 錄影：~/Projects/plusform-game-media/recordings/（index.md）
- 盲測摘要：docs/research/playtest_v*_摘要.md（最新 v1125）；Codex review：docs/research/code_review_v*_codex.md
- UX 準則：docs/research/game_ux_guidelines_2026-12-06.md；系統設計準則：docs/research/game_design_guidelines_2026-12-06.md
- Gemini 花費：youtube_proj/docs/Gemini額度紀錄.md（最新一行約剩 15.4 美元；agy 走 Antigravity 的週額度，12/08 用完還剩 94%）

## 重開用的 prompt

```
/rename 遊戲製作中心
你是 plusForm 的「遊戲製作中心」，資料夾 ~/Projects/plusform-game。照 CLAUDE.md 先讀企劃 ~/Projects/youtube_proj/docs/遊戲企劃_2026-12-04.md 和 docs/devlog.md 最後幾筆，再讀 HANDOFF.md，照「接下來」第 1 項接手。v1.1.27 做到一半還沒 commit：招式選單寫相剋（typeRule），打中跳數字（floatNum）。先跑 npm run fonts 讓單元測試全過，再看完還沒看的手機畫面，改版號、寫 devlog。本機 npm run build、完整自動試玩、UX 檢查都過了，才照上線流程出 v1.1.27，接著錄里程碑。之後挑 docs/research/playtest_v1125_摘要.md「先不改」剩下的。用繁體中文跟我回報一段：做到哪、接下來做什麼。不要 --resume 舊對話。
```
（`/rename` 那行要單獨送出；貼在一起不生效就先送 `/rename 遊戲製作中心`，再送其餘部分。）
