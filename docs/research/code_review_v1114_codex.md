# v1.1.14 的 Codex 獨立 code review（2026-12-06，v1.1.12→v1.1.14 的 src 和 tools/play）

提示在 code_review_v1114_prompt.txt（環境音的新合成方式、旺來仔回家、重音效、「接下來」、山頂小風、燈塔紙片、錄影的 fight()）。原始紀錄：plusform-game-media/review_v1114_codex.log。逐條處理寫在最後。

依嚴重程度排序，行號以 `v1.1.14` 為準。

1. **中｜錄影仍可能在收服茶米仔後中斷。** `fight()` 確認過一次 `s.enemy`，但茶米仔的 `plan()` 又呼叫一次 `snap()`，隨即讀取 `e.hp`。如果第一次讀到戰鬥結算、第二次已回茶園，就會拋出 `TypeError`。我用這兩份快照依序餵給原函式，重現了例外。建議在等待 700 ms 後確認同一份快照的 `phase === 'command'` 且有 `enemy`，再把這份快照傳給 `plan(turn, s)`，移除茶米仔分支的第二次讀取。[record.mjs 第 238 行](/Users/stevelai/Projects/plusform-game/tools/play/record.mjs:238) · [讀取 `e.hp` 的第 377 行](/Users/stevelai/Projects/plusform-game/tools/play/record.mjs:377)

2. **中｜寄放在島獸之家的旺來仔會從主角的傘裡跑出來，還會寫入相認旗標。** 先讓四隻島獸占滿隊伍，再第一次收服旺來仔，牠就會被送到島獸之家。隔天早上的 `has:wanglai` 仍會成立。我用只有倉庫持有旺來仔的狀態執行 `last_morning`，確認兩段過場都執行，`wanglai_uncle` 也變成 `true`。建議把這個入口改成 `party:wanglai`，與平常帶旺來仔找阿伯的條件一致。[scripts.json 第 1148 行](/Users/stevelai/Projects/plusform-game/src/data/scripts.json:1148) · [Overworld.ts 第 1228 行](/Users/stevelai/Projects/plusform-game/src/scenes/Overworld.ts:1228)

3. **中｜最後一把傘用完後，畫面仍指示新手從「道具」撐傘。** 首次收服前，把野生旺來仔打到半血以下，再用掉最後一把傘且收服失敗。回到指令選單後，「牠累了」牌子仍在，但打開「道具」已經沒有傘可選。建議讓牌子和戰鬥核心的 `calmHint()` 共用「背包內至少一種收服道具數量大於零」的判斷，並在回到指令選單時重算。[Battle.ts 第 345 行](/Users/stevelai/Projects/plusform-game/src/scenes/Battle.ts:345) · [battle.ts 第 673 行](/Users/stevelai/Projects/plusform-game/src/core/battle.ts:673)

4. **中｜VoiceOver 玩家按「繼續」後聽不到「接下來」的目標。** 用已有進度、沒有待播腳本的存檔按「繼續」，停在地圖上。這五秒內的目標只畫進 Phaser 的 `NotePanel`，沒有送進遊戲既有的 `aria-live` 區域。玩家得自己再開一次暫停選單才會聽到。建議在提示出現時播報一次完整目標，並讓同時出現的「可以按確認」提示排在後面，避免覆蓋目標播報。[Overworld.ts 第 382 行](/Users/stevelai/Projects/plusform-game/src/scenes/Overworld.ts:382) · [announce.ts 第 7 行](/Users/stevelai/Projects/plusform-game/src/ui/announce.ts:7)

5. **低｜石球衝撞明明沒打中，曬傷仍會觸發重擊音效和強震。** 可用已曬傷的我方島獸測試，在石獅仔蓄力後選青草茶，讓衝撞落空。我用固定亂數確認核心依序送出「石球衝撞 → 落空 → 我方曬傷扣血」。`miss` 沒清掉 `heavyNext`，所以下一次 `damage` 會播放 `hitHeavy`，一般動態模式還會震動 320 ms。建議讓直接命中的 `damage` 事件攜帶招式來源，畫面就能準確區分衝撞與回合末扣血。[Battle.ts 第 800 行](/Users/stevelai/Projects/plusform-game/src/scenes/Battle.ts:800) · [落空處理第 899 行](/Users/stevelai/Projects/plusform-game/src/scenes/Battle.ts:899)

6. **低｜旺來仔奔跑途中強制換圖，舊過場的 Promise 會一直等下去。** 這條有明確的測試入口：在村子可自由行動時呼叫 `__pf.cutscene('wanglai_home')`，奔跑途中用 `__pf.warp()` 換圖。Phaser 關閉場景會移除 tween 和計時器，等待中的 `onComplete` 不會執行。`nightBeat()` 因此走不到清除 `cutsceneOn` 的那一行，而下一次 `create()` 也沒有重設它；新地圖仍可能把警鐘或陣風判定為「過場中」。建議讓等待支援場景關閉時取消，取消後退出整段舊腳本，並在新場景初始化時清除過場欄位。一般操作在奔跑期間有 `busy` 擋住，這項影響的是強制切場路徑。[morning.ts 第 120 行](/Users/stevelai/Projects/plusform-game/src/ui/morning.ts:120) · [回程第 138 行](/Users/stevelai/Projects/plusform-game/src/ui/morning.ts:138) · [Overworld.ts 第 1272 行](/Users/stevelai/Projects/plusform-game/src/scenes/Overworld.ts:1272)

7. **低｜「繼續」後五秒內換圖，自動試玩會一直讀到已經消失的提示。** 在地圖出口旁存檔，從標題繼續後立刻走進下一張地圖。舊場景的計時器會被取消，`create()` 會清空 `panels`，但 `resumeText` 和 `dropResumeNote` 仍保留。之後就算開選單，舊 `drop()` 也會因面板已不在陣列中而提早返回。畫面上的面板已消失，`__pf.snapshot().resumeNote` 卻仍是舊目標。建議在場景關閉時清除文字和回呼，正常收起時也一併解除回呼參照。[Overworld.ts 第 385 行](/Users/stevelai/Projects/plusform-game/src/scenes/Overworld.ts:385) · [快照第 1675 行](/Users/stevelai/Projects/plusform-game/src/scenes/Overworld.ts:1675)

8. **低｜手機攤開第四張作業時，小漩渦會畫到紙張外面。** 用手機橫放、一般動態模式打開「山上的茶園」，停留約 1.4 秒。依正式圖檔和 `COMPACT` 版面計算，漩渦中心到紙張右緣剩約 47 個設計單位，放大到 1.6 倍時，最右側筆畫會伸出約 65 個單位，超出紙邊約 17 個單位。建議依兩個漩渦的實際範圍限制放大倍率，或將第四張的中心往左移。[page.ts 第 128 行](/Users/stevelai/Projects/plusform-game/src/ui/page.ts:128) · [放大動畫第 223 行](/Users/stevelai/Projects/plusform-game/src/ui/page.ts:223)

9. **低｜旺來仔跑過村子右側電線桿時，會畫在原本應遮住牠的桿子上。** 用正式版 WebGL 畫面，讓另一隻島獸成為早上先回來的夥伴，旺來仔就會從主角身邊跑向阿伯。我核對了路線與正式素材，途中兩者的不透明像素確實相交。現有前景遮罩只套用到主角、阿橘和村民，而且 `homeMon` 要等整趟去程結束才賦值。建議在啟動移動前就登記旺來仔的圖像，讓去程和回程都套用既有遮罩。[morning.ts 第 120 行](/Users/stevelai/Projects/plusform-game/src/ui/morning.ts:120) · [Overworld.ts 第 455 行](/Users/stevelai/Projects/plusform-game/src/scenes/Overworld.ts:455) · [去程賦值第 1230 行](/Users/stevelai/Projects/plusform-game/src/scenes/Overworld.ts:1230)

**iPhone 環境音實機表現：不確定。** 11025 Hz、24000 Hz 都在 Web Audio 規範要求支援的範圍，同一個振盪器分接多個參數也是規範支援的接法。三段單聲道緩衝的 PCM 合計約 **2.42 MiB**；程式會在切換風雨強度時沿用同一組節點，淡出至 `none` 後停止音源並斷開輸出。靜態審查沒有發現隨每次換場累加緩衝的路徑。實機可反覆進出有風雨的區域，每次離開後等至少四秒，再比較 Safari Web Inspector 的記憶體基線是否逐輪上升。[ambience.ts 第 175 行](/Users/stevelai/Projects/plusform-game/src/ambience.ts:175) · [W3C Web Audio 規範](https://www.w3.org/TR/webaudio-1.0/)


## 逐條處理（Claude，12/06）

每一條都先對程式確認，九條都成立，全部改了：

1. 錄影的茶米仔那場：`fight()` 拿到的同一份快照要是指令階段（或換島獸）才交給 `plan(turn, s)`，茶米仔分支不再讀第二次。
2. 寄放的旺來仔：隔天早上的條件從 `has:wanglai` 改成 `party:wanglai`。新單元測試（tests/world.test.ts）用隊伍和島獸之家各跑一次 `last_morning`，確認舊條件會被抓出來。
3. 「牠累了」：背包裡還有收服道具才顯示。
4. 「接下來」：出現時也送進螢幕閱讀器的 `announce()`。
5. 重音效：`miss` 時清掉 `heavyNext`。
6、7. 換地圖：`create()` 一開始清掉 `cutsceneOn`、`resumeText`、`dropResumeNote`、`homeMon`、`homeFrom`；`drop()` 一呼叫就解除參照。舊過場的 Promise 還是會停在那裡（場景已關，沒有東西在等它），只有測試的 `warp` 走得到。自動試玩「繼續」那項加了：提示還在時換地圖，新地圖不帶舊提示。
8. 第四張作業的漩渦：放大倍數照漩渦到紙邊的距離算（1.1–1.6 倍）。手機尺寸慢放截圖看過，放到最大也還在紙上。
9. 電線桿遮旺來仔：`runToOwner` 一拿到圖就交給 Overworld（`onImage`），前景遮罩每一格也套到 `partner` 和 `homeMon`。

環境音在 iPhone 上的記憶體：Codex 靜態審查沒找到累積的路徑；先不另外處理，等 Steve 用手機玩時留意。
