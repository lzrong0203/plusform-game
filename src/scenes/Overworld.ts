// 地圖：一格一格走、撞牆、草叢遇敵、對著人或東西按確認會說話（跑腳本）、走到邊界換地圖、訓練師看到你會走過來挑戰。
// 人物每個方向四格：站姿＋走路三格（v1.1）。按取消（X／Esc／B）打開選單：隊伍、背包、存檔、音樂。
import Phaser from 'phaser';
import { music } from '../audio';
import { data, powerText } from '../core/data';
import { MAX_PARTY, STAYS_IN_PARTY, charmHolder, equipCharm, gainCharm, markSeen, rollEncounter, sendToStorage, swapWithStorage, takeFromStorage } from '../core/game';
import { actionVerb, DIRS, encounterTable, exitAt, findPath, interactionAt, isEncounterTile, isWalkable, npcPlace, obstacleAt, occludersCovering, stepsApart, step, trainerSees, type Dir, type NpcDef, type Occluder, type Pickup, type Prop } from '../core/map';
import { drawObstacle, playHelp, playRescued, type ObstacleView } from '../ui/fieldhelp';
import { NightScene } from '../ui/night';
import { drawProp } from '../ui/props';
import { SummitScene, bellWind, bellWindGo } from '../ui/summit';
import { SendOff } from '../ui/sendoff';
import { check, npcShown } from '../core/script';
import { Guide, Gusts } from '../ui/tower';

// 中場在阿嬤家門口演（村子地圖）：門、窗戶的燈、小風探頭的位置（格子）
const NIGHT_DOOR: [number, number] = [23, 5];
const NIGHT_WINDOW: [number, number] = [20.5, 4];
const NIGHT_WIND: [number, number] = [20.4, 4.4];
/** 村口榕樹的樹梢（片尾之後落葉在這裡轉一圈） */
const BANYAN_TOP: [number, number] = [13.5, 1.1];
// 山頂：小風出現的地方、阿明演完站回去的小平台（跟 mountain_tea.json 阿明的 moved 一樣）
const SUMMIT_WIND: [number, number] = [11.5, 2.2];
/** 山頂過場開始時主角走到這一列（樓梯最上面那段），跟小風近一點 */
const SUMMIT_STAND_Y = 6;
const MING_LEDGE: [number, number] = [12, 5];
import { charmOf, createMon, displayName, learnedMoves, maxHp, swapMove, type Mon } from '../core/monster';
import { runScript, type ScriptHost } from '../core/script';
import { heldDir, reducedMotion, takePressed } from '../input';
import { MAPS, saveGame, session } from '../session';
import { textStyle } from '../theme';
import { InfoPanel, NotePanel, MenuStack, partyItem, partyItems } from '../ui/menus';
import { BAND, TOP_Y, bottomBand, DialogBox, uiOffset } from '../ui/widgets';
import { DIM_BG, OUTLINE, RES, mapZoom, splitCameras, viewSize } from '../ui/view';
import { dimmedKey, outlinedKey } from '../ui/look';
import { makeBubble, setActionLabel, setBackLabel, showBubble } from '../ui/hints';
import { kidLine, makePaper, openPage, openPagesRow } from '../ui/page';
import { leafSwirl, pageFall, partnerBack, runBack, runToOwner } from '../ui/morning';
import { StoryCard } from '../ui/card';
import { areaImages, ensureImages, loadOnly } from '../ui/lazy';
import { playWind } from '../ui/wind';
import { announce } from '../ui/announce';
import { rgbOf, windWipe, wipeColor } from '../ui/transition';
import { sfx, sfxLog } from '../sfx';
import { VERSION } from '../version';
import { CloudShadows } from '../ui/clouds';
import { showEmote, type Emote } from '../ui/emote';
import { ambienceFor, weatherFor } from '../core/weather';
import { ambience } from '../ambience';
import { startRain } from '../ui/rain';
import { rustle } from '../ui/rustle';
import { voice } from '../voice';
import { collection, goal, missingPages, regionDex, toReturn } from '../core/goal';

const STEP_MS = 170;
/** 地圖邊外面幾格只用最外圈那一格補（手機鏡頭最多多捲出約 2.2 格） */
const EDGE_TILES = 3;
/** 對話裡的稱呼 → 地圖上村民的 id（決定對話框放上面還是下面時，留下說話的人） */
const SPEAKER_NPC: Record<string, string> = {
  阿明: 'ming', 阿嬤: 'grandma', 阿伯: 'uncle', 廟公: 'keeper', 船長伯: 'fisher', 阿婆: 'tea_granny', 茶園阿婆: 'tea_granny',
};
/** 走路四格的順序：跨步、併攏、另一腳跨步、併攏（每走一格換兩格，v1.1） */
const WALK_FRAMES = [1, 2, 3, 2];
/**
 * 停下來幾次更新才換回站姿：按著方向鍵連續走時，走完一格到下一格開始之間，剛好有一次更新不算在走（補間先結束、
 * 下一步在同一次更新稍後才開始），不要閃回站姿。用次數不用毫秒：手機卡一下那格可能超過 100 毫秒。
 */
const STAND_AFTER_UPDATES = 2;
/**
 * 站在高草叢裡，下面四分之一被草蓋住（主角約 24 個設計單位，貓只蓋到腳）。
 * 蓋住的部分分三段漸淡，不要一條硬切線：上 1/4 畫 70%、再 1/4 畫 50%、最下面一半畫 35%。
 */
const GRASS_CUT = 0.25;
const GRASS_BANDS = [{ from: 0, to: 0.25, alpha: 0.7 }, { from: 0.25, to: 0.5, alpha: 0.5 }, { from: 0.5, to: 1, alpha: 0.35 }];

interface Walker {
  sprite: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Ellipse;
  /** 站在高草叢裡時，畫半透明的腳（同一張圖只取下面一段，分三段漸淡） */
  feet: Phaser.GameObjects.Image[];
  /** 現在站在高草叢裡（照圖的位置算，走到一半才換） */
  grass: boolean;
  tx: number;
  ty: number;
  facing: Dir;
  moving: boolean;
  phase: number;
  /** 走路動畫現在是第幾格（0 是站姿） */
  frame: number;
  /** 連續幾次更新沒在走 */
  still: number;
  /** 現在往上彈幾點（place 會歸零） */
  bob: number;
  prefix: 'hero' | 'cat';
  baseY: number;
  /** 上一次沙沙響的格子：同一格只響一次 */
  rustled?: string;
}

interface Npc {
  def: NpcDef;
  sprite: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Ellipse;
  bubble: Phaser.GameObjects.Graphics;
  x: number;
  y: number;
  facing: Dir;
}

export interface OverworldData {
  /** 一進來先說的話（例如收服、打輸） */
  message?: string[];
  /** 打贏訓練師之後接著跑的腳本 */
  /** 從別張地圖走過來（顯示地名） */
  arrive?: boolean;
  /** 打完仗回來：從紙的顏色淡進來（跟進戰鬥的轉場同一個顏色） */
  fromBattle?: boolean;
  /** 剛收服、而且是第一次收服這種島獸：說話前先演牠靠著阿橘（島獸 id） */
  rescued?: string;
  /** 片尾看完回來：鏡頭移到村口的榕樹梢，一小團落葉逆時針轉一圈 */
  afterCredits?: boolean;
  /** 從標題按「繼續」進來：左上角顯示一下「接下來」 */
  resumed?: boolean;
}

export class OverworldScene extends Phaser.Scene {
  private hero!: Walker;
  private cat!: Walker;
  private npcs: Npc[] = [];
  private talkingCls = false;
  private dialog!: DialogBox;
  private menus!: MenuStack;
  private panels: { relayout(): void; destroy(): void }[] = [];
  private busy = false;
  private stepsSinceSave = 0;
  private mapTex = '';
  /** 地上容易錯過的東西（門、商店）頭上的「…」 */
  private loadFailed = false;
  private retryData: OverworldData = {};
  private spotBubbles: { x: number; y: number; tiles: [number, number][]; range: number; g: Phaser.GameObjects.Graphics }[] = [];
  private actLabel: string | null = null;
  /** 草叢沙沙響了幾次（測試看的） */
  private rustleCount = 0;
  /** 高草叢自己晃了幾次（自動試玩用） */
  private ambientCount = 0;
  private ambientAt = '';
  /** 擋路的東西（v0.5 地圖上幫忙） */
  private obstacles: ObstacleView[] = [];
  /** 中場（颱風前一晚）的畫面 */
  private nightShow?: NightScene;
  /** 山頂（阿明第二場之後）的畫面 */
  private summitShow?: SummitScene;
  /** 燈塔裡（v1.0）：小風帶路、三樓的陣風；警鐘上的那團小風（海邊） */
  private guide?: Guide;
  private gusts?: Gusts;
  private bellWisp?: Phaser.GameObjects.Container;
  /** 送它回去（v1.0）：陽台那一段，等玩家按 A 放線 */
  private sendoff?: SendOff;
  /** 颱風倒數：地上的雲影 */
  private clouds!: CloudShadows;
  /** 演過的符號（自動試玩用，最多留 10 個） */
  private emoteLog: string[] = [];
  /** 演過的過場（自動試玩用：電視只滑進來 0.4 秒，輪詢會漏看） */
  private cutsceneLog: string[] = [];
  /** 地上還沒撿的作業 */
  private pickups: { def: Pickup; sprite: Phaser.GameObjects.Image }[] = [];
  private propsDrawn = new Set<Prop>();
  /** 現在攤開的作業（自動試玩用） */
  private pageOpen: string | null = null;
  /** 隔天早上從天上飄下來的那張紙（攤開就收掉） */
  private fallen?: Phaser.GameObjects.Image;
  /** 隔天早上跑去找阿伯的旺來仔、牠從哪裡來（跑回來的那隻就回原位，不然跳回傘裡） */
  private homeMon?: Phaser.GameObjects.Image;
  private homeFrom?: { x: number; y: number; stay: boolean };
  /** 最後一張作業落在哪一格（測試用：不能跟阿橘同一格） */
  private pageAt: { x: number; y: number } | null = null;
  /** v1.1 前景：每塊一個反過來的遮罩（人物在物件後面時，蓋到的部分不畫；地圖、雲影、夜色照常） */
  private occ = new Map<Occluder, Phaser.Display.Masks.BitmapMask>();
  /** 插畫卡（送它回去、颱風夜、隔天早上） */
  private card?: StoryCard;
  /** 隔天早上跑回來的那隻（快照用） */
  private partner?: Phaser.GameObjects.Image;
  private partnerSpecies: string | null = null;
  /** 正在演的過場（自動測試看得到） */
  private cutsceneOn: string | null = null;
  /** 剛進來的這一小段時間不收按鍵（上一個畫面最後連按的那一下，不要把這裡的第一句話跳掉） */
  private inputGraceUntil = 0;

  constructor() {
    super('overworld');
  }

  /** 這一區的大圖（地圖、前景、作業頁…）用到才載，別區的放掉（src/ui/lazy.ts） */
  preload() {
    // 片尾看到一半關掉網頁、讀檔回來：create() 會直接轉進片尾，不先載村子那 60 MB（v1.1.4 Codex review）
    const d = (this.sys.settings.data ?? {}) as OverworldData;
    if (session.game.flags.credits_owed && !d.afterCredits) return;
    loadOnly(this, areaImages());
  }

  create(d: OverworldData = {}) {
    const m = session.map;
    const T = m.tileSize;
    const g = session.game;
    // 片尾看到一半關掉網頁：讀檔回來直接接著看片尾，看完才回村子（v1.0 Codex review：之前會重演隔天早上）
    if (g.flags.credits_owed && !d.afterCredits) { this.scene.start('credits', { from: 'game' }); return; }
    this.loadFailed = !this.textures.exists(session.tex(m.art.map));
    if (this.loadFailed) { this.showLoadFailed(d); return; }
    this.busy = false;
    this.npcs = [];
    this.panels = [];
    this.obstacles = [];
    this.nightShow = undefined;
    // 過場跑到一半被換地圖（測試的 warp）：舊的過場名字和「接下來」不帶到新場景（Codex review v1.1.14）
    this.cutsceneOn = null;
    this.resumeText = null;
    this.dropResumeNote = undefined;
    this.homeMon = undefined; this.homeFrom = undefined;
    this.summitShow = undefined;
    this.guide = undefined;
    this.gusts = undefined;
    this.bellWisp = undefined;
    this.sendoff = undefined;
    this.fallen = undefined; this.partner = undefined; this.partnerSpecies = null;
    this.card = new StoryCard(this);
    // ?look=d：背景調淡（人物不動）。畫風實測的像素風不調。
    const mapKey = DIM_BG && !session.set.pixelArt ? dimmedKey(this, session.tex(m.art.map)) : session.tex(m.art.map);
    this.mapTex = mapKey;
    // 地圖圖檔可能是 2 倍（v0.2 起正式版是 2592×1728）：一律縮成地圖格子的大小，遊戲座標不變
    const mw = m.width * T, mh = m.height * T;
    this.add.image(0, 0, mapKey).setOrigin(0).setDepth(0).setDisplaySize(mw, mh);
    this.drawMapMargins(mapKey, mw, mh, T);
    this.propsDrawn = new Set();
    this.syncProps();
    // 前景：切下來的電線桿、樹冠不畫出來，只當遮罩。只有用正式版的地圖底圖才套（畫風實測那幾套的地圖是另外畫的，切下來的對不上）
    for (const mask of this.occ.values()) { mask.bitmapMask?.destroy(); mask.destroy(); }
    this.occ = new Map();
    if (this.officialMap) {
      // 瀏覽器沒有 WebGL、退回 Canvas：Canvas 不畫遮罩，改成把切下來的前景直接畫在上面，深度跟物件的底邊一樣（v1.1 Codex review）
      const canvas = this.game.renderer.type === Phaser.CANVAS;
      for (const o of m.occluders ?? []) {
        const key = session.tex(o.art);
        if (!this.textures.exists(key)) continue;
        if (canvas) {
          this.add.image(o.x * T, o.y * T, DIM_BG ? dimmedKey(this, key) : key).setOrigin(0).setDisplaySize(o.w * T, o.h * T).setDepth(o.base * T);
          continue;
        }
        const src = this.make.image({ x: o.x * T, y: o.y * T, key }, false).setOrigin(0).setDisplaySize(o.w * T, o.h * T);
        const mask = src.createBitmapMask();
        mask.invertAlpha = true;
        this.occ.set(o, mask);
      }
    }
    for (const d of m.decals ?? []) this.drawChalk(d.x * T + T / 2, d.y * T + T / 2, d.text, d.angle ?? 0, d.doodle, d.washed);
    this.pickups = (m.pickups ?? []).filter((p) => !g.flags[p.id])
      .map((p) => ({ def: p, sprite: makePaper(this, p.x * T + T / 2, p.y * T + T / 2 + 6, p.art ? session.tex(p.art) : undefined, T * 0.8) }));
    this.obstacles = (m.obstacles ?? []).map((o) => drawObstacle(this, o, T, !!g.flags[o.flag]));
    // 自己一直響的警鐘（漁港）：越靠近越大聲，頭上冒「噹」；過場、對話中不響
    if (m.bell && !(m.bell.until && g.flags[m.bell.until])) {
      const b = m.bell;
      this.time.addEvent({ delay: b.every, loop: true, callback: () => {
        if (this.cutsceneOn || (b.until && session.game.flags[b.until])) return;
        const dist = Math.hypot(this.hero.tx - b.x, this.hero.ty - b.y);
        sfx(this, 'alarm', Math.max(0.25, Math.min(1, 1.6 - dist / 14)));
        this.dong(b.x, b.y);
      } });
    }
    if (session.debugGrid) this.drawGrid();
    // 雲影用自己的亂數（照地圖和進度固定），不動到遊戲的亂數：遇敵、戰鬥照樣重現得了
    let seed = [...m.id].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) >>> 0;
    const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
    const weather = weatherFor(g.flags, m.id);
    this.clouds = new CloudShadows(this, weather, mw, mh, rand);
    // 第二天的海邊下細雨：整張地圖都下，雨絲在人物和地圖上面、對話框下面
    if (weather.rain) startRain(this, { x0: -80, x1: mw, top: -40, bottom: mh }, new Phaser.Geom.Rectangle(-9999, -9999, 1, 1), 8000, { alpha: weather.rain, quantity: 2, frequency: 14 });

    for (const def of m.npcs ?? []) if (npcShown(def, g)) this.npcs.push(this.makeNpc(def));
    // 同一件事佔兩格的（小貨車、燈塔的椅子）合成一個泡泡，放在中間（v1.1.4 截圖：小貨車上冒兩個「…」）
    const spots: { x: number; y: number; script: string; tiles: [number, number][]; range: number }[] = [];
    for (const it of (m.interactions ?? []).filter((q) => q.hint)) {
      const same = spots.find((sp) => sp.script === it.script && sp.tiles.some(([x, y]) => Math.abs(x - it.x) + Math.abs(y - it.y) === 1));
      if (same) same.tiles.push([it.x, it.y]);
      else spots.push({ x: it.x, y: it.y, script: it.script ?? `${it.x},${it.y}`, tiles: [[it.x, it.y]], range: it.hintRange ?? 2 });
    }
    this.spotBubbles = spots.map((sp) => {
      const cx = sp.tiles.reduce((a, t) => a + t[0], 0) / sp.tiles.length, top = Math.min(...sp.tiles.map((t) => t[1]));
      return { x: sp.x, y: sp.y, tiles: sp.tiles, range: sp.range, g: makeBubble(this, session.theme, cx * T + T / 2, top * T + 6).setDepth(9000) };
    });
    this.hero = this.makeWalker('hero', g.x, g.y, g.facing);
    // 橘貓跟在後面一格（那格不能走就疊在主角腳邊）
    const back = DIRS[g.facing];
    const cx = g.x - back.dx, cy = g.y - back.dy;
    const catOk = m.legend[m.rows[cy]?.[cx]]?.walk && !this.occupied(cx, cy);
    this.cat = this.makeWalker('cat', catOk ? cx : g.x, catOk ? cy : g.y, g.facing);
    const nudge = this.catNudge(this.cat.tx, this.cat.ty);
    if (nudge) this.place(this.cat, this.cat.sprite.x + nudge, this.cat.sprite.y);
    // 燈塔裡（v1.0）：小風帶路、三樓的陣風
    if (m.guide && !(m.guide.until && g.flags[m.guide.until])) {
      // 從離主角最近的路標開始：在樓上存檔、讀檔回來，小風不會跑回一樓（v1.0 Codex review）
      const pts = m.guide.points;
      const near = pts.reduce((bi, [px, py], i) => (Math.abs(px - g.x) + Math.abs(py - g.y) < Math.abs(pts[bi][0] - g.x) + Math.abs(pts[bi][1] - g.y) ? i : bi), 0);
      this.guide = new Guide(this, T, pts, 3, near);
      this.guide.update(g.x, g.y);
    }
    if (m.gusts && !(m.gusts.until && g.flags[m.gusts.until])) {
      const gd = m.gusts;
      this.gusts = new Gusts(this, T, gd, {
        hero: () => [this.hero.tx, this.hero.ty],
        idle: () => !this.busy && !this.dialog.isOpen && !this.menus.open && !this.cutsceneOn,
        on: () => (!gd.from || !!session.game.flags[gd.from]) && !(gd.until && session.game.flags[gd.until]),
        push: (n, still) => this.pushHero(n, still),
      });
    }

    splitCameras(this);
    this.cameras.main.startFollow(this.hero.sprite, true, 0.2, 0.2, 0, 30);
    this.cameras.main.setRoundPixels(session.set.pixelArt);
    this.dialog = new DialogBox(this, session.theme);
    this.dialog.chooseTop = (lines) => this.dialogOnTop(lines);
    this.menus = new MenuStack(this, session.theme);
    this.layout();
    this.scale.on('resize', this.layout, this);
    // 切到別的 app、鎖螢幕、關分頁：在地圖上自由走的時候先存一次（遊戲 UX 檢查 SV2，12/06：之前每走 8 步才存，
    // 切走被瀏覽器收掉就回到幾步前）。劇情、選單進行中不存，免得存到一半的狀態。
    const onHide = (e: Event) => {
      if ((e.type === 'pagehide' || document.visibilityState === 'hidden') && !this.busy && !this.menus.open && !this.dialog.isOpen) { this.stepsSinceSave = 0; saveGame(); }
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onHide);
    this.events.once('shutdown', () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onHide);
      document.documentElement.classList.remove('talking'); this.talkingCls = false;
      setBackLabel(false);
      this.scale.off('resize', this.layout, this);
      // 送別的畫面、插畫卡掛在場景上的監聽（每格重畫線、畫面大小改變）：腳本換地圖、進片尾時不一定有收，這裡一定收（v1.0 Codex review）
      this.sendoff?.destroy();
      this.sendoff = undefined;
      this.card?.dispose();
      this.menus.closeAll();
      // 說話聲是整個遊戲共用的聲音：講到一半換場景（開戰）不會自己停（v1.1 Codex review）
      voice.stop();
      takePressed();
      // 快取一起清：場景重開不會重跑欄位的初始值，回來時面對同一個人、字一樣就不會再寫上去
      setActionLabel(null); this.actLabel = null;
    });
    // 12/04 全套自動試玩抓到：打完阿明連按確認，最後一下落在回地圖的那一刻，把「上了電視」那句直接跳掉。玩家連按也會這樣。
    // 用遊戲迴圈的時間：場景重開時 this.time.now 還停在上次離開的時候（戰鬥前），拿來算會早就過期
    this.inputGraceUntil = this.game.loop.time + (d.fromBattle ? 400 : 250);
    if (!reducedMotion()) {
      const dim = !!session.map.dim;
      const [r, g, b] = d.fromBattle ? rgbOf(wipeColor(session.theme.panel, dim)) : [0, 0, 0];
      this.cameras.main.fadeIn(d.fromBattle && dim ? 400 : 250, r, g, b);
    }
    // 送它回去以後到颱風夜結束：送別的配樂接著放（回到村子不換回白天的村子曲）
    const g0 = session.game.flags;
    music.play(this, g0.sent_off && !g0.storm_night ? 'bgm_sendoff' : m.bgm);
    ambience.set(this, ambienceFor(g0, m.id));
    music.prefetch(this, 'bgm_battle');

    if (d.arrive) this.banner(m.name);
    else if (d.resumed && !g.pending) this.resumeNote();
    // 高草叢每隔幾秒自己晃一下（v0.5 盲測 Codex：遇敵的高草叢跟林子邊緣都是深綠，分不出哪叢會遇到島獸）
    this.time.addEvent({ delay: 2400, loop: true, callback: () => this.ambientRustle() });
    if (d.afterCredits) void this.afterCredits();
    else if (d.rescued) void this.rescued(d.rescued, d.message ?? []);
    else if (g.pending) void this.run(g.pending, d.message);
    else if (d.message) void this.sayThenFree(d.message);
    else if (!g.flags.introSeen) void this.run('intro');
  }

  // ---------- 版面 ----------
  /** 畫布比地圖寬（手機橫放）時，讓地圖置中；不然鏡頭跟著主角捲動。 */
  private layout() {
    const m = session.map, T = m.tileSize;
    const mw = m.width * T, mh = m.height * T;
    // 地圖鏡頭拉近 z 倍：看得到的地圖範圍是畫面大小除以 z
    const z = mapZoom(this, T);
    this.cameras.main.setZoom(RES * z);
    const { width, height } = viewSize(this);
    const W = width / z, H = height / z;
    const bx = mw < W ? (mw - W) / 2 : 0, by = mh < H ? (mh - H) / 2 : 0;
    // 手機：鏡頭可以多捲出地圖邊一點（左右各約兩格、下面兩格），走到地圖角落時主角、車子不會躲在方向鍵、A／B 下面
    // （v1.0 盲測：到漁港時主角和阿伯的小貨車整台在方向鍵底下）。多出來的地方是深色，大半被按鈕蓋住
    const touch = document.documentElement.classList.contains('touch');
    const px = touch && mw >= W ? T * 2.2 : 0, pb = touch && mh >= H ? T * 2 : 0;
    this.cameras.main.setBounds(bx - px, by, Math.max(mw, W) + px * 2, Math.max(mh, H) + pb);
    this.dialog.relayout();
    this.menus.relayout();
    for (const p of this.panels) p.relayout();
    // 鏡頭的可視範圍要等下一格才更新
    this.time.delayedCall(60, () => this.dialog.recheckTop());
  }

  /** 「繼續」進來時，左上角顯示「接下來」那句，幾秒後收起來；打開選單就先收掉（選單裡有同一句）。
   *  v1.1.13 盲測 Codex：放下手機回來，能不能立刻想起要去哪，決定會不會走到燈塔；那句原本只在選單裡 */
  private resumeNote() {
    const line = goal(session.game, session.map.id);
    if (!line) return;
    const b = bottomBand(this);
    const n = new NotePanel(this, session.theme, 16, 16, Math.min(560, b.right - 260 - 32), [`接下來：${line}`]);
    this.panels.push(n);
    this.resumeText = line;
    announce(`接下來：${line}`); // 螢幕閱讀器也唸一次（Codex review v1.1.14）
    const drop = () => {
      this.dropResumeNote = undefined;
      if (!this.panels.includes(n)) return;
      n.destroy(); this.panels = this.panels.filter((x) => x !== n); this.resumeText = null;
    };
    this.dropResumeNote = drop;
    this.time.delayedCall(5000, drop);
  }
  private dropResumeNote?: () => void;
  /** 測試用：左上角「接下來」現在寫什麼（收起來是 null） */
  private resumeText: string | null = null;

  /** 換地圖時左上角顯示地名，一下子就收起來 */
  private banner(name: string) {
    const p = new InfoPanel(this, session.theme, { x: 16, y: 16, w: 48 + name.length * 26, h: 56 }).set(name);
    this.panels.push(p);
    this.time.delayedCall(1800, () => { p.destroy(); this.panels = this.panels.filter((x) => x !== p); });
  }

  // ---------- 人物 ----------
  private makeWalker(prefix: 'hero' | 'cat', tx: number, ty: number, facing: Dir): Walker {
    const T = session.map.tileSize;
    const shadow = this.makeShadow(0, 0, prefix === 'hero' ? 34 : 30);
    const sprite = this.add.image(0, 0, session.tex(`${prefix}_front`)).setOrigin(0.5, 1);
    const feet = GRASS_BANDS.map(() => this.add.image(0, 0, sprite.texture.key).setVisible(false));
    const w: Walker = { sprite, shadow, feet, grass: false, tx, ty, facing, moving: false, phase: 0, frame: 0, still: 0, bob: 0, prefix, baseY: 0 };
    this.warmWalkArt(prefix);
    this.place(w, tx * T + T / 2, ty * T + T - 4);
    this.applyFacing(w);
    return w;
  }

  /**
   * 高草叢蓋住腳：圖切成上下兩段，上段照常畫，下面四分之一變淡，影子不畫（RPG 常見的做法）。
   * 每一格畫面都跟著主圖的位置、彈跳、翻面同步。
   */
  private syncGrass(w: Walker) {
    const img = w.sprite;
    w.shadow.setVisible(!w.grass);
    if (!w.grass) {
      if (img.isCropped) img.setCrop();
      for (const f of w.feet) f.setVisible(false);
      return;
    }
    const W = img.frame.width, H = img.frame.height;
    const cut = Math.round(H * GRASS_CUT);
    img.setCrop(0, 0, W, H - cut);
    GRASS_BANDS.forEach((b, i) => {
      const top = H - cut + Math.round(cut * b.from), bottom = H - cut + Math.round(cut * b.to);
      const f = w.feet[i];
      if (f.texture.key !== img.texture.key || f.frame.name !== img.frame.name) f.setTexture(img.texture.key, img.frame.name);
      f.setFlipX(img.flipX).setOrigin(img.originX, img.originY)
        .setPosition(img.x, img.y).setScale(img.scaleX, img.scaleY).setRotation(img.rotation)
        .setAlpha(b.alpha).setVisible(true)
        .setCrop(0, top, W, bottom - top);
      // Phaser 每次 setDepth 都會排一次整個畫面，深度一樣就不設（12/04 Codex review）
      if (f.depth !== img.depth) f.setDepth(img.depth);
    });
  }

  /** 前景：主角、阿橘、村民走到電線桿、樹冠後面時，被擋住的部分不畫 */
  private syncOcclusion() {
    if (!this.occ.size) return;
    const T = session.map.tileSize;
    const apply = (img: Phaser.GameObjects.Image, extra: Phaser.GameObjects.Image[] = []) => {
      const left = (img.x - img.displayWidth * img.originX) / T, top = (img.y - img.displayHeight * img.originY) / T;
      const hits = occludersCovering(session.map, left, left + img.displayWidth / T, top, img.depth / T);
      // 同時被兩塊蓋到很少見：取最前面（base 最大）那塊
      const o = hits.length ? hits.reduce((a, b) => (b.base > a.base ? b : a)) : undefined;
      const mask = o && this.occ.get(o);
      for (const g of [img, ...extra]) {
        if (mask) { if (g.mask !== mask) g.setMask(mask); } else if (g.mask) g.clearMask();
      }
    };
    if (this.hero) apply(this.hero.sprite, this.hero.feet);
    if (this.cat) apply(this.cat.sprite, this.cat.feet);
    // 隔天早上跑來跑去的島獸也會被電線桿這些前景擋住（Codex review v1.1.14：旺來仔畫在電線桿上面）
    if (this.partner?.active) apply(this.partner);
    if (this.homeMon?.active && this.homeMon !== this.partner) apply(this.homeMon);
    for (const n of this.npcs) apply(n.sprite);
  }

  /**
   * 阿橘在主角正後方（主角往下走時在上面一格，或疊在同一格）會整隻被主角擋住，只露出兩隻耳朵，
   * 看起來像主角帽子上的耳朵。這時往右偏一點，露出半個身體（docs/research/mobile_readability.md 第三節第 6 項）。
   */
  /** 阿橘停在主角正後方（北邊一格）時往旁邊挪：原本挪 14，臉剛好從主角肩膀旁冒出來，像背著半隻貓（v1.0 盲測 Codex）。
   *  改成挪到側後方、整隻看得到（主角、阿橘各約 0.8 格寬）；旁邊那格能走才挪，兩邊都不能走就躲在後面。 */
  private catNudge(tx: number, ty: number) {
    const h = this.hero;
    if (!h || tx !== h.tx || (ty !== h.ty - 1 && ty !== h.ty)) return 0;
    const T = session.map.tileSize, m = session.map;
    const side = isWalkable(m, tx + 1, ty) ? 1 : isWalkable(m, tx - 1, ty) ? -1 : 0;
    return side * Math.round(T * 0.8);
  }

  /**
   * 換人物的圖。有描邊（?look=c、d）就換成描邊版：邊寬 2 個設計單位，換算成原圖像素是 2 ÷ 縮放。
   * 描邊版四邊各多 r 像素，原點往下挪 r，腳還是踩在同一個位置。
   */
  private setArt(img: Phaser.GameObjects.Image, key: string, scale: number) {
    if (!OUTLINE || session.set.pixelArt) { img.setTexture(key).setScale(scale); return; }
    const r = Math.max(1, Math.round(2 / scale));
    img.setTexture(outlinedKey(this, key, r)).setScale(scale);
    img.setOrigin(0.5, 1 - r / img.height);
  }

  /** 腳下的影子。有描邊時加大、加深（34×10、18% → 42×14、38%），人物比較像站在地上。 */
  private makeShadow(x: number, y: number, w: number) {
    return OUTLINE && !session.set.pixelArt
      ? this.add.ellipse(x, y, w + 8, 14, 0x1e140a, 0.38)
      : this.add.ellipse(x, y, w, 10, 0x000000, 0.18);
  }

  /**
   * 地圖四邊的補邊（畫面比地圖寬、手機鏡頭多捲出兩格時看得到），不會留黑邊。
   * 貼著地圖邊的 EDGE_TILES 格只用最外面那一格來回鏡像，再往外才接整張地圖的鏡像：整張鏡像會把邊邊附近的東西複製一份
   * （v1.1.3 盲測 Codex：漁港燈塔右邊「又一座一樣的鐘架」；茶園下面也會多一台小貨車）。
   * 補邊大半在按鈕底下，畫成一半解析度省記憶體（iPhone）。
   */
  private drawMapMargins(mapKey: string, mw: number, mh: number, T: number) {
    const N = EDGE_TILES, q = 0.5;
    const img = this.textures.get(mapKey).getSourceImage() as CanvasImageSource & { width: number; height: number };
    const sw = img.width / mw * T;              // 圖檔裡一格幾像素
    const cw = Math.max(1, Math.round(sw * q)); // 補邊畫布裡一格幾像素（整數，格子之間不留縫）
    const make = (key: string, w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) => {
      if (this.textures.exists(key)) this.textures.remove(key);
      const ct = this.textures.createCanvas(key, w, h);
      if (!ct) return null;
      draw(ct.context); ct.refresh();
      return key;
    };
    // 最外圈那一排（一欄）的格子，換掉只出現一兩格、又不能走的東西（停在邊上的小貨車）：用這條邊上最常見的那種格子補。
    // 路、草這種走得進去的照舊延伸出去，看起來像接到地圖外面
    const m = session.map, rows = m.rows, gw = rows[0].length, gh = rows.length;
    const pick = (chars: string[]) => {
      const cnt = new Map<string, number>();
      for (const ch of chars) cnt.set(ch, (cnt.get(ch) ?? 0) + 1);
      const mode = [...cnt].sort((a, b) => b[1] - a[1])[0][0];
      return chars.map((ch, i) => {
        if (m.legend[ch]?.walk || (cnt.get(ch) ?? 0) >= 3) return i;
        // 挑兩邊也是同一種的那格：緊貼著車的那格邊上會沾到車身幾個像素
        const clean = (j: number) => chars[j] === mode && (chars[j - 1] ?? mode) === mode && (chars[j + 1] ?? mode) === mode;
        for (const ok of [clean, (j: number) => chars[j] === mode]) {
          for (let d = 1; d < chars.length; d++) {
            if (i - d >= 0 && ok(i - d)) return i - d;
            if (i + d < chars.length && ok(i + d)) return i + d;
          }
        }
        return i;
      });
    };
    const tile = (c: CanvasRenderingContext2D, sx: number, sy: number, dx: number, dy: number, flipX: boolean, flipY: boolean) => {
      c.save();
      c.translate(dx + (flipX ? cw : 0), dy + (flipY ? cw : 0));
      c.scale(flipX ? -1 : 1, flipY ? -1 : 1);
      c.drawImage(img, sx, sy, sw, sw, 0, 0, cw, cw);
      c.restore();
    };
    // 左右：畫布從左到右排 N 格；離地圖邊第 i 格（0 = 貼著）i 是偶數時翻面，接縫兩邊都是同一條邊
    const side = (key: string, col: number, right: boolean) => {
      const src = pick(rows.map((r) => r[col]));
      return make(key, cw * N, cw * gh, (c) => {
        for (let j = 0; j < N; j++) {
          const i = right ? j : N - 1 - j;
          for (let y = 0; y < gh; y++) tile(c, col * sw, src[y] * sw, j * cw, y * cw, i % 2 === 0, false);
        }
      });
    };
    const band = (key: string, row: number, bottom: boolean) => {
      const src = pick([...rows[row]]);
      return make(key, cw * gw, cw * N, (c) => {
        for (let j = 0; j < N; j++) {
          const i = bottom ? j : N - 1 - j;
          for (let x = 0; x < gw; x++) tile(c, src[x] * sw, row * sw, x * cw, j * cw, false, i % 2 === 0);
        }
      });
    };
    const E = N * T;
    const r = side('edge_right', gw - 1, true), l = side('edge_left', 0, false);
    const b = band('edge_bottom', gh - 1, true), t = band('edge_top', 0, false);
    if (r) this.add.image(mw, 0, r).setOrigin(0, 0).setDepth(0).setDisplaySize(E, mh);
    if (l) this.add.image(0, 0, l).setOrigin(1, 0).setDepth(0).setDisplaySize(E, mh);
    if (b) this.add.image(0, mh, b).setOrigin(0, 0).setDepth(0).setDisplaySize(mw, E);
    if (t) this.add.image(0, 0, t).setOrigin(0, 1).setDepth(0).setDisplaySize(mw, E);
    // 再往外：整張地圖的鏡像（畫面比地圖寬很多時才看得到）
    this.add.image(-E, 0, mapKey).setOrigin(1, 0).setFlipX(true).setDepth(0).setDisplaySize(mw, mh);
    this.add.image(mw + E, 0, mapKey).setOrigin(0, 0).setFlipX(true).setDepth(0).setDisplaySize(mw, mh);
    this.add.image(0, -E, mapKey).setOrigin(0, 1).setFlipY(true).setDepth(0).setDisplaySize(mw, mh);
    this.add.image(0, mh + E, mapKey).setOrigin(0, 0).setFlipY(true).setDepth(0).setDisplaySize(mw, mh);
  }

  private makeNpc(def: NpcDef): Npc {
    const T = session.map.tileSize;
    const g = session.game;
    let at = npcPlace(def, g.flags);
    // 要換的位置剛好站著主角（例：從阿明背後挑戰）：先留在原地，主角走開後再換過去（settleNpcs）
    if (at.x === g.x && at.y === g.y) at = def;
    const want = session.tex(def.sprite);
    const key = this.textures.exists(want) ? want : session.tex('hero_front');
    const sprite = this.add.image(at.x * T + T / 2, at.y * T + T - 4, key).setOrigin(0.5, 1);
    // 村民的圖存成 2 倍，縮一半；用別的圖（例如島獸）當村民時照 height 縮
    this.setArt(sprite, key, def.height ? def.height / sprite.height : session.set.hiDpi ? 0.5 : 1);
    if (key !== want) sprite.setTint(0xa0a0ff); // 圖還沒做好：先用藍色的主角代替
    const shadow = this.makeShadow(sprite.x, sprite.y - 2, 34);
    sprite.setDepth(sprite.y);
    shadow.setDepth(sprite.y - 1);
    const bubble = makeBubble(this, session.theme, sprite.x, sprite.y - sprite.displayHeight - 2).setDepth(9000);
    return { def, sprite, shadow, bubble, x: at.x, y: at.y, facing: at.facing };
  }

  private occupied(x: number, y: number) {
    return this.npcs.some((n) => n.x === x && n.y === y) || !!obstacleAt(session.map, session.game.flags, x, y);
  }

  private place(w: Walker, x: number, y: number) {
    const T = session.map.tileSize;
    w.baseY = y;
    w.bob = 0;
    w.sprite.setPosition(x, y);
    w.shadow.setPosition(x, y - 2);
    w.sprite.setDepth(y);
    w.shadow.setDepth(y - 1);
    // 腳在格子底邊往上 4，走過格子中線才算換格：走進草叢走到一半，腳才被蓋住
    const gx = Math.floor(x / T), gy = Math.floor((y + 4 - T / 2) / T);
    w.grass = isEncounterTile(session.map, gx, gy);
    // 走進一格高草叢：草晃一下（站著不動、讀檔放到草叢裡不算）
    const key = `${session.map.id}:${gx},${gy}`;
    if (w.grass && w.moving && w.rustled !== key) {
      rustle(this, x, y, w.prefix === 'hero' ? 1 : 0.75);
      this.rustleCount++;
    }
    w.rustled = w.grass ? key : undefined;
  }

  /** 這個方向、這一格的圖。走路的圖（_w1–_w3）只有正式素材有，畫風實測那幾套沒有就用站姿 */
  private walkerKey(w: Walker) {
    const view = w.facing === 'up' ? 'back' : w.facing === 'down' ? 'front' : 'side';
    const name = `${w.prefix}_${view}`, base = session.tex(name);
    if (w.frame === 0) return base;
    const k = session.tex(`${name}_w${w.frame}`);
    // 站姿是這套自己的、走路圖卻是正式版的：不要混（像素站姿跟水彩走路圖大小差一倍，v1.1 Codex review）
    if ((base !== name) !== (k !== `${name}_w${w.frame}`)) return base;
    return this.textures.exists(k) ? k : base;
  }

  /** 地圖底圖是正式版那張（颱風準備的貼圖、前景都是從它切下來的） */
  private get officialMap() {
    const n = session.map.art.map;
    return session.tex(n) === n && !session.set.pixelArt;
  }

  /** 描邊版第一次用到才畫，走到一半才畫會頓一下：建人物時先把每個方向、每一格都畫好 */
  private warmWalkArt(prefix: 'hero' | 'cat') {
    if (!OUTLINE || session.set.pixelArt) return;
    const r = Math.max(1, Math.round(2 / (session.set.hiDpi ? 0.5 : 1)));
    for (const v of ['front', 'side', 'back']) {
      for (const f of ['', '_w1', '_w2', '_w3']) {
        const k = session.tex(`${prefix}_${v}${f}`);
        if (this.textures.exists(k)) outlinedKey(this, k, r);
      }
    }
  }

  private applyFacing(w: Walker) {
    this.setArt(w.sprite, this.walkerKey(w), session.set.hiDpi ? 0.5 : 1);
    // 側面圖畫的是朝右，往左走就翻過來
    w.sprite.setFlipX(w.facing === 'left');
  }

  private walk(w: Walker, tx: number, ty: number, facing: Dir, done?: () => void) {
    const T = session.map.tileSize;
    w.facing = facing;
    this.applyFacing(w);
    w.moving = true;
    const from = { x: w.sprite.x, y: w.sprite.y };
    const to = { x: tx * T + T / 2 + (w.prefix === 'cat' ? this.catNudge(tx, ty) : 0), y: ty * T + T - 4 };
    w.tx = tx; w.ty = ty;
    this.tweens.addCounter({
      from: 0, to: 1, duration: STEP_MS,
      onUpdate: (tw) => {
        const p = tw.getValue() ?? 0;
        this.place(w, from.x + (to.x - from.x) * p, from.y + (to.y - from.y) * p);
      },
      onComplete: () => { w.moving = false; done?.(); },
    });
  }

  private turnHero(dir: Dir) {
    this.hero.facing = dir;
    this.applyFacing(this.hero);
    session.game.facing = dir;
  }

  // ---------- 每一格 ----------
  update(t: number, dt: number) {
    if (this.loadFailed) { if (takePressed().includes('confirm')) this.retryLoad(); return; }
    // 講話時方向鍵淡下去（style.css 的 html.talking）；有選擇題要用方向鍵就亮回來
    const talking = this.dialog.isOpen && !this.menus.open;
    if (talking !== this.talkingCls) { this.talkingCls = talking; document.documentElement.classList.toggle('talking', talking); }
    setBackLabel(this.menus.open && !this.dialog.isOpen);
    const keys = takePressed();
    if (t < this.inputGraceUntil) keys.length = 0;
    this.animate(this.hero, dt);
    this.animate(this.cat, dt);
    this.syncOcclusion();
    this.clouds.update(dt);
    session.game.playSeconds += dt / 1000;
    this.updateHints();
    if (this.dialog.isOpen) {
      this.dialog.handle(keys);
      this.dialog.update(dt);
      return;
    }
    if (this.menus.open) { this.menus.handle(keys); return; }
    if (this.sendoff?.waiting) { if (keys.includes('confirm')) this.sendoff.pull(); return; }
    if (this.busy || this.hero.moving) return;
    if (keys.includes('cancel')) { void this.pauseMenu(); return; }
    if (keys.includes('confirm') && this.interact()) return;
    const dir = heldDir();
    if (dir) this.tryStep(dir);
  }

  private pickupAt(x: number, y: number) {
    return this.pickups.find((p) => p.def.x === x && p.def.y === y && !session.game.flags[p.def.id]);
  }

  /** 攤開一張作業、說幾句話，看完收起來；地上那張紙（如果在這張地圖）拿走 */
  private async showPage(id: string, lines: string[]) {
    const pg = data().pages.get(id);
    if (!pg) { await this.dialog.show(lines); return; }
    const i = this.pickups.findIndex((p) => p.def.id === id);
    if (i >= 0) { this.pickups[i].sprite.destroy(); this.pickups.splice(i, 1); }
    this.fallen?.destroy(); this.fallen = undefined;
    const first5 = pg.swirl === 5 && !session.game.flags.page5_drawn;
    const close = openPage(this, session.theme, pg);
    this.pageOpen = id;
    // 紙上的字只畫在畫面上：先唸題目和小孩寫的那句（12/04 Codex review）
    announce(`我的家鄉（${pg.n}）${pg.title}。` + (kidLine(pg.id) ? `紙上寫著：${kidLine(pg.id)}` : '')
      + (first5 ? '右上角有一個小漩渦，還差一筆。它自己把最後一筆補上，揮了揮手，轉一圈，離開了紙。' : ''));
    // 第五張第一次攤開：先安靜地看漩渦補完最後一筆、離開，再出字
    await close.drawn;
    await this.dialog.show(lines);
    close();
    this.pageOpen = null;
  }

  /** 開場：怪風把作業吹走（src/ui/wind.ts）。作業堆在主角面前那格，第一張落到地上那張紙的位置 */
  private async windCutscene() {
    const T = session.map.tileSize;
    const d = DIRS[this.hero.facing];
    const pile = { x: (this.hero.tx + d.dx) * T + T / 2, y: (this.hero.ty + d.dy) * T + T / 2 - 6 };
    const first = this.pickups.find((p) => p.def.id === 'page1');
    first?.sprite.setVisible(false);
    // 過場沒有字：螢幕閱讀器先唸一句發生什麼事
    announce('一陣會轉圈的怪風從田那邊捲過來，把你攤在門口的暑假作業吹上天。大部分飛走了，一張落在左下方的草叢旁邊。');
    // 等畫面從黑色淡入完、再多等一下（剛進地圖的頭幾格可能會卡），不然怪風一出場就被黑幕蓋住
    const cam = this.cameras.main;
    if (cam.fadeEffect.isRunning) await new Promise<void>((r) => cam.once(Phaser.Cameras.Scene2D.Events.FADE_IN_COMPLETE, () => r()));
    await new Promise<void>((r) => this.time.delayedCall(300, r));
    this.cutsceneOn = 'wind';
    await playWind(this, {
      pile, T, fromX: Math.max(T, pile.x - 8 * T),
      landing: first ? { x: first.sprite.x, y: first.sprite.y, show: () => first.sprite.setVisible(true) } : undefined,
      onNear: () => { void this.emote('cat', 'surprise', 800); },
      onLift: () => { void this.emote('hero', 'surprise', 800); },
    });
    this.cutsceneOn = null;
    if (first && !reducedMotion()) await this.lookAt(first.sprite.x, first.sprite.y);
  }

  /** 草叢裡露出島獸的葉子（撿到第一張作業之後）：最近的高草叢沙沙動、冒出一撮鳳梨葉又縮回去，阿橘嚇一跳。沒有字。
   *  v0.3 盲測（Codex）：新手看得出哪裡草比較高，卻不知道那是可以走進去找島獸的地方。 */
  private async peekCutscene() {
    const m = session.map, T = m.tileSize, hx = this.hero.tx, hy = this.hero.ty;
    let best: { x: number; y: number } | null = null, bd = Infinity;
    m.rows.forEach((row, y) => [...row].forEach((_, x) => {
      const d = Math.abs(x - hx) + Math.abs(y - hy);
      if (d >= 2 && d < bd && d <= 6 && isEncounterTile(m, x, y)) { bd = d; best = { x, y }; }
    }));
    if (!best) return;
    const { x: gx, y: gy } = best as { x: number; y: number };
    this.cutsceneOn = 'peek';
    announce('旁邊的高草叢沙沙動了一下，冒出一撮尖尖的葉子和一雙眼睛，又縮回去了。');
    const cx = gx * T + T / 2, foot = gy * T + T - 4;
    if (reducedMotion()) {
      await this.emote('cat', 'surprise', 800);
      this.cutsceneOn = null;
      return;
    }
    const wait = (ms: number) => new Promise<void>((r) => this.time.delayedCall(ms, r));
    // 葉子：旺來仔正面圖只露出頭頂那一段，從草線底下冒上來（每一格重新裁，草線以下不畫）
    const img = this.add.image(cx, 0, session.tex('wanglai_front')).setOrigin(0.5, 0).setDepth(foot - 1);
    const sc = (T * 1.15) / img.width;
    img.setScale(sc);
    const line = foot - T * 0.55, H = img.height;
    const show = 0.68; // 露出圖的上面不到七成：葉子和一雙眼睛（只露葉子像一撮黃草，看不出是島獸）
    // 遮罩：草線以上才看得到，草線是一排鋸齒（草尖），鋸齒裡露出的是地圖本身的草，顏色自然對得上。
    // 先試過直接裁成一條直線（很假）、前面補畫一排草（顏色對不上、像一塊深色方塊），都不好。
    const mg = this.make.graphics({}, false);
    const pts: Phaser.Types.Math.Vector2Like[] = [{ x: cx - T, y: line - T * 2 }, { x: cx + T, y: line - T * 2 }, { x: cx + T, y: line }];
    for (let i = 0; i <= 12; i++) {
      const x = cx + T - (i * 2 * T) / 12, lean = (((i * 5) % 3) - 1) * T / 30;
      pts.push({ x: x + T / 24 + lean, y: line - (5 + ((i * 7) % 5) * 3) }, { x: x + ((i * 3) % 2) * 2, y: line + 2 });
    }
    pts.push({ x: cx - T, y: line });
    mg.fillStyle(0xffffff).fillPoints(pts, true);
    img.setMask(mg.createGeometryMask());
    const clip = () => img.setVisible(img.y < line);
    img.setY(line); clip();
    rustle(this, cx, foot, 1.15);
    sfx(this, 'peek');
    await wait(160);
    await new Promise<void>((r) => this.tweens.add({ targets: img, y: line - H * sc * show, duration: 240, ease: 'Back.out', onUpdate: clip, onComplete: () => r() }));
    void this.emote('cat', 'surprise', 800);
    // 左右張望一下
    await new Promise<void>((r) => this.tweens.add({ targets: img, x: cx + 3, duration: 110, yoyo: true, repeat: 2, ease: 'Sine.inOut', onComplete: () => r() }));
    await wait(220);
    await new Promise<void>((r) => this.tweens.add({ targets: img, y: line + 2, duration: 200, ease: 'Quad.in', onUpdate: clip, onComplete: () => r() }));
    rustle(this, cx, foot, 0.9);
    img.clearMask(true);
    img.destroy();
    mg.destroy();
    await wait(250);
    this.cutsceneOn = null;
  }

  /**
   * 第一次走上廟埕的橋：風吹仔從大榕樹那邊（右上）飛過來，拖著一段斷掉的線，在上空繞一圈、跟著風飛走。
   * v1.1.25 盲測 Gemini、Codex D12：風吹仔到燈塔送它回去才第一次出現，解線送傘時還沒感情。
   * 榕樹上本來就綁著那段斷掉的線（banyan_plain），島獸之家也寫「從廟埕飛走的風箏」：這裡讓玩家親眼看到它飛走。
   */
  private async kiteFlyby() {
    const key = session.tex('kite_front');
    if (!this.textures.exists(key)) return;
    this.cutsceneOn = 'kite';
    announce('一隻風吹仔從大榕樹那邊飛過來，身上拖著一段斷掉的線，在廟埕上空繞了一圈，跟著風飛走了。');
    const { width: W, height: H } = viewSize(this);
    const k = this.add.image(W + 80, H * 0.22, key).setScrollFactor(0).setDepth(8800);
    // 照畫面高度放大：固定 84 在手機上太小，看不出是風箏（12/09 手機截圖）
    const kh = Math.round(H * 0.2);
    k.setScale(kh / k.height);
    // 斷掉的線：從風吹仔下面拖出來，往飛來的反方向飄、尾巴晃（不是綁著的，所以沒有另一頭）
    const line = this.add.graphics().setScrollFactor(0).setDepth(8799);
    let back = 1; // 線往哪邊拖：往左飛時拖在右邊
    const draw = () => {
      const x0 = k.x, y0 = k.y + k.displayHeight * 0.42, now = this.time.now;
      line.clear().lineStyle(3, 0x5a4632, 0.9).beginPath().moveTo(x0, y0);
      for (let i = 1; i <= 14; i++) {
        const t = i / 14;
        line.lineTo(x0 + back * t * kh * 0.7 + Math.sin(now * 0.007 + t * 5) * kh * 0.08 * t, y0 + t * kh * 0.95);
      }
      line.strokePath();
    };
    const done = () => { line.destroy(); k.destroy(); this.cutsceneOn = null; };
    if (reducedMotion()) {
      // 減少動態：停在上方一下就淡掉，線不晃
      k.setPosition(W * 0.5, H * 0.2);
      draw();
      await this.emote('cat', 'surprise', 800);
      await new Promise<void>((r) => this.time.delayedCall(900, r));
      done();
      return;
    }
    sfx(this, 'throw', 0.4);
    // 右上進來、在廟埕上空繞一圈、往左上飛走
    const path = new Phaser.Curves.Spline([
      // 風吹仔高 0.2H：繞圈最高點放在 0.14H，頭才不會被畫面上緣切掉（12/09 手機截圖）
      W + 80, H * 0.26, W * 0.74, H * 0.18, W * 0.55, H * 0.31, W * 0.38, H * 0.21,
      W * 0.5, H * 0.14, W * 0.63, H * 0.22, W * 0.42, H * 0.17, W * 0.18, H * 0.1, -110, H * 0.04,
    ]);
    const p = { v: 0 }, at = new Phaser.Math.Vector2();
    let surprised = false;
    await new Promise<void>((r) => this.tweens.add({
      targets: p, v: 1, duration: 4200, ease: 'Sine.inOut',
      onUpdate: () => {
        const px = k.x;
        path.getPoint(p.v, at);
        k.setPosition(at.x, at.y);
        const dx = at.x - px;
        if (Math.abs(dx) > 0.3) back += ((dx < 0 ? 1 : -1) - back) * 0.08;
        k.setAngle(Phaser.Math.Clamp(dx * 2.2, -16, 16) + Math.sin(this.time.now * 0.006) * 5);
        draw();
        if (!surprised && p.v > 0.2) { surprised = true; void this.emote('cat', 'surprise', 900); }
      },
      onComplete: () => r(),
    }));
    done();
  }

  /** 三張作業並排看（第三張之後）：漩渦一張一張浮出來，只講一句，讓玩家自己看出它一直跟著 */
  private async comparePages() {
    const pages = [...data().pages.values()].filter((p) => session.game.flags[p.id]);
    if (pages.length < 2) return;
    this.cutsceneOn = 'pages';
    announce(`把撿回來的${pages.length}張作業排在一起：每一張的右上角都有同一個漩渦，一張比一張大，後來還多了兩隻眼睛。`);
    const row = openPagesRow(this, session.theme, pages);
    await row.ready;
    const n = ['', '一', '兩', '三', '四', '五'][pages.length] ?? String(pages.length);
    await this.dialog.show([`把撿回來的${n}張作業排在一起。`, '「……那個漩渦，是不是一直跟著我們？」']);
    row.close();
    this.cutsceneOn = null;
  }

  /** 鏡頭移過去看一下（看得到、不會被對話框蓋住就不移），再回到主角身上 */
  private async lookAt(x: number, y: number) {
    const cam = this.cameras.main, v = cam.worldView;
    if (x > v.x + 24 && x < v.right - 24 && y > v.y + 24 && y < v.y + v.height * 0.6) return;
    const wait = (ms: number) => new Promise<void>((r) => this.time.delayedCall(ms, r));
    cam.stopFollow();
    cam.pan(x, y + v.height * 0.1, 700, 'Sine.easeInOut');
    await wait(1300);
    cam.pan(this.hero.sprite.x, this.hero.sprite.y - 30, 600, 'Sine.easeInOut');
    await wait(620);
    cam.startFollow(this.hero.sprite, true, 0.2, 0.2, 0, 30);
  }

  private async pagesScreen() {
    const g = session.game;
    const pages = [...data().pages.values()];
    let last = 0;
    for (;;) {
      const items = pages.map((p) => g.flags[p.id] ? { label: `（${p.n}）${p.title}` } : { label: `（${p.n}）還沒撿到`, disabled: true });
      const i = await this.menus.ask(items, this.listRect(items.length), 1, last);
      if (i === null) return;
      last = i;
      if (!g.flags[pages[i].id]) continue;
      // 攤開的作業會蓋到左上角的地名、錢那一條（v1.1.29 盲測 Gemini 19:23）：看作業時先收起來。「接下來」在選單那邊已經收了
      const bar = this.panels.filter((p): p is InfoPanel => p instanceof InfoPanel);
      for (const p of bar) p.setVisible(false);
      await this.showPage(pages[i].id, [pages[i].note]);
      for (const p of bar) p.setVisible(true);
    }
  }

  /** 村民現在能不能說話：有腳本，或是還沒打過的訓練師（跟 interact 的判斷一樣） */
  private talkable(n: Npc) {
    const tr = n.def.trainer ? data().trainers.get(n.def.trainer) : undefined;
    return !!n.def.script || (!!tr && !session.game.flags[tr.flag]);
  }

  /**
   * 每一格更新提示：2 步內可以說話的人、門頭上浮「…」；手機 A 鍵旁寫按了會做什麼。
   * 對話、選單、劇情進行中全部藏起來，畫面保持乾淨。
   */
  private updateHints() {
    const free = !this.busy && !this.dialog.isOpen && !this.menus.open;
    const hx = this.hero.tx, hy = this.hero.ty;
    for (const n of this.npcs) {
      n.bubble.setPosition(n.sprite.x, n.sprite.y - n.sprite.displayHeight - 2);
      showBubble(this, n.bubble, free && this.talkable(n) && stepsApart(n.x, n.y, hx, hy) <= 2);
    }
    for (const b of this.spotBubbles) showBubble(this, b.g, free && Math.min(...b.tiles.map(([x, y]) => stepsApart(x, y, hx, hy))) <= b.range);
    let verb: string | null = null;
    if (free && !this.hero.moving) {
      const d = DIRS[this.hero.facing];
      const x = hx + d.dx, y = hy + d.dy;
      const npc = this.npcs.find((n) => n.x === x && n.y === y);
      verb = this.pickupAt(x, y) ? '撿起來' : actionVerb(session.map, npc?.def, !!npc && this.talkable(npc), x, y, session.game.flags);
    }
    if (verb !== this.actLabel) { this.actLabel = verb; setActionLabel(verb); }
  }

  /** 對著前面那格按確認：村民、訓練師、東西。有東西可以互動回傳 true。 */
  private interact(): boolean {
    const d = DIRS[this.hero.facing];
    const x = this.hero.tx + d.dx, y = this.hero.ty + d.dy;
    const npc = this.npcs.find((n) => n.x === x && n.y === y);
    if (npc) {
      const tr = npc.def.trainer ? data().trainers.get(npc.def.trainer) : undefined;
      if (tr && !session.game.flags[tr.flag]) { void this.challenge(npc); return true; }
      if (npc.def.script) { void this.run(npc.def.script); return true; }
    }
    const pk = this.pickupAt(x, y);
    if (pk) { void this.run(pk.def.script); return true; }
    const ob = obstacleAt(session.map, session.game.flags, x, y);
    if (ob) { void this.run(ob.script); return true; }
    const it = interactionAt(session.map, x, y);
    if (it?.script) { void this.run(it.script); return true; }
    if (it?.text) { void this.sayThenFree(it.text); return true; }
    return false;
  }

  /** 過場裡主角自己往前走幾格（不觸發遇敵、腳本）；阿橘跟在後面 */
  private async heroWalk(dir: Dir, n: number) {
    const m = session.map;
    for (let k = 0; k < n; k++) {
      const r = step(m, this.hero.tx, this.hero.ty, dir, (x, y) => this.occupied(x, y));
      if (!r.moved) break;
      const prevX = this.hero.tx, prevY = this.hero.ty;
      const done = new Promise<void>((res) => this.walk(this.hero, r.x, r.y, dir, res));
      if (this.cat.tx !== prevX || this.cat.ty !== prevY) {
        const cdir: Dir = prevX > this.cat.tx ? 'right' : prevX < this.cat.tx ? 'left' : prevY > this.cat.ty ? 'down' : 'up';
        this.walk(this.cat, prevX, prevY, cdir);
      }
      await done;
      const g = session.game;
      g.x = r.x; g.y = r.y; g.facing = dir;
    }
    this.applyFacing(this.hero);
  }

  /** 主角和附近（左右 3 格、上下 2 格內）看得到的人，在畫面上的左右範圍（介面座標）：從上方蓋下來的東西（電視框）避開這一段 */
  private peopleSpan() {
    const v = this.cameras.main.worldView, vs = viewSize(this), T = session.map.tileSize, h = this.hero.sprite;
    const sx = (wx: number) => (wx - v.x) / v.width * vs.width;
    const near = [h, ...this.npcs.map((n) => n.sprite).filter((s) => s.visible && Math.abs(s.x - h.x) <= T * 3 && Math.abs(s.y - h.y) <= T * 2)];
    const bs = near.map((s) => s.getBounds());
    return { left: sx(Math.min(...bs.map((b) => b.left))), right: sx(Math.max(...bs.map((b) => b.right))) };
  }

  /** 鏡頭中心要放多高，top～bottom（世界座標）才會都在下方對話框上面；放不下就先顧上緣 */
  private frameAboveBox(top: number, bottom: number) {
    const cam = this.cameras.main, H = cam.worldView.height, vs = viewSize(this), o = uiOffset(this);
    const room = ((o.y + BAND.y - 8) / vs.height) * H;
    const camTop = bottom - top <= room ? (top + bottom) / 2 - room / 2 : top;
    return camTop + H / 2;
  }

  private tryStep(dir: Dir) {
    const m = session.map;
    const r = step(m, this.hero.tx, this.hero.ty, dir, (x, y) => this.occupied(x, y));
    if (!r.moved) {
      this.turnHero(dir);
      if (r.exit) {
        const e = exitAt(m, this.hero.tx, this.hero.ty, dir);
        if (e) this.warp(e);
        else if (m.edgeText) void this.sayThenFree(m.edgeText);
      }
      return;
    }
    const prevX = this.hero.tx, prevY = this.hero.ty;
    this.walk(this.hero, r.x, r.y, dir, () => this.afterStep(r.x, r.y));
    // 貓走到主角剛剛的位置
    if (this.cat.tx !== prevX || this.cat.ty !== prevY) {
      const cdir: Dir = prevX > this.cat.tx ? 'right' : prevX < this.cat.tx ? 'left' : prevY > this.cat.ty ? 'down' : 'up';
      this.walk(this.cat, prevX, prevY, cdir);
    }
    const g = session.game;
    g.x = r.x; g.y = r.y; g.facing = dir;
    if (++this.stepsSinceSave >= 8) { this.stepsSinceSave = 0; saveGame(); }
  }

  /** 旗標設了才畫的東西：進地圖時畫一次，跑完腳本再看一次（柑仔店的木牌還回去，當場就掛上） */
  private syncProps() {
    const T = session.map.tileSize, g = session.game;
    for (const p of session.map.props ?? []) {
      if (!g.flags[p.flag] || this.propsDrawn.has(p)) continue;
      this.propsDrawn.add(p);
      drawProp(this, p, T, session.tex(data().species.get('kite')?.art.front ?? ''), p.art && !(p.artBox && !this.officialMap) ? session.tex(p.art) : undefined, textStyle(session.theme, 20, '#5a2e14'));
    }
  }

  /** 地圖底圖沒載到（v1.1.4 Codex review：之前照樣進地圖，看不到路、碰撞還在） */
  private showLoadFailed(d: OverworldData) {
    this.retryData = d;
    const msg = '地圖沒有載到，可能是網路不穩。\n點一下畫面或按 A 再試一次。';
    this.add.text(this.scale.width / 2, this.scale.height / 2, msg, {
      fontFamily: 'Huninn, sans-serif', fontSize: `${Math.round(22 * RES)}px`, color: '#f3ecdc', align: 'center', lineSpacing: 8 * RES,
    }).setOrigin(0.5).setScrollFactor(0);
    announce(msg.replace('\n', ''));
    this.input.once('pointerdown', () => this.retryLoad());
  }

  private retryLoad() {
    if (!this.loadFailed) return;
    this.loadFailed = false;
    this.scene.restart(this.retryData);
  }

  private spawnShown() {
    this.syncProps();
    // 撿起來的東西（旗標設了）從地上拿走；作業紙在攤開的時候就拿走了
    for (const p of this.pickups.filter((q) => session.game.flags[q.def.id])) p.sprite.destroy();
    this.pickups = this.pickups.filter((q) => !session.game.flags[q.def.id]);
    // hideIf 剛成立的村民：淡出拿掉（v1.1.3 盲測 Codex：借走土豆仔以後，工寮門口還有一隻一模一樣的）
    for (const n of this.npcs.filter((q) => !npcShown(q.def, session.game))) {
      this.npcs = this.npcs.filter((q) => q !== n);
      const parts = [n.sprite, n.shadow, n.bubble];
      if (reducedMotion()) parts.forEach((o) => o.destroy());
      else this.tweens.add({ targets: parts, alpha: 0, duration: 300, onComplete: () => parts.forEach((o) => o.destroy()) });
    }
    // 該出現、還沒出現的：showIf 剛設，或 hideIf 剛解除（坍方推開了，土豆仔回門口打盹）
    for (const def of session.map.npcs ?? []) {
      if (!npcShown(def, session.game) || this.npcs.some((n) => n.def.id === def.id)) continue;
      const n = this.makeNpc(def);
      this.npcs.push(n);
      if (!reducedMotion()) { n.sprite.setAlpha(0); this.tweens.add({ targets: n.sprite, alpha: 1, duration: 300 }); }
    }
  }

  /**
   * 被陣風往下（地圖的下方）推 n 格：碰到牆、村民就停。臉的方向不變，阿橘跟在主角下面一格。
   * 走到一半被吹到：等這一步走完再推。
   */
  private pushHero(n: number, still: () => boolean = () => true, tries = 0) {
    // 等這一步走完再推；走完已經離開走道、或開了選單、對話，就不推了（v1.0 Codex review：會追到走道外面去推）
    if (this.hero.moving) { if (tries < 3) this.time.delayedCall(STEP_MS + 20, () => { if (still()) this.pushHero(n, still, tries + 1); }); return; }
    const T = session.map.tileSize, m = session.map;
    let y = this.hero.ty;
    const x = this.hero.tx;
    for (let k = 0; k < n; k++) {
      const r = step(m, x, y, 'down', (cx, cy) => this.occupied(cx, cy));
      if (!r.moved) break;
      y = r.y;
    }
    if (y === this.hero.ty) return;
    const g = session.game;
    this.busy = true;
    const done = () => {
      g.x = x; g.y = y;
      this.busy = false;
      // 阿橘：主角下面一格能走就站那裡，不然疊在主角腳邊
      const cy = step(m, x, y, 'down', (cx, cyy) => this.occupied(cx, cyy)).moved ? y + 1 : y;
      this.cat.tx = x; this.cat.ty = cy;
      this.place(this.cat, x * T + T / 2 + this.catNudge(x, cy), cy * T + T - 4);
    };
    this.hero.tx = x; this.hero.ty = y;
    void this.emote('hero', 'sweat', 900);
    if (reducedMotion()) { this.place(this.hero, x * T + T / 2, y * T + T - 4); done(); return; }
    const from = this.hero.sprite.y, to = y * T + T - 4;
    this.tweens.addCounter({
      from: 0, to: 1, duration: 320, ease: 'Quad.out',
      onUpdate: (tw) => this.place(this.hero, x * T + T / 2, from + (to - from) * (tw.getValue() ?? 0)),
      onComplete: done,
    });
  }

  /** 村民該換位置（旗標改了）但剛才被主角擋住的，主角走開後換過去 */
  private settleNpcs(hx: number, hy: number) {
    const T = session.map.tileSize;
    for (const n of this.npcs) {
      const at = npcPlace(n.def, session.game.flags);
      if ((at.x === n.x && at.y === n.y) || (at.x === hx && at.y === hy)) continue;
      n.x = at.x; n.y = at.y; n.facing = at.facing;
      const x = at.x * T + T / 2, y = at.y * T + T - 4;
      if (reducedMotion()) { n.sprite.setPosition(x, y); n.shadow.setPosition(x, y - 2); }
      else {
        this.tweens.add({ targets: n.sprite, x, y, duration: STEP_MS * 1.5 });
        this.tweens.add({ targets: n.shadow, x, y: y - 2, duration: STEP_MS * 1.5 });
      }
      n.sprite.setDepth(y); n.shadow.setDepth(y - 1);
    }
  }

  /** 走完一格：先看有沒有訓練師看到你，再看草叢遇敵 */
  private afterStep(x: number, y: number) {
    this.settleNpcs(x, y);
    this.guide?.update(x, y);
    if (this.busy) return;
    const m = session.map;
    for (const t of m.triggers ?? []) {
      if (session.game.flags[t.once] || x < t.x0 || x > t.x1 || y < t.y0 || y > t.y1) continue;
      void this.run(t.script);
      return;
    }
    const pk = this.pickupAt(x, y);
    if (pk) { void this.run(pk.def.script); return; }
    for (const n of this.npcs) {
      const tr = n.def.trainer ? data().trainers.get(n.def.trainer) : undefined;
      if (!tr || session.game.flags[tr.flag]) continue;
      if (trainerSees(m, n, n.def.sight ?? 3, x, y)) { void this.challenge(n, true); return; }
    }
    if (isEncounterTile(m, x, y) && m.encounters && session.encounters && encounterTable(m, session.game.flags, x, y).length &&
        (session.forceEncounter || session.rng.chance(m.encounters.rate * (charmOf(session.game.party[0]) === 'coil' ? 0.5 : 1)))) {
      session.forceEncounter = false;
      this.startWild();
      return;
    }
    // 第一次走到高草叢旁邊：阿橘頭上冒「？」盯著草叢（只有這一次；研究：mobile_readability.md 第三節第 4 項）。
    // 不擋玩家走路，符號跟著阿橘走。
    const g = session.game;
    if (!g.flags.catSawGrass && !isEncounterTile(m, x, y) &&
        Object.values(DIRS).some((d) => isEncounterTile(m, x + d.dx, y + d.dy))) {
      g.flags.catSawGrass = true;
      void this.emote('cat', 'question', 1200);
    }
  }

  // ---------- 換地圖 ----------
  private warp(e: { map: string; x: number; y: number; facing: Dir }) {
    if (!MAPS[e.map]) return;
    this.busy = true;
    const g = session.game;
    g.map = e.map; g.x = e.x; g.y = e.y; g.facing = e.facing;
    saveGame();
    const go = () => this.scene.restart({ arrive: true } satisfies OverworldData);
    if (reducedMotion()) go();
    // 淡出成畫面底色（main.ts 的 #1f2d26）：下一張地圖用到才載（src/ui/lazy.ts），載入的那一下不會從黑色跳成深綠
    else {
      // 介面那層（插畫卡）也一起淡出：颱風夜的插畫留到換地圖，不先收掉露出雨中的馬路（v1.1.5 盲測 Gemini）
      for (const cam of this.cameras.cameras) if (cam !== this.cameras.main) cam.fadeOut(220, 0x1f, 0x2d, 0x26);
      this.cameras.main.fadeOut(220, 0x1f, 0x2d, 0x26); this.cameras.main.once('camerafadeoutcomplete', go);
    }
  }

  // ---------- 腳本與說話 ----------
  /** 畫面裡、主角附近隨便一格高草叢晃一下；對話、過場、減少動態時不晃 */
  private ambientRustle() {
    if (reducedMotion() || this.busy || this.dialog.isOpen || this.cutsceneOn) return;
    const m = session.map, T = m.tileSize;
    const v = this.cameras.main.worldView;
    const hx = this.hero.tx, hy = this.hero.ty;
    const cand: [number, number][] = [];
    for (let y = Math.max(0, hy - 6); y <= Math.min(m.height - 1, hy + 6); y++) {
      for (let x = Math.max(0, hx - 8); x <= Math.min(m.width - 1, hx + 8); x++) {
        if (!isEncounterTile(m, x, y) || (x === hx && y === hy)) continue;
        if (!v.contains(x * T + T / 2, y * T + T / 2)) continue;
        cand.push([x, y]);
      }
    }
    if (!cand.length) return;
    // 不用遊戲的亂數（遇敵用的那個）：晃哪一叢不能改變會遇到什麼
    const [x, y] = cand[Math.floor(Math.random() * cand.length)];
    rustle(this, x * T + T / 2, (y + 1) * T - 4, 0.9);
    this.ambientCount++;
    this.ambientAt = `${x},${y}`;
  }

  /** 第一次收服：牠先靠著阿橘冒愛心，再講加入隊伍的話 */
  private async rescued(species: string, lines: string[]) {
    this.busy = true;
    this.cutsceneOn = 'rescued';
    this.cutsceneLog = [...this.cutsceneLog, 'rescued'].slice(-20);
    await new Promise((r) => this.time.delayedCall(350, r)); // 等淡入
    const k = session.tex(data().species.get(species)?.art.front ?? '');
    if (this.textures.exists(k)) {
      await playRescued(this, k, { x: this.hero.sprite.x, y: this.hero.sprite.y }, this.cat.sprite, session.map.tileSize, () => this.emote('cat', 'heart', 1000));
    }
    this.cutsceneOn = null;
    this.busy = false;
    if (session.game.pending) void this.run(session.game.pending, lines);
    else if (lines.length) void this.sayThenFree(lines);
  }

  private async sayThenFree(lines: string[]) {
    this.busy = true;
    await this.dialog.show(lines);
    this.busy = false;
  }

  private async run(id: string, pre?: string[]) {
    this.dropResumeNote?.(); // 對話框可能放上方，跟「接下來」疊在一起
    this.busy = true;
    if (pre) await this.dialog.show(pre);
    const r = await runScript(id, this.host());
    // 換地圖（goto）時 session.map 已經是下一張：這裡不能同步村民，交給新場景的 create()（v1.1.4 Codex review）
    if (r === 'done') {
      this.spawnShown();
      if (session.game.pending === id) delete session.game.pending;
      this.busy = false;
      saveGame();
    }
  }

  private host(): ScriptHost {
    const g = session.game;
    return {
      game: g,
      say: (lines) => { this.spawnShown(); return this.dialog.show(lines); },
      shop: (items) => this.shop(items),
      battle: (id, win) => { void this.trainerBattle(id, win); },
      healed: () => { g.lastHeal = { map: g.map, x: g.x, y: g.y, facing: g.facing }; },
      emote: (who, icon) => this.emote(who, icon as Emote),
      page: (id, lines) => this.showPage(id, lines),
      help: (kind, by, line) => this.help(kind, by, line),
      goto: (map, x, y, facing, then) => { if (then) g.pending = then; this.warp({ map, x, y, facing }); },
      cutscene: (id) => {
        this.cutsceneLog = [...this.cutsceneLog, id].slice(-20);
        return id === 'wind' ? this.windCutscene() : id === 'pages' ? this.comparePages() : id === 'peek' ? this.peekCutscene() : id === 'kite' ? this.kiteFlyby() : this.nightBeat(id);
      },
      choose: (q, labels) => this.choose(q, labels),
      ending: () => this.ending(),
      credits: () => { void this.toCredits(); },
      save: () => { saveGame(); },
    };
  }

  /**
   * 中場（颱風前一晚）的畫面，一段一段由 night 腳本叫：天黑、電視、窗邊的小風、阿橘追過去。
   * 天亮不用收：腳本最後 goto 重新進地圖，這些東西跟著場景清掉。
   */
  /** 問玩家：問句放左上角的小框（跟商店的錢包同一個位置），選項放在下面的列表 */
  private async choose(question: string, labels: string[]) {
    const panel = new InfoPanel(this, session.theme, { x: 16, y: 16, w: Math.min(520, 40 + question.length * 22), h: 56 }).set(question);
    this.panels.push(panel);
    const i = await this.menus.ask(labels.map((label) => ({ label })), this.listRect(labels.length));
    panel.destroy();
    this.panels = this.panels.filter((x) => x !== panel);
    return i;
  }

  /** 警鐘頭上冒「噹～」，往上飄、淡掉 */
  private dong(x: number, y: number) {
    const T = session.map.tileSize;
    const t = this.add.text(x * T + T / 2, y * T - 4, '噹～', {
      fontFamily: 'Huninn, sans-serif', fontSize: '20px', color: '#fff6d8', stroke: '#3a2a18', strokeThickness: 4, resolution: RES * 2,
    }).setOrigin(0.5, 1).setDepth(9500);
    if (reducedMotion()) { this.time.delayedCall(900, () => t.destroy()); return; }
    this.tweens.add({ targets: t, y: t.y - 26, alpha: 0, duration: 1100, ease: 'Sine.out', onComplete: () => t.destroy() });
  }

  private async nightBeat(id: string) {
    const T = session.map.tileSize;
    this.cutsceneOn = id;
    if (id === 'night') {
      // 天黑：配樂收掉，只剩門口起風的聲音（v1.1.25 盲測 Gemini：吃鹹粥、看颱風新聞還在放白天的村子配樂）。天亮重新進地圖時換回來
      music.stop(this, 1800);
      ambience.set(this, 'breeze');
      this.nightShow = new NightScene(this, T);
      void ensureImages(this, ['tv_frame']); // 天黑的時候先載電視框，下一段就要用
      // 「阿伯也端著碗過來」：天黑時阿伯在榕樹下淡掉，燈亮了出現在主角旁邊；主角轉身面向街
      // （v1.0 盲測 Codex：寫「大家坐在門口吃」，畫面上阿伯一個人站在榕樹下、主角背對著街）
      const uncle = this.npcs.find((n) => n.def.id === 'uncle');
      const still = reducedMotion();
      const fadeOut = uncle && !still
        ? new Promise<void>((r) => this.tweens.add({ targets: [uncle.sprite, uncle.shadow], alpha: 0, duration: 600, onComplete: () => r() }))
        : Promise.resolve();
      await Promise.all([this.nightShow.start(NIGHT_DOOR, NIGHT_WINDOW, session.map.width * T, session.map.height * T), fadeOut]);
      this.turnHero('down');
      if (uncle) {
        const ux = [this.hero.tx - 1, this.hero.tx - 2].find((x) => isWalkable(session.map, x, this.hero.ty) && !(x === this.cat.tx && this.hero.ty === this.cat.ty)) ?? uncle.x;
        uncle.x = ux; uncle.y = this.hero.ty;
        const x = ux * T + T / 2, y = this.hero.ty * T + T - 4;
        uncle.sprite.setPosition(x, y).setDepth(y); uncle.shadow.setPosition(x, y - 2).setDepth(y - 1);
        if (still) { uncle.sprite.setAlpha(1); uncle.shadow.setAlpha(1); }
        else await new Promise<void>((r) => this.tweens.add({ targets: [uncle.sprite, uncle.shadow], alpha: 1, duration: 500, onComplete: () => r() }));
      }
    } else if (id === 'tv') { await ensureImages(this, ['tv_frame']); await this.nightShow?.tv(this.peopleSpan()); } // 載不到就畫木頭框
    else if (id === 'swirl') await this.nightShow?.peek(NIGHT_WIND);
    else if (id === 'chase') await this.nightShow?.chase(this.cat.sprite, NIGHT_DOOR);
    else if (id.startsWith('card_')) {
      if (id === 'card_close') await this.card?.close();
      else await this.card?.open(`ill_${id.slice(5)}`);
    } else if (id === 'page_fall') {
      // 落在主角面前；阿橘剛好站在那一格就換一格（v1.1.11 盲測 Codex 圖 36：紙蓋住阿橘整張臉）。先面對的方向，再往下（靠鏡頭）、左、右
      const T = session.map.tileSize, hx = this.hero.tx, hy = this.hero.ty;
      const order: Dir[] = [this.hero.facing, 'down', 'left', 'right', 'up'];
      const free = order.map((k) => DIRS[k]).find((d) => isWalkable(session.map, hx + d.dx, hy + d.dy) && !(hx + d.dx === this.cat.tx && hy + d.dy === this.cat.ty)) ?? DIRS[this.hero.facing];
      this.fallen = await pageFall(this, (hx + free.dx) * T + T / 2, (hy + free.dy) * T + T * 0.7);
      this.pageAt = { x: hx + free.dx, y: hy + free.dy };
    } else if (id === 'partner_back') {
      // 隊伍裡最常上場的那隻：用經驗值最多的代表（阿橘本來就在旁邊，不算）。只看隊伍：剛抓到就送去島獸之家的不算（v1.0 Codex review）
      const g = session.game;
      const mon = g.party.filter((m) => m.species !== 'orange_cat').sort((a, b) => b.exp - a.exp)[0];
      if (mon) {
        const k = session.tex(data().species.get(mon.species)?.art.front ?? '');
        if (this.textures.exists(k)) {
          this.partner = await partnerBack(this, k, this.cat.sprite, session.map.tileSize);
          this.partnerSpecies = mon.species;
          await this.emote('cat', 'heart', 1000);
        }
      }
    } else if (id === 'wanglai_home') {
      // 旺來仔跑回阿伯身邊（v1.1.11 盲測 Codex：看不到島獸回到主人身邊）。剛好是跑回來的那隻就用牠，不然從傘裡冒出來
      const uncle = this.npcs.find((n) => n.def.id === 'uncle');
      const key = session.tex(data().species.get('wanglai')?.art.front ?? '');
      if (uncle && this.textures.exists(key)) {
        const mine = this.partnerSpecies === 'wanglai' && this.partner?.active ? this.partner : null;
        this.homeFrom = mine ? { x: mine.x, y: mine.y, stay: true } : { x: this.hero.sprite.x, y: this.hero.sprite.y, stay: false };
        this.homeMon = await runToOwner(this, key, mine, this.hero.sprite, uncle.sprite, T, (img) => { this.homeMon = img; });
        await this.emote('uncle', 'heart', 1000);
      }
    } else if (id === 'wanglai_back') {
      // 阿伯讓牠繼續跟著你：跑回來。原本是跑回來的那隻就站回阿橘旁邊，不然跳回傘裡
      const m = this.homeMon, from = this.homeFrom;
      if (m?.active && from) {
        await runBack(this, m, from, this.hero.sprite);
        if (!from.stay) {
          if (reducedMotion()) m.destroy();
          else await new Promise<void>((r) => this.tweens.add({ targets: m, scale: 0, y: m.y - 10, duration: 260, ease: 'Back.in', onComplete: () => { m.destroy(); r(); } }));
        }
      } else this.cameras.main.startFollow(this.hero.sprite, true, 0.2, 0.2, 0, 30);
      this.homeMon = undefined; this.homeFrom = undefined;
    } else if (id === 'storm') {
      this.nightShow = new NightScene(this, T);
      await this.nightShow.storm(NIGHT_WINDOW, session.map.width * T, session.map.height * T);
    // 插畫上的收音機、電話：傳「怎麼算位置」，畫面大小變了重新算（12/05 Codex review）
    } else if (id === 'radio') await this.nightShow?.radio(this.card?.shown ? () => this.card?.pointAt(0.855, 0.22) : null);
    else if (id === 'phone') await this.nightShow?.phone(NIGHT_DOOR, this.card?.shown ? () => this.card?.pointAt(0.065, 0.33) : null);
    else {
      const ming = this.npcs.find((n) => n.def.id === 'ming');
      if (id === 'summit_look') {
        // 主角先往山頂走近一點，鏡頭拍得到主角、阿明和小風（v1.1.15 盲測 Codex 圖 22：小風哭的那一刻主角被下方的框整個蓋住）
        if (this.hero.tx === Math.floor(SUMMIT_WIND[0])) await this.heroWalk('up', this.hero.ty - SUMMIT_STAND_Y);
        this.summitShow = new SummitScene(this, T);
        const windTop = SUMMIT_WIND[1] * T - T * 0.8, heroBottom = this.hero.sprite.y;
        await this.summitShow.look(SUMMIT_WIND, this.frameAboveBox(windTop, heroBottom));
      }
      else if (id === 'wind_drift' && ming) await this.summitShow?.drift(ming.sprite);
      else if (id === 'ming_catch' && ming) await this.summitShow?.catch(ming.sprite);
      else if (id === 'ming_release') await this.summitShow?.release();
      else if (id === 'bell_wind' && session.map.bell) this.bellWisp = await bellWind(this, T, [session.map.bell.x, session.map.bell.y]);
      else if (id === 'bell_wind_go' && session.map.bell) await bellWindGo(this, T, [session.map.bell.x, session.map.bell.y], this.bellWisp);
      else if (id === 'tower_gust') await this.gusts?.demo();
      else if (id === 'sendoff_open') { setActionLabel(null); this.sendoff = new SendOff(this); await this.sendoff.open(); }
      else if (id === 'sendoff_kite') await this.sendoff?.kite(check('has:kite', session.game));
      else if (id === 'sendoff_ming') await this.sendoff?.mingIn();
      else if (id === 'sendoff_line') await this.sendoff?.line();
      else if (id === 'sendoff_far') await this.sendoff?.far();
      else if (id === 'summit_back' && ming) {
        await this.summitShow?.back(ming.sprite, MING_LEDGE, this.hero.sprite);
        // 村民的格子位置跟著改（不然原本站的那格還是擋著、說話對不到人）
        [ming.x, ming.y] = MING_LEDGE;
        ming.facing = 'left';
        ming.shadow.setPosition(ming.sprite.x, ming.sprite.y - 2);
      }
    }
    this.cutsceneOn = null;
  }

  /**
   * 地圖上幫忙：找最近一個還沒清掉、種類對的障礙，演島獸（或主角和阿橘）把它清掉。
   * 山泉流出來以後，旁邊的高草叢晃一晃：裡面開始有島獸了。
   */
  private async help(kind: string, by: string, line?: string) {
    const T = session.map.tileSize;
    const hx = this.hero.sprite.x, hy = this.hero.sprite.y;
    const v = this.obstacles.filter((o) => o.ob.kind === kind && !o.cleared)
      .sort((a, b) => Math.hypot(a.x - hx, a.y - hy) - Math.hypot(b.x - hx, b.y - hy))[0];
    if (!v) return;
    this.cutsceneOn = `help:${kind}`;
    const monKey = (sp: string) => {
      const k = session.tex(data().species.get(sp)?.art.front ?? '');
      return this.textures.exists(k) ? k : session.tex('wanglai_front');
    };
    const root = document.documentElement;
    root.classList.add('busy');
    try {
      await playHelp(this, v, by, { hero: { x: hx, y: hy }, monKey, sweat: () => { void this.emote('cat', 'sweat'); }, cat: { x: this.cat.sprite.x, y: this.cat.sprite.y }, canStand: (x, y) => isWalkable(session.map, Math.floor(x / T), Math.floor(y / T)), say: line ? () => this.dialog.show([line]) : undefined }, T);
    } finally {
      // 水冒出來、草叢動一動之後才亮回來
      this.time.delayedCall(kind === 'spring' ? 900 : 200, () => root.classList.remove('busy'));
    }
    if (kind === 'spring') {
      const m = session.map;
      const tx = Math.floor(v.x / T), ty = Math.floor(v.y / T);
      const near: [number, number][] = [];
      for (let y = ty - 4; y <= ty + 4; y++) for (let x = tx - 5; x <= tx + 5; x++) if (isEncounterTile(m, x, y)) near.push([x, y]);
      near.sort((a, b) => Math.hypot(a[0] - tx, a[1] - ty) - Math.hypot(b[0] - tx, b[1] - ty));
      for (const [i, [x, y]] of near.slice(0, 4).entries()) this.time.delayedCall(i * 160, () => rustle(this, x * T + T / 2, (y + 1) * T - 4, 1.1));
      await new Promise((r) => this.time.delayedCall(800, r));
    }
    this.cutsceneOn = null;
  }

  /** 訓練師：（看到你的話先冒驚嘆號、走過來）說開場白，然後開打 */
  /** 地上的粉筆字（阿明到此一遊）：白色、半透明，看得出是寫在地上的；旁邊可以畫一個比 YA 的小人 */
  private drawChalk(cx: number, cy: number, text: string, angle: number, doodle?: 'yeah', washed?: string) {
    const c = this.add.container(cx, cy).setDepth(0.5).setAngle(angle);
    const style = { fontFamily: 'Huninn, sans-serif', fontSize: '19px', color: '#f3efe2', resolution: RES * 2 };
    const t = this.add.text(0, 0, text, style).setOrigin(0.5).setAlpha(0.82);
    c.add(t);
    if (washed) {
      // 被雨沖掉的字：同一個字錯開疊三層、很淡，再往下拖幾條水痕
      // 原本 0.16／0.1／0.07 在手機上幾乎看不到，又被當成漏字（v1.1.33 盲測 Gemini，第二次）→ 調亮一倍
      const x0 = t.width / 2 + 2;
      const layers = ([[0, 0, 0.34], [1.5, 3, 0.2], [-1, 6, 0.12]] as const).map(([dx, dy, a]) => this.add.text(x0 + dx, dy, washed, style).setOrigin(0, 0.5).setAlpha(a));
      c.add(layers);
      const w = layers[0].width;
      const g = this.add.graphics().lineStyle(2, 0xf3efe2, 0.22);
      for (let i = 0; i < 4; i++) { const x = x0 + 3 + (i * (w - 6)) / 3; g.lineBetween(x, 4, x + 1, 13 + (i % 2) * 5); }
      c.add(g);
    }
    if (doodle === 'yeah') {
      // 小人：圓頭、身體、兩隻腳、一隻手比 V
      const g = this.add.graphics().lineStyle(2, 0xf3efe2, 0.8);
      const x = t.width / 2 + 16, y = -2;
      g.strokeCircle(x, y - 9, 4.5);
      g.lineBetween(x, y - 4.5, x, y + 6).lineBetween(x, y + 6, x - 4, y + 13).lineBetween(x, y + 6, x + 4, y + 13);
      g.lineBetween(x, y - 1, x - 6, y + 3).lineBetween(x, y - 1, x + 5, y - 7).lineBetween(x + 5, y - 7, x + 4, y - 12).lineBetween(x + 5, y - 7, x + 8, y - 11);
      c.add(g);
    }
    return c;
  }

  /** 頭上冒符號。who：cat、hero 或村民的 id */
  emote(who: string, icon: Emote, ms = 900) {
    const s = who === 'cat' ? this.cat.sprite : who === 'hero' ? this.hero.sprite : this.npcs.find((n) => n.def.id === who)?.sprite;
    if (!s) return Promise.resolve();
    this.emoteLog = [...this.emoteLog, `${who}:${icon}`].slice(-10);
    return showEmote(this, session.theme, s, icon, ms);
  }

  private async challenge(n: Npc, spotted = false) {
    this.busy = true;
    const T = session.map.tileSize;
    if (spotted) {
      // 被看到：訓練師頭上「！」，阿橘也嚇一跳
      await Promise.all([this.emote(n.def.id, 'surprise', 700), this.emote('cat', 'surprise', 700)]);
      // 走到主角面前
      const d = DIRS[n.facing];
      for (let k = 0; k < 10; k++) {
        const nx = n.x + d.dx, ny = n.y + d.dy;
        if (nx === this.hero.tx && ny === this.hero.ty) break;
        n.x = nx; n.y = ny;
        await new Promise<void>((r) => this.tweens.add({
          targets: n.sprite, x: nx * T + T / 2, y: ny * T + T - 4, duration: reducedMotion() ? 1 : STEP_MS * 1.3,
          onUpdate: () => { n.sprite.setDepth(n.sprite.y); n.shadow.setPosition(n.sprite.x, n.sprite.y - 2); },
          onComplete: () => r(),
        }));
      }
      const opposite: Record<Dir, Dir> = { up: 'down', down: 'up', left: 'right', right: 'left' };
      this.turnHero(opposite[n.facing]);
    }
    await this.trainerBattle(n.def.trainer!, n.def.script);
  }

  private async trainerBattle(id: string, after?: string) {
    this.busy = true;
    const tr = data().trainers.get(id)!;
    if (!tr.introInBattle) await this.dialog.show(tr.intro);
    saveGame();
    this.transition(() => this.scene.start('battle', { trainer: id, after }));
  }

  private startWild() {
    const m = session.map;
    this.busy = true;
    const f = session.forceSpecies;
    session.forceSpecies = null;
    const enemy = f ? createMon(f.species, f.level, session.rng) : rollEncounter(encounterTable(m, session.game.flags, this.hero.tx, this.hero.ty), session.rng);
    markSeen(session.game, enemy.species);
    saveGame();
    this.transition(() => this.scene.start('battle', { enemy }));
  }

  /** 進戰鬥：主角頭上冒「！」、鏡頭往前推一點、一圈風捲出來，畫面變成紙的顏色（減少動態時只淡成紙色） */
  private transition(go: () => void) {
    const cam = this.cameras.main;
    const dim = !!session.map.dim, cover = wipeColor(session.theme.panel, dim);
    const [r, g, b] = rgbOf(cover);
    if (reducedMotion()) {
      cam.fadeOut(200, r, g, b);
      cam.once('camerafadeoutcomplete', go);
      return;
    }
    void showEmote(this, session.theme, this.hero.sprite, 'surprise', 560);
    cam.zoomTo(cam.zoom * 1.12, 760, 'Quad.easeIn'); // 鏡頭特效的 ease 要寫全名（'Quad.in' 只有 tween 認得）
    this.time.delayedCall(320, () => {
      sfx(this, 'encounter');
      void windWipe(this, cover, 460, dim).then(go);
    });
  }


  /** 片尾：存檔、淡出、換到片尾畫面（看完回到村子） */
  private async toCredits() {
    this.busy = true;
    // 隔天早上演完了，不要再留著待辦（v1.0 Codex review：之前 pending 留著 last_morning，看完片尾換地圖會重演一次）；
    // 片尾還沒看完先記著，看到一半關掉網頁，讀檔直接回片尾
    delete session.game.pending;
    session.game.flags.credits_owed = true;
    saveGame();
    if (!reducedMotion()) {
      this.cameras.main.fadeOut(900, 0, 0, 0);
      await new Promise<void>((r) => this.cameras.main.once('camerafadeoutcomplete', () => r()));
    }
    this.scene.start('credits', { from: 'game' });
  }

  /** 片尾之後：村口的榕樹梢，一小團落葉逆時針轉了一圈（設計第 6 節的最後一個畫面），再回到主角、可以繼續玩 */
  private async afterCredits() {
    this.busy = true;
    const T = session.map.tileSize;
    const at = session.map.id === 'village_road' ? BANYAN_TOP : null;
    if (at) {
      this.cutsceneLog = [...this.cutsceneLog, 'leaves'].slice(-20);
      await leafSwirl(this, at[0] * T, at[1] * T, T);
    }
    await this.dialog.show(['（島獸都還在。可以繼續逛、收服島獸，坐阿伯的車去山上和海邊。）']);
    this.busy = false;
  }

  private async ending() {
    session.game.flags.demoEnd = true;
    saveGame();
    await this.dialog.show([`── ${VERSION} 到這裡 ──`, session.game.flags.storm_night ? '謝謝你試玩！最後一張作業和片尾，下一版見。' : session.game.flags.sent_off ? '謝謝你試玩！颱風夜和隔天早上，下一版見。' : '謝謝你試玩！燈塔裡有什麼、那團小風在叫誰，下一版見。', '（可以繼續在島上逛、收服島獸。坐阿伯的車可以回村子、上山。）']);
  }

  // ---------- 選單 ----------
  private async pauseMenu() {
    this.dropResumeNote?.();
    this.busy = true;
    const g = session.game;
    // 收服了幾種也寫在這裡（系統設計準則 TM4，12/06）：打開選單就看得到還差幾種
    const info = () => { const c = collection(g); return `${session.map.name}　${g.money} 元　島獸 ${c.caught}/${c.total}`; };
    const panel = new InfoPanel(this, session.theme, { x: 16, y: 16, w: 420, h: 56 }).set(info());
    this.panels.push(panel);
    // 放下手機回來，一打開選單就知道上次在做什麼（v1.0 盲測 Codex）；要還的東西也列在這裡
    const lines = [goal(g, session.map.id), missingPages(g), toReturn(g)].filter((l): l is string => !!l);
    const b0 = bottomBand(this);
    const note = lines.length ? new NotePanel(this, session.theme, 16, 84, Math.min(560, b0.right - 300 - 16 - 16), lines) : null;
    if (note) this.panels.push(note);
    let last = 0, first = true;
    for (;;) {
      const b = bottomBand(this);
      const got = [...data().pages.values()].filter((p) => g.flags[p.id]).length;
      const c = collection(g);
      // v1.1.32：多一項「島獸」（各地方還差幾種）。手機上每列最少 76 點高，第八項會超出畫面 → 音樂、戰鬥訊息（試做期間加說話聲）收進「設定」
      const items = [{ label: '隊伍' }, { label: '背包' }, { label: `作業　${got}/${data().pages.size}` }, { label: `島獸　${c.caught}/${c.total}` }, { label: '存檔' }, { label: '設定' }, { label: '關閉' }];
      const i = await this.menus.ask(items, { x: b.right - 300, y: 84, w: 300, h: 440 }, 1, last, first ? lines.join('。') : '');
      first = false;
      if (i !== null) last = i;
      // 看隊伍、背包、作業、島獸的時候先收起「接下來」：作業紙會蓋住它的左半邊，字切一半很亂（v1.1 錄影）；島獸的列表從下面長上來也會疊到
      note?.setVisible(i !== 0 && i !== 1 && !(i === 2 && got) && i !== 3);
      if (i === 0) await this.partyScreen();
      else if (i === 1) await this.bagScreen();
      else if (i === 2) {
        if (got) await this.pagesScreen();
        else await this.dialog.show(['還沒撿到任何一張作業。被風吹走的作業散在島上，找找看。']);
      }
      else if (i === 3) await this.dexScreen();
      else if (i === 4) {
        await this.dialog.show(saveGame() ? ['存好了。'] : ['存不起來……', '這個瀏覽器不讓網頁存資料（可能是無痕模式，或儲存空間滿了）。可以繼續玩，但關掉網頁進度就不見了。']);
      }
      else if (i === 5) await this.settingsScreen();
      else break;
      note?.setVisible(true);
      panel.set(info());
    }
    panel.destroy();
    note?.destroy();
    this.panels = this.panels.filter((p) => p !== panel && p !== note);
    this.busy = false;
  }

  /** 設定：音樂、戰鬥訊息（說話聲試做期間（?voice=1 打開過）多一個開關，放在音樂下面）。選了就切換，游標留在原地 */
  private async settingsScreen() {
    let last = 0;
    for (;;) {
      const b = bottomBand(this);
      const items = [{ label: music.muted ? '音樂：關' : '音樂：開' }];
      if (voice.offered) items.push({ label: voice.mode === 'off' ? '說話聲：關' : voice.mode === 'taigi' ? '說話聲：開（阿嬤台語）' : '說話聲：開' });
      const msgAt = items.length;
      items.push({ label: DialogBox.manual ? '戰鬥訊息：等我按' : '戰鬥訊息：自動' }, { label: '返回' });
      const i = await this.menus.ask(items, { x: b.right - 340, y: 84, w: 340, h: 40 + items.length * 64 }, 1, last);
      if (i === null || i === items.length - 1) return;
      last = i;
      if (i === 0) music.setMuted(this, !music.muted);
      else if (i === msgAt) DialogBox.setManual(!DialogBox.manual);
      else voice.cycle();
    }
  }

  /** 島獸：各地方收服了幾種、還沒遇過的在哪種草叢（v1.1.32，見 core/goal.ts 的 regionDex） */
  private async dexScreen() {
    const d = data();
    const rs = regionDex(session.game);
    const name = (id: string) => d.species.get(id)!.name;
    const items = rs.map((r) => ({
      label: `${r.name}　${r.species.filter((s) => s.state === 'caught').length}/${r.species.length}`,
      sub: r.species.map((s) => (s.state === 'caught' ? name(s.id) : s.state === 'seen' ? `${name(s.id)}（沒收服）` : '？')).join('、'),
    }));
    const c = collection(session.game);
    let last = 0;
    for (;;) {
      const i = await this.menus.ask(items, this.listRect(items.length), 1, last, last ? '' : `島獸 ${c.caught}/${c.total}，各地方收服了幾種。選一個地方看還差哪些`);
      if (i === null) return;
      last = i;
      const r = rs[i];
      const seen = r.species.filter((s) => s.state === 'seen').map((s) => name(s.id));
      const unseen = r.species.filter((s) => s.state === 'unseen').length;
      // 一頁講一件事：一句塞全部，山上茶園最長會到 60 幾個字，小手機上超出對話框
      const say: string[] = [];
      if (!seen.length && !unseen) say.push(`${r.name}的島獸都收服了。`);
      if (seen.length) say.push(`看過、還沒收服：${seen.join('、')}。`);
      const later = r.later ? (r.where.length ? `另外 ${r.later} 種現在還沒出來。` : `還有 ${r.later} 種沒遇過，現在還沒出來。`) : '';
      if (r.where.length) say.push(`還沒遇過 ${unseen - r.later} 種：到${r.where.join('、')}走走看。${later}`);
      else if (later) say.push(later);
      await this.dialog.show(say);
    }
  }

  /** 列表放在下方（觸控時避開兩邊按鈕），高度看有幾項 */
  private listRect(n: number) {
    const b = bottomBand(this);
    const h = Math.min(450, 40 + n * 96);
    return { x: b.left, y: 640 - 16 - h, w: b.right - b.left, h };
  }

  /** 隊伍（v1.7：可以換招、跟島獸之家換。Steve：「隊伍可以換嗎？不然收滿就不能收新人了？」） */
  private async partyScreen() {
    const g = session.game;
    const d = data();
    let last = 0;
    for (;;) {
      const home = g.storage.length;
      const items = [...partyItems(g), { label: '島獸之家', sub: home ? `住了 ${home} 隻，可以換進隊伍` : '還沒有島獸住在這裡', disabled: !home }];
      const i = await this.menus.ask(items, this.listRect(items.length), 1, Math.min(last, items.length - 1));
      if (i === null) return;
      last = i;
      if (i === g.party.length) { await this.storageScreen(); continue; }
      const m = g.party[i];
      const b = bottomBand(this);
      const j = await this.menus.ask([
        { label: '看介紹' }, { label: '換招', disabled: learnedMoves(m).length <= m.moves.length }, { label: '換到第一個', disabled: i === 0 },
        { label: home ? '跟島獸之家換' : '送去島獸之家' }, { label: '帶小物', disabled: !g.charms.length }, { label: '返回' },
      ], { x: b.right - 300, y: 40, w: 300, h: 420 });
      if (j === 0) {
        const extra = learnedMoves(m).filter((id) => !m.moves.some((x) => x.id === id));
        await this.dialog.show([`${displayName(m)}　Lv${m.level}　體力 ${m.hp}/${maxHp(m)}`, d.species.get(m.species)!.dex,
          `帶著的招：${m.moves.map((s) => d.moves.get(s.id)!.name).join('、')}${m.charm ? `　小物：${d.charms.get(m.charm)!.name}` : ''}`,
          ...(extra.length ? [`還會：${extra.map((id) => d.moves.get(id)!.name).join('、')}（選「換招」換上）`] : [])]);
      }
      if (j === 1) await this.moveScreen(m);
      if (j === 2) { g.party.splice(i, 1); g.party.unshift(m); last = 0; }
      if (j === 3) await this.sendHome(i);
      if (j === 4) await this.charmScreen(m);
    }
  }

  /** 帶小物（v1.8）：從手上的小物挑一樣給這隻帶；別隻帶著的會換過來。上面寫小物的說明。 */
  private async charmScreen(m: Mon) {
    const g = session.game;
    const d = data();
    const b = bottomBand(this);
    let note: NotePanel | null = null;
    const describe = (id: string | undefined) => {
      note?.destroy();
      this.panels = this.panels.filter((x) => x !== note);
      note = id ? new NotePanel(this, session.theme, 16, 16, Math.min(560, b.right - b.left - 32), [`${d.charms.get(id)!.name}：${d.charms.get(id)!.text}`]) : null;
      if (note) this.panels.push(note);
    };
    const ids = [...g.charms];
    const items = ids.map((id) => {
      const h = charmHolder(g, id);
      return { label: d.charms.get(id)!.name, sub: h ? (h === m ? '現在帶著' : `${displayName(h)}帶著，選了就換過來`) : '沒有人帶' };
    });
    if (m.charm) items.push({ label: '拿下來', sub: `${d.charms.get(m.charm)!.name}收回來` });
    const k = await this.menus.ask(items, this.listRect(items.length), 1, Math.max(0, ids.indexOf(m.charm ?? '')), `${displayName(m)}要帶哪一樣？`, (i) => describe(ids[i]));
    describe(undefined);
    if (k === null) return;
    if (k === ids.length) { const old = d.charms.get(m.charm!)!.name; equipCharm(g, m, null); await this.dialog.show([`把${old}收回來了。`]); return; }
    if (m.charm === ids[k]) return;
    equipCharm(g, m, ids[k]);
    await this.dialog.show([`${displayName(m)}帶上了${d.charms.get(ids[k])!.name}。`]);
  }

  /** 換招：先選要換下哪一招，再從學過的招裡挑一招換上。上面寫招式說明。 */
  private async moveScreen(m: Mon) {
    const d = data();
    const sub = (id: string) => { const mv = d.moves.get(id)!; return `${d.types.get(mv.type)!.name}　威力 ${powerText(mv)}`; };
    const b = bottomBand(this);
    let note: NotePanel | null = null;
    const describe = (id: string | undefined) => {
      note?.destroy();
      this.panels = this.panels.filter((x) => x !== note);
      note = id ? new NotePanel(this, session.theme, 16, 16, Math.min(560, b.right - b.left - 32), [`${d.moves.get(id)!.name}：${d.moves.get(id)!.text}`]) : null;
      if (note) this.panels.push(note);
    };
    let slot = 0;
    for (;;) {
      const picked = await this.menus.ask(m.moves.map((x) => ({ label: d.moves.get(x.id)!.name, sub: sub(x.id) })), this.listRect(m.moves.length), 1, slot,
        `${displayName(m)}要換下哪一招？`, (i) => describe(m.moves[i]?.id));
      if (picked === null) break;
      slot = picked;
      const spare = learnedMoves(m).filter((id) => !m.moves.some((x) => x.id === id));
      const k = await this.menus.ask(spare.map((id) => ({ label: d.moves.get(id)!.name, sub: sub(id) })), this.listRect(spare.length), 1, 0,
        `換上哪一招？`, (i) => describe(spare[i]));
      if (k === null) continue;
      const old = d.moves.get(m.moves[slot].id)!.name;
      if (swapMove(m, slot, spare[k])) {
        describe(undefined);
        await this.dialog.show([`${displayName(m)}換下${old}，帶上了${d.moves.get(spare[k])!.name}！`]);
      }
    }
    describe(undefined);
  }

  /** 島獸之家：一頁八隻（兩欄四列），多的翻頁。回傳選了哪一隻（storage 的索引），取消回傳 null */
  private async pickFromStorage(intro: string): Promise<number | null> {
    const g = session.game;
    const PAGE = 8;
    let page = 0;
    for (;;) {
      const pages = Math.max(1, Math.ceil(g.storage.length / PAGE));
      page = Math.min(page, pages - 1);
      const list = g.storage.slice(page * PAGE, page * PAGE + PAGE);
      const items = list.map((m) => partyItem(m));
      // 翻頁的兩項排在同一列：這一頁是單數就補一格空白（12/06 截圖：第二頁只有一隻時，上一頁、下一頁被拆到兩列）
      if (pages > 1) {
        if (list.length % 2) items.push({ label: '', disabled: true });
        items.push({ label: '上一頁', sub: `第 ${page + 1}/${pages} 頁`, disabled: page === 0 }, { label: '下一頁', sub: `第 ${page + 1}/${pages} 頁`, disabled: page === pages - 1 });
      }
      const b = bottomBand(this);
      const rows = Math.ceil(items.length / 2);
      const h = Math.min(560, 40 + rows * 96);
      const i = await this.menus.ask(items, { x: b.left, y: 640 - 16 - h, w: b.right - b.left, h }, 2, 0, intro);
      if (i === null) return null;
      if (i < list.length) return page * PAGE + i;
      page += i === items.length - 2 ? -1 : 1;
    }
  }

  /** 隊伍裡的第 i 隻去島獸之家：島獸之家有島獸就問要換誰回來 */
  private async sendHome(i: number) {
    const g = session.game;
    const m = g.party[i];
    if (m.species === STAYS_IN_PARTY) { await this.dialog.show([`${displayName(m)}是家裡的貓，不是島獸，要一直跟著你。`]); return; }
    if (!g.storage.length) {
      if (g.party.length <= 1) { await this.dialog.show(['隊伍裡至少要留一隻。']); return; }
      sendToStorage(g, i);
      await this.dialog.show([`${displayName(m)}去島獸之家休息了。`]);
      return;
    }
    const k = await this.pickFromStorage(`要讓誰回來換${displayName(m)}？`);
    if (k === null) return;
    const back = g.storage[k];
    swapWithStorage(g, i, k);
    await this.dialog.show([`${displayName(m)}去島獸之家休息，${displayName(back)}回到隊伍了！`]);
  }

  /** 從島獸之家選一隻：隊伍沒滿就帶回來，滿了就選隊伍裡的一隻換 */
  private async storageScreen() {
    const g = session.game;
    const d = data();
    for (;;) {
      if (!g.storage.length) return;
      const k = await this.pickFromStorage('島獸之家');
      if (k === null) return;
      const m = g.storage[k];
      const b = bottomBand(this);
      const full = g.party.length >= MAX_PARTY;
      const j = await this.menus.ask([{ label: full ? '跟隊伍裡的換' : '帶回隊伍' }, { label: '看介紹' }, { label: '返回' }], { x: b.right - 300, y: 40, w: 300, h: 220 });
      if (j === 1) {
        await this.dialog.show([`${displayName(m)}　Lv${m.level}　體力 ${m.hp}/${maxHp(m)}`, d.species.get(m.species)!.dex,
          `會的招：${m.moves.map((s) => d.moves.get(s.id)!.name).join('、')}`]);
      }
      if (j !== 0) continue;
      if (!full) {
        takeFromStorage(g, k);
        await this.dialog.show([`${displayName(m)}回到隊伍了！`]);
        continue;
      }
      const items = g.party.map((x) => ({ ...partyItem(x), ...(x.species === STAYS_IN_PARTY ? { sub: '家裡的貓，一直跟著你', disabled: true } : {}) }));
      const i = await this.menus.ask(items, this.listRect(items.length), 1, g.party.findIndex((x) => x.species !== STAYS_IN_PARTY), `要讓誰去島獸之家，換${displayName(m)}回來？`);
      if (i === null) continue;
      const out = g.party[i];
      if (swapWithStorage(g, i, k)) await this.dialog.show([`${displayName(out)}去島獸之家休息，${displayName(m)}回到隊伍了！`]);
    }
  }

  private async bagScreen() {
    const g = session.game;
    const d = data();
    let last = 0;
    for (;;) {
      const ids = Object.keys(g.bag).filter((k) => g.bag[k] > 0 && d.items.has(k));
      if (!ids.length && !g.charms.length) { await this.dialog.show(['背包是空的。']); return; }
      // 隨身小物（v1.8）排在道具後面：只看說明和誰帶著，在「隊伍」裡帶上
      const charmRows = g.charms.map((id) => {
        const c = d.charms.get(id)!, h = charmHolder(g, id);
        return { label: `${c.name}（小物）`, sub: `${h ? `${displayName(h)}帶著。` : '沒有人帶。'}${c.text}` };
      });
      const rows = [...ids.map((id) => ({ label: `${d.items.get(id)!.name}　×${g.bag[id]}`, sub: d.items.get(id)!.text })), ...charmRows];
      const i = await this.menus.ask(rows, this.listRect(rows.length), 1, Math.min(last, rows.length - 1));
      if (i === null) return;
      last = i;
      if (i >= ids.length) { await this.dialog.show(['小物不會用掉。在選單的「隊伍」裡選一隻島獸，「帶小物」就能帶上。']); continue; }
      const it = d.items.get(ids[i])!;
      if (it.kind !== 'heal') { await this.dialog.show(['紙傘要在跟野生島獸打的時候撐開。']); continue; }
      const j = await this.menus.ask(g.party.map((m) => partyItem(m)), this.listRect(g.party.length));
      if (j === null) continue;
      const m = g.party[j];
      if (m.hp <= 0) { await this.dialog.show([`${displayName(m)}累倒了，回阿嬤家休息才會好。`]); continue; }
      const cures = !!it.cure && !!m.status;
      if (m.hp >= maxHp(m) && !cures) { await this.dialog.show([`${displayName(m)}的體力是滿的。`]); continue; }
      const before = m.hp;
      m.hp = Math.min(maxHp(m), m.hp + it.amount);
      if (cures) m.status = null;
      g.bag[it.id] -= 1;
      await this.dialog.show([`${displayName(m)}喝了${it.name}，${m.hp > before ? `恢復了 ${m.hp - before} 點體力` : '體力本來就是滿的'}${cures ? '，身體也舒服多了' : ''}。`]);
    }
  }

  private async shop(items: string[]) {
    const g = session.game;
    const d = data();
    const panel = new InfoPanel(this, session.theme, { x: 16, y: 16, w: 240, h: 56 });
    this.panels.push(panel);
    let last = 0;
    for (;;) {
      panel.set(`錢包：${g.money} 元`);
      // 小物（v1.8）只有一個：買過就寫「已經有了」不能再買
      const list = items.map((id) => {
        const c = d.charms.get(id);
        if (c) return g.charms.includes(id) ? { label: `${c.name}（小物）`, sub: '已經有了', disabled: true } : { label: `${c.name}（小物）　${c.price} 元`, sub: c.text };
        const it = d.items.get(id)!;
        return { label: `${it.name}　${it.price} 元`, sub: `${it.text}（背包裡 ${g.bag[id] ?? 0} 個）` };
      });
      const i = await this.menus.ask([...list, { label: '不買了' }], this.listRect(list.length + 1), 1, last);
      if (i === null || i === items.length) break;
      last = i;
      const c = d.charms.get(items[i]);
      if (c) {
        if (g.money < c.price) { await this.dialog.show(['錢不夠喔。']); continue; }
        g.money -= c.price;
        panel.set(`錢包：${g.money} 元`); // 講「買了」的時候錢包已經是買完的數字
        gainCharm(g, c.id);
        await this.dialog.show([`買了${c.name}。`, '在選單的「隊伍」裡選一隻島獸，「帶小物」就能帶上。']);
        continue;
      }
      const it = d.items.get(items[i])!;
      if (g.money < it.price) { await this.dialog.show(['錢不夠喔。']); continue; }
      g.money -= it.price;
      panel.set(`錢包：${g.money} 元`);
      g.bag[it.id] = (g.bag[it.id] ?? 0) + 1;
      await this.dialog.show([`買了${it.name}。`]);
    }
    panel.destroy();
    this.panels = this.panels.filter((x) => x !== panel);
  }

  // ---------- 動畫 ----------
  /**
   * 走路：四格輪流換（跨步、併攏、另一腳跨步、併攏），身體輕輕上下（v1.1；之前是一張圖上下彈、左右搖的紙偶式）。
   * 停下來不歸零，下一格接著換另一隻腳。「減少動態」時照樣換腳（是人在走，不是畫面在晃），只是不上下彈。
   */
  private animate(w: Walker, dt: number) {
    let frame: number;
    if (w.moving) {
      w.still = 0;
      w.phase = (w.phase + dt / STEP_MS * Math.PI) % (Math.PI * 2);
      frame = WALK_FRAMES[Math.floor(w.phase / (Math.PI / 2)) % 4];
    } else {
      w.still++;
      frame = w.still < STAND_AFTER_UPDATES ? w.frame : 0;
    }
    if (frame !== w.frame) { w.frame = frame; this.applyFacing(w); }
    // 只有彈的高度變了才動 y：站著的時候不碰，過場直接拿人物的圖做動畫（颱風夜阿橘追小風）才不會每格被拉回原位
    const bob = w.moving && !reducedMotion() ? Math.abs(Math.sin(w.phase)) * (w.prefix === 'hero' ? 2 : 1.5) : 0;
    if (bob !== w.bob) { w.bob = bob; w.sprite.setY(w.baseY - bob); }
    this.syncGrass(w);
  }

  private drawGrid() {
    const m = session.map, T = m.tileSize;
    const g = this.add.graphics().setDepth(5000);
    m.rows.forEach((row, y) => [...row].forEach((c, x) => {
      const t = m.legend[c];
      if (!t.walk) g.fillStyle(0xff0000, 0.25).fillRect(x * T, y * T, T, T);
      else if (t.encounter) g.fillStyle(0x00ff00, 0.2).fillRect(x * T, y * T, T, T);
      g.lineStyle(1, 0x000000, 0.25).strokeRect(x * T, y * T, T, T);
    }));
  }

  // ---------- 自動試玩用 ----------
  /** 從主角現在的位置走到 (x,y) 的方向序列（避開村民） */
  pathTo(x: number, y: number) {
    return findPath(session.map, this.hero.tx, this.hero.ty, x, y, (a, b) => this.occupied(a, b));
  }

  /** 對話框放上方嗎：主角或面前那格（說話的對象、在看的東西）會被下方的框蓋住，而且上方的框不會蓋到，就放上方。
   *  說話的人站在別處（「阿明：「…」」）：上下兩邊都會蓋到東西時，留下說話的人那一邊不蓋
   *  （v1.1.3 盲測 Codex：阿明說「可是它在哭」，框放上方把他整個蓋住，只剩鞋尖）。
   *  主角不在畫面裡（鏡頭移去看別的地方）就照舊放下方。 */
  private dialogOnTop(lines: string[] = []) {
    // 選單、商店、作業紙開著（存檔結果、看作業的話）：上方是錢包、作業紙，對話框放回下方（v1.1 Codex review）
    if (this.pageOpen || this.menus.open || this.panels.length) return false;
    // 燈塔送別：主角、阿橘、阿明都站在畫面下方（背影），對話框放下方會整個蓋住；傘和風颱仔在中間偏下，上方只有天空
    // （v1.1.5 盲測 Gemini：送別第一句「傘撐在陽台上……」主角整個被對話框蓋住）。傘飛走之後（far、done）回到一般規則
    if (this.sendoff && !this.card?.shown && (this.sendoff.stage === 'open' || this.sendoff.stage === 'kite' || this.sendoff.stage === 'line')) return true;
    const cam = this.cameras.main, v = cam.worldView, vs = viewSize(this), o = uiOffset(this), T = session.map.tileSize;
    const sy = (wy: number) => (wy - v.y) / v.height * vs.height;
    const hb = this.hero.sprite.getBounds();
    const d = DIRS[this.hero.facing];
    const fy = (this.hero.ty + d.dy) * T;
    // 面前那格的人、東西：腳在格子下緣附近，身體在上半；只算到格子六成高，擦到一點邊不算蓋住
    const top = sy(Math.min(hb.top, fy - T * 0.8)), bottom = sy(Math.max(hb.bottom, fy + T * 0.6));
    if (sy(hb.bottom) < 0 || sy(hb.top) > vs.height) return false;
    const coversBottom = (b: number) => b > o.y + BAND.y - 4, coversTop = (t: number) => t < o.y + TOP_Y + BAND.h + 4;
    // 這次要說的每一句裡、在畫面上的說話的人：先顧到他們，放上方或下方都會蓋到才看主角
    // （v1.1.4 Codex review：燈塔三樓第一句是旁白、第二句才是阿明，只看第一句會把阿明整個蓋住）
    let spkTop = false, spkBottom = false;
    for (const sp of new Set(lines.map((l) => this.speakerSprite(l)).filter((q) => q))) {
      const sb = sp!.getBounds(), st = sy(sb.top), sbm = sy(sb.bottom);
      if (sbm <= 0 || st >= vs.height) continue;
      if (coversTop(st)) spkTop = true;
      if (coversBottom(sbm)) spkBottom = true;
    }
    if (spkBottom !== spkTop) return spkBottom;
    // 過場正在演的東西（山頂的小風）：跟說話的人一樣，先顧到它（v1.1.7 盲測 Codex 圖 22）
    const f = this.summitShow?.focus();
    if (f) {
      const ft = sy(f.top), fb = sy(f.bottom);
      if (fb > 0 && ft < vs.height && coversTop(ft) !== coversBottom(fb)) return coversBottom(fb);
    }
    if (!coversBottom(bottom)) return false;
    return !coversTop(top);
  }

  /** 「阿明：「…」」這種句子，說話的人在地圖上的那個圖（不在這張地圖就沒有） */
  private speakerSprite(line?: string) {
    const name = line?.match(/^([^：「]{1,5})：「/)?.[1];
    const id = name && SPEAKER_NPC[name];
    return id ? this.npcs.find((n) => n.def.id === id && n.sprite.visible)?.sprite : undefined;
  }

  dialogRect() {
    return { ...this.dialog.screenRect, text: this.dialog.textRect };
  }

  /** 自動試玩用：直接顯示幾句對話（檢查長句排不排得下） */
  /** 自動測試用：地圖空著的時候才說話（劇情進行中插話會把原本的劇情卡住，12/04 Codex review） */
  testSay(lines: string[]) {
    if (this.busy || this.dialog.isOpen || this.menus.open) return false;
    this.busy = true;
    void this.dialog.show(lines).then(() => { this.busy = false; });
    return true;
  }

  /** 自動測試、截圖用：直接演一段過場（地圖空著的時候） */
  /** 自動試玩：直接跑一個腳本（中場這種要打完整個廟埕才會到的，不用每次從頭打） */
  testRun(id: string) {
    if (this.busy || this.dialog.isOpen || this.menus.open || !data().scripts[id]) return false;
    void this.run(id);
    return true;
  }

  testCutscene(id: string) {
    if (this.busy || this.dialog.isOpen || this.menus.open) return false;
    this.busy = true;
    void (this.host().cutscene?.(id) ?? Promise.resolve()).then(() => { this.busy = false; });
    return true;
  }

  /** 能不能重開場景換畫風：沒有對話、選單、腳本，也沒在走路 */
  canRestyle() {
    return !this.busy && !this.menus.open && !this.dialog.isOpen && !this.hero.moving;
  }

  snapshot() {
    return {
      map: session.game.map, x: this.hero.tx, y: this.hero.ty, facing: this.hero.facing, moving: this.hero.moving, resumeNote: this.resumeText,
      cat: { x: this.cat.tx, y: this.cat.ty }, heroTex: this.hero.sprite.texture.key, heroFrame: this.hero.frame, catFrame: this.cat.frame,
      // 前景：主角現在被哪一塊擋住（遮罩的來源圖），沒有就是 null
      heroBehind: ((this.hero.sprite.mask as Phaser.Display.Masks.BitmapMask | null)?.bitmapMask as Phaser.GameObjects.Image | undefined)?.texture.key ?? null, mapTex: this.mapTex, dialog: this.dialog.isOpen ? this.dialog.currentText : null, busy: this.busy,
      menu: this.menus.open ? this.menus.top!.index : null, menuItems: this.menus.open ? this.menus.top!.entries : null, money: session.game.money, sfx: sfxLog.slice(-10),
      npcs: this.npcs.map((n) => ({ id: n.def.id, x: n.x, y: n.y, bubble: n.bubble.visible })),
      sendoff: this.sendoff ? { stage: this.sendoff.stage, pulls: this.sendoff.pulls, waiting: this.sendoff.waiting } : null,
      morning: { fallen: !!this.fallen?.active, partner: this.partner?.active ? this.partnerSpecies : null, pageAt: this.pageAt, cat: [this.cat.tx, this.cat.ty] },
      card: this.card?.shown ?? null,
      tower: this.gusts || this.guide ? { guide: this.guide?.index ?? null, guideGone: this.guide?.gone ?? null, gusts: this.gusts?.count ?? 0, pushes: this.gusts?.pushes ?? 0, warning: this.gusts?.warning ?? false } : null,
      spots: this.spotBubbles.filter((b) => b.g.visible).map((b) => `${b.x},${b.y}`),
      grass: { hero: this.hero.grass, cat: this.cat.grass }, act: this.actLabel, rustles: this.rustleCount, ambient: this.ambientCount, ambientAt: this.ambientAt,
      obstacles: Object.fromEntries(this.obstacles.map((v) => [v.ob.flag, v.cleared])), weather: this.clouds.weather.stage, emotes: this.emoteLog, cutscenes: this.cutsceneLog,
      pickups: this.pickups.map((p) => `${p.def.id}@${p.def.x},${p.def.y}`), page: this.pageOpen, cutscene: this.cutsceneOn,
    };
  }
}
