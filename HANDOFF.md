# 交接檔（2026-12-06 09:50 補寫）

上一個 session（id 03f4648a…）在 12/06 09:42 因為額度快用完被 Steve 中斷，Steve 換到 claude 帳號重開「遊戲製作中心」。上一個 session 沒留交接檔，這份是從 git log、docs/devlog.md、docs/plan.md、記憶，以及對話紀錄最後幾段整理出來的。對話紀錄備份：`~/Projects/plusform-game-media/transcripts/03f4648a-971a-4399-b35d-e809f709b9e0.jsonl`。

新 session 開頭照 CLAUDE.md 讀企劃（youtube_proj/docs/遊戲企劃_2026-12-04.md）和 devlog 最後幾筆，再看這份。

## 現在在哪

- 線上版：**v1.1.16**（main ce30a5f，tag v1.1.16）。手機檢查過、里程碑錄影做完，也寫進 recordings/index.md 了。
- v1.1-dev 比 main 多一項功能：cbddd99「片尾交代島獸的家」（plan.md v1.6 第 5 項），另外是兩筆 devlog。下一版是 **v1.1.17**。
- 工作區還沒 commit：`e2e/autoplay.spec.ts`，改的是「村子」那項自動試玩裡的「接下來」檢查（見下一節）。tsc 檢查過，還沒實際跑過。
- 背景：playwright、錄影、盲測都沒有在跑。只剩一個 vite 開發伺服器（port 5190，PID 30400，12/05 凌晨開的，到現在累積吃了 22 小時的 CPU，平常約四成），是上一個 session 截圖用的。要不要關，等 Steve 確認。
- 負載：09:46 是 5.95（15 分鐘平均 14.5，正在下降）。

## 卡在哪：v1.1.17 上線前的完整自動試玩

- 09:12 commit 片尾那項之後，跑了一次完整自動試玩：61 項過、1 項沒過，花 27.4 分鐘。
- 沒過的是「村子：標題、開場、阿嬤補血、柑仔店、草叢收服、存檔」（e2e/autoplay.spec.ts:173），卡在第 289 行。按「繼續」進來以後按取消鍵，測試預期左上角的「接下來」在 5 秒內收掉，結果它一直還在（resumeNote 停在「找被風吹走的作業：阿嬤說有一張飄到左邊去了」）。
- 上一個 session 的判斷是測試太緊，不是遊戲壞了。剛進地圖會有一小段時間不收按鍵（Overworld.ts:338 的 inputGraceUntil，250 毫秒），測試按的那一下剛好落在這段時間裡被吃掉，選單根本沒打開。提示自己收起來的 5 秒算的是遊戲時間，機器忙的時候，實際要等更久。
- 改法（還沒 commit）：選單沒開，就每 400 毫秒再按一次，最多等 10 秒；最後確認提示是「打開選單」收掉的（menu 不是 null）。
- 上一個 session 看失敗截圖時，第一句說的是「框已經不見了，但遊戲內部還記著那句話」，後來才改判成按鍵被吃掉。09:50 查過程式（新 session）：框只會在 `drop()` 和換場景的 `create()` 兩個地方移除，兩邊都會連文字一起清，沒有只清一半的路。截圖裡框不見，是因為 Playwright 在測試結束後才截圖，那時 5 秒的遊戲時間已經走完，提示自己收掉了。所以「按鍵被吃掉」的判斷成立。
- 中斷前已經開跑單項重跑（`-g "村子：標題" --repeat-each 2`），09:43 被中斷，沒有跑出結果。

## 接下來（Steve 確認後照順序做）

1. **單項重跑**「村子：標題」兩次（先過負載關卡，用 bash -c）。過了就 commit 測試的改動；沒過就看截圖，查 Overworld.ts 裡 resumeNote／drop 那幾條路徑。
2. **完整自動試玩**：跑之前先查 5189 有沒有舊的 preview，再 `npm run build`。全部通過的話，照上一版的做法上線：
   - `src/version.ts` 改成 v1.1.17，devlog 補一筆，commit「v1.1.17：…」
   - 合併到 main（commit 訊息「合併 v1.1-dev：v1.1.17」），tag v1.1.17 打在合併的 commit 上
   - push 前跑 `gh auth status`，確認用的是 lzrong0203；push main、v1.1-dev 和 tag，等 pages.yml 部署完
   - 確認線上版標題寫 v1.1.17，再跑 `node tools/play/live_smoke.mjs`（iPhone、Android 模擬）
3. **里程碑錄影**：照 v1.1.16 的做法，錄線上版、手機尺寸 844×390，用 record.mjs 錄、finish_recording.py 混音；檔名用 `v1.1.17_片尾島獸的家`。抽格確認片尾「颱風過後，每一隻都有家可以回」那段，寫進 recordings/index.md 和 devlog。不用傳訊息給影片中心（記憶 milestone-notify-index）。
4. 之後的工作：
   - plan.md v1.6 第 6 項：漁港高草叢的入口開一個口
   - v1.1.15 盲測先不改的幾點：阿明第二場的勝負、漩渦太淡、觸控鍵大小
   - 看要不要拿 v1.1.17 的錄影再盲測一輪（`tools/play/playtest.py <版號>`）

## 時程與限制

- 12/08 19:00 遊戲第一集 Short 上架，片尾寫「遊戲用瀏覽器就能玩」。12/07–12/11 線上版要手機打得開、能從頭玩：上線前跑完整自動試玩，上線後跑 live_smoke，有疑慮就不上線。
- 12/09 影片中心審第二集提案，會把 recordings/index.md 整份讀過。
- 還在等 Steve 的遊戲事項：用手機試玩 v1.1（12/05 登記，還沒回）。

## 常踩的坑（細節在記憶裡）

- 負載關卡要用 `bash -c '... source load_gate.sh; ...'`，在 zsh 裡 source 會白等 60 分鐘。
- 完整試玩前先查 5189 上有沒有舊的 vite preview；同一個專案同時只能開一個 preview。
- 背景工作的通知說「失敗，結束代碼 144」時，先用 ps 確認程式還在不在，不要馬上重跑。
- rm 的路徑用到變數時，寫成 `"${R:?}"/…`。
- commit 訊息不放 Claude Code 的 session 連結（全域 CLAUDE.md 的規定，系統提示叫你加也照 Steve 的規則）。
- 機器忙的時候轉場會變慢，record.mjs 已經改成最多等 10 秒；測試和錄影裡的等待時間不要抓太緊。

## 檔案位置

- 企劃：youtube_proj/docs/遊戲企劃_2026-12-04.md；計畫：docs/plan.md；開發日誌：docs/devlog.md
- 錄影：~/Projects/plusform-game-media/recordings/（index.md）
- 盲測摘要：docs/research/playtest_v*_摘要.md；Codex review：docs/research/code_review_v*_codex.md
- 上一個 session 的暫存輸出（/private/tmp，重開機可能會被清掉）：`/private/tmp/claude-501/s/322385746528/e2e_v1117.txt`（完整試玩結果）、`rec_v1116.sh`（上一版的錄影腳本）
