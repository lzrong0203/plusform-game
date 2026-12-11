import { ambience, AMBIENCE, ambienceWav, measureAmbience } from './ambience';
import Phaser from 'phaser';
import { initInput, isTouch, testInput, type Key } from './input';
import { setupZoomGuard } from './zoomGuard';
import { BootScene } from './scenes/Boot';
import { cachedTracks, music } from './audio';
import { audioEvents } from './audiolog';
import { measureSfx, sfxWav, SFX_NAMES, type Sfx } from './sfx';
import { OverworldScene } from './scenes/Overworld';
import { CreditsScene } from './scenes/Credits';
import { BattleScene } from './scenes/Battle';
import { createMon, expForLevel, gainExp, restore } from './core/monster';
import { scriptedRng, type Rng } from './core/rng';
import { data } from './core/data';
import { equipCharm, gainCharm } from './core/game';

/** lucky() 之前的亂數（測試用） */
let luckyBackup: Rng | null = null;
import { TitleScene } from './scenes/Title';
import { saveGame, session, startSession, type ArtSet } from './session';
import { RES } from './ui/view';
import { voice } from './voice';
import { isLazy } from './ui/lazy';

const params = new URLSearchParams(location.search);
/** 被瀏覽器放大時叫 Phaser 暫時不取消畫布上的觸控，兩指捏得回來（src/zoomGuard.ts）；boot() 建好遊戲後接上 */
let setTouchCapture: (on: boolean) => void = () => {};

async function boot() {
  const gm = await (await fetch('./assets/game/manifest.json')).json() as { images: Record<string, string>; audio: Record<string, string[]> };
  const main: ArtSet = { key: 'game', label: '繪本風・Codex 畫（正式版）', style: 'ehon', source: 'codex', pixelArt: false, hiDpi: true, files: gm.images };
  session.sets = [main];
  session.audio = gm.audio;
  // 畫風實測的四套（12/04 定案前的比較）：網址加 ?styletest=1 才載入，影片要對照時用
  if (params.has('styletest') || (params.get('set') ?? '').match(/^(ehon|pixel)-/)) {
    const st = await (await fetch('./assets/styletest/manifest.json')).json() as { sets: ArtSet[] };
    const rename: Record<string, string> = { map: 'map_village', battlebg: 'battlebg_field' };
    for (const s of st.sets) session.sets.push({ ...s, files: Object.fromEntries(Object.entries(s.files).map(([k, v]) => [rename[k] ?? k, v])) });
  }
  const want = params.get('set') ?? 'game';
  session.set = session.sets.find((s) => s.key === want) ?? main;
  startSession();

  // 字型先載好，不然 Phaser 會先用系統字型畫字
  await Promise.all([document.fonts.load('24px Huninn'), document.fonts.load('22px Cubic11')]).catch(() => {});

  setupShell();
  const gameEl = document.getElementById('game')!;
  initInput(gameEl);
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: gameEl,
    // 畫布照裝置像素比放大，各場景的鏡頭再縮回 960×640 的設計座標（src/ui/view.ts）
    width: 960 * RES,
    height: 640 * RES,
    backgroundColor: '#1f2d26',
    // EXPAND：960×640 這塊一定看得到，畫面比較寬（手機橫放）就往兩邊多畫，不留黑邊
    scale: { mode: Phaser.Scale.EXPAND, autoCenter: Phaser.Scale.CENTER_BOTH },
    // antialiasGL：WebGL 本身的反鋸齒（只影響畫出來的形狀邊緣，圖片照樣平滑縮放）。高解析度畫布（手機、RES 2）上
    // 鋸齒小到看不出來，卻要多一份 4 倍大的緩衝區（WebKit 量到約 110 MB），關掉；一般電腦螢幕（RES 1）照舊開著。
    render: { antialias: true, antialiasGL: RES < 2, roundPixels: false },
    // 12/06 Steve 的 iPhone 還是「無法開啟這個網頁」：Phaser 預設替內建特效（模糊、發光…）先開好一大堆備用畫布，
    // 32×32 一路開到畫面高度（1280），每種尺寸三份，再加深度緩衝，WebKit 量到顯示記憶體約 1.1 GB，
    // 還沒按開始就超過 iPhone 給一個分頁的量。遊戲沒用到這些特效，兩種都關掉（tools/play/gl_census.mjs 量的）。
    disablePreFX: true,
    disablePostFX: true,
    scene: [BootScene, TitleScene, OverworldScene, BattleScene, CreditsScene],
  });
  setTouchCapture = (on) => { if (game.input.touch) game.input.touch.capture = on; };
  setTouchCapture(!document.documentElement.classList.contains('pagezoom'));
  // 12/06 Steve 的 iPhone：「轉了幾次之後好像畫面放大縮不回來」。Phaser 3.90 收到 orientationchange 會馬上用舊的外框尺寸
  // 重排畫布，排完（updateScale 最後的 getParentBounds）又把外框尺寸記成新的，之後每 0.5 秒的檢查就以為沒變，
  // 畫布一直停在上一個方向的大小。自己每 0.3 秒比一次畫布跟外框，不一樣就重量外框、重排（tools/play/rotate_check.mjs）。
  window.setInterval(() => {
    const c = game.canvas;
    if (!c?.isConnected) return;
    const g = gameEl.getBoundingClientRect(), r = c.getBoundingClientRect();
    if (g.width > 0 && g.height > 0 && (Math.abs(r.width - g.width) > 1 || Math.abs(r.height - g.height) > 1)) {
      game.scale.getParentBounds();
      game.scale.refresh();
    }
  }, 300);
  // 畫布可以拿到焦點（鍵盤操作時看得到外框）
  game.events.once(Phaser.Core.Events.READY, () => {
    game.canvas.setAttribute('tabindex', '0');
    game.canvas.setAttribute('aria-label', '遊戲畫面：方向鍵走路，Z 確認，X 取消；在地圖上按 X 或 Esc 打開選單');
    game.canvas.addEventListener('pointerdown', () => game.canvas.focus());
  });

  // 玩到一半打開「減少動態」：一直重複的動畫（地上的紙飄、野生島獸發抖、紙下的光）馬上停，不用等換場景（12/04 Codex review）
  window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', (e) => {
    if (!e.matches) return;
    for (const sc of game.scene.getScenes(true)) {
      for (const t of sc.tweens.getTweens()) if (t.isInfinite) t.stop();
    }
  });

  buildSetPicker(game);
  exposeTestHooks(game);
}

/**
 * 網頁外框：手機、平板（或電腦按了全螢幕）時遊戲撐滿整個螢幕，控制鍵半透明疊在上面，
 * 畫風按鈕收進右上角的「選單」。手機先顯示「開始玩」，按下去切全螢幕、鎖橫向（瀏覽器支援才做得到）。
 */
function setupShell() {
  const root = document.documentElement;
  const touch = isTouch();
  const recording = new URLSearchParams(location.search).has('record');
  const fsOk = !!document.fullscreenEnabled;
  const standalone = matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches;
  const syncMode = () => {
    root.classList.toggle('touch', touch);
    // ?record=1：錄遊玩影片用，畫面撐滿、不顯示按鈕
    root.classList.toggle('immersive', touch || recording || !!document.fullscreenElement);
    root.classList.toggle('recording', recording);
    fsBtn.textContent = document.fullscreenElement ? '離開全螢幕' : '全螢幕';
  };

  const fsBtn = document.getElementById('fsBtn') as HTMLButtonElement;
  fsBtn.hidden = !fsOk;
  const goFullscreen = async () => {
    if (!fsOk || document.fullscreenElement) return;
    try {
      await root.requestFullscreen({ navigationUI: 'hide' });
      // 鎖橫向：大部分手機瀏覽器要先全螢幕才能鎖
      await (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape');
    } catch { /* 不支援就算了，直的時候會提示轉橫 */ }
  };
  fsBtn.addEventListener('click', async () => {
    if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
    else await goFullscreen();
    closeMenu();
  });
  document.getElementById('installHint')!.hidden = !(touch && !fsOk && !standalone);
  document.addEventListener('fullscreenchange', syncMode);
  syncMode();
  // 萬一被瀏覽器放大：Phaser 暫時不取消畫布上的觸控，兩指捏得回來；縮回來再照舊（src/zoomGuard.ts）
  if (touch) setupZoomGuard((zoomed) => setTouchCapture(!zoomed));

  // 選單（全畫面時才看得到選單鈕）
  const menuBtn = document.getElementById('menuBtn') as HTMLButtonElement;
  const bar = document.getElementById('bar')!;
  const openMenu = () => {
    root.classList.add('menu-open');
    menuBtn.setAttribute('aria-expanded', 'true');
    bar.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
  };
  const closeMenu = () => {
    if (!root.classList.contains('menu-open')) return;
    root.classList.remove('menu-open');
    menuBtn.setAttribute('aria-expanded', 'false');
  };
  menuBtn.addEventListener('click', () => (root.classList.contains('menu-open') ? closeMenu() : openMenu()));
  document.getElementById('closeMenu')!.addEventListener('click', () => { closeMenu(); menuBtn.focus(); });
  document.addEventListener('pointerdown', (e) => {
    const t = e.target as Node;
    if (!bar.contains(t) && !menuBtn.contains(t)) closeMenu();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && root.classList.contains('menu-open')) { closeMenu(); menuBtn.focus(); } });
  (window as unknown as { __closeMenu: () => void }).__closeMenu = closeMenu;

  // 開始畫面：只有觸控裝置，而且沒有從主畫面打開時才需要
  const start = document.getElementById('start')!;
  if (touch && !standalone && !params.has('nostart')) {
    document.getElementById('startNote')!.textContent = fsOk
      ? '會切成全螢幕、橫向。'
      : '這個瀏覽器不能切全螢幕：用瀏覽器選單的「加入主畫面」，從主畫面打開就是全螢幕。';
    start.hidden = false;
    const btn = document.getElementById('startBtn') as HTMLButtonElement;
    btn.focus();
    btn.addEventListener('click', async () => {
      start.hidden = true;
      await goFullscreen();
    });
  }
}

function buildSetPicker(game: Phaser.Game) {
  const box = document.getElementById('sets')!;
  // 只有一套（正式版）就不用切換鈕
  if (session.sets.length < 2) {
    box.hidden = true;
    return;
  }
  // ?styletest=1：四套畫風並排比較（12/04 的畫風實測）
  document.querySelector('.bar h1')!.textContent = '畫風實測';
  document.title = '颱風假（暫定名稱）— 畫風實測';
  const buttons: HTMLButtonElement[] = [];
  const select = (s: ArtSet, focus = false) => {
    session.set = s;
    for (const b of buttons) {
      const on = b.dataset.key === s.key;
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
      if (on && focus) b.focus();
    }
    const url = new URL(location.href);
    url.searchParams.set('set', s.key);
    history.replaceState(null, '', url);
    applyStyle();
  };
  // 重新開目前的場景，素材和介面一起換。戰鬥中、對話或腳本跑到一半時重開會出事（訓練師戰變野生戰、
  // 開場的傘重領、商店腳本跑到新場景），所以等回到能自由走動的時候才換（Codex 審查 12/04 第 6、7、9 點）。
  let restyleTimer = 0;
  const applyStyle = () => {
    window.clearTimeout(restyleTimer);
    const isOn = (k: string) => !!game.scene.getScene(k)?.scene.isActive();
    const ow = game.scene.getScene('overworld') as OverworldScene;
    if (isOn('battle') || (isOn('overworld') && !ow.canRestyle())) { restyleTimer = window.setTimeout(applyStyle, 250); return; }
    saveGame();
    // 傳空的資料：不傳的話 Phaser 沿用上次進場的資料，剛收服的動畫、片尾之後的落葉會再演一次（v1.0 e2e 抓到）
    for (const key of ['title', 'overworld']) if (isOn(key)) game.scene.getScene(key)!.scene.restart({});
  };
  for (const s of session.sets) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = s.label;
    b.dataset.key = s.key;
    b.setAttribute('role', 'radio');
    // 用滑鼠或手指點完，焦點回到遊戲畫面，方向鍵才是走路（不然方向鍵會一直換畫風）
    b.addEventListener('click', (e) => { select(s); if (e.detail > 0) game.canvas.focus(); });
    b.addEventListener('keydown', (e) => {
      const i = session.sets.indexOf(s);
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); select(session.sets[(i + 1) % session.sets.length], true); }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); select(session.sets[(i - 1 + session.sets.length) % session.sets.length], true); }
    });
    box.appendChild(b);
    buttons.push(b);
  }
  for (const b of buttons) {
    const on = b.dataset.key === session.set.key;
    b.setAttribute('aria-checked', String(on));
    b.tabIndex = on ? 0 : -1;
  }
  (window as unknown as { __selectSet: (k: string) => void }).__selectSet = (k) => select(session.sets.find((s) => s.key === k)!);
}

function exposeTestHooks(game: Phaser.Game) {
  const active = () => game.scene.getScenes(true)[0];
  (window as unknown as Record<string, unknown>).__pf = {
    scene: () => active()?.scene.key,
    scenes: () => game.scene.getScenes(true).map((s) => s.scene.key),
    snapshot: () => {
      const s = active() as unknown as { snapshot?: () => unknown };
      return s?.snapshot ? s.snapshot() : null;
    },
    press: (k: Key) => testInput.press(k),
    release: (k: Key) => testInput.release(k),
    tap: (k: Key) => { testInput.press(k); setTimeout(() => testInput.release(k), 30); },
    forceEncounter: (species?: string, level = 10) => {
      session.forceEncounter = true;
      session.forceSpecies = species ? { species, level } : null;
    },
    pathTo: (x: number, y: number) => (active() as unknown as { pathTo?: (x: number, y: number) => unknown })?.pathTo?.(x, y) ?? null,
    /** 把隊伍升到 level 級、補滿（測頭目戰用） */
    boost: (level: number) => {
      for (const m of session.game.party) {
        if (m.level < level) gainExp(m, expForLevel(level) - m.exp);
        restore(m);
      }
    },
    /** 隊伍每隻差 1 點經驗就升到 level（測升級學新招） */
    nearLevel: (level: number) => {
      for (const m of session.game.party) {
        if (m.level < level - 1) gainExp(m, expForLevel(level - 1) - m.exp);
        if (m.level === level - 1) m.exp = expForLevel(level) - 1;
      }
    },
    /** 隊伍體力剩 1（測打輸） */
    weaken: () => { for (const m of session.game.party) m.hp = 1; },
    /** 隊伍加一隻（測隊伍選單、換上場、習性用；已經 6 隻就不加） */
    addMon: (species: string, level = 5) => {
      if (session.game.party.length >= 6) return false;
      session.game.party.push(createMon(species, level));
      return true;
    },
    /** 隊伍第 i 隻帶這幾招（截圖看招式動畫用） */
    setMoves: (ids: string[], i = 0) => { const m = session.game.party[i]; if (!m) return false; m.moves = ids.map((id) => ({ id, pp: data().moves.get(id)!.pp })); return true; },
    /** 島獸之家放一隻（測 v1.7 跟島獸之家換） */
    addStored: (species: string, level = 5) => { session.game.storage.push(createMon(species, level)); return session.game.storage.length; },
    /** 拿到小物並讓隊伍第 i 隻帶上（測 v1.8 隨身小物） */
    charm: (id: string, i = 0) => { gainCharm(session.game, id); const m = session.game.party[i]; if (m) equipCharm(session.game, m, id); },
    /** 背包放東西（測收服） */
    give: (id: string, n = 1) => { session.game.bag[id] = (session.game.bag[id] ?? 0) + n; },
    /** 運氣最好：亂數都給很小的數（一定打中、一定收服），測收服之後的流程用；false 換回原本的亂數 */
    lucky: (on = true) => {
      if (on) { luckyBackup ??= session.rng; session.rng = scriptedRng([0.001]); }
      else if (luckyBackup) { session.rng = luckyBackup; luckyBackup = null; }
    },
    /** 現在放哪首（錄影時拿來配音樂） */
    bgm: () => music.playing,
    /** 現在在講哪一句的聲音（vo_…，沒有就空字串） */
    voice: () => voice.playing,
    /** 錄影用：上次收過以後放的音效、說話聲（ago：幾秒前），收完清掉 */
    audioEvents: () => { const now = performance.now(); return audioEvents.splice(0).map((e) => ({ ago: (now - e.t) / 1000, k: e.k, v: e.v })); },
    /** 測試用：Phaser 現在會不會取消畫布上觸控的預設動作（被瀏覽器放大時暫時不取消，src/zoomGuard.ts） */
    touchCapture: () => game.input.touch?.capture ?? null,
    /** 測試用：直接開關（模擬「Safari 沒擋住、還是被放大」的前一步） */
    setTouchCapture: (on: boolean) => setTouchCapture(on),
    /** 測試用：現在載著的圖解開後佔多少（MB，寬×高×4）和張數。iPhone Safari 一次全載會被關掉重開（src/ui/lazy.ts） */
    textureMB: () => {
      let px = 0, n = 0;
      for (const k of game.textures.getTextureKeys()) {
        const src = game.textures.get(k).getSourceImage() as { width?: number; height?: number };
        if (src?.width && src?.height) { px += src.width * src.height; n++; }
      }
      return { mb: Math.round(px * 4 / 1e6), n };
    },
    /** 測試用：配樂快取裡留著哪幾首（最多 3 首，src/audio.ts） */
    tracks: () => cachedTracks(),
    /** 測試用：縮放的內部狀態（12/06 iPhone 轉向後畫布停在上一個方向的尺寸） */
    scaleInfo: () => {
      const sc = game.scale as unknown as { parentSize: { width: number; height: number }; dirty: boolean; _lastCheck: number; parent: HTMLElement; resizeInterval: number };
      const r = sc.parent.getBoundingClientRect();
      return { parentSize: [sc.parentSize.width, sc.parentSize.height], rect: [r.width, r.height], parentId: sc.parent.id, dirty: sc.dirty, lastCheck: sc._lastCheck, interval: sc.resizeInterval, loop: game.loop.running, frame: game.loop.frame };
    },
    /** 測試用：現在載著哪些等用到才載的大圖 */
    lazyLoaded: () => game.textures.getTextureKeys().filter(isLazy).sort(),
    /** 直接傳送到某張地圖（存檔也跟著改） */
    warp: (map: string, x: number, y: number) => {
      const g = session.game;
      g.map = map; g.x = x; g.y = y; g.facing = 'down';
      saveGame();
      const sc = active();
      if (sc?.scene.key === 'overworld') sc.scene.restart({});
      else sc?.scene.start('overworld', {});
    },
    /** 直接開一場訓練師／頭目戰（測 v1.0 風颱仔用；打完回到原本的地圖） */
    fight: (trainer: string) => { active()?.scene.start('battle', { trainer }); return true; },
    game: () => JSON.parse(JSON.stringify(session.game)),
    /** 設劇情旗標（測天色倒數這種跟進度有關的畫面；下次換地圖或重開場景才看得到） */
    flag: (k: string, v = true) => { session.game.flags[k] = v; },
    save: () => saveGame(),
    set: () => session.set.key,
    // 對話框在畫布上的位置（遊戲座標），自動試玩檢查有沒有被觸控按鈕蓋住
    say: (lines: string[]) => (active() as unknown as { testSay?: (l: string[]) => boolean })?.testSay?.(lines) ?? false,
    cutscene: (id: string) => (active() as unknown as { testCutscene?: (id: string) => boolean })?.testCutscene?.(id) ?? false,
    run: (id: string) => (active() as unknown as { testRun?: (id: string) => boolean })?.testRun?.(id) ?? false,
    sfxCheck: async () => Object.fromEntries(await Promise.all(SFX_NAMES.map(async (n) => [n, await measureSfx(n)] as const))),
    sfxWav: (n: Sfx) => sfxWav(n),
    sfxNames: () => SFX_NAMES,
    ambience: () => ambience.name,
    ambCheck: async () => Object.fromEntries(await Promise.all((Object.keys(AMBIENCE) as (keyof typeof AMBIENCE)[]).map(async (n) => [n, await measureAmbience(n)] as const))),
    ambWav: (n: keyof typeof AMBIENCE) => ambienceWav(n),
    /** 截圖用：目前場景的動畫和計時器放慢（0.1 = 十分之一速），抓得到 80 毫秒的閃白 */
    slow: (k: number) => { const sc = active(); if (sc) { sc.tweens.timeScale = k; sc.time.timeScale = k; } },
    /**
     * UX 檢查（docs/research/game_ux_guidelines_2026-12-06.md）：畫面上看得到的每一段字，
     * 換成螢幕上的 CSS px（≈ iOS 的 pt）：字級、範圍、顏色。tools/play/ux_audit.mjs 用。
     */
    uxTexts: () => {
      const r = game.canvas.getBoundingClientRect();
      const kx = r.width / game.scale.width, ky = r.height / game.scale.height;
      type Obj = Phaser.GameObjects.GameObject & { visible: boolean; alpha?: number; list?: Obj[]; scrollFactorX?: number; scrollFactorY?: number; cameraFilter: number };
      const out: { scene: string; text: string; size: number; color: string; x: number; y: number; w: number; h: number }[] = [];
      for (const sc of game.scene.getScenes(true)) {
        // 容器裡的字由容器決定哪台鏡頭拍（地圖場景有會拉近的地圖鏡頭和不拉近的介面鏡頭），往下傳最外層的 cameraFilter
        const walk = (list: Obj[], alpha: number, filter: number | null, sfx: number | null, sfy: number | null) => {
          for (const o of list) {
            const a = alpha * (o.alpha ?? 1);
            if (!o.visible || a < 0.05) continue;
            const f = filter ?? o.cameraFilter;
            // 容器裡的東西照容器的 scrollFactor 捲（實際畫出來是這樣；12/06 戰鬥選單的字量出來多了一個捲動量）
            const fx = sfx ?? o.scrollFactorX ?? 1, fy = sfy ?? o.scrollFactorY ?? 1;
            if (o.list) { walk(o.list, a, f, fx, fy); continue; }
            if (!(o instanceof Phaser.GameObjects.Text) || !o.text.trim()) continue;
            const cam = sc.cameras.cameras.find((c) => !(f & c.id));
            if (!cam) continue;
            const m = o.getWorldTransformMatrix();
            const sy = Math.hypot(m.c, m.d);
            const b = o.getBounds();
            const ox = cam.width * cam.originX, oy = cam.height * cam.originY;
            const sx = (wx: number) => cam.x + ox + (wx - cam.scrollX * fx - ox) * cam.zoom;
            const syy = (wy: number) => cam.y + oy + (wy - cam.scrollY * fy - oy) * cam.zoom;
            const x0 = sx(b.x), y0 = syy(b.y), x1 = sx(b.right), y1 = syy(b.bottom);
            out.push({
              scene: sc.scene.key, text: o.text.replace(/\s+/g, ' ').slice(0, 40),
              size: Math.round(parseFloat(String(o.style.fontSize)) * sy * cam.zoom * ky * 10) / 10,
              color: String(o.style.color),
              x: Math.round(r.left + x0 * kx), y: Math.round(r.top + y0 * ky), w: Math.round((x1 - x0) * kx), h: Math.round((y1 - y0) * ky),
            });
          }
        };
        walk(sc.children.list as Obj[], 1, null, null, null);
      }
      return out;
    },
    /** UX 檢查：鏡頭現在有沒有在晃、拉近多少（減少動態時不能晃） */
    uxCam: () => game.scene.getScenes(true).map((sc) => ({ scene: sc.scene.key, shake: sc.cameras.main.shakeEffect.isRunning, zoom: sc.cameras.main.zoom })),
    /** 目前選單框的位置（設計座標），沒有選單是 null */
    // 戰鬥的選單（menu）或地圖最上層的選單（menus.top）（Codex review v1.1.12 第 11 點：地圖選單開著也回 null）
    menuRect: () => {
      type Box = { box: { x: number; y: number; w: number; h: number } };
      const sc = active() as unknown as { menu?: Box | null; menus?: { top?: Box } };
      return sc?.menu?.box ?? sc?.menus?.top?.box ?? null;
    },
    dialogRect: () => {
      const sc = active() as unknown as { dialogRect?: () => { x: number; y: number; w: number; h: number } };
      return { ...(sc?.dialogRect?.() ?? { x: 0, y: 0, w: 0, h: 0 }), canvasW: game.scale.width / RES };
    },
  };
}

boot();
