# 素材來源與授權（ATTRIBUTION）

原則：所有角色、島獸、地圖、介面都自己發想、自己做。不用現成素材包，不用從商業遊戲拆出來的素材，也不用同人素材。每個素材都記下用哪個工具生成、提示詞、誰挑的。

## 程式碼

MIT（見 LICENSE），作者 lzrong0203（不會寫程式 plusForm），由 Claude（Anthropic）協助撰寫。

## 美術

圖由 AI 生成（Gemini、Codex），提示詞與設定都是我們自己寫的。每張候選圖都過三道檢核（tools/art_review.py）：
1. 程式量：去背乾不乾淨、主體幾塊、像素格對不對齊、地圖有沒有照格子畫（tools/art_check.py）。
2. 盲審：Gemini 和 Codex 都審每一張，不知道是誰畫的，照 art/review/rubric.md 打分，並特別檢查「像不像現有作品」「有沒有字或 logo」。
3. Claude 看過才挑；畫風由 Steve 挑。

所有候選圖（包括被淘汰的）都保留在 ~/Projects/plusform-game-media/art/（不進 git，影片素材用），審圖結果在 art/review/。
像素風的圖都經過 tools/process_art.py 重新對齊成真的像素格（每格一色、限制調色盤）；繪本風只去背與縮放。

### styletest（2026-12-04）

| 遊戲裡的檔案 | 素材 | 生成工具 | 原始候選圖 | 提示詞 | 誰挑的 | 盲審分數（Gemini／Codex） |
|---|---|---|---|---|---|---|
| public/assets/styletest/ehon-gemini/map.png | 地圖（繪本風・Gemini 畫） | Gemini Nano Banana Pro（gemini-3-pro-image，2K） | plusform-game-media/art/styletest/gemini/map_ehon_2.png | art/prompts/styletest/map_body.txt＋_style_ehon.txt | Claude（照三道檢核挑；畫風由 Steve 挑） | 4.00／3.50 |
| public/assets/styletest/ehon-gemini/battlebg.png | 戰鬥背景（繪本風・Gemini 畫） | Gemini Nano Banana Pro（gemini-3-pro-image，2K） | plusform-game-media/art/styletest/gemini/battlebg_ehon_2.png | art/prompts/styletest/battlebg_body.txt＋_style_ehon.txt | Claude（照三道檢核挑；畫風由 Steve 挑） | 4.00／4.00 |
| public/assets/styletest/ehon-gemini/hero_front/side/back.png | 主角三視圖（繪本風・Gemini 畫） | Gemini Nano Banana Pro（gemini-3-pro-image，2K） | plusform-game-media/art/styletest/gemini/hero_ehon_2.png | art/prompts/styletest/hero_body.txt＋_style_ehon.txt | Claude（照三道檢核挑；畫風由 Steve 挑） | 4.25／4.00 |
| public/assets/styletest/ehon-gemini/cat_front/side/back.png、cat_battle_back/front.png | 橘貓三視圖（繪本風・Gemini 畫） | Gemini Nano Banana Pro（gemini-3-pro-image，2K） | plusform-game-media/art/styletest/gemini/cat_ehon_1.png | art/prompts/styletest/cat_body.txt＋_style_ehon.txt | Claude（照三道檢核挑；畫風由 Steve 挑） | 4.00／4.25 |
| public/assets/styletest/ehon-gemini/wanglai_front.png | 旺來仔（鳳梨小獸）（繪本風・Gemini 畫） | Gemini Nano Banana Pro（gemini-3-pro-image，2K） | plusform-game-media/art/styletest/gemini/monster_ehon_a.png | art/prompts/styletest/monster_body.txt＋_style_ehon.txt | Claude（照三道檢核挑；畫風由 Steve 挑） | 4.00／4.50 |
| public/assets/styletest/ehon-codex/map.png | 地圖（繪本風・Codex 畫） | Codex（codex exec 內建生圖工具） | plusform-game-media/art/styletest/codex/map_ehon.png | art/prompts/styletest/map_body.txt＋_style_ehon.txt（Codex 實際送出的完整提示：art/prompts/styletest/codex/） | Claude（照三道檢核挑；畫風由 Steve 挑） | 4.00／4.25 |
| public/assets/styletest/ehon-codex/battlebg.png | 戰鬥背景（繪本風・Codex 畫） | Codex（codex exec 內建生圖工具） | plusform-game-media/art/styletest/codex/battlebg_ehon.png | art/prompts/styletest/battlebg_body.txt＋_style_ehon.txt（Codex 實際送出的完整提示：art/prompts/styletest/codex/） | Claude（照三道檢核挑；畫風由 Steve 挑） | 4.00／5.00 |
| public/assets/styletest/ehon-codex/hero_front/side/back.png | 主角三視圖（繪本風・Codex 畫） | Codex（codex exec 內建生圖工具） | plusform-game-media/art/styletest/codex/hero_ehon.png | art/prompts/styletest/hero_body.txt＋_style_ehon.txt（Codex 實際送出的完整提示：art/prompts/styletest/codex/） | Claude（照三道檢核挑；畫風由 Steve 挑） | 5.00／4.50 |
| public/assets/styletest/ehon-codex/cat_front/side/back.png、cat_battle_back/front.png | 橘貓三視圖（繪本風・Codex 畫） | Codex（codex exec 內建生圖工具） | plusform-game-media/art/styletest/codex/cat_ehon.png | art/prompts/styletest/cat_body.txt＋_style_ehon.txt（Codex 實際送出的完整提示：art/prompts/styletest/codex/） | Claude（照三道檢核挑；畫風由 Steve 挑） | 4.00／4.50 |
| public/assets/styletest/ehon-codex/wanglai_front.png | 旺來仔（鳳梨小獸）（繪本風・Codex 畫） | Codex（codex exec 內建生圖工具） | plusform-game-media/art/styletest/codex/monster_ehon.png | art/prompts/styletest/monster_body.txt＋_style_ehon.txt（Codex 實際送出的完整提示：art/prompts/styletest/codex/） | Claude（照三道檢核挑；畫風由 Steve 挑） | 4.00／4.50 |
| public/assets/styletest/pixel-gemini/map.png | 地圖（像素風・Gemini 畫） | Gemini Nano Banana Pro（gemini-3-pro-image，2K） | plusform-game-media/art/styletest/gemini/map_pixel_3.png | art/prompts/styletest/map_body.txt＋_style_pixel.txt | Claude（照三道檢核挑；畫風由 Steve 挑） | 4.00／3.50 |
| public/assets/styletest/pixel-gemini/battlebg.png | 戰鬥背景（像素風・Gemini 畫） | Gemini Nano Banana Pro（gemini-3-pro-image，2K） | plusform-game-media/art/styletest/gemini/battlebg_pixel_2.png | art/prompts/styletest/battlebg_body.txt＋_style_pixel.txt | Claude（照三道檢核挑；畫風由 Steve 挑） | 4.00／4.00 |
| public/assets/styletest/pixel-gemini/hero_front/side/back.png | 主角三視圖（像素風・Gemini 畫） | Gemini Nano Banana Pro（gemini-3-pro-image，2K） | plusform-game-media/art/styletest/gemini/hero_pixel_2.png | art/prompts/styletest/hero_body.txt＋_style_pixel.txt | Claude（照三道檢核挑；畫風由 Steve 挑） | 4.00／3.50 |
| public/assets/styletest/pixel-gemini/cat_front/side/back.png、cat_battle_back/front.png | 橘貓三視圖（像素風・Gemini 畫） | Gemini Nano Banana Pro（gemini-3-pro-image，2K） | plusform-game-media/art/styletest/gemini/cat_pixel_1.png | art/prompts/styletest/cat_body.txt＋_style_pixel.txt | Claude（照三道檢核挑；畫風由 Steve 挑） | 3.75／3.50 |
| public/assets/styletest/pixel-gemini/wanglai_front.png | 旺來仔（鳳梨小獸）（像素風・Gemini 畫） | Gemini Nano Banana Pro（gemini-3-pro-image，2K） | plusform-game-media/art/styletest/gemini/monster_pixel_1.png | art/prompts/styletest/monster_body.txt＋_style_pixel.txt | Claude（照三道檢核挑；畫風由 Steve 挑） | 4.00／4.25 |
| public/assets/styletest/pixel-codex/map.png | 地圖（像素風・Codex 畫） | Codex（codex exec 內建生圖工具） | plusform-game-media/art/styletest/codex/map_pixel.png | art/prompts/styletest/map_body.txt＋_style_pixel.txt（Codex 實際送出的完整提示：art/prompts/styletest/codex/） | Claude（照三道檢核挑；畫風由 Steve 挑） | 4.00／3.50 |
| public/assets/styletest/pixel-codex/battlebg.png | 戰鬥背景（像素風・Codex 畫） | Codex（codex exec 內建生圖工具） | plusform-game-media/art/styletest/codex/battlebg_pixel.png | art/prompts/styletest/battlebg_body.txt＋_style_pixel.txt（Codex 實際送出的完整提示：art/prompts/styletest/codex/） | Claude（照三道檢核挑；畫風由 Steve 挑） | 4.00／4.00 |
| public/assets/styletest/pixel-codex/hero_front/side/back.png | 主角三視圖（像素風・Codex 畫） | Codex（codex exec 內建生圖工具） | plusform-game-media/art/styletest/codex/hero_pixel.png | art/prompts/styletest/hero_body.txt＋_style_pixel.txt（Codex 實際送出的完整提示：art/prompts/styletest/codex/） | Claude（照三道檢核挑；畫風由 Steve 挑） | 3.25／3.25 |
| public/assets/styletest/pixel-codex/cat_front/side/back.png、cat_battle_back/front.png | 橘貓三視圖（像素風・Codex 畫） | Codex（codex exec 內建生圖工具） | plusform-game-media/art/styletest/codex/cat_pixel.png | art/prompts/styletest/cat_body.txt＋_style_pixel.txt（Codex 實際送出的完整提示：art/prompts/styletest/codex/） | Claude（照三道檢核挑；畫風由 Steve 挑） | 3.50／3.25 |
| public/assets/styletest/pixel-codex/wanglai_front.png | 旺來仔（鳳梨小獸）（像素風・Codex 畫） | Codex（codex exec 內建生圖工具） | plusform-game-media/art/styletest/codex/monster_pixel.png | art/prompts/styletest/monster_body.txt＋_style_pixel.txt（Codex 實際送出的完整提示：art/prompts/styletest/codex/） | Claude（照三道檢核挑；畫風由 Steve 挑） | 3.50／3.75 |

收服用的「小紙傘」圖示是程式直接畫的（src/scenes/Boot.ts），不是生成圖。

網頁圖示（public/icons/，加到主畫面用）：用上面繪本・Gemini 那張旺來仔放在米色底上（tools/make_icons.py），畫風定了再換。

手機的方向鍵、A／B 鍵、轉橫提示的圖形是手寫的 SVG（index.html）。

### v01（2026-12-04，畫風定案：繪本風・Codex 畫）

| 遊戲裡的檔案（public/assets/game/） | 素材 | 生成工具 | 原始候選圖 | 提示詞 | 誰挑的 | 盲審分數（Gemini／Codex） |
|---|---|---|---|---|---|---|
| map_bamboo.png | 地圖 | Codex（codex exec 內建生圖工具），風格參考圖是畫風實測選中的 Codex 主角與地圖 | plusform-game-media/art/v01/codex/map_bamboo.png | art/prompts/v01/map_bamboo_body.txt＋_style_ehon.txt（Codex 實際送出的完整提示：art/prompts/v01/codex/） | Claude（照三道檢核挑；畫風由 Steve 挑） | 5.00／3.25 |
| map_temple.png | 地圖 | Codex（codex exec 內建生圖工具），風格參考圖是畫風實測選中的 Codex 主角與地圖 | plusform-game-media/art/v01/codex/map_temple.png | art/prompts/v01/map_temple_body.txt＋_style_ehon.txt（Codex 實際送出的完整提示：art/prompts/v01/codex/） | Claude（照三道檢核挑；畫風由 Steve 挑） | 4.00／3.25 |
| battlebg_bamboo.png | 戰鬥背景 | Codex（codex exec 內建生圖工具），風格參考圖是畫風實測選中的 Codex 主角與地圖 | plusform-game-media/art/v01/codex/battlebg_bamboo.png | art/prompts/v01/battlebg_bamboo_body.txt＋_style_ehon.txt（Codex 實際送出的完整提示：art/prompts/v01/codex/） | Claude（照三道檢核挑；畫風由 Steve 挑） | 5.00／5.00 |
| battlebg_temple.png | 戰鬥背景 | Codex（codex exec 內建生圖工具），風格參考圖是畫風實測選中的 Codex 主角與地圖 | plusform-game-media/art/v01/codex/battlebg_temple.png | art/prompts/v01/battlebg_temple_body.txt＋_style_ehon.txt（Codex 實際送出的完整提示：art/prompts/v01/codex/） | Claude（照三道檢核挑；畫風由 Steve 挑） | 5.00／4.50 |
| wax_apple_front.png | 島獸 | Codex（codex exec 內建生圖工具），風格參考圖是畫風實測選中的 Codex 主角與地圖 | plusform-game-media/art/v01/codex/mon_wax_apple.png | art/prompts/v01/mon_wax_apple_body.txt＋_style_ehon.txt（Codex 實際送出的完整提示：art/prompts/v01/codex/） | Claude（照三道檢核挑；畫風由 Steve 挑） | 4.00／4.25 |
| kite_front.png | 島獸 | Codex（codex exec 內建生圖工具），風格參考圖是畫風實測選中的 Codex 主角與地圖 | plusform-game-media/art/v01/codex/mon_kite.png | art/prompts/v01/mon_kite_body.txt＋_style_ehon.txt（Codex 實際送出的完整提示：art/prompts/v01/codex/） | Claude（照三道檢核挑；畫風由 Steve 挑） | 4.00／4.25 |
| peanut_front.png | 島獸 | Codex（codex exec 內建生圖工具），風格參考圖是畫風實測選中的 Codex 主角與地圖 | plusform-game-media/art/v01/codex/mon_peanut.png | art/prompts/v01/mon_peanut_body.txt＋_style_ehon.txt（Codex 實際送出的完整提示：art/prompts/v01/codex/） | Claude（照三道檢核挑；畫風由 Steve 挑） | 4.00／4.25 |
| stone_lion_front.png | 島獸 | Codex（codex exec 內建生圖工具），風格參考圖是畫風實測選中的 Codex 主角與地圖 | plusform-game-media/art/v01/codex/mon_stone_lion.png | art/prompts/v01/mon_stone_lion_body.txt＋_style_ehon.txt（Codex 實際送出的完整提示：art/prompts/v01/codex/） | Claude（照三道檢核挑；畫風由 Steve 挑） | 4.00／4.50 |
| npc_grandma.png、npc_uncle.png、npc_ming.png、npc_keeper.png | 村民四人（一張切開） | Codex（codex exec 內建生圖工具），風格參考圖是畫風實測選中的 Codex 主角與地圖 | plusform-game-media/art/v01/codex/npcs.png | art/prompts/v01/npcs_body.txt＋_style_ehon.txt（Codex 實際送出的完整提示：art/prompts/v01/codex/） | Claude（照三道檢核挑；畫風由 Steve 挑） | 4.00／4.25 |
| title.png | 標題插畫 | Codex（codex exec 內建生圖工具），風格參考圖是畫風實測選中的 Codex 主角與地圖 | plusform-game-media/art/v01/codex/title.png | art/prompts/v01/title_body.txt＋_style_ehon.txt（Codex 實際送出的完整提示：art/prompts/v01/codex/） | Claude（照三道檢核挑；畫風由 Steve 挑） | 4.00／4.75 |
| map_village.png、battlebg_field.png、hero_*.png、cat_*.png、wanglai_front.png | 村子地圖、田野戰鬥背景、主角、橘貓、旺來仔 | 同 styletest 的「繪本風・Codex 畫」那套（直接沿用） | 見上一節 | 見上一節 | Steve 選畫風 | 見上一節 |

（上表的 map_bamboo、map_temple 和村子地圖 map_village，12/04 在 v02 換成重畫的版本，見下一節；舊圖留在 plusform-game-media。）

### v02 地圖重畫（2026-12-04，色系問題：docs/research/palette_eval.md）

三張地圖重畫：地面改冷灰、陰天光線，讓暖色的人物跳出來。都拿上一版地圖當版面參考圖，只換材質和光線。處理與調色寫在 art/picks/v02.json、tools/process_v02.py。

| 遊戲裡的檔案（public/assets/game/） | 生成工具 | 原始候選圖（plusform-game-media/art/v02/） | 提示詞 | 誰挑的 | 盲評合計（兩家、各 5 項或 4 項） | 調色 |
|---|---|---|---|---|---|---|
| map_village | Codex（codex exec 內建生圖工具），參考圖是畫風實測的 Codex 村子地圖 | codex/map_village_1.png | art/prompts/v02/map_village_body.txt＋_readability.txt＋_style_ehon.txt（完整提示：同資料夾 .prompt.txt） | Claude（自動檢查＋盲評；方向由 Steve 決定要不要重做） | 49（Gemini 第 1、Codex 第 2） | 整張降飽和 15%、壓暗 0.12 EV |
| map_bamboo | Gemini（gemini-3-pro-image，4K），參考圖是 v0.1 竹林地圖 | gemini/map_bamboo_1.png | 同上，map_bamboo_body.txt（完整提示：gemini/map_bamboo.json） | 同上 | 47（兩家都第 1） | 地面和竹叢壓暗 0.1 EV、溪降飽和 8% |
| map_temple | Gemini（gemini-3-pro-image，4K），參考圖是 v0.1 廟埕地圖 | gemini/map_temple_2.png | art/prompts/v02/map_temple_body.txt＋_style_ehon.txt（完整提示：gemini/map_temple.json） | 同上 | 38（Codex 第 1、Gemini 第 2） | 樹冠暗部提亮 0.35 EV、往黃綠拉；廟降飽和 15%；石板藍色降 12% |

沒選上的候選圖（各 3 張）都留在 plusform-game-media/art/v02/，盲評紀錄在 docs/research/palette_review/。

同一天晚上地圖改存 2 倍（2592×1728）。竹林、廟埕的 Gemini 原圖本來就是 4K，直接用。村子的 Codex 原圖只有 1536 寬，改用 Gemini 照原樣重畫的 4K 版：

| 遊戲裡的檔案 | 生成工具 | 原始候選圖 | 提示詞 | 誰挑的 | 調色 |
|---|---|---|---|---|---|
| map_village（2 倍） | Gemini（gemini-3-pro-image，4K），參考圖是上表調好色的 Codex 村子地圖 | gemini/map_village_2x_2.png | art/prompts/v02/map_village_2x_body.txt＋_style_ehon.txt（完整提示：gemini/map_village_2x.json） | Claude：兩張跟原本的平均差都只有 9（滿分 255），格子對位和色系檢查都過；2x 1 把水泥小橋畫成木橋，不用 | 整張壓暗 0.08 EV，亮度跟原本一樣 |

### v02 戰鬥背景重畫（2026-12-04）

三張戰鬥背景配合陰天地圖重畫：拿 v0.1 的戰鬥背景當構圖參考、新地圖當顏色參考，地面冷灰、比島獸暗。存 2 倍（1920×1280）。處理寫在 art/picks/v02.json 的 battlebg、tools/process_v02.py。

| 遊戲裡的檔案（public/assets/game/） | 生成工具 | 原始候選圖（plusform-game-media/art/v02/） | 提示詞 | 誰挑的 | 盲評合計（兩家、各 5 項） | 調色 |
|---|---|---|---|---|---|---|
| battlebg_field | Codex（codex exec 內建生圖工具），參考圖：畫風實測的 Codex 戰鬥背景、v02 村子地圖 | codex/battlebg_field_1.png | art/prompts/v02/battlebg_field_body.txt＋_style_ehon.txt（完整提示：同資料夾 .prompt.txt） | Claude（自動檢查＋盲評） | 48（兩家都第 1） | 沒調 |
| battlebg_bamboo | Codex，參考圖：v0.1 竹林戰鬥背景、v02 竹林地圖 | codex/battlebg_bamboo_1.png | 同上，battlebg_bamboo_body.txt | 同上 | 44（兩家都第 1） | 下半部地面壓暗 0.2 EV |
| battlebg_temple | Gemini（gemini-3-pro-image，4K），參考圖：v0.1 廟埕戰鬥背景、v02 廟埕地圖 | gemini/battlebg_temple_2.png | 同上，battlebg_temple_body.txt（完整提示：gemini/battlebg_temple.json） | 同上 | 42（Gemini 第 1、Codex 第 3） | 下半部地面壓暗 0.4 EV |

沒選上的候選圖（各 3 張）都留在 plusform-game-media/art/v02/，盲評紀錄在 docs/research/palette_review/battle/。

### v02 收服用的傘（2026-12-04）

| 遊戲裡的檔案（public/assets/game/） | 生成工具 | 原始候選圖（plusform-game-media/art/v02/props/） | 提示詞 | 誰挑的 |
|---|---|---|---|---|
| umbrella_open、umbrella_closed（同一張原圖去背、切成打開和收起兩張，同一個倍率） | Codex（codex exec 內建生圖工具），畫風參考圖是 v0.1 的 Codex 風吹仔 | codex/umbrella_1.png | art/prompts/v02/prop_umbrella_body.txt＋art/prompts/v01/_style_ehon.txt（完整提示：同資料夾 .prompt.txt） | Claude：收服時傘要正著撐在島獸頭上，Codex 1 正面、對稱，最像在擋雨；Gemini 兩張（gemini/umbrella_1、_2）是斜拿的傘，動感好但蓋不住下面的島獸 |

沒選上的候選圖都留在 plusform-game-media/art/v02/props/。

### v02 作業頁（2026-12-04，故事 A：被風吹走的暑假作業）

主角暑假畫的圖畫日記「我的家鄉」，要像真的 8 歲小孩用蠟筆畫的。裁出繪畫區（不含下面的橫線），存 680 高。處理寫在 art/picks/v02.json 的 pages、tools/process_v02.py。角落的漩渦、標題、下面那行字都是遊戲裡用程式畫的（src/ui/page.ts），不在圖裡。

| 遊戲裡的檔案（public/assets/game/） | 生成工具 | 原始候選圖（plusform-game-media/art/v02/diary/） | 提示詞 | 誰挑的 |
|---|---|---|---|---|
| diary_village | Codex（codex exec 內建生圖工具） | codex/diary_village_r2.png | art/prompts/v02/diary_village2_body.txt＋_style_kid2.txt（完整提示：同資料夾 .prompt.txt） | Claude（Gemini、Codex 第二輪盲評都挑這張） |
| diary_bamboo | 同上 | codex/diary_bamboo_r2.png | 同上，diary_bamboo2_body.txt | 同上 |
| diary_temple | 同上 | codex/diary_temple_r2.png | 同上，diary_temple2_body.txt | 同上 |

畫了兩輪、盲評兩次：
- 第一輪（_style_kid.txt）：Gemini 6 張都有拍照感（桌面、書邊、相片角貼）或自己畫了漩渦風線，兩位評審都排除；Codex 那組被 Gemini 評審說「太像大人畫的繪本」。紀錄：docs/research/palette_review/diary/。
- 第二輪（_style_kid2.txt：圓頭點點眼、貓畫得比房子大、不畫風線和太陽、乾淨掃描）：連同第一輪的選擇一起盲評，兩位評審三個場景都挑 Codex 第二輪。紀錄：docs/research/palette_review/diary_r2/。

兩輪沒選上的候選圖（共 21 張）都留在 plusform-game-media/art/v02/diary/。

### v05 新島獸（2026-12-05，Codex、Gemini 各畫一版）

六隻有習性的新島獸。Codex、Gemini 用同一份提示各畫一張；柿餅仔、石花仔第一輪兩家都畫不對（太圓、像長頭髮），改提示畫第二輪。全部候選圖（含沒選上的 10 張）在 plusform-game-media/art/v05/，三道檢核在 art/review/v05/summary.md，挑選理由在 art/review/v05/picks.md。處理：tools/process_v05.py（去背、裁切、存畫面高度的 2 倍）。

| 遊戲裡的檔案（public/assets/game/） | 素材 | 生成工具 | 原始候選圖 | 提示詞 | 誰挑的 | 盲審分數（Gemini／Codex） |
|---|---|---|---|---|---|---|
| tea_bud_front.png | 島獸（茶米仔） | Codex（codex exec 內建生圖工具），風格參考圖是 v0.1 的蓮霧仔 | plusform-game-media/art/v05/codex/mon_tea_bud.png | art/prompts/v05/mon_tea_bud_body.txt＋_style_ehon.txt | Claude 暫選（照三道檢核挑；等 Steve 挑） | 3.75／4.25 |
| tung_front.png | 島獸（油桐仔） | Gemini（Nano Banana Pro，gemini-3-pro-image，2K），風格參考圖是 v0.1 的蓮霧仔 | plusform-game-media/art/v05/gemini/mon_tung.png | art/prompts/v05/mon_tung_body.txt＋_style_ehon.txt | Claude 暫選（照三道檢核挑；等 Steve 挑） | 4.75／4.50 |
| persimmon_front.png | 島獸（柿餅仔） | Codex（codex exec 內建生圖工具），風格參考圖是 v0.1 的蓮霧仔 | plusform-game-media/art/v05/codex/mon_persimmon_v2.png | art/prompts/v05/mon_persimmon_body.txt（第二輪；第一輪留在 mon_persimmon_body_第一輪.txt）＋_style_ehon.txt | Claude 暫選（照三道檢核挑；等 Steve 挑） | 4.00／4.25 |
| tetrapod_front.png | 島獸（肉粽角仔；12/05 前叫消波塊仔） | Gemini（Nano Banana Pro，gemini-3-pro-image，2K），風格參考圖是 v0.1 的蓮霧仔 | plusform-game-media/art/v05/gemini/mon_tetrapod.png | art/prompts/v05/mon_tetrapod_body.txt＋_style_ehon.txt | Claude 暫選（照三道檢核挑；等 Steve 挑） | 5.00／4.50 |
| casuarina_front.png | 島獸（木麻黃仔） | Codex（codex exec 內建生圖工具），風格參考圖是 v0.1 的蓮霧仔 | plusform-game-media/art/v05/codex/mon_casuarina.png | art/prompts/v05/mon_casuarina_body.txt＋_style_ehon.txt | Claude 暫選（照三道檢核挑；等 Steve 挑） | 3.75／4.25 |
| agar_front.png | 島獸（石花仔） | Codex（codex exec 內建生圖工具），風格參考圖是 v0.1 的蓮霧仔 | plusform-game-media/art/v05/codex/mon_agar_v2.png | art/prompts/v05/mon_agar_body.txt（第二輪；第一輪留在 mon_agar_body_第一輪.txt）＋_style_ehon.txt | Claude 暫選（照三道檢核挑；等 Steve 挑） | 4.75／3.50 |

### v05 山上茶園：地圖、茶園阿婆、第四張作業（2026-12-05，Codex、Gemini 各畫）

挑哪張、為什麼寫在 art/picks/v05.json；三道檢核（程式檢查格子對不對、Gemini 與 Codex 盲審）在 art/review/v05/。處理：tools/process_v05.py（地圖縮到一格 96 像素；阿婆去背、存 188 高；作業頁裁出繪畫區、存 680 高）。

| 遊戲裡的檔案（public/assets/game/） | 素材 | 生成工具 | 原始候選圖（plusform-game-media/art/v05/） | 提示詞 | 誰挑的 | 盲審分數（Gemini／Codex） |
|---|---|---|---|---|---|---|
| map_mountain_tea | 山上茶園地圖（24×30 格） | Codex（codex exec 內建生圖工具），參考圖是 tools/map_guide.py 畫的配置圖和村子的地圖 | codex/map_mountain_tea.png | art/prompts/v05/map_mountain_tea_body.txt＋_style_map.txt | Claude（照程式檢查與盲審挑） | 4.0／3.0 |
| npc_tea_granny | 茶園阿婆 | Codex（codex exec 內建生圖工具），風格參考圖是 v0.1 的村民 | codex/npc_tea_granny.png | art/prompts/v05/npc_tea_granny_body.txt＋_style_ehon.txt | Claude | 5.0／4.5 |
| battlebg_mountain_tea | 山上茶園的戰鬥背景 | Codex（codex exec 內建生圖工具），參考圖是廟埕的戰鬥背景和上面那張山上地圖 | codex/battlebg_mountain_tea.png | art/prompts/v05/battlebg_mountain_tea_body.txt＋_style_ehon.txt | Claude | 5.0／4.25 |
| diary_mountain | 第四張作業「山上的茶園」 | Codex（codex exec 內建生圖工具） | diary/codex/diary_mountain_2.png | art/prompts/v05/diary_mountain_body.txt＋_style_kid2.txt | Claude（只有這張右上角空著，放得下漩渦） | — |

沒選上的：地圖 Codex 第二張、Gemini 兩張（Gemini 自己改了山壁和岔路的位置，格子對不上）；戰鬥背景 Codex 第二張、Gemini 一張（站位上有落花）；阿婆 Gemini 一張；作業 Codex 第一張、Gemini 一張（右上角畫了阿明和紅傘）。全部留在 plusform-game-media/art/v05/。

### v05 海邊漁港：地圖、船長伯（2026-12-05，Codex、Gemini 各畫）

挑哪張、為什麼寫在 art/picks/v05.json；三道檢核在 art/review/v05/。處理：tools/process_v05.py（地圖縮到一格 96 像素；船長伯去背、存 192 高）。

| 遊戲裡的檔案（public/assets/game/） | 素材 | 生成工具 | 原始候選圖（plusform-game-media/art/v05/） | 提示詞 | 誰挑的 | 盲審分數（Gemini／Codex） |
|---|---|---|---|---|---|---|
| map_sea_harbor | 海邊漁港地圖（30×20 格） | Codex（codex exec 內建生圖工具），參考圖是 tools/map_guide.py 畫的配置圖和村子的地圖 | codex/map_sea_harbor_v2.png | art/prompts/v05/map_sea_harbor_body.txt＋_style_map_sea.txt | Claude（照程式檢查與盲審挑） | 4.0／3.0 |
| npc_fisher | 漁港的船長伯 | Codex（codex exec 內建生圖工具），風格參考圖是 v0.1 的村民 | codex/npc_fisher.png | art/prompts/v05/npc_fisher_body.txt＋_style_ehon.txt | Claude | 3.75／4.5 |
| battlebg_sea_harbor | 海邊的戰鬥背景 | Codex（codex exec 內建生圖工具），參考圖是廟埕的戰鬥背景和上面那張漁港地圖 | codex/battlebg_sea_harbor.png | art/prompts/v05/battlebg_sea_harbor_body.txt＋_style_ehon.txt | Claude | 5.0／4.5 |

沒選上的：地圖 Codex 第一張、Gemini 一張（畫成平視、右邊的海變成沙地）；船長伯 Gemini 一張（比例比村民高瘦）；戰鬥背景 Gemini 一張（畫了兩隻生物在島獸的位置上）。全部留在 plusform-game-media/art/v05/。地圖畫好以後，格子跟著圖改了兩處：小貨車往上一格、變三格寬；魚市場多一列（屋頂從第 9 列開始）。

### v06 地圖上幫忙的坍方、山泉、竹竿（2026-12-05，Codex、Gemini 各畫）

v0.5 盲測 Codex 說程式畫的色塊「太像圖示」，跟水彩地圖落差很大，換成畫的。參考圖是各自要放的那一塊地圖（plusform-game-media/art/v06/ref/）。挑哪張、為什麼寫在 art/picks/v06.json；兩家盲審在 art/review/v06/。處理：tools/process_v06.py（去背、裁到貼邊；有水的泉眼跟乾的用同一個範圍裁，疊起來才對得上；竹竿之間被圍起來的白底另外清掉）。

| 遊戲裡的檔案（public/assets/game/） | 素材 | 生成工具 | 原始候選圖（plusform-game-media/art/v06/） | 提示詞 | 誰挑的 | 盲審分數（Gemini／Codex） |
|---|---|---|---|---|---|---|
| prop_rockfall | 坍方：石頭堆，底下一個小洞 | Gemini（gemini-3-pro-image） | gemini/prop_rockfall_2.png | art/prompts/v06/prop_rockfall_body.txt＋_style_prop.txt | Claude（盲審＋放到地圖上比） | 5.0／3.25 |
| prop_spring_dry | 乾掉的泉眼 | Codex（codex exec 內建生圖工具） | codex/prop_spring_dry.png | art/prompts/v06/prop_spring_dry_body.txt＋_style_prop.txt | Claude | 4.75／4.0 |
| prop_spring_wet | 冒出水的泉眼（照上面那張改） | Gemini（gemini-3-pro-image），參考圖是 codex/prop_spring_dry.png | gemini/prop_spring_wet_1.png | art/prompts/v06/prop_spring_wet_body.txt＋_style_prop_edit.txt | Claude | 5.0／3.75 |
| prop_pole | 倒在堤防上的曬魚竹竿 | Codex（codex exec 內建生圖工具） | codex/prop_pole.png | art/prompts/v06/prop_pole_body.txt＋_style_prop.txt | Claude | 5.0／3.5 |

沒選上的：坍方 Gemini 第 1 張（洞太大，阿橘也鑽得進去）、Codex 一張（看不到洞，紅褐色的石頭跟山壁不搭）；乾泉眼 Gemini 兩張（泥太白，放到草地上像一塊亮色圓盤）；有水的泉眼 Gemini 第 2 張、Codex 一張（水色暗，小尺寸下看不太出水回來）；竹竿 Gemini 兩張（第 1 張竹竿細、第 2 張自帶一大塊灰底）。全部留在 plusform-game-media/art/v06/。

### 程式處理（不是新的生成圖）

- 人物描邊、背景調淡（2026-12-04，畫法實測 ?look=c、?look=d）：遊戲執行時由 src/ui/look.ts 從上面的原圖算出來，不另外存檔。描邊是原圖剪影塗深棕 #2b1d12、往外擴 2 個設計單位、不透明度 90%；調淡是飽和度 ×0.75、亮度 ×0.92。參數依據 docs/research/mobile_readability.md 第三節第 3、5 項。由 Claude 實作；要不要採用，等 Steve 用手機比較後決定。
- map_mountain_tea.webp 的色塊暫用版（2026-12-05 上午）：已換成上面 Codex 畫的正式版；色塊配置圖留著當畫圖的參考（plusform-game-media/art/v05/mountain_tea_guide.png）。
- 地圖上幫忙的坍方、山泉、竹竿（2026-12-05，暫用）：src/ui/fieldhelp.ts 用程式畫的色塊（灰石頭、石頭圍的泉眼、竹竿＋小魚乾）。v0.6 換成上面畫的圖；色塊還留著，圖載不到時用。坍方推開時往兩邊飛的碎石、泉水的漣漪還是程式畫的。
- 音效 rumble（坍方的石頭滾開）、splash（山泉湧出來）、creak（竹竿扶起來）：src/sfx.ts 程式合成，跟其他音效同一套做法。
- 中場（颱風前一晚）的天黑、門口和窗戶的燈、客廳電視（颱風螺旋、跑馬燈）、窗邊的小風（2026-12-05）：src/ui/night.ts 用程式畫。
- 山頂的小風、阿明用傘罩住又放走、打雷（2026-12-05）：src/ui/summit.ts 用程式畫，傘用 v02 的 umbrella_open。
- map_sea_harbor.webp 的色塊暫用版（2026-12-05 上午）：已換成上面 Codex 畫的正式版；配置圖留著當參考（plusform-game-media/art/v05/sea_harbor_guide.png）。
- 燈塔門口纏在警鐘上的小風、警鐘頭上的「噹～」（2026-12-05）：src/ui/summit.ts、src/scenes/Overworld.ts 用程式畫。
- 音效 alarm（漁港的警鐘，銅鐘噹兩下）：src/sfx.ts 程式合成。
- 風雨的環境音（v1.1.12，漁港細雨、燈塔裡、燈塔頂、走回家的大雨）：src/ambience.ts 程式即時合成（循環噪音＋濾波＋很慢的振盪器帶出一陣一陣的風），沒有錄音檔。設計與參數：Claude（Claude Code），用 ffmpeg 量響度定音量（比配樂小 6～12 dB）。12/06 照 Gemini 盲聽改了第二版（循環拉長、陣風不規則），四輪試聽與成對比較在 art/review/ambience_v1112/README.md。
- 音效 hitHeavy（頭目蓄力大招打到，v1.1.12）：src/sfx.ts 程式合成。
- map_mountain_tea、map_sea_harbor 的高草叢調色（2026-12-05，v1.3）：tools/grade_maps.py 從上面的 Codex 原圖重新縮，只把會遇到島獸的草叢格子（名字有「草」的）調亮到樹林和地面的中間、偏黃一點，只動綠色像素、格子邊緣羽化。量測與理由：docs/research/readability/terrain_contrast.py、docs/devlog.md 12/05 傍晚。村子、竹林試過不調。由 Claude 決定（對照圖＋手機尺寸截圖）。
- map_mountain_tea 工寮屋頂（2026-12-09，v1.1.30）：Codex 原圖把後面那棵樹的樹幹畫在鐵皮屋頂上面（v1.1.29 盲測 Gemini）。用同一排右邊 150 px 的鐵皮蓋掉樹幹那段、左右羽化，存成修補圖 plusform-game-media/art/v1130/tea_shed/patch_roof.png（前後對照 before.png、after.png），寫進 art/picks/map_patches.json，tools/grade_maps.py 調色後貼上。由 Claude 決定。
- 中場電視裡的新聞（台灣輪廓、颱風、標題、跑馬燈）：還是 src/ui/night.ts 用程式畫；外殼從 v1.3 起換成上面 v12 的手繪電視框。
- 招式動畫（v1.7，2026-12-06）：src/ui/moveanim.ts 用程式畫。貓貓拳左右輪流拍下的貓掌（橘色掌、粉紅肉球）、撲過去的弧線跳躍和灰塵、伸懶腰的小星星、翻肚撒嬌飄過去的愛心、半夜暴衝的殘影。設計與參數：Claude（Claude Code），起因是 Steve 說「可以先讓橘貓更多特點，例如貓貓拳是有不同動畫」。
- 音效 swipe（貓掌揮過去）、scramble（半夜暴衝的小腳步）、stretch（伸懶腰）、cute（翻肚撒嬌）（v1.7）：src/sfx.ts 程式合成。

## 音效（v0.3）

- 全部用程式即時合成（Web Audio：正弦波、濾波噪音、共鳴器），參數都在 src/sfx.ts，沒有音效檔，也沒有用現成音效包。
- 設計與參數：Claude（Claude Code）。試聽：gemini-3.1-pro-preview 三輪盲聽（docs/research/sfx_review_v03/）。採用哪一版：Claude 依試聽結果決定，等 Steve 手機試玩時再確認。
- 每一版的 WAV 和接起來的試聽檔都留在 plusform-game-media/sfx/（被淘汰的也留）。

### v10 最後一場：風颱仔（2026-12-05，Codex、Gemini 各畫）

從颱風身上掉下來的一團小風，最後一場的對手。提示詞明講不要做成有臉的雲、龍捲風漏斗、幽靈或任何現有作品裡的天氣怪獸，要是一團打開的風之漩渦，只有兩個點的眼睛。風格參考圖是 v0.1 的蓮霧仔。全部候選圖（含沒選上的 Gemini 兩張）在 plusform-game-media/art/v10/，三道檢核在 art/review/v10/summary.md，挑選理由在 art/picks/v10.json。處理：tools/process_v10.py（整隻是風：越白越透明、被圍住的中心留一層亮霧，不用一般去背）。

| 遊戲裡的檔案（public/assets/game/） | 素材 | 生成工具 | 原始候選圖（plusform-game-media/art/v10/） | 提示詞 | 誰挑的 | 盲審分數（Gemini／Codex） |
|---|---|---|---|---|---|---|
| fengtai_front | 風颱仔（害怕、一直轉） | Codex（codex exec 內建生圖工具），風格參考圖是 v0.1 的蓮霧仔 | codex/mon_fengtai.png | art/prompts/v10/mon_fengtai_body.txt＋_style_ehon.txt | Claude（盲審＋貼到戰鬥背景上比） | 4.0／4.0 |
| fengtai_wide | 風颱仔（大風被傘擋住，睜大眼） | Codex（codex exec 內建生圖工具），照上面那張改 | codex/mon_fengtai_wide.png | art/prompts/v10/mon_fengtai_wide_body.txt＋_style_ehon_edit.txt | Claude（三張同分，選畫法跟原圖一樣的） | 4.0／4.5 |
| fengtai_calm | 風颱仔（放心了，笑眼） | Codex（codex exec 內建生圖工具），照上面那張改 | codex/mon_fengtai_calm.png | art/prompts/v10/mon_fengtai_calm_body.txt＋_style_ehon_edit.txt | Claude（兩張同分，選位置跟原圖一樣、換圖不會跳的） | 3.75／4.5 |

沒選上：gemini/mon_fengtai_1.png（3.0／3.75，中心像實心的球）、gemini/mon_fengtai_2.png（3.25／3.75，畫成龍捲風漏斗）。表情沒選上：gemini/mon_fengtai_wide_1、_2（4.0／4.5，眼睛加了白框，像卡通大眼珠）、gemini/mon_fengtai_calm_1（3.75／4.5，整團轉了一個角度）、gemini/mon_fengtai_calm_2（3.75／3.75，自己加了嘴巴）。

### v10 配樂：燈塔／最後一場、送別、片尾（2026-12-05）

做法同 v01。檢核與挑選理由在 art/review/music_v10/picks.md。

| 檔案 | 用在哪 | 工具 | 原檔（plusform-game-media/） | 提示 | 誰挑的 | 循環 |
|---|---|---|---|---|---|---|
| public/assets/game/audio/bgm_lighthouse.opus、.m4a | 燈塔裡、最後一場 | Google Lyria（lyria-3.5，經 youtube_proj/motion/tools/lyria_gen.py） | music/v10/bgm_lighthouse_5.wav | art/music/v10/bgm_lighthouse.txt（第二批）＋_common.txt；第一批的提示存在 music/v10/bgm_lighthouse_1.prompt.txt | Claude（照檢核挑） | 原曲 1.37–55.925 秒，25 小節，54.56 秒（避開後面有人聲的段落） |
| public/assets/game/audio/bgm_sendoff.opus、.m4a | 送它回去、颱風夜 | Google Lyria（lyria-3.5，經 youtube_proj/motion/tools/lyria_gen.py） | music/v10/bgm_sendoff_2.wav | art/music/v10/bgm_sendoff.txt＋_common.txt | Claude（照檢核挑） | 原曲 1.486–81.479 秒，28 小節，79.99 秒 |
| public/assets/game/audio/bgm_credits.opus、.m4a | 片尾 | Google Lyria（lyria-3.5，經 youtube_proj/motion/tools/lyria_gen.py） | music/v10/bgm_credits_1.wav | art/music/v10/bgm_credits.txt＋_common.txt | Claude（照檢核挑） | 原曲 1.254–58.282 秒，24 小節，57.03 秒 |


### v10 燈塔裡、燈塔頂（2026-12-05，Codex、Gemini 各畫）

燈塔裡是三層樓疊在一張圖上的剖面地圖，配置圖是 tools/map_guide.py 畫的（plusform-game-media/art/v10/ref/lighthouse_guide.png），風格參考圖是漁港的地圖。燈塔頂的戰鬥背景參考漁港的戰鬥背景。全部候選圖在 plusform-game-media/art/v10/，三道檢核在 art/review/v10/summary.md，挑選理由在 art/picks/v10.json。處理：tools/process_v10.py。

| 遊戲裡的檔案（public/assets/game/） | 素材 | 生成工具 | 原始候選圖（plusform-game-media/art/v10/） | 提示詞 | 誰挑的 | 盲審分數（Gemini／Codex） |
|---|---|---|---|---|---|---|
| map_lighthouse | 燈塔裡地圖（21×31 格，三層樓） | Gemini（Nano Banana Pro，4K），參考圖是配置圖和漁港地圖 | gemini/map_lighthouse_2.png | art/prompts/v10/map_lighthouse_body.txt＋_style_map_tower.txt | Claude（盲審＋程式檢查＋貼格子看；格子改成跟著圖走） | 4.0／3.25 |
| battlebg_lighthouse_top | 燈塔頂陽台的戰鬥背景（大漩渦） | Codex（codex exec 內建生圖工具），參考圖是漁港的戰鬥背景 | codex/battlebg_lighthouse_top.png | art/prompts/v10/battlebg_lighthouse_top_body.txt＋art/prompts/v05/_style_ehon.txt | Claude（三張都放進戰鬥用手機尺寸截圖比） | 4.0／4.75 |

沒選上：codex/map_lighthouse.png（3.0／2.5，格子對得最準，但畫風像寫實的桌遊地圖，地板暖棕色）、gemini/map_lighthouse_1.png（4.0／3.25，地板暖棕色）、gemini/battlebg_lighthouse_top_1.png（手機上漩渦被裁掉；Codex 評審 3.25）、gemini/battlebg_lighthouse_top_2.png（3.5，左上燈室和光束壓在資訊框後面，風颱仔背後太亮看不到眼睛）。

### v10 送它回去（2026-12-05）

燈塔頂陽台那一段（src/ui/sendoff.ts）用到的大張人物。挑選理由在 art/picks/v10.json，處理：tools/process_v10.py。

| 遊戲裡的檔案（public/assets/game/） | 素材 | 生成工具 | 原始候選圖（plusform-game-media/art/） | 提示詞 | 誰挑的 | 盲審分數（Gemini／Codex） |
|---|---|---|---|---|---|---|
| hero_back_big | 主角背面（大張） | 沿用畫風實測選中的 Codex 主角三視圖，從原圖重新切背面 | styletest/codex/hero_ehon.png | art/prompts/styletest/hero_body.txt＋_style_ehon.txt | Claude | （沿用） |
| ming_back | 阿明背面，雙手握線 | Codex（codex exec 內建生圖工具），參考圖是 v0.1 的阿明正面和主角背面 | v10/codex/ming_back.png | art/prompts/v10/ming_back_body.txt＋_style_sprite.txt | Claude（盲審＋放進陽台那一段看） | 3.75／4.0 |

沒選上：v10/gemini/ming_back_1.png（3.0／3.0，自己畫了欄杆和地板）、v10/gemini/ming_back_2.png（3.75／3.0，斜背面、自己畫了線）。

### v10 最後一張作業（2026-12-05）

隔天早上從天上飄下來的第五張作業（src/ui/page.ts：角落的漩渦用程式畫，第一次攤開時當著玩家的面補上最後一筆）。挑選理由在 art/picks/v10.json，處理：tools/process_v10.py（裁出繪畫區、縮到 680 高）。

| 遊戲裡的檔案（public/assets/game/） | 素材 | 生成工具 | 原始候選圖（plusform-game-media/art/） | 提示詞 | 誰挑的 | 盲審分數（Gemini／Codex） |
|---|---|---|---|---|---|---|
| diary_last | 第五張作業「颱風過後」 | Codex（codex exec 內建生圖工具），參考圖是第四張、第一張作業 | v10/diary/codex/diary_last_2.png | art/prompts/v10/diary_last_body.txt＋_style_kid5.txt | Claude（盲審＋放進遊戲裡看） | 5.0／4.25 |

沒選上：v10/diary/codex/diary_last_1.png（5.0／3.75，人物比例太平均）、v10/diary/gemini/diary_last_1.png、diary_last_2.png（都是 5.0／3.25，線條太整齊，跟前幾張不像同一個小孩畫的）。

### v10 插畫卡（2026-12-05）

送它回去的最後、颱風夜、隔天早上停格的全畫面插畫（src/ui/card.ts；隔天早上那張也當片尾背景）。挑選理由在 art/picks/v10.json 的 ill，處理：tools/process_v10.py（裁成 16:9、縮到 1920×1080）。參考圖：標題插畫（畫風）、主角、阿明、阿嬤、橘貓、紙傘。

| 遊戲裡的檔案（public/assets/game/） | 素材 | 生成工具 | 原始候選圖（plusform-game-media/art/） | 提示詞 | 誰挑的 | 盲審分數（Gemini／Codex） |
|---|---|---|---|---|---|---|
| ill_sendoff | 送它回去：兩個小孩在陽台拉線，紅傘飛進颱風眼 | Codex（codex exec 內建生圖工具） | v10/ill/codex/ill_sendoff_1.png | art/prompts/v10/ill_sendoff_body.txt＋_style_ill.txt | Claude（盲審＋放進遊戲裡看） | 4.0／4.25 |
| ill_night | 颱風夜：停電、蠟燭、阿嬤看著主角吃鹹粥 | Codex（codex exec 內建生圖工具） | v10/ill/codex/ill_night_1.png | art/prompts/v10/ill_night_body.txt＋_style_ill.txt | Claude（盲審＋放進遊戲裡看） | 5.0／4.25 |
| ill_morning | 隔天早上：牽著阿嬤去鎮上，島獸跟在後面 | Codex（codex exec 內建生圖工具） | v10/ill/codex/ill_morning_1.png | art/prompts/v10/ill_morning_body.txt＋_style_ill.txt | Claude（盲審＋放進遊戲裡看） | 5.0／4.5 |

沒選上：v10/ill/codex/ill_night_2.png（5.0／4.5，牆上掛著紅紙傘，可是傘已經送上天了）、ill_sendoff_2、ill_morning_2（分數同級，人物比較小或站位比較散）；Gemini 六張（v10/ill/gemini/，3.25–4.75）；Gemini 第一批六張（v10/ill/gemini/round1/，畫面下面畫了一條黑帶，沒送審）。

### v11 走路動畫（2026-12-05，Codex、Gemini 各畫）

主角、阿橘每個方向一排四個動作（站、跨步、腳併攏、另一腳跨步），走路時輪流換（src/scenes/Overworld.ts 的 animate）。參考圖是畫風實測選中的 Codex 三視圖（plusform-game-media/art/styletest/codex/hero_ehon.png、cat_ehon.png）。處理：tools/process_v11.py（切四格、同一張圖同一個縮放、腳底和頭的中心對齊）；挑選理由在 art/review/v11/picks.md。

| 遊戲裡的檔案（public/assets/game/） | 素材 | 生成工具 | 原始候選圖（plusform-game-media/art/） | 提示詞 | 誰挑的 | 盲審分數（Gemini／Codex） |
|---|---|---|---|---|---|---|
| hero_front、hero_front_w1–w3 | 主角正面走路四格 | Codex（codex exec 內建生圖工具） | v11/codex/hero_walk_front.png | art/prompts/v11/hero_walk_front_body.txt＋_style_sprite.txt | Claude（盲審＋放進遊戲裡看） | 4.5／4.25 |
| hero_side、hero_side_w1–w3 | 主角側面走路四格（往左走時翻過來） | Codex（codex exec 內建生圖工具） | v11/codex/hero_walk_side.png | art/prompts/v11/hero_walk_side_body.txt＋_style_sprite.txt | Claude（盲審＋放進遊戲裡看） | 3.25／4.25 |
| hero_back、hero_back_w1–w3 | 主角背面走路四格 | Codex（codex exec 內建生圖工具） | v11/codex/hero_walk_back.png | art/prompts/v11/hero_walk_back_body.txt＋_style_sprite.txt | Claude（盲審＋放進遊戲裡看） | 3.75／3.5 |
| cat_front、cat_front_w1–w3 | 阿橘正面走路四格 | Codex（codex exec 內建生圖工具） | v11/codex/cat_walk_front.png | art/prompts/v11/cat_walk_front_body.txt＋_style_sprite.txt | Claude（盲審＋放進遊戲裡看） | 4.0／4.25 |
| cat_side、cat_side_w1–w3 | 阿橘側面走路四格 | Codex（codex exec 內建生圖工具） | v11/codex/cat_walk_side.png | art/prompts/v11/cat_walk_side_body.txt＋_style_sprite.txt | Claude（盲審＋放進遊戲裡看） | 4.0／4.0 |
| cat_back、cat_back_w1–w3 | 阿橘背面走路四格 | Codex（codex exec 內建生圖工具） | v11/codex/cat_walk_back.png | art/prompts/v11/cat_walk_back_body.txt＋_style_sprite.txt | Claude（盲審＋放進遊戲裡看） | 3.5／4.0 |

沒選上：Gemini 十二張（v11/gemini/，每個方向 2 張，盲審 2.75–4.0，每張至少一家判 reject：側面第一格畫成正面、背面幾格轉成側面、兩個跨步領同一隻腳、阿橘正面第一格坐著）。舊的站姿（v01 的三視圖切出來的）換掉了，原圖還在 styletest/codex/。

### v11 零用錢：被風吹走的東西（2026-12-05，Codex、Gemini 各畫）

五樣東西各畫三張（Codex 1 張、Gemini 2 張），畫法照 v0.6 的地圖物件（同一個俯視角度、白底；參考圖是放的那一格附近的地圖）。處理：tools/process_v11.py props（去白底，連繩圈、背帶圍起來的白底一起去掉；裁邊；長邊 160）。「營業中」三個字是遊戲字型寫在木牌上，不是生圖畫的。挑選理由在 art/review/v11/picks.md。

| 遊戲裡的檔案（public/assets/game/） | 素材 | 生成工具 | 原始候選圖（plusform-game-media/art/v11/） | 提示詞 | 誰挑的 | 盲審分數（Gemini／Codex） |
|---|---|---|---|---|---|---|
| prop_hat | 阿伯的斗笠（村子田埂） | Gemini（gemini-3-pro-image） | props/gemini/prop_hat_2.png | art/prompts/v11/prop_hat_body.txt＋_style_prop.txt | Claude（盲審＋放進遊戲裡看） | 4.5／3.5 |
| prop_sign | 柑仔店的木牌（竹林；還回去後掛在店門口） | Gemini（gemini-3-pro-image） | props/gemini/prop_sign_2.png | art/prompts/v11/prop_sign_body.txt＋_style_prop.txt | Claude（盲審＋放進遊戲裡看） | 4.75／4.0 |
| prop_lantern | 廟口的燈籠（廟埕） | Gemini（gemini-3-pro-image） | props/gemini/prop_lantern_2.png | art/prompts/v11/prop_lantern_body.txt＋_style_prop.txt | Claude（盲審＋放進遊戲裡看） | 5.0／4.25 |
| prop_basket | 茶園阿婆的茶簍（山上茶園） | Codex（codex exec 內建生圖工具） | props/codex/prop_basket.png | art/prompts/v11/prop_basket_body.txt＋_style_prop.txt | Claude（盲審＋程式檢查＋放進遊戲裡看） | 5.0／3.5 |
| prop_float | 船長伯的浮球（海邊漁港） | Codex（codex exec 內建生圖工具） | props/codex/prop_float.png | art/prompts/v11/prop_float_body.txt＋_style_prop.txt | Claude（盲審＋放進遊戲裡看） | 4.0／3.75 |

### v11 說話聲試做（2026-12-05，Gemini TTS；阿嬤講台語的比較版用 OmniVoice-Taigi）

開場和颱風夜共 11 句，網址加 ?voice=1 才會念（?voice=taigi：阿嬤有兩句整句講台語）。都是生成的聲音，沒有用任何真人的聲音當參考。三種做法（Qwen3-TTS VoiceDesign、Breeze TTS 2、Gemini TTS）每句各生幾個，程式檢查（語音辨識字錯率、開頭結尾留白、聲紋相似度）＋Gemini 盲聽評分，四個角色都挑 Gemini。比較表與判斷在 art/review/v11_voice/summary.md，腳本是 tools/voice_v11.py，轉檔是 tools/voice_assets.sh（-18 LUFS、單聲道）。Breeze TTS 2 的授權是研究與非商業用途，沒有用。

| 遊戲裡的檔案（public/assets/game/audio/） | 角色、台詞 | 生成工具 | 原始候選（plusform-game-media/audio/v11/voice/） | 提示詞 | 誰挑的 | 盲聽（Gemini，滿分 5） |
|---|---|---|---|---|---|---|
| vo_hero_01 | 主角「我的暑假作業！」 | Gemini TTS（gemini-3.8-flash-tts，聲音 Autonoe） | gemini/hero_01_t3 | art/prompts/v11_voice/hero_gemini.txt | Claude（程式檢查＋盲聽；Steve 試玩再定） | 4.75 |
| vo_grandma_01～07 | 阿嬤開場 5 句、颱風夜 2 句 | Gemini TTS（gemini-2.5-pro-preview-tts，聲音 Achernar），7 句一次念完再切開，聽起來才像同一個人 | gemini_scene/grandma_0N_t1 | art/prompts/v11_voice/grandma_gemini_scene.txt | 同上 | 4.5、4.75、2.5、3.25、5.0、4.25、4.0 |
| vo_radio_01、vo_radio_02 | 收音機播報 | Gemini TTS（gemini-3.8-flash-tts，聲音 Rasalgethi）＋收音機濾波（tools/voice_v11.py 的 RADIO_AF） | gemini/radio_01_t1、gemini/radio_02_t2 | art/prompts/v11_voice/radio_gemini.txt | 同上 | 4.25、4.0 |
| vo_ming_01 | 阿明打電話來 | Gemini TTS（gemini-3.8-flash-tts，聲音 Puck）＋電話濾波（PHONE_AF） | gemini/ming_01_t1 | art/prompts/v11_voice/ming_gemini.txt | 同上 | 4.5 |
| vo_grandma_06_taigi、vo_grandma_07_taigi | 阿嬤講台語：「忝矣乎？趁燒食。」「較早睏咧。」 | OmniVoice-Taigi-SuiSiann（CC BY-SA 4.0），參考音是上面挑中的阿嬤（生成的聲音） | taigi/ | art/prompts/v11_voice/grandma_taigi.json（台羅） | 同上 | 5、5（評審是 gemini-3.8-flash） |

兩句台語版是用 CC BY-SA 4.0 的模型生成的，這兩個聲音檔也照 CC BY-SA 4.0 標示。

### v11 第二天的颱風準備：窗戶釘木板、長椅和木牌綁繩子（2026-12-05，Codex、Gemini 各畫）

原本是程式畫的平塗色塊、粗黑邊（v1.0 盲測 Codex：「壓在水彩老屋上很突兀」）。做法：從村子地圖原圖（map_village）裁下那一小塊（5:4），請 Gemini、Codex「只加木板／繩子，其他不動」。tools/storm_props.py 把生回來的圖縮回原大小、跟原圖比對：框外的色差中位數都在 ΔE 3 以下，所以整塊允許範圍貼回去、邊緣羽化 8 像素，第二天疊在地圖上。每樣 Gemini 2 張、Codex 1 張，程式檢查全部過；盲審（tools/storm_review.py，匿名排 A、B、C）兩家都選同一張。檢查表、盲審在 art/review/v11_storm/。

| 遊戲裡的檔案（public/assets/game/） | 素材 | 生成工具 | 原始候選圖（plusform-game-media/art/v11/storm/） | 提示詞 | 誰挑的 | 盲審（Gemini／Codex，無縫／看懂／像真的） |
|---|---|---|---|---|---|---|
| storm_window | 阿嬤家窗戶釘兩片木板 | Codex（codex exec 內建生圖工具），參考圖是地圖原圖裁切 ref/ref_window_big.png | codex/storm_window.png | art/prompts/v11_storm/storm_window_body.txt＋_style_edit.txt | Claude（程式檢查＋盲審兩家都選＋放進遊戲裡看） | 5/5/5／5/5/4 |
| storm_bench_l | 榕樹下左邊的長椅綁在樹根上 | Codex（同上），ref/ref_bench_l_big.png | codex/storm_bench_l.png | art/prompts/v11_storm/storm_bench_body.txt＋_style_edit.txt | 同上 | 5/5/5／5/4/5 |
| storm_bench_r | 榕樹下右邊的長椅綁在樹根上 | Codex（同上），ref/ref_bench_r_big.png | codex/storm_bench_r.png | 同上 | 同上 | 5/5/5／5/4/5 |
| storm_post | 路口的木牌綁在柱子上 | Gemini（gemini-3-pro-image，2K），ref/ref_post_big.png | gemini/storm_post_1.png | art/prompts/v11_storm/storm_post_body.txt＋_style_edit.txt | 同上 | 5/5/5／4/5/5 |

### v11 前景：電線桿、樹冠（2026-12-05，程式從地圖原圖切出來，不是新的生成圖）

Steve 截圖：主角站在電線桿上、貼在大樹上。地圖是一整張畫，高的東西畫到可以走的格子上，人物還是畫在它們前面。tools/make_occluders.py 照 art/occluders.json 的方框，把電線桿、樹冠從各張地圖原圖（v0.2–v0.5 的地圖，出處見上面各張地圖）切下來，存成 occ_<地圖>_<名字>。遊戲裡不畫出來，只當遮罩：人物的腳在物件後面時，被擋到的部分不畫。誰挑的範圍：Claude（照格子圖框、程式檢查主角頭被蓋掉不超過一半、手機尺寸截圖看）。

| 遊戲裡的檔案（public/assets/game/） | 從哪張地圖切 |
|---|---|
| occ_village_road_pole_left、pole_right、banyan、bush_right | map_village |
| occ_temple_square_trees_topleft | map_temple |
| occ_mountain_tea_forest_topleft、forest_topright | map_mountain |
| occ_sea_harbor_casuarina_top、casuarina_left、casuarina_right、casuarina_bottom | map_sea |
| occ_bamboo_path_bamboo_middle | map_bamboo |

### v12 颱風前一晚的電視（2026-12-05，Codex、Gemini 各畫兩張）

v1.1.5 盲測 Gemini：電視是扁平色塊，跟手繪的畫面不搭。只畫電視外殼，螢幕要求是一整塊純黑，遊戲把螢幕挖空、新聞（台灣輪廓、颱風、「明天傍晚可能登陸」、跑馬燈）照舊用程式畫在洞後面，字不是生圖畫的。參考圖是標題插畫（v01/codex/title.png）和颱風夜插畫（v10/ill/codex/ill_night_1.png），只學畫法。處理：tools/process_v12.py（去白底、找最大一塊暗色當螢幕挖空、裁邊、寬 760），螢幕位置寫在 src/ui/tv_frame.json。

| 遊戲裡的檔案（public/assets/game/） | 素材 | 生成工具 | 原始候選圖（plusform-game-media/art/v12/tv/） | 提示詞 | 誰挑的 | 程式檢查（螢幕佔電視／像長方形） |
|---|---|---|---|---|---|---|
| tv_frame | 木頭外殼的老電視（颱風前一晚的新聞） | Codex（codex exec 內建生圖工具） | codex/tv_frame_1.png | art/prompts/v12/tv_frame_body.txt＋_style_object.txt（Codex 實際送出的完整提示：codex/tv_frame_1.prompt.txt） | Claude（程式檢查＋四張並排看＋放進遊戲裡用手機尺寸截圖看） | 50%／99% |

沒選上：codex/tv_frame_2.png（50%／96%，螢幕邊鼓起來）、gemini/tv_frame_1.png（43%／92%，電視有點斜，看得到上面）、gemini/tv_frame_2.png（48%／92%，螢幕比較窄，邊鼓起來）。挑的理由：正面、螢幕最寬最方正（新聞放得下），鉛筆線和紙紋最接近標題插畫。

### v13 燈塔裡重畫（2026-12-06，Codex 畫、Gemini 照著畫 2 倍）

v1.1.7 盲測 Gemini：「燈塔內部的場景繪製相對平庸，方正的結構看起來不如村莊和茶園那樣自然、具有手繪溫度」，建議「增加一些光影變化或斑駁的牆面紋理」。燈塔的碰撞格子當初是照 v10 那張圖調的，所以這次把 v10 那張（ref/lighthouse_now.png）當版面參考，要求每樣東西位置不動、只重畫；村子地圖（v02/gemini/map_village_2x_2.png，ref/village_style.png）當畫風參考。審查用的配置圖從現在的格子重畫（lighthouse_guide.png）。三道檢核在 art/review/v13/summary.md，挑選理由在 art/picks/v13.json，處理：tools/process_v13.py。格子只改一格：櫃子左邊 (7,11) 牆上掛著繩子、浮球、雨衣，改成不能走（tools/maps/lighthouse.py）。

| 遊戲裡的檔案（public/assets/game/） | 素材 | 生成工具 | 原始候選圖（plusform-game-media/art/v13/） | 提示詞 | 誰挑的 | 盲審分數（Gemini／Codex） |
|---|---|---|---|---|---|---|
| map_lighthouse | 燈塔裡地圖（21×31 格，三層樓） | 先 Codex（codex exec 內建生圖工具，1024×1536），參考圖是 v10 的燈塔地圖和村子地圖；再 Gemini（Nano Banana Pro，4K）照 Codex 那張畫 2 倍 | gemini_2x/map_lighthouse_2xb_2.png（Codex 原圖：codex/map_lighthouse.png） | Codex：art/prompts/v13/map_lighthouse_body.txt＋_style_ehon.txt（完整提示：codex/map_lighthouse.prompt.txt）；Gemini 2 倍：art/prompts/v13/map_lighthouse_2x_b_body.txt（完整提示：gemini_2x/map_lighthouse_2xb.json） | Claude（盲審＋程式檢查＋貼能走的格子看＋手機尺寸跟舊圖並排截圖） | Codex 原圖 4.0／3.5；2 倍版程式對格 91.5%（所有候選最高） |

沒選上：gemini/map_lighthouse_1.png（4.0／3.25，頂樓地板上畫了繩子、油壺）、gemini/map_lighthouse_2.png（4.0／3.25，頂樓的水壺、中間那層地板上的雨衣和繩子）：角色會穿過去。Gemini 照 Codex 畫 2 倍的第一批：gemini_2x/map_lighthouse_2x_1.png（地板上每隔一段一條直線，像把格子畫進去了，地板偏紫）、map_lighthouse_2x_2.png（地板變橘棕、左邊樓梯改了）；第二批 map_lighthouse_2xb_1.png（地板偏暗偏紫）。

### v117 漁港高草叢的入口（2026-12-06，Gemini 畫兩張、Codex 畫一張，局部重畫貼回地圖）

盲測 Codex 四次點名「漁港高草叢入口不明顯」（v1.1.15 圖 26）。格子本來就通（草叢最下面一排接堤防），但畫裡草叢下緣是一條直線，直接撞上高起的水泥堤防。做法跟 v11 颱風準備一樣：從遊戲裡現在的地圖（調過色的 map_sea_harbor）裁下草叢下緣加堤防那一塊（格子 x 10.5–18、y 8.5–14.5，5:4，ref/ref_entrance.png，放大兩倍的 ref_entrance_big.png 當參考圖），請 Gemini、Codex 只在交界畫草梗垂到堤防上、堤防邊緣崩出一個缺口，其他不動。tools/harbor_entrance.py 縮回原大小、跟原圖比對（框外色差中位數 2.6–3.1、接縫帶 2.4–3.0，三張都過），只取允許範圍、邊緣羽化 8 像素存成修補圖；tools/grade_maps.py 調完色以後照 art/picks/map_patches.json 貼上去，再重跑 tools/make_occluders.py 讓防風林前景跟新地圖一致。檢查表、盲審在 art/review/v117_harbor/。

| 遊戲裡的檔案（public/assets/game/） | 素材 | 生成工具 | 原始候選圖（plusform-game-media/art/v117/harbor_entrance/） | 提示詞 | 誰挑的 | 盲審（Gemini／Codex，無縫／看懂／像真的） |
|---|---|---|---|---|---|---|
| map_sea_harbor（局部：草叢下緣和堤防上緣，修補圖 patch_entrance.png） | 漁港高草叢的入口：堤防邊緣崩一塊、露出泥土，草梗垂到堤防上 | Gemini（Nano Banana Pro，gemini-3-pro-image，2K），參考圖 ref/ref_entrance_big.png | gemini/entrance_1.png | art/prompts/v117_harbor/entrance_body.txt＋_style_edit.txt | Claude（盲審 Gemini 選這張、Codex 選 entrance_2；「一眼看出走得進去」兩家合計這張最高；放進遊戲用手機尺寸截圖看過） | 4/5/4／3/4/3 |

沒選上：gemini/entrance_2.png（3/2/3／4/5/4，草偏枯黃、右邊那叢筆觸硬；Gemini 覺得中間的草擋住通路）、codex/entrance.png（5/3/4／4/3/5，最自然，但缺口小，兩家都說手機上看不出來）。

### v18 隨身小物：地圖上的小布包（2026-12-06，Gemini 畫兩張、Codex 畫一張）

竹林死路和燈塔一樓角落撿得到的隨身小物，地圖上用同一張圖。畫法照 v11 失物（_style_prop.txt；參考圖是竹林左下死路那一塊地圖，ref/ref_pouch_spot.png）。提示寫明軟軟的布袋、不要圓的、不要像球或膠囊。處理：tools/process_v18.py（去白底、裁邊、長邊 160）。挑選理由在 art/review/v18/picks.md。

| 遊戲裡的檔案（public/assets/game/） | 素材 | 生成工具 | 原始候選圖（plusform-game-media/art/v18/） | 提示詞 | 誰挑的 | 盲審分數（Gemini／Codex） |
|---|---|---|---|---|---|---|
| prop_pouch | 靛藍小布包、紅繩木珠（竹林死路、燈塔一樓） | Gemini（gemini-3-pro-image，2K） | props/gemini/prop_pouch_2.png | art/prompts/v18/prop_pouch_body.txt＋_style_prop.txt | Claude（盲審＋放進遊戲裡看） | 5.0／3.75 |

沒選上：codex/prop_pouch.png（5.0／3.75，躺著最像掉在地上，但顏色偏暗，縮小後跟草地混在一起）、gemini/prop_pouch_1.png（4.25／3.25，視角偏平視）。

## 字型

| 檔案 | 字型 | 授權 | 來源 |
|---|---|---|---|
| public/fonts/huninn-subset.woff2（原檔 art/fonts/jf-openhuninn-2.1.ttf） | jf open 粉圓 2.1（justfont） | SIL Open Font License 1.1（art/fonts/jf-openhuninn-LICENSE.txt） | github.com/justfont/open-huninn-font |
| public/fonts/cubic11-subset.woff2（原檔 art/fonts/Cubic_11.ttf） | 俐方體 11 號 Cubic 11（ACh-K） | 可自由使用、複製、散布、商用（art/fonts/Cubic_11-LICENSE.txt） | github.com/ACh-K/Cubic-11 |

網頁用的是只留遊戲用到的字的子集（tools/subset_fonts.py）。

## 音樂與音效

### v01 配樂（2026-12-04）

全部用 Google Lyria 生成的純樂器曲，沒有用現成音樂或取樣包。每首生 2–4 首候選，照 art/review/music_v01/picks.md 的檢核挑一首，再用 tools/process_music.py 從原曲剪一段能無縫循環的（找節拍、隔整數小節、和聲最像的兩點，交叉淡化一拍），轉成 Opus（Chrome、Android、Firefox）與 M4A（iPhone）。被淘汰的候選原檔都留在 plusform-game-media/music/v01/。

| 檔案 | 用在哪 | 工具 | 原檔（plusform-game-media/） | 提示 | 誰挑的 | 循環 |
|---|---|---|---|---|---|---|
| public/assets/game/audio/bgm_title.opus、.m4a | 標題畫面 | Google Lyria（lyria-3.5，經 youtube_proj/motion/tools/lyria_gen.py） | music/v01/bgm_title_2.wav | art/music/v01/bgm_title.txt＋_common.txt | Claude（照檢核挑，Steve 試玩時確認） | 原曲 1.486–91.487 秒，32 小節，90.0 秒 |
| public/assets/game/audio/bgm_village.opus、.m4a | 溪埔村 | Google Lyria（lyria-3.5，經 youtube_proj/motion/tools/lyria_gen.py） | music/v01/bgm_village_2.wav | art/music/v01/bgm_village.txt＋_common.txt | Claude（照檢核挑，Steve 試玩時確認） | 原曲 1.242–56.633 秒，24 小節，55.39 秒 |
| public/assets/game/audio/bgm_route.opus、.m4a | 竹林小路 | Google Lyria（lyria-3.5，經 youtube_proj/motion/tools/lyria_gen.py） | music/v01/bgm_route_2.wav | art/music/v01/bgm_route.txt＋_common.txt | Claude（照檢核挑，Steve 試玩時確認） | 原曲 1.138–88.41 秒，40 小節，87.27 秒 |
| public/assets/game/audio/bgm_temple.opus、.m4a | 廟埕 | Google Lyria（lyria-3.5，經 youtube_proj/motion/tools/lyria_gen.py） | music/v01/bgm_temple_2.wav | art/music/v01/bgm_temple.txt＋_common.txt | Claude（照檢核挑，Steve 試玩時確認） | 原曲 1.207–76.997 秒，48 小節，75.79 秒 |
| public/assets/game/audio/bgm_battle.opus、.m4a | 一般戰鬥（野生島獸、阿明） | Google Lyria（lyria-3.5，經 youtube_proj/motion/tools/lyria_gen.py） | music/v01/bgm_battle_4.wav | art/music/v01/bgm_battle.txt＋_common.txt | Claude（照檢核挑，Steve 試玩時確認） | 原曲 1.672–89.246 秒，54 小節，87.57 秒 |
| public/assets/game/audio/bgm_boss.opus、.m4a | 頭目戰（石獅仔） | Google Lyria（lyria-3.5，經 youtube_proj/motion/tools/lyria_gen.py） | music/v01/bgm_boss_1.wav | art/music/v01/bgm_boss.txt＋_common.txt | Claude（照檢核挑，Steve 試玩時確認） | 原曲 1.44–60.511 秒，32 小節，59.07 秒 |


### v05 配樂：山上茶園、海邊漁港（2026-12-05）

做法同 v01。兩首各生 6 首候選（兩批，各 3 首），檢核與挑選理由在 art/review/music_v05/picks.md。

| 檔案 | 用在哪 | 工具 | 原檔（plusform-game-media/） | 提示 | 誰挑的 | 循環 |
|---|---|---|---|---|---|---|
| public/assets/game/audio/bgm_mountain.opus、.m4a | 山上茶園 | Google Lyria（lyria-3.5，經 youtube_proj/motion/tools/lyria_gen.py） | music/v05/bgm_mountain_6.wav | art/music/v05/bgm_mountain.txt（第二批）＋_common.txt；第一批的提示存在 music/v05/bgm_mountain_1.prompt.txt | Claude（照檢核挑） | 原曲 7.105–67.976 秒，26 小節，60.87 秒（v1.1.5 盲測後從 1.231 秒挪過來，避開前奏像打雷的一聲） |
| public/assets/game/audio/bgm_sea.opus、.m4a | 海邊漁港 | Google Lyria（lyria-3.5，經 youtube_proj/motion/tools/lyria_gen.py） | music/v05/bgm_sea_6.wav | art/music/v05/bgm_sea.txt（第二批）＋_common.txt；第一批的提示存在 music/v05/bgm_sea_1.prompt.txt | Claude（照檢核挑） | 原曲 40.821–132.04 秒（跳過前 38 秒的前奏），38 小節，91.22 秒 |

音效：還沒有，之後用程式合成，會記在這裡。
