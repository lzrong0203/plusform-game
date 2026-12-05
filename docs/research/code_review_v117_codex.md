# v1.1.7 的 Codex 獨立 code review（2026-12-05，v1.1.5→v1.1-dev 的 src）

提示在 code_review_v117_prompt.txt（特別看標題藏方向鍵的計數、電視框圖的載入與釋放、第一次收服加倍）。原始紀錄：plusform-game-media/review_v117_codex.log。逐條處理寫在最後。

最影響玩家的是**首次收服的機率顯示錯誤**、**小螢幕會遮住招式資訊**，以及 **`tv_frame` 從標題前就常駐記憶體**。標題的 `setCinema` 計數有配對，未發現方向鍵因此一路藏到地圖，也未發現這次改動會破壞存檔或卡住主線。

以下行號以 `v1.1-dev` 的 `7556163` 為準。

### 中等

1. **首次收服時，兩個選單都低報成功率。** 新檔只有阿橘、倉庫空著時，對滿體力且無狀態的旺來仔使用小紙傘。主選單顯示「撐傘約 25%」，背包也顯示 25%，實際成功率是 **49.67%**。只有執行收服的程式乘上 `FIRST_CATCH_MUL`。建議讓主選單、背包與實際擲骰共用同一個依戰鬥狀態計算機率的函式。[core/battle.ts:523](/Users/stevelai/Projects/plusform-game/src/core/battle.ts:523) · [Battle.ts:365](/Users/stevelai/Projects/plusform-game/src/scenes/Battle.ts:365) · [Battle.ts:442](/Users/stevelai/Projects/plusform-game/src/scenes/Battle.ts:442)

2. **667×375 橫向手機會遮住新增的招式說明。** 用阿橘打第一場戰鬥，開「招式」並停在「撞一下」。左欄文字起點到右側選單只剩約 167 個設計單位；依專案字型量得，「威力 40　還能用 30 次」縮到程式下限後仍寬約 203，行尾會被右側選單蓋住。建議按左欄實際寬度換行，窄螢幕把剩餘次數放到第三行。[Battle.ts:192](/Users/stevelai/Projects/plusform-game/src/scenes/Battle.ts:192) · [Battle.ts:322](/Users/stevelai/Projects/plusform-game/src/scenes/Battle.ts:322) · [Battle.ts:416](/Users/stevelai/Projects/plusform-game/src/scenes/Battle.ts:416)

3. **螢幕閱讀器漏唸有屬性相剋的招式次數。** 用 Lv5 旺來仔對風吹仔，把游標移到還有 25 次的「鳳梨頭槌」。選單送給 VoiceOver 的文字是「鳳梨頭槌，晴　很有效」，次數只畫在左側 Canvas。剩五次以下時，朗讀又會漏掉屬性。建議讓 `MenuItem` 另帶完整朗讀文字，一次唸出招式、屬性、效果與剩餘次數。可直接檢查 `[role=status]` 驗證。[Battle.ts:402](/Users/stevelai/Projects/plusform-game/src/scenes/Battle.ts:402) · [Battle.ts:418](/Users/stevelai/Projects/plusform-game/src/scenes/Battle.ts:418) · [widgets.ts:339](/Users/stevelai/Projects/plusform-game/src/ui/widgets.ts:339)

4. **標題把全螢幕選單的唯一入口也藏起來。** 在觸控裝置橫向進入標題，右上角「選單」會跟方向鍵、B 鍵一起消失。支援全螢幕的手機若此時退出全螢幕，就得先進遊戲才能從遊戲介面再次開啟；沒有該 API 的 iPhone Safari 也無法在標題重看「加入主畫面」說明。建議標題使用專用 CSS 規則，只隱藏方向鍵與 B 鍵，保留右上角按鈕。[Title.ts:57](/Users/stevelai/Projects/plusform-game/src/scenes/Title.ts:57) · [style.css:114](/Users/stevelai/Projects/plusform-game/src/style.css:114) · [style.css:163](/Users/stevelai/Projects/plusform-game/src/style.css:163)

5. **`tv_frame` 在開機就載入，看完電視也不釋放。** 用新分頁開遊戲，還沒按「開始」，Network 就會出現 `tv_frame.webp`。它沒有被 `isLazy()` 納管，所以標題、戰鬥及換地圖時的 `keepOnly()` 都會保留它。圖是 760×530，光一份解碼後的 RGBA 就約 **1.54 MiB**。建議將這個 key 納入延遲載入，在颱風前一晚的 `tv()` 用 `ensureImages()` 載入，電視退場後或下次 `keepOnly()` 時釋放。[Boot.ts:23](/Users/stevelai/Projects/plusform-game/src/scenes/Boot.ts:23) · [lazy.ts:11](/Users/stevelai/Projects/plusform-game/src/ui/lazy.ts:11) · [lazy.ts:50](/Users/stevelai/Projects/plusform-game/src/ui/lazy.ts:50) · [night.ts:62](/Users/stevelai/Projects/plusform-game/src/ui/night.ts:62)

6. **颱風夜的「鈴～」在 4:3 橫向 iPad 會完全落在畫面外。** 播到阿明打電話即可重現，過程中不必轉向。1920×1080 插畫鋪滿 960×720 的設計畫布後，電話錨點的 x 是 **−76.8**，整段置中的文字都被裁掉。預設 960×640 畫布也會裁掉一部分。建議保留電話作為錨點，再依文字實際寬度把提示限制在可視範圍內。[Overworld.ts:1194](/Users/stevelai/Projects/plusform-game/src/scenes/Overworld.ts:1194) · [card.ts:67](/Users/stevelai/Projects/plusform-game/src/ui/card.ts:67) · [night.ts:222](/Users/stevelai/Projects/plusform-game/src/ui/night.ts:222)

### 較低

7. **畫面大小改變後，聲波和鈴聲會偏離插畫。** 停在收音機播報的對話，改變視窗長寬比。插畫會重新縮放置中，聲波仍留在舊座標。兩聲電話鈴之間改變尺寸，第二聲也會沿用第一聲的位置。建議把效果放在與插畫共用座標的容器內，或在 `resize` 時重新計算錨點，物件銷毀時解除監聽。[Overworld.ts:1193](/Users/stevelai/Projects/plusform-game/src/scenes/Overworld.ts:1193) · [card.ts:37](/Users/stevelai/Projects/plusform-game/src/ui/card.ts:37) · [night.ts:155](/Users/stevelai/Projects/plusform-game/src/ui/night.ts:155) · [night.ts:222](/Users/stevelai/Projects/plusform-game/src/ui/night.ts:222)

8. **電視收走後，三個無限動畫仍逐格執行。** 關閉「減少動態」，看完新聞，停在「窗戶旁邊，一團小風在偷看」。此時電視容器已銷毀，但兩個颱風動畫和跑馬燈動畫仍持有子物件，直到地圖場景重開才停止。建議在電視銷毀時一併移除這三個 tween。[night.ts:115](/Users/stevelai/Projects/plusform-game/src/ui/night.ts:115) · [night.ts:240](/Users/stevelai/Projects/plusform-game/src/ui/night.ts:240)

9. **一般繪本版的「不太有效」小字對比不足。** 在桌機或 iPad 用旺來仔的「鳳梨頭槌」對蓮霧仔。這招仍可使用，副標卻採用停用色 `#8a7560`，與面板的對比約 **3.97:1**，游標移上去後約 **3.33:1**。建議使用既有的 `textSub`，或選一個在兩種底色上都達 4.5:1 的顏色。小尺寸手機另有較深的配色。[Battle.ts:403](/Users/stevelai/Projects/plusform-game/src/scenes/Battle.ts:403) · [theme.ts:35](/Users/stevelai/Projects/plusform-game/src/theme.ts:35) · [widgets.ts:334](/Users/stevelai/Projects/plusform-game/src/ui/widgets.ts:334)

10. **只在茶園遇過風吹仔，送別仍會說「是竹林那隻」。** 在竹林避開風吹仔，到茶園遇見牠後逃走，保持未收服再上燈塔。`seen:kite` 只記物種，因此會選到指名竹林的台詞。建議改成「是先前見過的風吹仔」；若地點對劇情重要，就另外記錄竹林相遇旗標。[scripts.json:1044](/Users/stevelai/Projects/plusform-game/src/data/scripts.json:1044) · [scripts.json:1811](/Users/stevelai/Projects/plusform-game/src/data/scripts.json:1811) · [mountain_tea.json:113](/Users/stevelai/Projects/plusform-game/src/data/maps/mountain_tea.json:113)

11. **送別對話框移到上方後，會遮住正在講的風吹仔。** 用預設 960×640 畫面、開啟「減少動態」，看風吹仔繫好線後的對話。牠停靠時圖像上緣在 y=137，上方對話框延伸到 y=170，蓋住約 33 個設計單位。建議保留主角下方的空間，將風吹仔的停靠點移到上方對話框下緣以下。[Overworld.ts:1546](/Users/stevelai/Projects/plusform-game/src/scenes/Overworld.ts:1546) · [sendoff.ts:197](/Users/stevelai/Projects/plusform-game/src/ui/sendoff.ts:197) · [widgets.ts:28](/Users/stevelai/Projects/plusform-game/src/ui/widgets.ts:28)

12. **電視退場時，跑馬燈文字會先從紅帶消失。** 關閉「減少動態」，在新聞結束時觀察電視往上移。文字跟著容器走，但遮罩只在進場前定位一次。電視移動約一條紅帶的高度後，仍在畫面內的紅帶就已經空白。建議在進出場 tween 的 `onUpdate` 同步移動遮罩。[night.ts:110](/Users/stevelai/Projects/plusform-game/src/ui/night.ts:110) · [night.ts:240](/Users/stevelai/Projects/plusform-game/src/ui/night.ts:240)

### 特別指定的路徑

- **`setCinema` 計數。** 標題每次 `create()` 加一後，立即註冊一次性的 `shutdown` 減一。新遊戲、繼續、看片尾和測試指令從標題直接換場景都會走到 `shutdown`。存檔無法解析時會回到新遊戲路徑；`?skiptitle` 直接略過標題。颱風夜保留到換圖的插畫卡也會在地圖 `shutdown` 時透過 `dispose()` 歸還自己的計數。[Title.ts:57](/Users/stevelai/Projects/plusform-game/src/scenes/Title.ts:57) · [session.ts:62](/Users/stevelai/Projects/plusform-game/src/session.ts:62) · [Boot.ts:36](/Users/stevelai/Projects/plusform-game/src/scenes/Boot.ts:36) · [Overworld.ts:314](/Users/stevelai/Projects/plusform-game/src/scenes/Overworld.ts:314)
- **電視缺圖。** `tv_frame` 不存在時，`tv()` 會採用固定的 340×222 尺寸畫木框與新聞內容。這條路徑沒有解參考缺失的圖，也沒有等待該圖完成才結束的 Promise。[night.ts:62](/Users/stevelai/Projects/plusform-game/src/ui/night.ts:62) · [night.ts:74](/Users/stevelai/Projects/plusform-game/src/ui/night.ts:74)
- **`firstCatch` 資格。** 每次進戰鬥都重新判斷。舊檔缺少 `storage` 時會補空陣列，換隊首只改順序，正常收服會增加隊伍或倉庫數量。訓練家戰會排除，戰鬥核心也只在野生戰進行一般收服擲骰。這三條路徑都未發現資格誤判。[Battle.ts:115](/Users/stevelai/Projects/plusform-game/src/scenes/Battle.ts:115) · [game.ts:52](/Users/stevelai/Projects/plusform-game/src/core/game.ts:52) · [game.ts:98](/Users/stevelai/Projects/plusform-game/src/core/game.ts:98) · [core/battle.ts:519](/Users/stevelai/Projects/plusform-game/src/core/battle.ts:519)

已執行指定的 `git diff`、TypeScript 型別檢查，以及收服機率與送別腳本的唯讀驗證。版面數值來自實際素材尺寸、專案字型與排版公式。未在 iPhone、iPad 或 VoiceOver 實機操作，未修改任何檔案。

## 逐條處理（2026-12-05 晚上，12 點全修）

| # | 處理 | 怎麼確認 |
|---|---|---|
| 1 | 選單上的收服機會跟擲骰共用 battleCaptureChance()（core/battle.ts），第一次收服也照加倍後的算 | 單元測試「選單上的收服機會：第一次收服也照加倍後的算」 |
| 2 | 招式說明在小手機縮到 78% 還放不下時照寬度重新分行（說明一個字一個字排、標點不放行首；後面照「　」分段），再照框的高度縮 | 667×375 截圖：橘貓「撞一下」、風吹仔「一陣風」五行都在框裡 |
| 3 | MenuItem 多一個 say（完整朗讀）：招式唸「名字，屬性，很有效，還能用幾次」 | 程式碼核對 |
| 4 | 標題改用 html.on-title，只收方向鍵和 B；右上角「選單」留著 | 自動試玩（標題那項）加檢查 #menuBtn 看得到 |
| 5 | tv_ 歸進用到才載（lazy.ts）：天黑時先載、演電視前等它，換場景時跟著放掉；載不到就畫木頭框 | iPad 截圖：電視框照常出現，lazyLoaded 裡有 tv_frame |
| 6 | 「鈴～」的 x 收進畫面裡（左右留半個字寬） | iPad 4:3 截圖：鈴～在左邊緣看得到 |
| 7 | 收音機、電話傳「怎麼算位置」：聲波跟著 resize 重新放，每一聲鈴重新算 | 程式碼核對 |
| 8 | 電視容器拆掉時一起停掉颱風轉圈、颱風移動、跑馬燈三個動畫 | 程式碼核對 |
| 9 | 「不太有效」不用淡色（textDim 3.97:1），用一般小字顏色，字本身寫了不太有效 | 667×375 截圖 |
| 10 | 送別台詞「是竹林那隻風吹仔」改成「是路上看過的風吹仔」（風吹仔在竹林、茶園、漁港都會出現） | 字型重跑 |
| 11 | 送別時風吹仔停的位置往下，頭頂最高也在上方對話框下緣再往下 12 | 960×640（減少動態）和手機截圖：風吹仔在框下面 |
| 12 | 跑馬燈的遮罩每一格（postupdate）跟著電視的位置，進場、退場都對；電視拆掉時解除 | 程式碼核對 |
