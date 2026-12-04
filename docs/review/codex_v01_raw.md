### 高

1. **打贏石獅仔後重整，會永久漏掉獎勵與結局。** 打贏後回到廟埕，看到「石獅仔不撞了」時重新整理，再選「繼續」→ 石獅仔已回到座上，但三把好紙傘、兩杯冬瓜茶和結局都拿不到。`beat_lion` 已存檔，發獎腳本卻只存在場景參數裡。建議把待執行的腳本存進進度，並將發獎與領取旗標一起寫入。[src/scenes/Battle.ts:495](/Users/stevelai/Projects/plusform-game/src/scenes/Battle.ts:495)

2. **標題的「繼續」可能覆蓋較新的存檔。** 分頁 A 停在標題，用分頁 B 打贏阿明並存檔，再回 A 按「繼續」→ A 會載入開頁當時的進度，走八步後就把 B 的勝利與獎金覆蓋掉。有舊檔時用 `?new=1` 開頁再按「繼續」，甚至會進入新遊戲。建議在按下「繼續」當下呼叫 `startSession(false)` 重新讀檔。[src/scenes/Title.ts:60](/Users/stevelai/Projects/plusform-game/src/scenes/Title.ts:60)

3. **選擇要忘掉的招式時轉動手機，戰鬥會卡住。** 讓已有四招的橘貓在打贏時升到 12 級，等換招選單出現後旋轉手機或切換全螢幕 → 畫面重開成上一個戰鬥選單，原本等玩家選招的 Promise 再也收不到結果，勝利無法結算。建議在尺寸改變時重排現有選單，保留游標和原本的選擇回呼。[src/scenes/Battle.ts:417](/Users/stevelai/Projects/plusform-game/src/scenes/Battle.ts:417) · [src/scenes/Battle.ts:131](/Users/stevelai/Projects/plusform-game/src/scenes/Battle.ts:131)

4. **手動存檔失敗仍會顯示「存好了」。** 封鎖網站儲存後遊玩，從暫停選單存檔 → 畫面顯示成功，重整後整段進度消失。若是遊玩中才用完儲存空間，寫入例外還會讓選單關閉、角色停在 `busy` 狀態。建議讓 `saveGame()` 回傳實際結果，只有寫入成功才顯示「存好了」，失敗時恢復操作並提示玩家。[src/scenes/Overworld.ts:393](/Users/stevelai/Projects/plusform-game/src/scenes/Overworld.ts:393) · [src/session.ts:61](/Users/stevelai/Projects/plusform-game/src/session.ts:61)

### 中

5. **招式次數耗盡時，訓練師戰沒有可用的退路。** 只剩一隻能上場的島獸、所有招式次數歸零、背包也沒有補藥時，遇到阿明或挑戰石獅仔 → 不能出招、換人或收服。按「逃跑」只顯示拒絕訊息，敵人也不會行動，玩家只能重整。建議提供次數耗盡時可用的攻擊，或允許認輸回休息點。[src/core/battle.ts:343](/Users/stevelai/Projects/plusform-game/src/core/battle.ts:343)

6. **戰鬥中切畫風，會把訓練師戰變成野生戰。** 用 `?styletest=1` 進入阿明的對戰，點另一個畫風 → 重開的戰鬥只收到第一隻敵獸，玩家可以逃跑或收服阿明的土豆仔，打贏也不會設勝利旗標。建議保留原本的戰鬥狀態，只更換顯示素材，或將畫風切換延到戰鬥結束。[src/main.ts:154](/Users/stevelai/Projects/plusform-game/src/main.ts:154)

7. **開場的五把小紙傘可以無限重領。** 用 `?styletest=1` 開新遊戲，等阿嬤說「累了就回來」時切畫風 → 五把傘已入袋，`introSeen` 卻還是 `false`。切換會存檔並重播開場，每次都能再拿五把。建議在同一步發傘並設領取旗標，中間不要等待對話。[src/data/scripts.json:14](/Users/stevelai/Projects/plusform-game/src/data/scripts.json:14)

8. **螢幕閱讀器無法辨識覆蓋存檔的選項。** 已有存檔時用 VoiceOver 或 NVDA 操作標題 → 移動游標時讀不到「繼續／新遊戲」，進入覆寫確認也讀不到警告及目前選的是「確定」還是「不要」。這些文字都只畫在 canvas 上。建議將選項同步成可聚焦的 DOM 控制項，並讓覆寫提示與選取狀態能被朗讀。[src/scenes/Title.ts:53](/Users/stevelai/Projects/plusform-game/src/scenes/Title.ts:53) · [src/scenes/Title.ts:69](/Users/stevelai/Projects/plusform-game/src/scenes/Title.ts:69)

### 低

9. **離開舊場景後，商店腳本仍會操作新場景。** 用 `?styletest=1` 打開商品列表，直接切換畫風 → 新地圖會自行跳出頭家娘的「路上小心」。場景關閉選單時回傳了一般的「取消」，讓舊腳本繼續往下跑。建議把場景關閉當成中止整段腳本，玩家按 B 才執行離店對話。[src/ui/menus.ts:50](/Users/stevelai/Projects/plusform-game/src/ui/menus.ts:50) · [src/scenes/Overworld.ts:94](/Users/stevelai/Projects/plusform-game/src/scenes/Overworld.ts:94)

10. **阿明換第二隻島獸前，血條會先顯示錯的名字。** 打倒土豆仔 → 土豆仔還在畫面上扣血，資訊框已變成蓮霧仔 Lv7，看起來像蓮霧仔先歸零、上場又滿血。建議依傷害事件更新當時出場的島獸，等播到換人事件才切換名字與血條。[src/scenes/Battle.ts:169](/Users/stevelai/Projects/plusform-game/src/scenes/Battle.ts:169)

11. **從阿明背後挑戰，打贏後兩人會站在同一格。** 繞到阿明正上方 `(16,2)`，面朝下主動挑戰 → 戰後阿明固定移到 `(16,2)`，與主角重疊，要走開才能再對話。建議安排戰後站位時排除玩家所在格。[src/data/maps/bamboo_path.json:121](/Users/stevelai/Projects/plusform-game/src/data/maps/bamboo_path.json:121)

12. **封鎖網站儲存時，音樂開關無法維持狀態。** 開啟暫停選單，按一次「音樂：開」→ 選單重畫後仍顯示「開」，再按一次也只會再次要求靜音。建議用記憶體保存本次遊玩的靜音狀態，`localStorage` 只負責下次開啟時還原。[src/audio.ts:32](/Users/stevelai/Projects/plusform-game/src/audio.ts:32)

13. **待確認：音樂下載途中切畫風，同一張地圖可能一直無聲。** 首次進入竹林、曲目還在下載時切畫風 → 舊場景關閉會移除下載完成回呼，新場景又因曲名等於 `currentKey` 而直接返回。已用記憶體測試確認新場景沒有重新註冊播放回呼，審查時素材清單仍無音軌，實機播放結果待確認。建議只有在同曲已播放，或仍有有效下載回呼時，才略過請求。[src/audio.ts:42](/Users/stevelai/Projects/plusform-game/src/audio.ts:42)

審查範圍為 `7af6057..a41eb4a` 與指定的三個未提交檔案，行號以最後核對的工作區為準。審查期間更新的 `src/audio.ts` 已修正缺少曲目時的標題當機。型別檢查通過，另以記憶體測試驗證關鍵流程；未執行完整瀏覽器 E2E，也未修改檔案。

總共 4 個高、4 個中、5 個低（含 1 個待確認）。