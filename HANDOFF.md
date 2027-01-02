# 交接檔（2026-12-22 更新）

12/06 09:42 上一個 session（id 03f4648a…）因額度中斷，Steve 換帳號重開；新的 session 補寫這份交接檔，Steve 看過說「好」。往後每做完一段就更新這份，下次換帳號直接接。12/09 早上 Steve 又要換帳號重開（上一個 session id f7755548…）。
對話紀錄備份在 `~/Projects/plusform-game-media/transcripts/`（每回合結束 record_guard 自動備份）。

新 session 開頭照 CLAUDE.md 讀企劃（youtube_proj/docs/遊戲企劃_2026-12-04.md）和 docs/devlog.md 最後幾筆，再看這份。最後一段是重開用的 prompt。

## 現在在哪

### 12/22 深夜：Steve 本人說「開工」
- 範圍：3D 第二代，先只做第一章。12/16 的暫停解除；2D 線上版維持 v1.1.34，沒有要改。下面寫「等 Steve 說開工」的地方都以這段為準。
- 新 repo：https://github.com/lzrong0203/plusform-game-3d （公開，Steve 回「好」），本機 `~/Projects/plusform-game-3d`，分支 `dev`。`main` 和線上網址還沒有，等第一章在 iPhone 確認過。以後改 3D 都在這裡，不要再改 `plusform-game-proto`。
- 第一章設計 `docs/第一章設計.md`（在新 repo）：旺來仔、土豆仔（已能玩）、蓮霧仔（倒傘接雨）、風吹仔（解線放風箏）。照裡面「做的順序」一步一步做。
- 玩法核心：每隻島獸有自己的交朋友玩法，上一隻的本事用在下一隻身上（`docs/research/遊戲進化研究_2026-12-22.md` 最後一段）。
- **做到哪（12/23 早上）**：第 1–4 步做完，第八到十二輪盲測後都改過，12/23 早上 Steve 自己用電腦玩，回報的四件事都改了，現在是第七版，風聲雜音另外修過，看 3D repo dev 最新的 commit（http://127.0.0.1:5292/ 也是這版）。整章能從阿嬤家玩到風吹仔拉著飛、繞村子一圈、颱風睜眼。每一版改了什麼在 3D repo 的 `docs/第一章設計.md` 最後幾段。看影片的盲測停了。
- **已交件，等他們剪完看要不要改：tokencut（影片編號 282）的 3D 畫面**（12/24，Steve：「可以幫忙影片製作」，長片短片製作中心派的，暫定 1/4 19:00）。檔案都在 `~/Projects/youtube_proj/motion/out/work/tokencut_3d/`（共用 `kit.py`，場景 `a/b/c/d.py`，每段起迄秒在 `kit.py` 的 `SPAN`；字的外框 `glyphs.py`、紙張 `paper.py`、小張試算 `try.sh`、整支試看 `draft.sh`、檢查 `strip.py`；`soap.py`、`seq.sh`、`old_v1/` 是舊版），那個專案只能動這裡和 `motion/public/tokencut/3d/`。分鏡已定稿（`docs/長片素材/tokencut_分鏡_2026-12-24.md`，正確性檢查過了）。12/24 晚上十段正式檔都交了，疊字、第 5 句中間的平面翻紙和上架由他們做；要改某一段：改場景檔、把 `seq/final/<鏡頭>` 裡要重算的格移到 `seq/final_old/`、跑 `final.sh <鏡頭>`、再跑 `fcheck.py <鏡頭>`（每個鏡頭一支 mp4，1080×1920、30 fps、不燒字幕；要跟著走的字另給座標 json；正式算圖前要先過他們派的分鏡檢查）。
- **LoFi 柑仔店（12/23–24，長片短片製作中心要的）：畫面交件了。** 小雨＋貓窩版 9 段在 `~/Projects/plusform-game-media/lofi/柑仔店_1223/正式/`（day、dusk、night 各 _1 到 _3，1885 格一圈），檢查都過，已通知他們組片；**12/31 14:00 公開**（Steve 改的，原本 1/8）。舊的在「雨太大的版本」，不要用。要重錄：3D repo 開 `npx vite`（5291），`bash tools/lofi/all.sh <資料夾>`（已有的檔會跳過），再跑 `tools/lofi/check.py`；它說「頭尾差偏大」就用 `tools/lofi/seam.py` 拿原圖確認。配樂（Lyria＋新版 ACE）由他們跑、直接回 Steve。一小時成品他們 12/24 驗收過，九段不用改，3 分鐘試看已傳 Steve，1/8（五）15:00 由 Steve 上傳。**說明欄放了 2D 版網址（https://lzrong0203.github.io/plusform-game/ ），寫「3D 版還沒上線」：1/8 之前 3D 上線或網址有變，要通知長片短片製作中心改。**
- **3D 第一章試玩版 12/29 上線**：https://lzrong0203.github.io/plusform-game-3d/ （v0.1.0）。平常 push dev 不會動到線上；出新版在 3D repo 跑 `python3 tools/release.py check／ship／live vX.Y.Z`。**Steve 12/29 早上手機玩過：「手機玩過沒有問題」**，卡 `game3d_phone` 已結案。LoFi 第五集說明欄（12/31 14:00 公開）要換的中英文字已給長片短片製作中心，由他們改；1/8 之前線上版不要大改，網址不能變。
- **★留言變遊戲〈換你坐上去〉：2027-01-02 上午已公開，v1.0.1**。線上 https://lzrong0203.github.io/plusform-truck-seat/ ，原始碼 https://github.com/lzrong0203/plusform-truck-seat 。企劃在 youtube_proj/docs/遊戲企劃_留言變遊戲_2026-12-31.md。Steve 1/2 說「可以推到公開repo上架 page」，又要求開頭單獨一頁聲明、按同意才能玩、不站邊。**還沒得到他同意的：請留言中心回那四則留言**；他也還沒說用手機玩過沒。公開後等三天再收尾。
  - 程式在 `~/Projects/plusform-truck-seat`：平常在本機的 `dev` 改，**dev 不推**（舊的提交紀錄有工作用腳本）；上線只用它自己的 `python3 tools/release.py check／ship／live vX.Y.Z`（版號三個地方：`npm version X.Y.Z --no-git-tag-version` 加 `index.html` 的 version；先寫 `shots/release/vX.Y.Z.md`），公開的 main 每版一個 commit。要改遊戲就用 `~/Projects/plusform-game-media/換你坐上去/truth/ask.sh <編號_名字> <話.md>` 跟 GPT-6.3 接著講。紀錄、各版、錄影在 `~/Projects/plusform-game-media/換你坐上去/`（`log/時間紀錄.md` 總表、`truth/` 標準答案和驗收程式、`versions/v1～v16`、`交件說明_給長片短片製作中心.md`）。答案有多穩：同一台車全部成立，換別台車時「車頭右前方」只有 45%（`truth/sens_結果.txt`）。規則照舊：不寫「這樣停就安全」「一定會被罰」，不站騎士或司機哪一邊。
  - **要公開的字都要用「說人話」skill（speak-human-tw）改寫過**（Steve 1/2 13:2x，長片短片製作中心轉達：「應該不用codex 審，用說人話skill改寫過才是重點。通知大家，要公開的文字都需要跑過，放到流程。」）。包括遊戲裡的字、網頁標題與說明、分享文字、README、留言回覆；事實、數字、引號、安全提醒不動。〈換你坐上去〉1/2 跑過一次，改在本機 dev，**等下一版一起上線，不單獨出版**；它的 `release.py check` 會擋「字改過但沒重跑」（跑完用 `release.py human "改了哪些"` 登記）。下一版上線時，GitHub 的專案簡介一起換成「〈換你坐上去〉坐進大貨車的駕駛座，看你找不找得到旁邊的騎士。手機、電腦打開瀏覽器就能玩。」2D、3D 出下一版時也要先跑，那兩支上線腳本還沒有這一關。請留言中心回那四則時，提醒回覆也要跑。
- **★跨年短片（key `nye2027`，12/31 今晚上架，最高優先）**：直式成品 `~/Projects/plusform-game-media/shorts/nye2027/跨年直式_整段_v3.mp4`（對方已過關）。橫式五段 P1、C、D、E、P2 12/31 16:12 已交件，對方晚上說兩支都用上了、沒有要改（接法 P1→C→D→P2→D→E），在同資料夾的 `橫式/`，用 `LOAD_GATE=0 bash tools/lofi6/nye_h.sh <資料夾> P1 C D E P2` 錄（3D repo，要先開 5291 的 `npx vite`；錄影時不要改 3D repo 的檔案，網頁會重新載入）。鏡位、站位、煙火時間都在 `tools/lofi6/nye.ts`、`shot.mjs`。
- **LoFi 第六集（key `lofi6`，2027-01-22 15:00 公開）：畫面九段 2027-01-01 全部交件，長片短片製作中心收下、不用改。** A1～A7、B1、B2 在 `~/Projects/plusform-game-media/lofi/電子舞曲_1230/正式版/`（各 1,920 格、無聲；`B1_v1.mp4` 是舊版不要用）。要重錄：3D repo 開 `npx vite`（5291）→ `bash tools/lofi6/parts.sh <正式版資料夾> <段>`（自己排隊；錄影時不要改 3D repo 的檔案）→ `tools/lofi6/accept.py` 驗收。B 段照 `P.cue`＝[5,9,21,25,31.5]（主旋律進來、全開、收大鼓、大鼓回來、開始收尾，第幾小節），六段晚會共用。改了動作先跑 `node tools/lofi6/measure_parts.mjs`。
- **12/31 中午前**對 3D 線上版再跑一次 `node tools/live_smoke.mjs`（3D repo）；有問題馬上通知長片短片製作中心，沒問題不用回。
- **下一步**：3D 第二章、「先把村子做厚」要不要做，等 Steve 開口。他對第七版的感想：「目前比較像是一個3D小品對吧，還挺有趣的啦」。
- **改程式的規矩**：改完跑 `npm run typecheck`、`npm test`、`node tools/savetest.mjs <資料夾>`；沒打算改玩法就用 `node tools/trace.mjs` 前後各跑一次比對。改了文字要 `npm run fonts`，不然測試會說漏字。建模 `PV=<預覽資料夾> bash tools/build.sh wax`。
- **背景程式**：5291＝新 repo 的 `npx vite`（開發用）、5292＝新 repo 的 `npm run preview`（給 Steve 玩的，`npm run build` 之後就是新的）。都是這個 session 開的。

### 12/22 一句話版（Steve 要換帳號重開）
- **做到哪**：線上還是 v1.1.34，遊戲開發照 12/16 暫停。12/22 workflow session 轉達 Steve「額度提早重置，把排著的工作開起來，努力開工！」（訊息自己註明各專案規則照舊）；判斷不算對這款遊戲說「開工」，已跟 Steve 說明，他還沒回。理由：二號 12/18 的研究報告 `~/Projects/youtube_proj/docs/研究/AI做遊戲_現況與進化_2026-12-18.md` 推薦選項 4「真實的人出點子，AI 一個晚上做成遊戲，交給他玩」，明講不建議升級《颱風假》（選項 1），遊戲還要不要做是 Steve 的決定。repo 乾淨，最後 commit 是這次交接的 commit，已 push v1.1-dev（本機與 origin 一致）。
- **下一步第一個動作**：等 Steve。他說「開工」就照下面 12/18 那段（v1.1.34 盲測 → 小貨車選目的地，順便第一次完整走 release.py）；他選研究報告的選項 4（每集做一個新的小遊戲）的話，那是新作品，先跟長片短片製作中心二號確認在哪個資料夾做、誰做。不要自己先動遊戲。
- **12/22 換到 claude-mathison 帳號接手後補**：舊對話最後一段對過，交接後沒有再做別的事。漏寫一件：影片中心 12/18 已經登記給 Steve 的卡「遊戲怎麼進化：選一條路」（`yt.py steve` 看得到，還沒回）。卡上編號跟報告不同：卡 ①＝報告選項 4（真人出點子）、卡 ②＝選項 2（拆解別人的 AI 遊戲）、卡 ③＝選項 3（三家同場）；卡上沒有「繼續做《颱風假》」這一項。Steve 回「選 ①」時照卡片的編號，不是報告的選項 1。
- **要讀的檔**：CLAUDE.md、企劃 `~/Projects/youtube_proj/docs/遊戲企劃_2026-12-04.md`、`docs/devlog.md` 最後兩段（12/18、12/22）、上面那份研究報告的「摘要」和第 3–5 節、`.claude/skills/release/SKILL.md`、`.claude/skills/blind-playtest/SKILL.md`。
- **記憶**：MEMORY.md 自動載入；這次相關的是 game-dev-paused-1216（已補 12/22 的判斷）、release-chain-commands、agy-watch-youtube、fewer-asks-steve。
- **停掉的心跳、/loop、cron、Monitor**：這個 session 沒有開（12/22 CronList 是空的，也沒有 Monitor、背景指令在跑），沒有要重建的。
- **背景程式**：遊戲中心沒有在跑的（5189 沒有 preview，沒有 playwright、release.py、錄影、agy）。機器上看得到但不是這裡開的，不要關：youtube_proj 的 `gate_review.sh`＋`codex exec`（影片中心的盲評）、`~/.plusform-demo-chrome` 那個 Chrome（遠端除錯 port 9333，開了 38 天，比遊戲專案還早）。

### 12/22 下午：遊戲進化研究＋立體試作（還沒開工）
- **Steve 說了什麼**：「研究一下能不能讓我們的遊戲畫面更進化，整個遊戲設計和體驗也是」「3D模型……看看能不能繼續強化，好要更好」。當成研究，不是開工；線上版和正式程式都沒動。
- **做到哪**：立體試作能從頭玩到尾，在 `~/Projects/plusform-game-proto/proto`（worktree，分支 `proto-25d`，只在本機、沒 push）。報告 `docs/research/遊戲進化研究_2026-12-22.md`。
- **怎麼開**：`cd ~/Projects/plusform-game-proto/proto && npx vite build --config vite.config.ts && npx vite preview --config vite.config.ts` → http://127.0.0.1:5292/ 。截圖 `node tools/shot.mjs`、自動試玩 `node tools/play.mjs <資料夾> good noumb rush late`、效能 `node tools/perf.mjs webkit <png>`、錄影 `node tools/rec.mjs`（要先過負載關卡）。
- **等 Steve**：①要不要開工做第二代（建議先只做第一章）；②要在手機上玩試作，得用 `/add-dir` 開放試作資料夾，才能發佈成私人網頁。
- **還沒確認**：iPhone 真機、手機網路上的載入時間。
- **傍晚：角色全部重做**（Steve 嫌不夠可愛，過程在 devlog 12/22 傍晚）。程式在試作的 `proto/tools/`：`kit.py`（眼睛、嘴、髮束、毛）、`girl.py`、`critters.py`、`elders.py`；`build.sh <角色>` 建一隻，順便出四個角度的預覽。打光在 `src/paint.ts`、表情和動作在 `src/rig.ts`。設定圖、目標圖、兩家評語、對照圖都在 `~/Projects/plusform-game-media/art/proto3d/`。
- **晚上：角色改成圓滾滾的公仔、玩法重做**（過程在 devlog 12/22 晚上四段）。七個角色照 Codex 的設計圖重做，Steve：「可愛多了」。旺來仔＝看葉子撐傘、順風追；土豆仔＝木頭人。六輪 AI 試玩分數停在好玩 3–4、看得懂 3–3.5，下一步要真人玩，不要再請 AI 評。試作最後 commit `93f393b`（proto-25d，只在本機）。建模程式改用 `girl2.py`、`cat2.py`、`elders2.py`、`critters2.py`；自動試玩和錄影共用 `tools/bot.mjs`。上面 play.mjs 的模式改成 good／stay／noumb／late／walk／greedy／skip。
- **續集素材**：Steve 叫影片中心收，已交過去（recordings/index.md 最上面）。第二集要不要重新開始做，Steve 還沒說。
- **給 Steve 玩的那份**：http://127.0.0.1:5292/ （vite preview，讀 `proto/dist`；電腦重開就要再開一次）。

### 12/18 05:40 一句話版（Steve 要出門，影片中心轉達請各 session 寫交接）
- **做到哪**：線上 v1.1.34（12/11 上線，12/16 再檢查一次照常）。12/16 Steve 叫遊戲開發先停、等他說「開工」；同一天把上線流程改成 `tools/release.py`（check → ship → live）＋ hook（`.claude/hooks/pre_tool_guard.py`）＋ skill（`.claude/skills/release`、`blind-playtest`），都試跑過（細節 devlog 12/16 最後一段）。repo 乾淨，最後 commit 6859c80（已推 v1.1-dev）。
- **下一步第一個動作**：等 Steve 說「開工」。開工後先照 release skill 出下一版前的準備：拿 v1.1.34 錄影（`~/Projects/plusform-game-media/recordings/v1134_raw/phone`）跑盲測（blind-playtest skill，快動作秒數加 `--slow`），再改山腳小貨車直接問「回村子／海邊漁港」。那一版是 release.py 第一次完整走一輪（完整自動試玩、真的 ship 到 GitHub 都還沒跑過）。
- **背景工作、子 agent**：沒有在跑的。12/16 的 agy 看片、check／live 試跑都跑完了（試跑紀錄 `~/Projects/plusform-game-media/release/v1.1.34_trial/`，ship 不認）。
- **這個 session 排的提醒**：沒有。
- **要 Steve 本人做的**：只有「開工」這一句。Gemini API 預付額度 12/16 用完（回 402），看片、盲測都改走 agy，不用加值。

- 線上版 **v1.1.27**（main 67c6f3c，tag v1.1.27）：招式選單寫相剋、打中跳數字、小手機說明框往上長。live_smoke、rotate_check 都過。里程碑錄影 recordings/v1.1.27_招式相剋_打中跳數字（1124 秒）錄好、抽格看過、寫進 index.md。
- 12/09 Steve：「測試可以不要有聲音嗎？」→ 所有測試、錄影的瀏覽器不出聲（tools/play/quiet.mjs 的 launchQuiet、mute_audio.js；commit 265629f）。新寫的探查腳本也要用（記憶 tests-silent）。
- **v1.1.28 上線**（main 3099303，tag v1.1.28）：最後一場三陣風說法都不同、阿明插一句、擋越多轉越慢、風颱仔不連續出同一招；牌子「傘撐著：出招打到一半，牠會早點放心」；撐傘動畫收服過以後快 1.5 倍、按 A／B 快轉。live_smoke、rotate_check 過；里程碑錄影 v1.1.28_最後一場三陣風_撐傘快轉（1167 秒）抽格看過、寫進 index.md。
- **v1.1.29 上線**（tag v1.1.29 在 f86e0e1，但那次部署被字型測試擋下；實際上線的是 main acb8a8e，只差一行註解）風吹仔先在廟埕露面：第一次走上廟埕入口的橋（第 3 列 x 1–3），風吹仔從榕樹那邊飛過、拖著斷掉的線繞一圈飛走；榕樹多一句；燈塔送它回去說「是在廟口看過的那隻風吹仔」。完整自動試玩 77 項全過、UX 6/6、單元測試 239 項。
  - live_smoke、rotate_check 過；里程碑錄影 v1.1.29_風吹仔先在廟埕露面（1177 秒）抽格看過、寫進 index.md。raw（v1129_raw）留著給盲測。
- **v1.1.29 AI 全程盲測做完**：分數跟上次一樣（Gemini 4/4/4/3、Codex 4/4/5/4），風吹仔伏筆兩位都有接到。摘要 docs/research/playtest_v1129_摘要.md（分 v1.1.30 修、不成立、先不改）。raw（v1129_raw）留著：摘要引用的截圖都在裡面（跟 v1125_playtest_raw 一樣）。
- **v1.1.30 上線**（main 2aef9f6，tag v1.1.30）：照 v1.1.29 盲測改九項（最後一場牌子與「擋住 0/3」、手機 B 鍵上面「返回」、廟埕「廟公正朝你招手」與「接下來」、倒下前等數字、數字下面「很有效」、第二天起風、看作業收地名條、工寮屋頂修補圖、錄影程式每招一張）。自動試玩 77 項、UX 6/6、單元測試 240 項；live_smoke、rotate_check 過；里程碑錄影 v1.1.30_擋住三陣_B鍵返回（1167 秒）抽格看過、寫進 index.md。
- **v1.1.30 AI 全程盲測做完**（12/10）：Gemini 4/4/4/3、Codex 4/4/4/4。最後一場的「擋住 0/3」、B 鍵「返回」、廟公招手兩位都看到、看懂。摘要 docs/research/playtest_v1130_摘要.md。raw（v1130_raw）留著，摘要引用的影片、截圖在裡面。
- **v1.1.31 上線**（main 8bb0a59，tag v1.1.31）：最後一場風雨聲收高頻、調小 3 dB（-33.5 LUFS，比配樂小 8 dB）；牌子改「打到轉慢擋一陣就好」；每回合回血只講第一次、之後寫在數字下面；撐傘、片尾 A 上面「快轉」；小貨車下車站在車子旁邊（漁港 4,17、山上 13,28）；錄影程式在阿明第二場換上旺來仔時打開招式選單。自動試玩 77 項、UX 6/6、單元測試 245 項；live_smoke（iPhone 4.2 秒、直拿 2.3 秒、Android 3.1 秒）、rotate_check 過；里程碑錄影 v1.1.31_快轉與風雨聲（1356 秒，比上一支長 190 秒是電腦忙，每段都慢 5～15%）抽格看過、寫進 index.md。
- **v1.1.32 上線**（main b002e0f，tag v1.1.32）：從兩輪盲測「先不改」挑三件。燈塔標成暗的（地圖 `dim`），進出戰鬥轉場蓋暗一點的紙色、不畫白色風捲（量過 99→239 改成 98→129→150）；選單多「島獸 n/11」（各地方收服幾種、還沒遇過的在哪種草叢；劇情沒到的地方不列），音樂、戰鬥訊息（試做的說話聲）收進「設定」；片尾後「接下來」講明故事到這裡、指到「島獸」；阿明第一場開打前「我爸在船上也看得到！」。單元測試 252 項、UX 6/6；完整自動試玩 66/77（負載 21.8 跑了 2.4 小時，10 項卡在開場載入、1 項是說話聲測試沒跟著搬到「設定」），修好後 `--last-failed` 重跑 11 項全過。live_smoke（iPhone 3.8 秒、直拿 1.1 秒、Android 2.1 秒）、rotate_check 過；里程碑錄影 v1.1.32_島獸進度與暗處轉場（1150 秒）抽格看過、寫進 index.md。raw（v1132_raw）留著給下次盲測。
- **v1.1.32 AI 全程盲測做完**（12/10 21:31–21:45）：Gemini 4/4/4/3、Codex 4/4/5/4（故事 4 → 5）。阿明爸爸那句、選單「島獸」兩位都看懂。摘要 docs/research/playtest_v1132_摘要.md（分 v1.1.33 修、不成立、先不改）。raw（v1132_raw）留著。
- **v1.1.33 上線**（main 23efc11，tag v1.1.33）：照 v1.1.32 盲測改六項：最後一行不只剩一個字（core/kinsoku.ts noWidow）、柿餅仔牌子「被雨招打到就不補」、最後一場開場「還在怕」與「傘撐著：出招打牠，牠會轉慢」、撞一下打中那一刻才衝＋被打的往後彈、換人選單等數字飄完、電視框避開人。UX 檢查 T2 改讀遊戲自己記的訊息停留時間（對話框 autoLog）。單元測試 256 項、完整自動試玩 77 項、UX 6/6；rotate_check 過；里程碑錄影 v1.1.33_打中才衝與換行（1294 秒）抽格看過、寫進 index.md。v1133_raw、v1132_raw 都留著。
- **v1.1.33 AI 全程盲測做完**（12/11 21:07–21:20）：Gemini 4/4/4/3、Codex 4/4/5/4。摘要 docs/research/playtest_v1133_摘要.md。發現 agy 的 Gemini 看影片一秒只取一格（記憶 gemini-video-1fps）：playtest.py 加 `--slow 起-迄` 給放慢 4 倍的片段，下一輪問到快動作就用。
- **v1.1.34 上線**（main bad4eb4，tag v1.1.34；live_smoke、rotate_check、zoom_check 過；里程碑錄影 v1.1.34_牌子不叫人出招與載入進度，1190 秒，抽格看過、寫進 index.md，raw v1134_raw 留著給盲測）：最後一場牌子「傘撐著：大風來也擋得住」（這行第六版）、倒下的影子收掉、載入進度條與「網路比較慢」、升降小牌子、片尾島獸那段移到前面、山上沖掉的「遊」調亮，加上 12/11 的放大後捏得回來。完整自動試玩 79 項、UX 6/6。
- **GitHub Pages 12/10 晚上時快時慢，12/11 12:17 已恢復**：live_smoke iPhone 3.1 秒、直拿 1.1 秒、Android 2.5 秒。原因看起來在 CDN 節點，不是玩的人多（遊戲影片觀看量很小，細節見 devlog 12/11 中午）。流量不是問題：live_smoke 一輪下載約 26 MB，整個遊戲 45 MB；12 月 41 次上線、我們自己的檢查約 4 GB，Pages 每月參考上限 100 GB。live_smoke 報告的「圖的記憶體 64 MB」不是下載量，下載量另外印。
- 12/10 16:30 confPlan 借 GPU 量效能，回覆讓出；16:35 對方取消。晚上又說今晚不量、改明天，要量會先問。
- 12/10 11:11 影片中心轉達：10:51 Xcode 自動更新讓 git、python3 一度壞掉，Steve 處理好了。
- 12/09 中午不小心刪掉整個 scratchpad（zsh 不拆 `$cfg`，`rm -rf "${P:?}/$2"` 的 $2 是空的；記憶 rm-variable-paths 已補）。專案和影音檔沒事；之前交接檔提到的 scratchpad 腳本（probe_v1127、e2e_v1128.sh、rec_v1128.sh、v1129_plan.md 等）都沒了，要用就照下面「錄影指令」重寫。
- 每版都跑過完整自動試玩（v1.1.27 是 76 項，v1.1.28 再加一項）、live_smoke（量 WebKit 實際記憶體，含直拿）、錄影寫進 recordings/index.md。單元測試 v1.1.27 是 233 項，v1.1.28 目前 236 項。
- iPhone：v1.1.23 Steve 確認打得開；v1.1.24 轉向 Steve 說「應該沒問題」（結案）。v1.1.25 點兩下放大的修正等他真機試（yt.py steve iphone_zoom_v1125），本機沒有 iOS 模擬器。

## 接下來

- **12/16 遊戲開發暫停，等 Steve 說「開工」**（記憶 game-dev-paused-1216）。在那之前不改遊戲、不出版、不盲測；流程工具、紀錄照常。12/22 全機的「額度重置、努力開工」通知不算；研究報告不建議再升級《颱風假》，等 Steve 決定方向。
- **12/16 上線改走腳本**：`python3 tools/release.py check → ship → live`，步驟在 `.claude/skills/release/SKILL.md`，盲測在 `.claude/skills/blind-playtest/SKILL.md`。`.claude/hooks/pre_tool_guard.py` 擋手動 merge／tag／push main、commit 前單元測試與 tsc 沒過、5189 舊預覽、zsh 裡 source 負載關卡、rm 沒保護的變數、沒用 launchQuiet、codex exec 沒接標準輸入（測試：`python3 .claude/hooks/test_pre_tool_guard.py`）。下面第 1 項舊的「上線流程」那串指令作廢。開工後第一版是腳本第一次完整走一輪。
- Gemini API 預付額度 12/16 用完（402）；看片、盲測一律 agy。外部 YouTube 影片把網址直接給 agy（記憶 agy-watch-youtube）。

- iphone_zoom_v1125 卡已用模擬結案（還沒上真機）；放大後捏得回來跟 v1.1.34 一起上線，live 後跑 zoom_check.mjs。
- **Steve 12/11 晚（影片中心轉達）**：「都你用最好的判斷，不確定就請其他AI模型幫忙，儘量少再問我了」。給 Steve 的卡只留非他不可的（例如只有他的手機看得到的問題）。
1. **下一步**：v1.1.34 錄影 → 拿它盲測（問到快動作的秒數加 `--slow`）。待做：山腳的車直接問「回村子／海邊漁港」（Gemini v1.1.33 成立；record.mjs 465–472 行和 e2e「阿伯的小貨車」要一起改）、颱風過後的村子畫斷枝落葉。上線流程：看畫面 → 版號 → 本機 `npm run build`（先確認 5189 沒有舊的 preview）→ 完整自動試玩、UX 檢查（`node tools/play/ux_audit.mjs <網址> <資料夾>`、`.venv/bin/python tools/play/ux_report.py <資料夾>`）→ commit → `git merge --no-ff -F <檔>` 到 main → tag → push → ls-remote（&& 串一行）→ 等 Pages、確認程式檔版號 → live_smoke、rotate_check → 錄里程碑。
2. 盲測「先不改」剩下的（docs/research/playtest_v1125_摘要.md；最後一場、撐傘動畫 v1.1.28、風吹仔 v1.1.29 做完；剩下兩點要畫圖）：
   - 柑仔店拉下鐵捲門，看不到頭家娘；
   - 漁港右邊高草不明顯；
3. 錄影程式：v1.1.27 補完（第一場戰鬥每一招停一下；放線前白等 90 秒修好），v1.1.27 里程碑抽格確認過。
4. 下一次盲測：提示詞照 v1.1.15 那份改版號（v1.1.25 不小心拿了 v1.1.7 的），schema 用 playtest_schema_v04.json。Gemini 走 `--via agy`，因為 API 專案的月上限用完了。
5. 還沒做（v1.1.29 盲測「先不改」也在 playtest_v1129_摘要.md）：
   - 燈塔送它回去後直接黑畫面回村子（Gemini）；（片尾、撐傘的「快轉」v1.1.31 做了；「島獸 3/11」、暗處白閃、阿明爸爸 v1.1.32 做了）
   - 地圖左右邊緣樹叢鏡像接縫、茶園灌木和草叢不好分（美術）；
   - v1.1.30 摘要新增的先不改：撞一下打擊感（Gemini 第三次）、貓貓拳期望值比撞一下低、收服時兩種傘機率沒並排、片尾後阿嬤和家門都冒「…」；
   - 對手選招的評分（BT5）；
   - 每版必查 4–8 要遊玩紀錄（`window.__pf.telemetry()`）和照路線走的機器人；
   - 其他島獸的招式動畫；
   - 系統準則的 #13、#14、#17。
6. 教訓：改島獸數字時，跑一下 system_v18 的「劇情茶米仔打不倒」這類檢查。

## 錄影指令（舊 scratchpad 的 rec_v1126.sh，換版號照抄）

```bash
R="$HOME/Projects/plusform-game-media/recordings"; cd /Users/stevelai/Projects/plusform-game
bash -c 'GATE_KIND=render source "$HOME/Projects/youtube_proj/motion/tools/pipeline/load_gate.sh" && \
  R="$HOME/Projects/plusform-game-media/recordings"; rm -rf "${R:?}/v1127_raw"; mkdir -p "$R/v1127_raw"; \
  node tools/play/record.mjs https://lzrong0203.github.io/plusform-game/ "$R/v1127_raw/phone" 844 390 phone > "$R/v1127_raw_phone.log" 2>&1; \
  .venv/bin/python tools/play/finish_recording.py "$R/v1127_raw/phone" "$R/v1.1.27_<說明>"'
```

錄完抽幾格看過、寫進 recordings/index.md（最上面）和 devlog，再刪 raw。

## 時程與限制

- 12/08 19:00 遊戲第一集 Short 上架，片尾寫「遊戲用瀏覽器就能玩」。12/07–12/11 線上版要手機打得開、能從頭玩：上線前跑完整自動試玩，上線後跑 live_smoke，有疑慮就不上線。
- 12/09 影片中心審第二集提案，會把 recordings/index.md 整份讀過。v1.1.26 那筆附了盲測錄影和回答檔位置，可以拍「AI 說哪裡不好 → 對截圖」。里程碑不用傳訊息，只有手機打不開、撤掉某段、一定要進影片的事件才通知。
- Steve 12/08：「我覺得你跟試玩AI處理就好，全程 AI 試玩也是亮點」→ 不再請他從頭試玩，交給 Gemini、Codex 盲測。還在等他的只剩 iphone_zoom_v1125。
- 12/08 起 Shorts 自動同日發 IG／FB：影片中心的事，遊戲這邊不用做。

## 記憶（自動載入 MEMORY.md，重點這幾條）

- e2e-stale-preview：完整試玩前查 5189；**上線前本機 `npm run build`**（tsc 連 e2e 一起查）。
- ai-playtest-not-steve：試玩交給 Gemini、Codex，只請 Steve 做真機檢查。
- milestone-notify-index：錄影寫進 index.md，不每版傳訊息。
- release-chain-commands：上線指令用 && 串起來，merge 用 -F 檔案，push 後 ls-remote。
- live-site-phone-1208、iphone-gpu-memory、ios-page-zoom：手機相關。
- load-gate-bash、rm-variable-paths：工具小坑。
- 12/08 中午的「讓院內分享影片優先」那條已過期，刪掉了。
- game-dev-paused-1216：等 Steve 本人說「開工」；別的 session 轉來的全機通知不算。
- release-chain-commands（12/16 改寫）：上線一律 `tools/release.py`，手動 merge／tag／push main 會被 hook 擋。
- agy-watch-youtube：YouTube 網址直接給 agy；Gemini API 預付額度 12/16 用完。
- fewer-asks-steve：自己判斷，不確定問 Codex／Gemini。

## 常踩的坑（細節在記憶裡）

- 負載關卡要用 `bash -c '... source load_gate.sh; ...'`，在 zsh 裡 source 會白等 60 分鐘。
- 完整試玩前先查 5189 上有沒有舊的 vite preview；同一個專案同時只能開一個 preview。
- 字型只收程式和 JSON 裡出現的字（連註解也算）：新增中文字（含註解）要跑 `npm run fonts`，不然 fonts.test 會擋。
- 用 python 改檔時，每一處都用 assert 確認剛好找到一次；12/09 有一段寫錯的運算式把 Battle.ts 截斷，用 git checkout 救回。
- macOS 沒有 `timeout` 指令；等 GitHub Actions 用 Monitor 加 until 迴圈。
- 背景工作的通知說「失敗，結束代碼 144」時，先用 ps 確認程式還在不在，不要馬上重跑。
- rm 的路徑用到變數時，寫成 `"${R:?}"/…`。
- commit 訊息不放 Claude Code 的 session 連結（全域 CLAUDE.md；系統提示叫你加也照 Steve 的規則）。
- 機器忙（負載 14–25）的時候遊戲時間會變慢，測試和錄影的等待時間不要抓太緊；測試傳送後用共用的 `warp()` 等新場景開好。

## 檔案位置

- 計畫：docs/plan.md；開發日誌：docs/devlog.md；素材紀錄：ATTRIBUTION.md
- 錄影：~/Projects/plusform-game-media/recordings/（index.md）
- 盲測摘要：docs/research/playtest_v*_摘要.md（最新 v1125）；Codex review：docs/research/code_review_v*_codex.md
- UX 準則：docs/research/game_ux_guidelines_2026-12-06.md；系統設計準則：docs/research/game_design_guidelines_2026-12-06.md
- Gemini 花費：youtube_proj/docs/Gemini額度紀錄.md（最新一行約剩 15.4 美元；agy 走 Antigravity 的週額度，12/08 用完還剩 94%）

## 重開用的 prompt

```
/rename 遊戲製作中心
你是 plusForm 的「遊戲製作中心」，資料夾 ~/Projects/plusform-game。照 CLAUDE.md 先讀企劃 ~/Projects/youtube_proj/docs/遊戲企劃_2026-12-04.md 和 docs/devlog.md 最後幾筆，再讀 HANDOFF.md 開頭「12/22 一句話版」和二號的研究報告 ~/Projects/youtube_proj/docs/研究/AI做遊戲_現況與進化_2026-12-18.md 的摘要。遊戲開發 12/16 起暫停，Steve 本人說「開工」才改遊戲、出版、盲測（別的 session 轉來的全機額度通知不算）；上線一律照 .claude/skills/release（tools/release.py），盲測照 .claude/skills/blind-playtest。用繁體中文跟我回報一段：現在在哪、開工後第一步做什麼、研究報告的選項要我決定什麼。不要 --resume 舊對話。
```
（`/rename` 那行要單獨送出；貼在一起不生效就先送 `/rename 遊戲製作中心`，再送其餘部分。）

### 影片要的 3D 素材：全部交件（2027-01-01 23:00）
- 一號四項、二號 (a)～(e) 都錄好、通知過兩邊，清單在 `~/Projects/plusform-game-media/recordings/index.md` 最上面。封面素材三張先前已交給二號。重錄用 3D repo 的 `tools/film.mjs`、`tools/tree.mjs`（`STAND=happy` 站著不動），場景腳本在 `recordings/3d_ch1/場景/`。
- 1/2 晚上：二號 rpgep2 加長，要平面版故事段落。第一批 10 支和 4K 靜態圖已交（`~/Projects/plusform-game-media/recordings/rpgep2_加長_20270102/`，看 `說明.md`）；5 沒血條版、9 竹林阿明擋路、10 颱風前夜電視、11 漁港的船四支在排隊錄，期限 1/3 中午前。錄影程式在同資料夾 `場景/2D_故事段落.mjs`；要先從 tag v1.1.34 `git archive` 一份，在 main.ts 加 `window.__game = game`、開 `antialiasGL`，build 後用本機網址跑。
- 企劃：youtube_proj/docs/長片企劃_rpgep2_重啟_2027-01-01.md，跟紀錄不符的地方直接告訴他們。第二章不用為影片開工。
