已執行 `git diff v0.1..v0.2.1 -- src`。以下連結與行號都指向 `v0.2.1`。舊檔升級與頭目戰已用標籤內的程式碼在記憶體重現。手機版面與螢幕閱讀器項目依程式碼核對，未做實機測試。全程未修改檔案。

### 高

1. **v0.1 已通關的玩家永久拿不到第三張作業。** 用已看完結局的舊存檔繼續，撿完前兩張，再和石獅仔、廟公及石座互動，作業仍停在 **2/3**。舊檔已有 `beat_lion`，對話會進 `lion_done`，唯一發放 `page3` 的 `lion_after` 不會再執行。建議讀檔時替已完成舊結局、且沒有待執行結局腳本的玩家補上 `page3`，避免重發道具。[src/data/scripts.json:181](https://github.com/lzrong0203/plusform-game/blob/v0.2.1/src/data/scripts.json#L179-L200)、[src/data/scripts.json:216](https://github.com/lzrong0203/plusform-game/blob/v0.2.1/src/data/scripts.json#L210-L221)、[src/core/game.ts:96](https://github.com/lzrong0203/plusform-game/blob/v0.2.1/src/core/game.ts#L96-L102)

### 中

2. **阿橘冒問號時遇敵，回到地圖後仍會每幀更新已銷毀的表情。** 第一次走到村子 `(12,8)`，問號出現後立刻向下踏進 `(12,9)` 遇敵。可用 `window.__pf.forceEncounter()` 固定重現。切換場景會停止表情的 tween 或計時器，導致負責移除 `UPDATE` 監聽及完成 Promise 的回呼永遠不執行。建議讓正常結束與 `SHUTDOWN` 共用只執行一次的清理函式，解除監聽並把取消結果傳給呼叫端。[src/ui/emote.ts:53](https://github.com/lzrong0203/plusform-game/blob/v0.2.1/src/ui/emote.ts#L49-L60)、[src/scenes/Overworld.ts:508](https://github.com/lzrong0203/plusform-game/blob/v0.2.1/src/scenes/Overworld.ts#L502-L509)

3. **石獅仔頭暈自撞後，會在沒有新預告的回合使出石球衝撞。** 用 `makeRng(6)` 依序建立 Lv9 石獅仔、Lv8 風吹仔，讓風吹仔連用「一陣風」。實際結果是第一回合石獅仔蓄力，第二回合自撞，第三回合直接衝撞。自撞分支提早返回，留下 `charging`，而敵方選招會優先使用這個欄位。建議將自撞視為中斷並清除蓄力，下次衝撞前重新預告。[src/core/battle.ts:206](https://github.com/lzrong0203/plusform-game/blob/v0.2.1/src/core/battle.ts#L198-L219)、[src/core/battle.ts:252](https://github.com/lzrong0203/plusform-game/blob/v0.2.1/src/core/battle.ts#L247-L256)

4. **作業攤開時改變畫面大小，紙張和對話框會錯位。** 在橫向手機打開一張作業，再收起網址列或切換全螢幕。對話框會重新置中，但紙張保留舊座標，暗幕也保留舊尺寸。例如可視範圍從 `844×340` 變成 `844×390`，依目前公式，紙張會偏右約 62 CSS 像素。建議在 `resize` 同步更新紙張容器位置與暗幕尺寸，關閉作業時解除監聽。[src/ui/page.ts:84](https://github.com/lzrong0203/plusform-game/blob/v0.2.1/src/ui/page.ts#L83-L88)、[src/scenes/Overworld.ts:169](https://github.com/lzrong0203/plusform-game/blob/v0.2.1/src/scenes/Overworld.ts#L159-L172)

5. **螢幕閱讀器無法取得「買東西」「撿起來」等操作提示。** 在村子 `(6,6)` 朝上面對柑仔店，A 鍵旁會出現「買東西」，但 `#actLabel` 位於 `aria-hidden="true"` 的 `#pad` 裡，既有朗讀區也沒有收到更新。建議在觸控區外提供可讀的操作提示，只在互動目標改變時更新，避免走動時重複播報。[src/ui/hints.ts:37](https://github.com/lzrong0203/plusform-game/blob/v0.2.1/src/ui/hints.ts#L36-L42)、[index.html:35](https://github.com/lzrong0203/plusform-game/blob/v0.2.1/index.html#L34-L50)

6. **遊玩中開啟「減少動態」，地上的紙和野生島獸仍會一直晃動。** 先以一般設定進村子，看到紙片飄動後開啟系統的「減少動態」，或在野怪發抖時切換。這兩種無限 tween 都只在建立時檢查偏好，要離開場景或觸發其他事件才會停。建議監聽 `MediaQueryList` 的 `change`，啟用減少動態時停止既有 tween 並還原角度與位置。[src/ui/page.ts:40](https://github.com/lzrong0203/plusform-game/blob/v0.2.1/src/ui/page.ts#L37-L44)、[src/scenes/Battle.ts:374](https://github.com/lzrong0203/plusform-game/blob/v0.2.1/src/scenes/Battle.ts#L374-L386)

### 低

7. **角色站在高草裡不動，仍會每幀觸發整個場景的深度排序。** 讓主角或阿橘停在草叢裡，再打開選單。`syncGrass()` 仍逐幀對每個腳部切片呼叫 `setTexture()`、`setCrop()` 和 `setDepth()`。專案使用的 Phaser 3.90 即使收到相同深度，也會排入整份顯示清單的排序。建議只在進出草叢或換圖時更新裁切，深度改變時才寫入 `depth`。[src/scenes/Overworld.ts:207](https://github.com/lzrong0203/plusform-game/blob/v0.2.1/src/scenes/Overworld.ts#L205-L214)、[src/scenes/Overworld.ts:772](https://github.com/lzrong0203/plusform-game/blob/v0.2.1/src/scenes/Overworld.ts#L758-L773)

8. **撿走紙片後，兩個無限 tween 還在更新已銷毀的圖片。** 一般動態模式下撿起第一張作業，留在同一張地圖。拾取流程只呼叫 `sprite.destroy()`，TweenManager 仍持有紙片，持續更新角度和高度直到換地圖。建議在銷毀圖片前呼叫 `killTweensOf(sprite)`，或在紙片的 `destroy` 事件統一清理。[src/ui/page.ts:41](https://github.com/lzrong0203/plusform-game/blob/v0.2.1/src/ui/page.ts#L38-L44)、[src/scenes/Overworld.ts:339](https://github.com/lzrong0203/plusform-game/blob/v0.2.1/src/scenes/Overworld.ts#L335-L342)

9. **紙傘收服失敗，滿血野怪也會永久停止發抖。** 遇到滿血野怪，先不攻擊就丟紙傘。只要收服失敗，回到指令畫面時，害怕提示已消失。每次丟傘都會停止發抖，失敗分支只還原位置及大小。建議保留丟傘前的發抖狀態，收服失敗且尚未冷靜時恢復。[src/scenes/Battle.ts:435](https://github.com/lzrong0203/plusform-game/blob/v0.2.1/src/scenes/Battle.ts#L434-L437)、[src/scenes/Battle.ts:585](https://github.com/lzrong0203/plusform-game/blob/v0.2.1/src/scenes/Battle.ts#L585-L588)

10. **作業上的手寫句子只畫在 Canvas，朗讀時會漏掉。** 拾取或從選單重看第一張作業，朗讀區會收到漩渦的描述，卻不會收到紙上「阿嬤家前面是稻田，阿橘最喜歡睡在門口。」這句。建議將題字納入翻頁時的朗讀順序，拾取和重看共用同一份文字。[src/ui/page.ts:113](https://github.com/lzrong0203/plusform-game/blob/v0.2.1/src/ui/page.ts#L108-L116)、[src/scenes/Overworld.ts:393](https://github.com/lzrong0203/plusform-game/blob/v0.2.1/src/scenes/Overworld.ts#L384-L394)

11. **測試鉤子可以讓進行中的劇情永久卡住。** 在 NPC 對話尚未結束時執行 `window.__pf.say(['測試'])`，再關閉測試對話。第二次 `show()` 會覆寫原本 Promise 的 `resolve`，原劇情一直等不到結束，地圖維持 `busy`，無法走動。這條路徑需要呼叫測試鉤子。建議 `testSay()` 只在地圖可自由操作時接受請求，忙碌時明確回傳結果給測試端。[src/scenes/Overworld.ts:797](https://github.com/lzrong0203/plusform-game/blob/v0.2.1/src/scenes/Overworld.ts#L795-L804)、[src/ui/widgets.ts:119](https://github.com/lzrong0203/plusform-game/blob/v0.2.1/src/ui/widgets.ts#L118-L126)