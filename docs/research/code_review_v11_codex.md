# v1.1 的 Codex 獨立 code review（2026-12-05，v1.0→v1.1 的 src）

提示和 v1.0 那次相同，另外請它特別看零用錢旗標、說話聲有沒有停乾淨、goal() 每個階段寫得對不對。原始紀錄：plusform-game-media/review_v11_codex.log。逐條處理寫在最後。

最嚴重的是 **v1.0 存檔升級後可能永久卡在牆裡**。我比對了兩個 tag 的地圖可達性，並用 `v1.1` 的腳本與存讀檔程式在記憶體重播五項失物。以下行號均以 `v1.1` 為準，全程唯讀。手機排版依 Phaser 的換行與鏡頭計算核對，未跑實機端對端測試。

### 高嚴重度

1. **舊存檔可能載入一個四面都不能走的格子。** 在 v1.0 走到廟埕 `(18,2)`，從選單存檔，再用 v1.1 繼續。該格與四個鄰格都已不能走，旁邊也沒有出口或可傳送的互動點。讀檔只檢查地圖 ID，重新整理仍會回到原位。茶園 `(17,26)`、漁港 `(12,18)` 也有同樣問題。建議讀檔時校驗座標，將失效位置搬到同張地圖可達的安全格，保留劇情、金額與隊伍，再寫回修正後的位置。[temple_square.json:44](/Users/stevelai/Projects/plusform-game/src/data/maps/temple_square.json:44) · [mountain_tea.json:99](/Users/stevelai/Projects/plusform-game/src/data/maps/mountain_tea.json:99) · [sea_harbor.json:98](/Users/stevelai/Projects/plusform-game/src/data/maps/sea_harbor.json:98) · [session.ts:61](/Users/stevelai/Projects/plusform-game/src/session.ts:61)

### 中嚴重度

2. **交還失物後，重新整理會撤銷已顯示的報酬。** 撿到柑仔店木牌，交給頭家娘，看到「得到了 200 元！」並進入商店，此時重新整理。讀檔後木牌仍待歸還，200 元也消失。原因是歸還腳本直接接開店，直到退出商店、看完送客台詞才存檔。建議五個歸還腳本都在加錢並設好 `_back` 後建立存檔點，再進入店主或村民原本的對話。另已驗證，颱風過後五項都能完成，完成存檔後再交談也不會重複領取，合計 850 元。[scripts.json:1424](/Users/stevelai/Projects/plusform-game/src/data/scripts.json:1424) · [scripts.json:1431](/Users/stevelai/Projects/plusform-game/src/data/scripts.json:1431) · [Overworld.ts:935](/Users/stevelai/Projects/plusform-game/src/scenes/Overworld.ts:935)

3. **對話框移到上方後，存檔結果和作業台詞會被蓋住。** 在 960×640 畫面走到溪埔村南端 `(14,16)`、面向下，開選單存檔。「存好了。」落在左上錢包框底下。從同一位置重看作業，作業紙也會遮住對話。自動置頂套用在所有地圖場景對話上，但對話框深度為 `1000`，錢包和作業紙分別為 `1090`、`1095`。建議只讓面對村民或地圖物件的對話自動選邊，選單回饋與作業台詞使用原本預留的下方區域。[widgets.ts:83](/Users/stevelai/Projects/plusform-game/src/ui/widgets.ts:83) · [widgets.ts:133](/Users/stevelai/Projects/plusform-game/src/ui/widgets.ts:133) · [Overworld.ts:1250](/Users/stevelai/Projects/plusform-game/src/scenes/Overworld.ts:1250) · [page.ts:142](/Users/stevelai/Projects/plusform-game/src/ui/page.ts:142)

4. **手機上同一句話會換行兩次，插入空白行並超出對話框。** 用 640×360 橫向觸控版面，在燈塔看到阿明說「風是一陣一陣的」。在文字區寬 504、字級 28 的條件下，這句原本排成三行，交給 Phaser 顯示後變成五行。`kinsoku()` 已插入換行，顯示文字卻仍開著 `useAdvancedWrap`，剛好滿寬的行會再產生一個空行。「接下來」也使用相同做法。建議用獨立文字物件量寬，顯示物件直接繪製排好的文字，並用這句台詞測試滿寬邊界。[widgets.ts:101](/Users/stevelai/Projects/plusform-game/src/ui/widgets.ts:101) · [widgets.ts:158](/Users/stevelai/Projects/plusform-game/src/ui/widgets.ts:158) · [menus.ts:77](/Users/stevelai/Projects/plusform-game/src/ui/menus.ts:77) · [scripts.json:988](/Users/stevelai/Projects/plusform-game/src/data/scripts.json:988)

5. **漏撿第一天的作業，主線提示會一路停在第一天。** 打贏阿明後沿竹橋往廟埕走，略過 `(22,2)` 的第二張作業，再打贏石獅仔。隔天已經能搭車上山，選單卻仍顯示「竹林小路上還有一張作業」，甚至破關後也一樣。第一張也能略過。`goal()` 在判斷 `day2`、`finished` 之前，就因缺頁提前回傳。建議先按目前章節判斷主線，缺頁另列為可回收的收集項目。[goal.ts:9](/Users/stevelai/Projects/plusform-game/src/core/goal.ts:9) · [bamboo_path.json:175](/Users/stevelai/Projects/plusform-game/src/data/maps/bamboo_path.json:175) · [scripts.json:173](/Users/stevelai/Projects/plusform-game/src/data/scripts.json:173)

6. **已經借到土豆仔，提示仍叫玩家回工寮。** 第二天到工寮借土豆仔，對話結束後開選單，目標仍是「找會鑽洞的島獸」。再找工寮的土豆仔只會得到等待台詞，真正能推進劇情的是回坍方處按 A。帶著先前收服的土豆仔上山也會遇到。建議 `goal()` 沿用坍方腳本的 `has:peanut|borrowed_peanut` 條件，成立時明確指向坍方處。[goal.ts:16](/Users/stevelai/Projects/plusform-game/src/core/goal.ts:16) · [scripts.json:308](/Users/stevelai/Projects/plusform-game/src/data/scripts.json:308) · [scripts.json:365](/Users/stevelai/Projects/plusform-game/src/data/scripts.json:365)

7. **手機可用高度改變時，已開啟的對話框不會重新選擇上下位置。** 用橫向觸控版面，在茶山 `(6,28)` 朝上跟工寮的土豆仔說話。保持對話開啟，把可用畫面從 844×360 調到 844×450。鏡頭縮放後，人物進入下方對話區，框仍留在原側，關閉重談才會移上去。`relayout()` 重算框寬與文字，但沿用開啟當下的 `onTop`。建議在鏡頭更新 `worldView` 後，對仍開著的一般地圖對話重算遮擋。[widgets.ts:94](/Users/stevelai/Projects/plusform-game/src/ui/widgets.ts:94) · [widgets.ts:133](/Users/stevelai/Projects/plusform-game/src/ui/widgets.ts:133) · [Overworld.ts:1379](/Users/stevelai/Projects/plusform-game/src/scenes/Overworld.ts:1379)

8. **螢幕閱讀器讀不到「接下來」和待歸還物品。** 撿到斗笠後開選單，VoiceOver／NVDA 能取得選單項目和目前選項，卻無法取得畫面左側的目標或「斗笠（阿伯）」。`NotePanel` 只畫在 canvas，這兩行沒有進入可存取的 DOM。建議把兩行納入首次開選單的同一則朗讀，或提供可導覽的選單說明。若連續呼叫兩次現有的 `announce()`，後一次會取消前一次。[menus.ts:77](/Users/stevelai/Projects/plusform-game/src/ui/menus.ts:77) · [Overworld.ts:1229](/Users/stevelai/Projects/plusform-game/src/scenes/Overworld.ts:1229) · [widgets.ts:317](/Users/stevelai/Projects/plusform-game/src/ui/widgets.ts:317)

### 較低嚴重度或特定條件

9. **朗讀中強制換場景，舊語音會繼續播，戰鬥配樂可能持續只剩四成。** 可用 repo 的測試入口重現：開 `?voice=1`，趁阿嬤講長句時呼叫 `__pf.fight('ming')`。語音由全遊戲共用的 `game.sound` 播放，地圖關閉時沒有取消；等戰鬥首句停掉它，舊場景已停用，`isActive()` 又擋掉音量還原。用場景替身已重現這個狀態。一般劇情戰鬥會先等對話關閉。建議在場景 `shutdown` 取消該場景的播放與待播工作，並讓配樂能在舊場景停止後重設音量。[voice.ts:37](/Users/stevelai/Projects/plusform-game/src/voice.ts:37) · [voice.ts:49](/Users/stevelai/Projects/plusform-game/src/voice.ts:49) · [Overworld.ts:277](/Users/stevelai/Projects/plusform-game/src/scenes/Overworld.ts:277) · [audio.ts:71](/Users/stevelai/Projects/plusform-game/src/audio.ts:71)

10. **快速翻過颱風夜廣播，兩句的雜訊會疊播。** 開語音，第一句廣播出現後立刻連按 A 翻到第二句。前一句已排程的 1.4 秒底噪，以及第 0.8、1.05 秒的爆裂聲，仍會跟下一句一起響。`voice.stop()` 只持有配音檔，沒有該句合成音效的播放控制。建議為每句音效保留可停止的來源或獨立增益節點，在換句、關閉對話與換場景時一併取消。[voice.ts:34](/Users/stevelai/Projects/plusform-game/src/voice.ts:34) · [voice.ts:73](/Users/stevelai/Projects/plusform-game/src/voice.ts:73) · [sfx.ts:122](/Users/stevelai/Projects/plusform-game/src/sfx.ts:122)

11. **從一般網址關閉說話聲後，開關本身會消失。** 先用 `?voice=1` 玩一次，再從沒有 `voice` 參數的網址進入，把選單切到台語、再切到關。`offered` 隨即變成 `false`，重新開選單也無法再打開。建議分開保存「已參加語音試玩」和「目前播放模式」，讓前者控制選項是否出現。[voice.ts:56](/Users/stevelai/Projects/plusform-game/src/voice.ts:56) · [Overworld.ts:1239](/Users/stevelai/Projects/plusform-game/src/scenes/Overworld.ts:1239)

12. **第二句廣播設定的較低雜訊音量沒有生效。** 讓颱風夜兩句廣播各自播完，第二句指定的 `sfxVol: 0.5` 應低於第一句預設的 `0.8`。實際音訊路徑中，`room()` 只按 `AudioContext` 快取，輸出一直連到第一次播放建立的節點，後續傳入的音量節點被略過。可用 Web Audio 音訊圖驗證。建議把每次播放的增益接在各音源與共用殘響輸入之間。[voice.json:41](/Users/stevelai/Projects/plusform-game/src/data/voice.json:41) · [sfx.ts:172](/Users/stevelai/Projects/plusform-game/src/sfx.ts:172) · [sfx.ts:257](/Users/stevelai/Projects/plusform-game/src/sfx.ts:257)

13. **退回 Canvas 渲染時，人物會直接穿過前景。** 在停用 WebGL 的瀏覽器進村，走到 `(2,7)` 的電線桿後方。遊戲使用 `Phaser.AUTO`，但前景只建了 `BitmapMask`，而 Phaser 的 Canvas renderer 對這種遮罩不做繪製。建議在 Canvas 模式把已裁好的透明前景圖依 `base` 設定深度，讓桿身實際畫在人物前面。[main.ts:39](/Users/stevelai/Projects/plusform-game/src/main.ts:39) · [Overworld.ts:211](/Users/stevelai/Projects/plusform-game/src/scenes/Overworld.ts:211)

14. **替代畫風會混入正式版走路圖與地圖貼片。** 用 `?set=pixel-codex` 走一步再停下，主角會在 45×96 的像素站姿與 88×195 的正式版走路圖之間切換。這套沒有 `_w1`，但 `session.tex()` 回傳已載入的正式版 key，所以 `textures.exists()` 仍成立。同理，第二天用 `?set=ehon-gemini` 回村，窗戶與長椅會貼上帶有正式版背景的裁圖。建議走路格只接受與站姿同套的素材，缺格就沿用站姿；`artBox` 與前景遮罩也應比對實際使用的地圖底圖。[Overworld.ts:477](/Users/stevelai/Projects/plusform-game/src/scenes/Overworld.ts:477) · [session.ts:45](/Users/stevelai/Projects/plusform-game/src/session.ts:45) · [Overworld.ts:770](/Users/stevelai/Projects/plusform-game/src/scenes/Overworld.ts:770) · [props.ts:24](/Users/stevelai/Projects/plusform-game/src/ui/props.ts:24)

15. **無效的網址參數也會啟用語音並寫入瀏覽器。** 用尚未參加試玩的瀏覽器開 `?voice=false` 或 `?voice=2`，兩者都會被解析為開啟；之後移除參數，語音仍然開著。建議只接受 `1`、`taigi` 與明確關閉用的 `0`，其餘值略過，也不要覆寫原本設定。[voice.ts:16](/Users/stevelai/Projects/plusform-game/src/voice.ts:16) · [voice.ts:21](/Users/stevelai/Projects/plusform-game/src/voice.ts:21)

## 處理（12/05，v1.1.1-dev）

15 條逐條對過程式或畫面，都成立，全修。

| # | 對過 | 怎麼修 |
|---|---|---|
| 1 | 三格 v1.0 是草地、v1.1 是樹，四邊也是樹或廟 | 讀檔時 safeSpot()：那格不能走或走不出去，就搬到最近能走、有路出去的格子（不放在村民、路障上）。tests/safespot.test.ts |
| 2 | 五個還東西的腳本設完 _back 都直接接下一段 | 設完旗標加一步存檔 |
| 3 | 選單裡的對話也會問要不要放上方 | 選單、商店、作業紙開著時一律放下方 |
| 4 | 640×360 實測：這句從 3 行變 5 行，「衝」在框外 28 像素 | 另一個看不見的文字物件量寬、排好行（laidOut），顯示的文字不開自動換行；「接下來」同樣。自動試玩多一組 640×360 的長句檢查 |
| 5 | goal() 先檢查 page1、page2 | 先看章節；漏撿的作業另外列一行（missingPages） |
| 6 | 借到土豆仔後還是「找會鑽洞的島獸」 | 有土豆仔（隊伍、島獸之家、借的）就指回坍方 |
| 7 | relayout 沿用開啟時的上下 | 畫面大小變了，鏡頭更新後再問一次 |
| 8 | 「接下來」只畫在畫面上 | 選單第一次打開時跟選項一起唸 |
| 9 | 地圖場景關掉沒停說話聲；場景停了就不還原配樂音量 | 場景關掉時停；沒有場景時直接設回音量 |
| 10 | 音效沒辦法中途停 | sfx() 回傳停掉的函式，說話聲換句時一起停 |
| 11 | offered 看的是現在開不開 | 另外記「用 ?voice 打開過」 |
| 12 | room() 的輸出只認第一次 | 每次放音效自己一個音量節點，接在共用殘響前面 |
| 13 | Canvas 不畫 BitmapMask | Canvas 時把切下來的前景照底邊的深度直接畫上去 |
| 14 | session.tex() 會退回正式版的 key | 站姿和走路圖不同套就用站姿；颱風準備貼圖、前景只在用正式版地圖時套 |
| 15 | 不是 0 就當開 | 只認 1、taigi、0 |
