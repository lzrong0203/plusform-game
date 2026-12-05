# v1.1.4 的 Codex 獨立 code review（2026-12-05，v1.1.1→v1.1-dev 的 src）

提示在 code_review_v114_prompt.txt（特別看用到才載、配樂快取、補邊、iPhone 記憶體）。原始紀錄：plusform-game-media/review_v114_codex.log。逐條處理寫在最後。

已比對 `v1.1.1..v1.1-dev` 的 `src/`，以下行號對應 `v1.1-dev` 的 `e6d97a7`。最優先修的是插畫解碼失敗會卡住主線，以及配樂快取實際可超過三首。這兩項都已用專案安裝的 Phaser 3.90 在記憶體中重現。TypeScript 型別檢查通過，全程未修改檔案。以下貼圖容量依實際素材尺寸計算，iPhone Safari 的分頁重開門檻未做實機量測。

### 高嚴重度

1. **插畫下載成功但解碼失敗，送別或颱風夜會永久卡住。** 讓 `ill_sendoff.webp` 在燈塔預載與開卡重試時都回傳 HTTP 200，但內容是毀損的 WebP 或 HTML。Phaser 會發出整批 `complete`，卻不會發出這段程式等待的 `filecomplete-image-*` 或 `loaderror`。實測整批已結束，`ensureImages()` 的 Promise 仍未完成，玩家按 A 也無法繼續。建議在整批 `complete` 時結束剩餘等待、移除逐檔監聽，交給 `StoryCard.open()` 既有的缺圖判斷跳過該卡。[lazy.ts:35](/Users/stevelai/Projects/plusform-game/src/ui/lazy.ts:35) · [card.ts:23](/Users/stevelai/Projects/plusform-game/src/ui/card.ts:23)

2. **切場後才解碼完成的配樂會逃過三首上限，測試介面也看不到。** 讓標題預載的 `bgm_village` 慢一點，從標題按「繼續」讀茶園存檔，再讓村莊曲完成解碼。標題關閉時 Phaser 已移除該場景的 `filecomplete` 監聽，但解碼結果仍會寫進全遊戲共用的 `cache.audio`，因此 `touch()` 沒有登記這首。實測全域快取有四首，`cachedTracks()` 只顯示三首。建議在遊戲層監聽音訊快取的 `add` 事件，把所有 `bgm_` 納入回收，測試直接核對 `cache.audio.getKeys()`。[audio.ts:52](/Users/stevelai/Projects/plusform-game/src/audio.ts:52) · [Title.ts:55](/Users/stevelai/Projects/plusform-game/src/scenes/Title.ts:55) · [main.ts:254](/Users/stevelai/Projects/plusform-game/src/main.ts:254)

### 中嚴重度

3. **新地圖底圖載入失敗，遊戲仍讓玩家在缺圖畫面上走。** 從村子第一次進竹林時，讓 `map_bamboo.webp` 回 404。載入提示會正常消失，但 `create()` 隨即用 Phaser 的 `__MISSING` 建立整張地圖和四邊補圖。此時碰撞仍在，目的地也已存檔，玩家卻看不到路。建議將底圖列為必要素材，在建立地圖前確認 `textures.exists(mapKey)`，失敗時提供可操作的重試。標題有相同的備援缺口：只讓 `title.webp` 失敗，`keepOnly([])` 之後要用的 `map_village` 也沒載入。標題預載應在主圖缺失時排入備援圖。[lazy.ts:70](/Users/stevelai/Projects/plusform-game/src/ui/lazy.ts:70) · [Overworld.ts:209](/Users/stevelai/Projects/plusform-game/src/scenes/Overworld.ts:209) · [Title.ts:24](/Users/stevelai/Projects/plusform-game/src/scenes/Title.ts:24)

4. **片尾中斷後按「繼續」，會先解開約 53 MB 馬上要丟掉的圖。** 在遊戲片尾關分頁，重開後繼續。`Overworld.preload()` 先載入村子的 14 張圖，共約 63.04 MB，到 `create()` 才檢查 `credits_owed` 並轉進片尾。片尾只留兩張，共約 10.12 MB。建議讀檔入口直接依 `credits_owed` 進片尾，或讓地圖預載在這個分支跳過區域素材。[Overworld.ts:183](/Users/stevelai/Projects/plusform-game/src/scenes/Overworld.ts:183) · [Overworld.ts:191](/Users/stevelai/Projects/plusform-game/src/scenes/Overworld.ts:191) · [Credits.ts:68](/Users/stevelai/Projects/plusform-game/src/scenes/Credits.ts:68)

5. **破關後三張劇情插畫會常駐所有地圖和戰鬥。** 看完片尾回村，再到茶園遇敵。`sent_off` 永久成立，因此片尾剛釋放的送別、颱風夜插畫會重新載入，三張插畫合計 **24.88 MB**。同一份清單也讓新遊戲在尚未撿到任何作業時就載齊五頁，共 **8.87 MB**。建議插畫在開卡時載入，換卡時保留舊圖到新圖淡入完成。作業則在首次攤開、從選單查看或並排比較時，載入實際要顯示的頁面。[lazy.ts:64](/Users/stevelai/Projects/plusform-game/src/ui/lazy.ts:64) · [card.ts:25](/Users/stevelai/Projects/plusform-game/src/ui/card.ts:25) · [Overworld.ts:770](/Users/stevelai/Projects/plusform-game/src/scenes/Overworld.ts:770)

6. **同一張地圖打完每場戰鬥都重建補邊，調暗模式還會重算整張地圖。** 在茶園連打兩場即可觀察。四張 `edge_*` 在戰鬥中仍留著，回茶園才刪除重建，每次做 324 次 `drawImage` 和四次 `refresh()`。四張畫布的像素合計約 2.99 MB，Phaser 還持有等尺寸的 `ImageData`。若使用 `?look=d`，進戰鬥時又會刪掉 `map_mountain_tea@dim`，回來逐一處理 6,635,520 個像素。建議讓補邊和調暗圖都跟著來源地圖與畫風管理，同區戰鬥往返重用，離區或進片尾時釋放。[Overworld.ts:470](/Users/stevelai/Projects/plusform-game/src/scenes/Overworld.ts:470) · [Overworld.ts:523](/Users/stevelai/Projects/plusform-game/src/scenes/Overworld.ts:523) · [lazy.ts:52](/Users/stevelai/Projects/plusform-game/src/ui/lazy.ts:52) · [look.ts:55](/Users/stevelai/Projects/plusform-game/src/ui/look.ts:55)

7. **剛要求預載的戰鬥曲，會被同一輪地圖配樂載入淘汰。** 連續經過不同配樂的地圖，途中不開戰。每次進圖都呼叫 `prefetch('bgm_battle')`，但快取命中就直接返回，沒有更新使用順序。已用本分支程式重現：最後一首地圖曲完成時，戰鬥曲被清掉，下一場遇敵要重新載入、解碼才有音樂。建議快取命中也呼叫 `touch()`，並測試地圖曲完成**之後**戰鬥曲仍在快取。[audio.ts:48](/Users/stevelai/Projects/plusform-game/src/audio.ts:48) · [Overworld.ts:324](/Users/stevelai/Projects/plusform-game/src/scenes/Overworld.ts:324)

8. **最終戰前，對話框仍會完整蓋住正在說話的阿明。** 在 844×390 橫向版面，讓阿明在燈塔三樓現身，走到 `(10,2)` 朝上推門，翻到「阿明：『它……是不是在怕？』」。以實際素材與鏡頭參數代入，阿明在畫面設計座標的縱向範圍約為 472–585，下方對話框是 448–624。第一句是旁白，翻到第二句時沒有重新找說話者；即使直接傳入第二句，程式也會因主角在上方而提前返回。建議每次 `next()` 及尺寸變更都用當句台詞，先檢查說話者與上下框的交集，再以主角位置決定。[widgets.ts:155](/Users/stevelai/Projects/plusform-game/src/ui/widgets.ts:155) · [Overworld.ts:1523](/Users/stevelai/Projects/plusform-game/src/scenes/Overworld.ts:1523) · [trainers.json:93](/Users/stevelai/Projects/plusform-game/src/data/trainers.json:93)

### 低嚴重度或限定模式

9. **畫風實測模式在預載中切換，會讓整張村子缺圖。** 用 `?set=pixel-codex` 開始遊戲，限速後在村子顯示「載入中」時切回正式版。預載清單已按像素版決定，但 `session.set` 立刻變更。Phaser 在 `LOADING` 時的 `isActive()` 為 `false`，切換程式也不會排定重開。結果 `create()` 取用未載入的正式版 `map_village`。建議把畫風選擇暫存到可安全切換時才套用，讓同一輪 `preload()` 與 `create()` 使用相同畫風。[lazy.ts:66](/Users/stevelai/Projects/plusform-game/src/ui/lazy.ts:66) · [main.ts:158](/Users/stevelai/Projects/plusform-game/src/main.ts:158) · [main.ts:175](/Users/stevelai/Projects/plusform-game/src/main.ts:175)

10. **借走土豆仔後，在牠原本站的格子存檔，讀回會被搬走。** 借走土豆仔、尚未清除坍方時，走到茶園 `(6,27)` 存檔，再重新整理並繼續。用實際地圖執行 `safeSpot()`，結果是 `(6,28)`。場景已讓出原格，讀檔卻仍把所有 NPC 定義都算成障礙。建議場景與讀檔共用同一個 NPC 可見條件，只讓當下存在的村民佔格。[mountain_tea.json:282](/Users/stevelai/Projects/plusform-game/src/data/maps/mountain_tea.json:282) · [map.ts:275](/Users/stevelai/Projects/plusform-game/src/core/map.ts:275)

11. **腳本換地圖時，目的地的 NPC 會提前出現在舊地圖。** 第二天在村裡請阿伯載上山。`warp()` 先改 `session.game.map`，再用 220 毫秒淡出舊場景；這段期間 `run()` 已收到 `goto`，卻仍執行 `spawnShown()`，於是把茶園阿婆、阿明與其影子建立在村子上。建議只在腳本於原地圖正常結束時同步 NPC，`goto` 交給新場景的 `create()`。[Overworld.ts:904](/Users/stevelai/Projects/plusform-game/src/scenes/Overworld.ts:904) · [Overworld.ts:1005](/Users/stevelai/Projects/plusform-game/src/scenes/Overworld.ts:1005) · [Overworld.ts:1062](/Users/stevelai/Projects/plusform-game/src/scenes/Overworld.ts:1062)

12. **最終戰自動選到傘鍵時，VoiceOver 收不到完整指令選單。** 開啟 VoiceOver，打到大風預告或風颱仔放心的回合。建立選單時先排程播報全部選項，緊接著 `setIndex(3)` 又播報傘鍵。`announce()` 會取消前一個 30 毫秒計時器，因此 live region 只收到最後一項。建議讓 `Menu` 建構時就接受初始選項，一次播報完整選單與正確游標位置。[Battle.ts:371](/Users/stevelai/Projects/plusform-game/src/scenes/Battle.ts:371) · [widgets.ts:340](/Users/stevelai/Projects/plusform-game/src/ui/widgets.ts:340) · [announce.ts:18](/Users/stevelai/Projects/plusform-game/src/ui/announce.ts:18)

13. **慢載提示在轉向後仍停在舊座標，VoiceOver 也讀不到。** 限速換圖，在預載期間改變直橫向或收合網址列。文字只在建立時依 `scale.width/height` 置中，尺寸改變後位置不會更新。半秒後顯示的也是純 Canvas 文字。建議使用自動置中的 DOM `role="status"`，或在顯示時呼叫既有的 `announce()` 並監聽 resize，完成時一起清除。就使用者特別問的殘留而言，空佇列會在建立文字前返回，一般 HTTP 失敗也會經整批 `complete` 清掉文字。[lazy.ts:73](/Users/stevelai/Projects/plusform-game/src/ui/lazy.ts:73)

14. **擋風演出途中開啟「減少動態」，仍會啟動新的靠傘動畫。** 在白色風線出現後、傘抖動結束前開啟偏好。`playGust()` 只在入口讀一次設定。用實際方法模擬切換後，仍會新增位移 46 像素、停留 420 毫秒再返回的 tween。建議在每段 `await` 後、建立下一段位移前重新讀取偏好，已開啟時直接完成擋風狀態。[Battle.ts:567](/Users/stevelai/Projects/plusform-game/src/scenes/Battle.ts:567) · [Battle.ts:593](/Users/stevelai/Projects/plusform-game/src/scenes/Battle.ts:593)

15. **阿伯的新對話忽略了颱風已過，以及旺來仔是否在場。** 讀取已破關、持有旺來仔的 v1.1.1 舊檔，第一次回村找阿伯，仍會聽到「颱風要來」「等颱風過了再回來」。若旺來仔只在島獸之家，也會觸發「看到你傘下的旺來仔」。建議依 `storm_night` 分流台詞，若保留「你傘下」的敘述，就只檢查目前隊伍。[scripts.json:1332](/Users/stevelai/Projects/plusform-game/src/data/scripts.json:1332) · [scripts.json:1773](/Users/stevelai/Projects/plusform-game/src/data/scripts.json:1773) · [script.ts:41](/Users/stevelai/Projects/plusform-game/src/core/script.ts:41)

另外核對了正常的燈塔戰鬥接送別、遊戲內進片尾，以及插畫交疊路徑。燈塔地圖和戰鬥都保留送別要用的背景，片尾自行要求晨間插畫與最後一頁作業，換卡時也會保留舊圖直到新圖淡入完成。正常 `start/restart` 會先關閉舊場景，再執行新場景預載；這幾條路徑沒有發現 `keepOnly()` 刪到仍在繪製的圖。補邊的實際問題是第 6 項的回收與重建時機。

## 逐條處理（12/05，遊戲製作中心）

| # | 處理 | 怎麼確認 |
|---|---|---|
| 1 插畫解不開會卡住 | **修**：`ensureImages` 改等整批的 `complete`（Phaser 3.90 的 `fileProcessComplete` 對解不開的檔案確實不發 `loaderror` 也不發 `filecomplete`，讀過原始碼） | Playwright 把 `ill_sendoff` 換成回 200 的網頁：插畫卡 0.3 秒就跳過、沒卡住 |
| 2 場景關掉後才解完的曲子沒登記 | **修**：在全遊戲的音訊快取聽 `add`，所有 `bgm_` 都登記；開頭就載好的也補登記；`cachedTracks()` 改成直接看快取 | 連走五張地圖，快取一直是 3 首 |
| 3 地圖底圖沒載到還進地圖 | **修**：沒有底圖就顯示「地圖沒有載到……點一下畫面或按 A 再試一次」，點了重開場景；標題圖沒載到時改墊村子地圖，那張也排進來載 | 把 `map_bamboo` 擋成 404：出現提示（螢幕閱讀器也唸）；放行後點一下進得去 |
| 4 片尾中斷後先載村子的圖 | **修**：`preload()` 看到 `credits_owed` 就不載 | |
| 5 破關後插畫常駐 | **修一半**：插畫卡只在燈塔、送走風颱仔到看完片尾之間預載，破關後不留（少 25 MB）。作業頁 5 張（8.9 MB）沒改：`openPage` 是同步畫的，改成用到才載要動選單、撿作業、並排比較三個地方，換來的 9 MB 比燈塔的高峰小很多，先不動 | |
| 6 每場戰鬥回來重建補邊 | **不改**：每次約 324 次 `drawImage`，只在換場景那一下；`?look=d` 是畫法比較用的測試模式 | |
| 7 預先下載的戰鬥曲被擠掉 | **修**：已經在快取也算剛用過 | 連走五張地圖，戰鬥曲一直留著 |
| 8 燈塔三樓對話框蓋住阿明 | **修**：看這次要說的每一句的說話的人，不是只看第一句；說話的人只在下方時放上方（就算會蓋到主角） | 截圖：阿明在下方露出來，框在上方 |
| 9 畫風實測模式預載中切換 | **不改**：只有 `?set=` 的畫風實測會遇到，正式版沒有切換鈕 | |
| 10 借走土豆仔的格子存檔被搬走 | **修**：村民在不在的條件抽成 `npcShown()`，地圖場景和讀檔共用 | 單元測試 |
| 11 換地圖時目的地的村民先冒出來 | **修**：腳本是 `goto` 結束的不在舊場景同步村民 | |
| 12 最終戰游標停傘鍵時 VoiceOver 只唸傘鍵 | **修**：選單剛唸完整句的那一下移游標，重唸整句（帶新位置） | |
| 13 載入中字樣轉向不置中、螢幕閱讀器讀不到 | **修**：跟著 resize 置中，顯示時也 `announce('載入中')` | |
| 14 擋風演到一半開減少動態 | **修**：靠傘那段之前再看一次 | |
| 15 阿伯台詞不管颱風過了沒、旺來仔在不在隊伍 | **修**：新增 `party:` 條件（只看隊伍）；颱風夜之後換一套台詞（「颱風前被風吹到不見，我還以為找不回來了」「田裡還在收拾，先跟著你吧」） | 單元測試 |
