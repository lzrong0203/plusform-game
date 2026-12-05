# Codex code review v1.1.11 → v1.1.12（12/06）

提示詞：docs/research/code_review_v1112_prompt.txt；原始紀錄：plusform-game-media/review_v1112_codex.log。11 點，修 10 點。

## 怎麼處理

| # | 問題 | 處理 |
|---|---|---|
| 1 | 擋風格在大風吹到之前就亮（畫面讀回合結束的狀態） | 修：核心送 blocks 事件，畫面播到才亮；單元測試驗事件順序，實際截對話確認「大風被傘擋住了」那句才變 1 |
| 2 | 環境音建到一半失敗，已開的聲源沒人管 | 修：全部建好才一起開始、接喇叭；失敗就停掉開了的，下次再試 |
| 3 | AudioContext 被換掉時同一個強度不重建 | 修：同強度要同一個 context、節點還在才略過；換了 context 把舊的收掉 |
| 4 | 打贏風颱仔回到燈塔地圖，送別變成隔牆的聲音 | 修：燈塔地圖打贏以後用最大的；自動試玩加一項 |
| 5 | 螢幕閱讀器聽不到擋了幾陣 | 修：擋風格變的時候唸「擋風 1／3」 |
| 6 | 傘已經撐著，牌子還叫玩家撐傘 | 修：撐著時寫「傘撐著：這回合可以出招」 |
| 7 | 避開阿橘時土豆仔站進山壁 | 修：依序試左右、斜前方，挑能走、不是阿橘那格的；截圖確認站在草地上 |
| 8 | 幫忙那句停住時才開「減少動態」，之後還是會震 | 修：講完回來再檢查一次，開了就直接清掉 |
| 9 | 錄影混音不管玩家中途靜音 | 不修：自動錄影不會關聲音 |
| 10 | 環境音 wav 匯出失敗，成片還說有合進去 | 修：回傳實際合進去的段數和找不到的強度，寫在成片說明 |
| 11 | menuRect() 看不到地圖上的選單 | 修：也看地圖最上層的選單 |

## Codex 原文

**優先處理擋風格的事件時序，以及環境音建立失敗後的清理。** 前者在正常遊玩就會顯示錯誤進度，後者會讓已啟動的音源失去管理。這次審查沒有找到會破壞存檔或讓一般遊玩流程必然卡死的改動。

### 中等嚴重度

1. **擋風格會在大風出現前亮起，擋一陣也可能直接顯示三格。** 我用戰鬥核心重現了兩條路徑。讓 40 級阿橘先用貓貓拳把風颱仔打到半血，畫面應從 `0/1` 變成 `1/1`，實際上第一次擋成功就變成 `3/3`。如果第一回合先撐傘、第二回合再出拳，事件順序是「造成傷害 → 大風 → 放心」，但扣血動畫每格呼叫 `refreshBox()`，讀到的已是回合結束時的 `calm`，所以大風還沒吹就能亮滿。建議讓 `gust`、`settle` 事件帶上當下的格數，畫面只在播到該事件時更新。敵方已改畫擋風格，也可以省掉扣血期間逐格重畫整個資訊框的工作。[habit.ts:67](/Users/stevelai/Projects/plusform-game/src/core/habit.ts:67) · [Battle.ts:268](/Users/stevelai/Projects/plusform-game/src/scenes/Battle.ts:268) · [Battle.ts:930](/Users/stevelai/Projects/plusform-game/src/scenes/Battle.ts:930)

2. **環境音建到一半失敗，已啟動的音源不會被收掉。** 我讓第二次 `createBuffer()` 拋錯，此時已有 4 個音源啟動。外層 `catch` 把 `graph` 設成 `null`，再次 `set('rain')` 不會重試，後續 `set('none')` 也找不到這 4 個音源。建議先完成所有可能失敗的配置再啟動音源，並在 `build()` 的失敗路徑停止、斷開已建立的節點。這個失敗路徑已用模擬驗證，實機發生頻率不確定。[ambience.ts:100](/Users/stevelai/Projects/plusform-game/src/ambience.ts:100) · [ambience.ts:160](/Users/stevelai/Projects/plusform-game/src/ambience.ts:160)

3. **AudioContext 真的被替換時，同強度的環境音不會恢復。** 先在 context A 播 `storm`，換成 context B，再呼叫 `set('storm')`。記憶體測試中 B 建立了 0 個音源，因為同名判斷早於 `ctxRef` 比對；改呼叫 `set('rain')` 才建立新的一組。Phaser 的 `setAudioContext()` 會關閉舊 context，所以走這個 API 時，主要症狀是新 context 沒有風雨聲。建議先取得 context，只有「名稱相同、context 相同、節點仍有效」才略過，替換時明確清理舊節點。**不確定**一般 iPhone 操作是否會觸發替換，這個 repo 沒有主動呼叫該 API；可在真機比較鎖屏或來電前後的 context 物件身分。[ambience.ts:143](/Users/stevelai/Projects/plusform-game/src/ambience.ts:143) · [WebAudioSoundManager.js:175](/Users/stevelai/Projects/plusform-game/node_modules/phaser/src/sound/webaudio/WebAudioSoundManager.js:175)

4. **打完風颱仔留在陽台送別，聲音卻切回燈塔室內。** 打贏後回到 Overworld，地圖 ID 仍是 `lighthouse`，`create()` 立即把 `storm` 換成 `indoor`。接著「傘撐在陽台上」到五次放線都沿用隔牆的風雨聲，錄影也會記下 `amb:indoor`。建議在進入 `sendoff_open` 時明確設成 `storm`，並讓戰後直接接送別的路徑略過短暫的 `indoor`。打輸回門內重試則保留 `indoor`。[Overworld.ts:334](/Users/stevelai/Projects/plusform-game/src/scenes/Overworld.ts:334) · [Overworld.ts:1213](/Users/stevelai/Projects/plusform-game/src/scenes/Overworld.ts:1213) · [ambience.ts:32](/Users/stevelai/Projects/plusform-game/src/ambience.ts:32)

5. **VoiceOver 聽得到「擋住了」，聽不到已擋幾陣、總共要擋幾陣。** 在風颱仔戰開啟 VoiceOver，擋住第一陣後回到指令選單。進度只畫在 Phaser `Graphics`，對話只說這一陣擋成功，選單也沒有 `1/3`；半血後門檻降為一陣時同樣缺少數字。建議把「已擋一陣，共三陣」併進既有戰鬥訊息或指令選單的朗讀內容，只在進度改變時更新，避免每次重畫都播報。[Battle.ts:291](/Users/stevelai/Projects/plusform-game/src/scenes/Battle.ts:291) · [battle.ts:190](/Users/stevelai/Projects/plusform-game/src/core/battle.ts:190)

### 較低嚴重度

6. **已經撐傘時，牌子仍叫玩家再撐一次。** 第一回合照提示撐傘，下一回合 `guard` 和 `gustNext` 同時為真，傘鍵寫「傘撐著」，牌子卻寫「大風要來了！撐傘擋住」。再按一次會花掉這回合，玩家其實可以出招，原本的傘仍會擋風。建議先判斷 `guard`，這時提示「傘撐著，這回合可以出招」。[habit.ts:86](/Users/stevelai/Projects/plusform-game/src/core/habit.ts:86) · [battle.ts:518](/Users/stevelai/Projects/plusform-game/src/core/battle.ts:518)

7. **避開阿橘時，土豆仔會站進山壁。** 借到土豆仔後，從山上茶園 `(12,23)` 往左走到 `(11,23)`，再朝上調查看坍方。阿橘留在右邊，程式便把土豆仔翻到左邊 `(10,23)`；地圖資料確認這格是 `#` 山壁。土豆仔還會在那裡停著等玩家讀完新台詞。建議逐一檢查左右及後方候選格是否可走、是否被占用，選到有效位置才讓牠跳過去。[fieldhelp.ts:299](/Users/stevelai/Projects/plusform-game/src/ui/fieldhelp.ts:299) · [mountain_tea.json:96](/Users/stevelai/Projects/plusform-game/src/data/maps/mountain_tea.json:96)

8. **在幫忙台詞停住時開啟「減少動態」，翻頁後仍會震動畫面。** 先用一般設定觸發土豆仔幫忙，等牠站好、台詞出現，再開啟「減少動態」並按 A。`playHelp()` 只在進入時檢查一次，讀完後仍會執行跳躍、碎石和鏡頭震動。建議在 `await ctx.say?.()` 回來後再檢查一次；若偏好已改，收掉島獸圖、直接顯示清理完成的障礙並結束。[fieldhelp.ts:288](/Users/stevelai/Projects/plusform-game/src/ui/fieldhelp.ts:288) · [fieldhelp.ts:313](/Users/stevelai/Projects/plusform-game/src/ui/fieldhelp.ts:313) · [fieldhelp.ts:203](/Users/stevelai/Projects/plusform-game/src/ui/fieldhelp.ts:203)

9. **錄影混音會把玩家已靜音的風雨加回去。** 在漁港錄到 `amb:drizzle` 後，從遊戲選單關閉聲音，再停留幾秒。現場的環境音會淡掉，但 `mute()` 沒有留下時間記錄，後製會把整段細雨接到下一個 `amb:` 標記。若進漁港前就已靜音，`set()` 仍會記下有聲的強度。建議另記靜音與解除靜音的時間，混音時套用，並保留當時的天候強度供解除靜音後恢復。[ambience.ts:145](/Users/stevelai/Projects/plusform-game/src/ambience.ts:145) · [ambience.ts:167](/Users/stevelai/Projects/plusform-game/src/ambience.ts:167) · [finish_recording.py:85](/Users/stevelai/Projects/plusform-game/tools/play/finish_recording.py:85)

10. **環境音 WAV 匯出失敗，成片仍會回報已合入風雨。** 我用一筆 `amb:drizzle` 和缺少 WAV 的輸入呼叫 `amb_track()`，它回傳 `True`，輸出取樣的峰值卻是 `0`。正式流程也會把這段計入「風雨 1 段」，摘要不列缺檔。建議回傳實際混入的段數與缺檔清單，讓製片者知道哪一種強度需要重匯。[record.mjs:522](/Users/stevelai/Projects/plusform-game/tools/play/record.mjs:522) · [finish_recording.py:91](/Users/stevelai/Projects/plusform-game/tools/play/finish_recording.py:91) · [finish_recording.py:133](/Users/stevelai/Projects/plusform-game/tools/play/finish_recording.py:133)

11. **`menuRect()` 會把開著的地圖選單回報成 `null`。** 在地圖按 B 開啟選單，再讀 `__pf.menuRect()` 即可重現。掛鉤只找 `scene.menu`，地圖使用的是 `scene.menus.top`，因此用它驗證轉向後的選單位置會漏檢。建議由場景提供「目前可見選單」的查詢，地圖回傳最上層選單的框；測試已確認選單開啟時，也應要求矩形存在。[main.ts:294](/Users/stevelai/Projects/plusform-game/src/main.ts:294) · [Overworld.ts:1632](/Users/stevelai/Projects/plusform-game/src/scenes/Overworld.ts:1632)

**你特別點名的其餘路徑**也已核對。這版 Phaser 的場景共用 `game.sound`。同一個 AudioContext 在 `suspended` 時可以先建立節點並排定 `start()`，成功 `resume()` 後應會開始出聲。模擬 `indoor → none → storm`，在 3.6 秒內恢復時，舊計時器已取消，仍只有原本的 7 個音源。`Battle.init()` 每次進場都會把 `shownBlocked` 歸零。進入幫忙事件前就已開啟「減少動態」時，`help.line` 會正常顯示並送進螢幕閱讀器的 live region。[Phaser 場景共用物件](/Users/stevelai/Projects/plusform-game/node_modules/phaser/src/plugins/PluginManager.js:237) · [Web Audio 規格](https://www.w3.org/TR/webaudio-1.0/#dom-audioscheduledsourcenode-start) · [ambience.ts:149](/Users/stevelai/Projects/plusform-game/src/ambience.ts:149) · [Battle.ts:99](/Users/stevelai/Projects/plusform-game/src/scenes/Battle.ts:99) · [fieldhelp.ts:289](/Users/stevelai/Projects/plusform-game/src/ui/fieldhelp.ts:289) · [widgets.ts:181](/Users/stevelai/Projects/plusform-game/src/ui/widgets.ts:181)

已讀取指定 diff 與未追蹤的 `src/ambience.ts`。TypeScript 型別檢查與 `record.mjs` 語法檢查通過。這次沒有修改檔案，也沒有在 iPhone 真機上執行 Safari、VoiceOver 或轉向測試。
