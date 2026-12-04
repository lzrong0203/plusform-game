## 高嚴重度

1. **片尾看到一半關頁，或看完回村再換地圖，都會重跑隔天早上。** 進片尾時，實際寫入的是 `finished: true` 和 `pending: "last_morning"`。`credits` 回傳 `goto`，避開了 `run()` 清除 `pending` 的分支。正常看完回村也沒有清除。中途關頁再選「繼續」，會重新撿第五張作業、再播片尾；看完後搭車去漁港，甚至會在漁港演阿嬤家的早晨。建議進片尾時改存「待播片尾」，讓讀檔直接進名單；從遊戲看完時，再一次寫入完成旗標、村子位置並清除待辦。從標題進入的「看片尾」維持唯讀。已經存成上述矛盾組合的舊檔也要處理。[script.ts:76](/Users/stevelai/Projects/plusform-game/src/core/script.ts:76) · [Overworld.ts:829](/Users/stevelai/Projects/plusform-game/src/scenes/Overworld.ts:829) · [Overworld.ts:1064](/Users/stevelai/Projects/plusform-game/src/scenes/Overworld.ts:1064)

2. **開啟「減少動態」後，片尾可能停止自動播放，最後一段還可能直接拋例外。** 分頁模式中按一次 A，手動翻頁只改 `index`，舊計時器發現索引已變就退出。我用模擬時鐘推進 60 秒，畫面仍在第二段，剩餘計時器為零。另一條路徑是一般捲動已到「謝謝你玩到最後」、尚未停妥時切換減少動態，再按 A 就會讀取不存在的 `blocks[i].y`。兩種片尾入口都受影響。手動與自動翻頁應共用同一個函式，由它檢查末頁、取消舊計時器並安排下一頁；偏好改變時也透過它切換模式。[Credits.ts:101](/Users/stevelai/Projects/plusform-game/src/scenes/Credits.ts:101) · [Credits.ts:115](/Users/stevelai/Projects/plusform-game/src/scenes/Credits.ts:115)

3. **只用手機螢幕閱讀器時，放線缺少可辨識、可啟動的操作。** 阿明說完「我幫你拉」後，提示只畫在 canvas 上。觸控 A 鍵位於 `aria-hidden` 的控制區，這一段也沒有對話框可點；腳本會一直等五次確認。建議在放線期間提供可聚焦的原生「放線」按鈕，讓 `click` 與鍵盤確認共用 `pull()`，並播報剩餘次數。片尾的姓名與分工也全畫在 canvas 上，可用同一份名單資料提供讀屏文字。[sendoff.ts:191](/Users/stevelai/Projects/plusform-game/src/ui/sendoff.ts:191) · [Overworld.ts:445](/Users/stevelai/Projects/plusform-game/src/scenes/Overworld.ts:445) · [Credits.ts:64](/Users/stevelai/Projects/plusform-game/src/scenes/Credits.ts:64)

## 中嚴重度

4. **破關後再推頂樓門，能重新打風颱仔，勝利後整段結局再演一次。** `lighthouse_top` 無條件執行 `battle: "fengtai"`。從漁港重新登塔，門仍會開戰，勝利時又把 `pending` 改成 `send_off`。這和第 1 項是獨立問題，清乾淨 `pending` 的破關存檔也會發生。建議門口先判斷 `calm_fengtai`，已安撫時顯示陽台的事後描述；落敗時旗標仍為假，自然保留原本的門口重試。[scripts.json:954](/Users/stevelai/Projects/plusform-game/src/data/scripts.json:954) · [Battle.ts:952](/Users/stevelai/Projects/plusform-game/src/scenes/Battle.ts:952)

5. **已玩到 v0.6 結尾的玩家，升版後會跳過小風開門與首次入塔。** v0.6 在「門被風頂住了，打不開」時就存了 `sea_door=true`。同一份存檔在 v1.0 首次推門，會直接走 `lighthouse_after`，略過 `bell_wind_go`，也沒有接 `tower_enter`。建議分開記錄「看過舊門口事件」與「小風已打開門」，讓舊玩家只補看新增的那一段。[scripts.json:760](/Users/stevelai/Projects/plusform-game/src/data/scripts.json:760) · [scripts.json:792](/Users/stevelai/Projects/plusform-game/src/data/scripts.json:792) · [scripts.json:815](/Users/stevelai/Projects/plusform-game/src/data/scripts.json:815)

6. **勝利或放線已經演完，關頁仍可能要求玩家重做。** 最終戰看到「風颱仔在傘裡縮成小小一團」時關頁，勝利旗標和 `send_off` 還只在記憶體，讀檔得重打。另一個明確斷點是放完五次線、送別插畫已出現時關頁，讀回來仍從陽台撐傘開始。建議勝利旗標與續接腳本在勝後對白前一起存檔；第五次放線完成後，另存能重建下一幕的進度。[Battle.ts:956](/Users/stevelai/Projects/plusform-game/src/scenes/Battle.ts:956) · [sendoff.ts:197](/Users/stevelai/Projects/plusform-game/src/ui/sendoff.ts:197) · [scripts.json:1095](/Users/stevelai/Projects/plusform-game/src/data/scripts.json:1095)

7. **三樓陣風會追到安全格，甚至在選單開啟後推人。** 例如陣風到達時正從 `(10,5)` 朝左走進 `(9,5)`，繼續走到風道外的 `(8,5)` 才放開。`pushHero()` 每隔 190 毫秒重試，最後採用玩家的新位置，沒有再檢查風道或 `busy`，還會在完成時把 `busy` 清掉。建議把推動綁到命中當下那一步的完成事件，每陣只處理一次，並取消已離開風道或已進入其他操作的推動。[tower.ts:116](/Users/stevelai/Projects/plusform-game/src/ui/tower.ts:116) · [Overworld.ts:684](/Users/stevelai/Projects/plusform-game/src/scenes/Overworld.ts:684)

8. **放線及片尾只在進場時排版，手機長寬比改變後會偏位。** 在放線提示停住時切換全螢幕，或在片尾播放中讓網址列收起，只要可視區長寬比改變，送別背景、人物與提示仍使用舊尺寸。片尾的遮罩、名單水平中心與最後停留位置也沿用舊值。建議監聽 Phaser 的 `resize`，依目前放線次數或片尾段落重算位置，保留播放進度。[sendoff.ts:95](/Users/stevelai/Projects/plusform-game/src/ui/sendoff.ts:95) · [Credits.ts:55](/Users/stevelai/Projects/plusform-game/src/scenes/Credits.ts:55) · [Credits.ts:90](/Users/stevelai/Projects/plusform-game/src/scenes/Credits.ts:90)

9. **送別與插畫卡離場後仍保留事件監聽。** 放完線回村後，Overworld 每幀仍會呼叫舊 `SendOff.draw`，因為負責解除監聽的 `destroy()` 沒有呼叫端。送別卡直接接 `goto`，早晨卡直接接 `credits`，兩張卡都跳過唯一會解除全域 `resize` 的 `close()`。之後旋轉手機，舊卡仍收到事件。建議兩個物件都在場景 `shutdown` 同步解除監聽並清掉參照，讓清理不依賴腳本有沒有播關閉動畫。[sendoff.ts:134](/Users/stevelai/Projects/plusform-game/src/ui/sendoff.ts:134) · [sendoff.ts:293](/Users/stevelai/Projects/plusform-game/src/ui/sendoff.ts:293) · [card.ts:25](/Users/stevelai/Projects/plusform-game/src/ui/card.ts:25)

10. **減少動態會移除三樓陣風唯一的視覺預告。** 開啟減少動態並將手機靜音，照阿明的提示在走道等紙片飛起，畫面不會出現任何預警，1.3 秒後仍照常推人。建議在原本的預警時間顯示固定紙片圖示、走道標記或「陣風將至」文字，陣風結束再清除。[tower.ts:107](/Users/stevelai/Projects/plusform-game/src/ui/tower.ts:107) · [tower.ts:125](/Users/stevelai/Projects/plusform-game/src/ui/tower.ts:125)

11. **颱風夜途中才開啟減少動態，鏡頭仍每 3.8 秒震動。** 先以一般模式進入颱風夜，停在對話中再開啟系統設定即可觀察。燭光透過一連串有限次的 tween 自行續播，鏡頭則由循環計時器驅動，兩者都不受全域「停止無限 tween」處理。建議偏好改變時取消震動計時器、停止燭光續播並恢復固定亮度。[night.ts:110](/Users/stevelai/Projects/plusform-game/src/ui/night.ts:110) · [night.ts:116](/Users/stevelai/Projects/plusform-game/src/ui/night.ts:116) · [main.ts:57](/Users/stevelai/Projects/plusform-game/src/main.ts:57)

## 較低嚴重度

12. **在燈塔樓上讀檔，小風會回到一樓。** 等小風飛往三樓，在二樓存檔、重新整理並繼續，玩家在原位，但 `Guide` 又從第一個路標 `(14,21)` 開始。繼續往上走便遇不到帶路的小風。建議存最近路標與是否已鑽進門縫，或依抵達樓層重建。[Overworld.ts:217](/Users/stevelai/Projects/plusform-game/src/scenes/Overworld.ts:217) · [tower.ts:12](/Users/stevelai/Projects/plusform-game/src/ui/tower.ts:12)

13. **隔天早上可能由一隻從未上場、已寄放的島獸跑回來蹭阿橘。** 隊伍滿時抓一隻等級較高的島獸，牠即使直接進島獸之家，仍可能靠初始經驗排第一。程式把隊伍與寄放成員合併後按總經驗排序。建議只從目前隊伍選，並以實際出場次數判斷「最常上場」，舊檔缺次數時再用固定的備援規則。[Overworld.ts:899](/Users/stevelai/Projects/plusform-game/src/scenes/Overworld.ts:899) · [monster.ts:60](/Users/stevelai/Projects/plusform-game/src/core/monster.ts:60)

14. **片尾回村後，阿嬤與電視仍說颱風今晚才到。** 雨停後找阿嬤補血，會聽到「颱風今天晚上就到了」；去家門口聽電視，也仍播暴風圈接近。兩個入口只檢查持續為真的 `day2`。建議先判斷 `storm_night`，保留補血功能並切到颱風過後的對白。[scripts.json:83](/Users/stevelai/Projects/plusform-game/src/data/scripts.json:83) · [scripts.json:832](/Users/stevelai/Projects/plusform-game/src/data/scripts.json:832) · [scripts.json:887](/Users/stevelai/Projects/plusform-game/src/data/scripts.json:887)

15. **每次重看第五張作業，都會留下一個隱藏的 `Graphics`。** 通關後從作業簿反覆開關第五張，`page5_drawn` 分支先建立 `sw`，只把它隱藏，沒有加入關頁時銷毀的容器。每開一次，場景顯示清單就多一個物件，直到換圖。建議在需要畫漩渦的分支才建立，或一律交給卡片容器持有。[page.ts:171](/Users/stevelai/Projects/plusform-game/src/ui/page.ts:171) · [page.ts:218](/Users/stevelai/Projects/plusform-game/src/ui/page.ts:218)

16. **收音機收起後，聲波仍每幀重畫。** 颱風夜接到阿明的電話後，把對話留在畫面上。收音機容器已銷毀，但無限 tween 的目標是另一個普通物件 `wave`，仍會執行 `waves.clear()` 和畫弧線，直到換地圖。建議保留 tween 參照，在收音機容器銷毀時停止。[night.ts:149](/Users/stevelai/Projects/plusform-game/src/ui/night.ts:149) · [night.ts:165](/Users/stevelai/Projects/plusform-game/src/ui/night.ts:165)

17. **靜止的對話框與放線提示仍有可避免的每幀繪圖成本。** 繪本版一個 `928×154` 對話框會加入 95 條纖維與 32 個小圓。Phaser 的 WebGL renderer 每幀重播這些指令，光是小圓就會重新產生約 3,200 個取樣點再做三角化。另外，在放線提示停手時，兩端位置不變，程式仍每幀建立貝茲曲線並取樣 25 個點。建議把靜態紙紋畫成可重用的紋理，線則在端點或放線次數改變時才重畫。**不確定的是實機掉幀幅度**，可在同一支手機分別停在對話框與放線提示，比較修正前後的每幀 CPU 時間及物件配置量。[theme.ts:112](/Users/stevelai/Projects/plusform-game/src/theme.ts:112) · [sendoff.ts:288](/Users/stevelai/Projects/plusform-game/src/ui/sendoff.ts:288)

已執行指定的 `git diff v0.6..v1.0-dev -- src`。片尾存檔、跨圖重播、頂樓重戰與片尾翻頁計時均以實際程式搭配記憶體測試重現，`tsc --noEmit` 通過。手機版面與讀屏行為依程式及專案內的 Phaser 3.90 原始碼核對，未做實機測試。全程未修改檔案。

---

## 處理結果（Claude，2026-12-05）

17 條逐條對照程式，都成立，全部修了；第 17 條（效能）只修了最便宜的部分。

| # | 怎麼修 | 測試 |
|---|---|---|
| 1 | 進片尾時清掉待辦、存一個「還欠一次片尾」的旗標（credits_owed）；讀檔遇到它直接進片尾，看完才清。開發中留下的矛盾存檔（finished＋待辦 last_morning）讀檔時清掉 | e2e「片尾看到一半重新整理」、單元測試 |
| 2 | 片尾的手動和自動翻頁共用同一個函式，換頁前取消舊計時器；捲到一半打開「減少動態」就從目前這段改成一段一段換 | e2e「減少動態的片尾」 |
| 3 | 放線時點畫面任何地方都算放一段（跟翻對話一樣），朗讀區念「總共放五段」「還要放幾段」「線放完了」；片尾每換一段念一次名單 | 手機尺寸點畫面放線（截圖） |
| 4 | 陽台的門：風颱仔已經安撫過就只講話，不再開打 | 單元測試 |
| 5 | 開門另外記 door_open；只有 sea_door（v0.6 的存檔）時補演小風開門、走進燈塔 | 單元測試 |
| 6 | 打贏先存檔再講話；線放完馬上存檔（腳本新增 save 步驟），讀檔從插畫接著演 | 單元測試 |
| 7 | 陣風推人前再確認一次：已經離開走道、開了選單或對話就不推；最多等三步 | 燈塔 e2e |
| 8 | 放線畫面全部收進一個容器，畫面大小改變時等比縮放置中、兩邊補暗色；片尾的背景、名單、停留位置跟著重排 | 手機尺寸改變寬高（截圖） |
| 9 | 場景關掉時一定收掉送別畫面和插畫卡的監聽 | 燈塔 e2e |
| 10 | 「減少動態」時陣風預告改成走道上靜靜出現幾張紙片，風過了就收 | 手機尺寸截圖 |
| 11 | 燭光和鏡頭晃動每次都檢查「減少動態」 | — |
| 12 | 小風帶路從離主角最近的路標開始 | — |
| 13 | 跑回來的夥伴只從隊伍挑 | — |
| 14 | 颱風過後阿嬤、電視換成颱風走了的話（電視多一則：有人拍到紅色紙傘飛進颱風眼） | 單元測試 |
| 15 | 再開第五張作業：隱藏的漩渦交給紙張容器，關頁一起清 | — |
| 16 | 電話響時收音機的聲波一起停 | — |
| 17 | 紙紋的小點改用小方塊畫（小圓每格要重新切三角形）；放線的線沒改（25 點，量級很小） | 手機尺寸截圖 |

另外 e2e 自己抓到一個：切換畫風、標題畫面「繼續」、測試掛鉤換地圖時沒傳資料，Phaser 沿用上一次進地圖的資料，看完片尾以後會再演一次落葉（切畫風時剛收服的動畫也會重演，這是舊問題）。三個地方都改成明確傳空的資料。
