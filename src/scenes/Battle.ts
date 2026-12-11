// 戰鬥畫面：照 core/battle.ts 回傳的事件一個一個播（訊息、扣血、收服搖晃…）。
import Phaser from 'phaser';
import {
  activeMon, battleCaptureChance, effectiveness, forcedSwitch, matchup, needSwitch, resolveTurn, startBattle, typeRule,
  type Action, type BattleEvent, type BattleState, type Side,
  outOfMoves, STRUGGLE, STAGE_NAME, freshStages,
} from '../core/battle';
import { data, powerText, type StageKey } from '../core/data';
import { music } from '../audio';
import { sfx, sfxLog } from '../sfx';
import { rgbOf, wipeColor } from '../ui/transition';
import { MAX_PARTY, STAYS_IN_PARTY, addCaught, addCaughtSwap, markSeen } from '../core/game';
import { displayName, trainerMon, expForLevel, maxHp, replaceMove, restore, type Mon } from '../core/monster';
import { MAPS, START_MAP } from '../core/world';
import type { OverworldData } from './Overworld';
import { reducedMotion, takePressed } from '../input';
import { saveGame, session } from '../session';
import { drawPanel, textStyle, type Theme } from '../theme';
import { darkenForWhite } from '../core/color';
import { BAND, bottomBand, DESIGN_H, DESIGN_W, DialogBox, Menu, uiOffset } from '../ui/widgets';
import { COMPACT, flatCamera, viewSize } from '../ui/view';
import { areaImages, loadOnly } from '../ui/lazy';
import { startRain, stopRain } from '../ui/rain';
import { showEmote } from '../ui/emote';
import { habitLabel, spinBlocks, type HabitState } from '../core/habit';
import { announce } from '../ui/announce';
import { setActionLabel, setBackLabel } from '../ui/hints';
import { playHit, playMove, type AnimCtx } from '../ui/moveanim';
import { ambience } from '../ambience';
import { NO_START, noWidow } from '../core/kinsoku';

const MSG_AUTO = 1100;

interface InfoBox {
  g: Phaser.GameObjects.Graphics;
  name: Phaser.GameObjects.Text;
  hpText?: Phaser.GameObjects.Text;
  bar: Phaser.GameObjects.Graphics;
  exp?: Phaser.GameObjects.Graphics;
  shownHp: number;
  rect: { x: number; y: number; w: number; h: number };
}

/** 小紙傘的橘色（擋風格亮起來的顏色） */
const UMBRELLA = 0xe07b39;

export class BattleScene extends Phaser.Scene {
  private inputGraceUntil = 0;
  /** 頭目頭上轉圈的漩渦（「被怪風吹得暈頭轉向」） */
  private daze?: Phaser.GameObjects.Graphics;
  private st!: BattleState;
  private enemy!: Mon;
  private enemies: Mon[] = [];
  private dialog!: DialogBox;
  private menu: Menu | null = null;
  private prompt!: Phaser.GameObjects.Text;
  private promptPanel!: Phaser.GameObjects.Graphics;
  private promptW = 400;
  private sprites: Record<Side, Phaser.GameObjects.Image> = {} as never;
  /** 腳下的影子：島獸不在場上（倒下、躲進傘裡）時跟著收掉（v1.1.33 盲測 Codex t0200、t0227：空地上留著影子，以為牠還會出現） */
  private shadows: Record<Side, Phaser.GameObjects.Ellipse> = {} as never;
  // 手機（COMPACT）的下方介面比較高，玩家狀態框頂在 y=344：敵方往上挪，腳底和影子才不會被框蓋住
  // 我方島獸的圖底部（y + 40）只壓進下方介面 8 點：以前固定在 470，手機的介面比較高，戰報一出來就蓋掉阿橘下半身（v1.1.13 盲測 Codex 圖 4、7、19）
  private home: Record<Side, { x: number; y: number }> = { player: { x: 250, y: BAND.y - 32 }, enemy: { x: 720, y: COMPACT ? 318 : 352 } };
  private boxes: Record<Side, InfoBox> = {} as never;
  /** 對方的習性狀態（v0.5）：貼在對方體力框下面的小牌子，一直看得到 */
  private habitTag?: { g: Phaser.GameObjects.Graphics; text: Phaser.GameObjects.Text };
  /**
   * 攻擊、命中這些升降：播到哪裡畫到哪裡，換下場就清掉（核心換人時也歸零）。
   * v1.1.33 盲測 Codex P5：「命中下降」只在當下的訊息裡，翻過去光看狀態框不知道還有沒有影響
   */
  private stagesShown: Record<Side, Record<StageKey, number>> = { player: freshStages(), enemy: freshStages() };
  private stageTags: Partial<Record<Side, { g: Phaser.GameObjects.Graphics; text: Phaser.GameObjects.Text }>> = {};
  /** 最終戰上次顯示的已擋風次數：變多時小牌子跳一下 */
  private shownBlocked = 0;
  /** 下一個打到的是蓄力大招（重的聲音） */
  private heavyNext = false;
  /** 風颱仔那場：這回合播到哪的狀態（牌子照這個寫）；回到指令選單清掉 */
  private spinShown: HabitState | null = null;
  /** 畫面上的擋風格（風颱仔那一場）：開場照狀態，之後只在播到 blocks 事件時改 */
  private blocksShown: { filled: number; of: number } | null = null;
  /** home：收服時隊伍滿了，問誰去島獸之家（v1.7） */
  private phase: 'intro' | 'command' | 'learn' | 'home' | 'anim' | 'done' = 'intro';
  private theme!: Theme;
  private bg!: Phaser.GameObjects.Image;
  /** 目前選單是哪一個（轉螢幕時照原樣重開一次，位置才會對） */
  private reopenMenu: (() => void) | null = null;
  /** 野生的島獸冷靜下來了：下一次打開指令選單，「道具」亮一下（只亮一次） */
  private calmPulse = false;
  /** 野生的島獸害怕時的發抖（冷靜、收服、打倒就停） */
  private tremble: Phaser.Tweens.Tween | null = null;
  /** 風颱仔那一場（v1.0）：它一直轉；撐開擋風的傘 */
  private spinTw: Phaser.Tweens.Tween | null = null;
  private shield?: Phaser.GameObjects.Image;
  /** 資訊框顯示的是隊伍裡第幾隻：戰鬥核心會先算完整個回合，畫面要等播到「換人」才換名字和血條 */
  private shown: Record<Side, number> = { player: 0, enemy: 0 };

  constructor() {
    super('battle');
  }

  /** 訓練師戰：訓練師 id、打贏後要跑的腳本 */
  private trainer: string | undefined;
  private trainerImg?: Phaser.GameObjects.Image;
  private after: string | undefined;

  init(d: { enemy?: Mon; trainer?: string; after?: string }) {
    this.trainer = d.trainer;
    this.after = d.after;
    const tr = d.trainer ? data().trainers.get(d.trainer) : undefined;
    this.enemies = tr ? tr.party.map((p) => trainerMon(p, session.rng)) : [d.enemy!];
    this.enemy = this.enemies[0];
    this.menu = null;
    this.reopenMenu = null;
    this.shown = { player: 0, enemy: 0 };
    this.phase = 'intro';
    // 場景物件每場戰鬥都是同一個：上一場畫的東西已經被清掉了，留著舊的參照，第二場一 setText 就當掉
    // （v0.5 習性牌子第一版就是這樣：第一場正常，第二場進不了戰鬥）
    this.habitTag = undefined;
    this.stageTags = {};
    this.stagesShown = { player: freshStages(), enemy: freshStages() };
    this.shownBlocked = 0;
    this.blocksShown = null;
    this.floats = [];
    // 撐傘動畫播到一半就離開（例如關掉分頁再回來）：速度會留在場景上，下一場要還原
    this.throwing = false;
    this.lastThrow = null;
    this.tweens.timeScale = 1; this.time.timeScale = 1;
    this.daze = undefined;
    this.tremble = null;
    this.calmPulse = false;
    this.spinTw = null;
    this.shield = undefined;
  }

  /** 這一區的大圖（戰鬥背景、地圖等）用到才載；跟地圖留同一組，打完回去不用重載（src/ui/lazy.ts） */
  preload() {
    loadOnly(this, areaImages());
  }

  create() {
    flatCamera(this);
    const t = (this.theme = session.theme);
    const hi = session.set.hiDpi ? 0.5 : 1;
    // 背景撐滿整個畫布（手機橫放比較寬），底部對齊；角色與介面放在中間 960×640 這塊
    this.bg = this.add.image(DESIGN_W / 2, DESIGN_H, session.tex(session.map.art.battlebg)).setOrigin(0.5, 1);
    const tr = this.trainer ? data().trainers.get(this.trainer) : undefined;
    this.st = startBattle(session.game.party, this.enemies, !tr, tr ? { name: tr.name, guardian: tr.guardian } : undefined);
    this.st.firstCatch = !tr && session.game.party.length === 1 && session.game.storage.length === 0;
    this.blocksShown = spinBlocks(this.st.habit);
    for (const e of this.enemies) markSeen(session.game, e.species);
    music.play(this, tr?.bgm ?? 'bgm_battle');
    // 燈塔頂：狂風暴雨（v1.1.11 盲測 Gemini 963 秒：聽起來只有配樂）。其他戰鬥接著地圖上的
    if (this.st.habit?.id === 'spin') ambience.set(this, 'storm');

    // 地上的影子
    this.shadows = {
      enemy: this.add.ellipse(this.home.enemy.x, this.home.enemy.y - 6, 220, 40, 0x000000, 0.18),
      player: this.add.ellipse(this.home.player.x, this.home.player.y - 4, 260, 46, 0x000000, 0.2),
    };
    // 訓練師站在島獸右後方，整場都在（v0.5 盲測 Codex：阿明第二場跟野生戰鬥同一個背景，進場看不出是第二次交手）
    const trTex = tr && !tr.guardian && tr.art ? session.tex(tr.art) : '';
    this.trainerImg = trTex && this.textures.exists(trTex)
      ? this.add.image(this.home.enemy.x + 190, this.home.enemy.y - 34, trTex).setOrigin(0.5, 1)
      : undefined;
    this.trainerImg?.setScale(220 / this.trainerImg.height);
    this.sprites.enemy = this.add.image(this.home.enemy.x, this.home.enemy.y, this.monTex(this.enemy, 'front')).setOrigin(0.5, 1).setScale(hi);
    this.sprites.player = this.add.image(this.home.player.x, this.home.player.y + 40, this.monTex(activeMon(this.st.player), 'back')).setOrigin(0.5, 1).setScale(hi);
    if (activeMon(this.st.player).species !== 'orange_cat') this.sprites.player.setFlipX(true);

    this.boxes.enemy = this.makeBox('enemy', { x: 40, y: 36, w: 380, h: 96 });
    this.refreshHabit();
    this.boxes.player = this.makeBox('player', { x: bottomBand(this).right - 384, y: BAND.y - 104, w: 384, h: 96 });
    this.dialog = new DialogBox(this, t);
    this.promptPanel = this.add.graphics().setDepth(900);
    this.prompt = this.add.text(44, BAND.y + 24, '', textStyle(t)).setDepth(901);
    this.promptPanel.setVisible(false); this.prompt.setVisible(false);
    this.layout();
    this.scale.on('resize', this.layout, this);
    this.events.once('shutdown', () => this.scale.off('resize', this.layout, this));

    // 出場動畫
    const rm = reducedMotion();
    if (!rm) {
      const dim = !!session.map.dim;
      const [r, g, b] = rgbOf(wipeColor(t.panel, dim));
      this.cameras.main.fadeIn(dim ? 450 : 300, r, g, b); // 從進戰鬥轉場的紙色淡進來（暗的地方從暗一點的紙色、慢一點）
      const ox = uiOffset(this).x;
      this.sprites.enemy.x += 400 + ox;
      this.tweens.add({ targets: this.sprites.enemy, x: this.home.enemy.x, duration: 600, ease: 'Cubic.out' });
      if (this.trainerImg) {
        const tx = this.trainerImg.x;
        this.trainerImg.x += 400 + ox;
        this.tweens.add({ targets: this.trainerImg, x: tx, duration: 640, ease: 'Cubic.out' });
      }
      this.sprites.player.x -= 400 + ox;
      this.tweens.add({ targets: this.sprites.player, x: this.home.player.x, duration: 600, ease: 'Cubic.out' });
    }
    this.time.delayedCall(rm ? 50 : 650, async () => {
      const foe = this.st.foe;
      // 野生的島獸是被怪風嚇到的：開場寫牠害怕的樣子（研究：story_research.md 第 4 節「戰鬥改成安撫」）
      const scared = data().species.get(this.enemy.species)?.scared;
      const first = !foe ? (scared ? `野生的${displayName(this.enemy)}${scared}！` : `野生的${displayName(this.enemy)}跳出來了！`)
        : foe.guardian ? `${displayName(this.enemy)}撲過來了！` : `${foe.name}派出了${displayName(this.enemy)}！`;
      if (!foe && scared) this.startTremble();
      // 風颱仔那一場：一開始就講怎麼幫牠（v1.0 盲測：「它是不是在怕？」之後直接開打，玩家不知道怎麼做才是在幫牠）
      // 「擋住三陣」：交代體力框裡那三格在數什麼（v1.1.29 盲測：三格空的「擋風」第一次看不懂）
      const how = this.isSpin() ? [`${displayName(this.enemy)}一害怕就捲起大風。撐傘替牠擋住三陣大風，牠就會放心。`] : [];
      // 開場那幾句說的是戰鬥畫面上的東西（燈塔頂縮在角落的小風）：講完再講怎麼幫牠，第一句「撲過來了」就不用了
      const intro = tr?.introInBattle ? tr.intro : null;
      await this.dialog.show([...(intro ?? [first]), ...how, `上吧，${displayName(activeMon(this.st.player))}！`], MSG_AUTO);
      this.commandMenu();
    });
    this.events.once('shutdown', () => { takePressed(); setBackLabel(false); this.showSkip(false); });
    this.inputGraceUntil = this.game.loop.time + 300; // 不用 this.time.now：場景重開時還停在上一場
    if (this.isSpin()) this.startSpin();
    else if (tr?.guardian) this.startDaze();
  }

  /** 鏡頭往回捲，讓設計區塊在畫布正中間；背景放大到蓋滿整個畫布。 */
  private layout() {
    const { width: W, height: H } = viewSize(this);
    const o = uiOffset(this);
    this.cameras.main.setScroll(-o.x, -o.y);
    const k = Math.max(W / DESIGN_W, H / DESIGN_H);
    this.bg.setDisplaySize(DESIGN_W * k, DESIGN_H * k).setPosition(DESIGN_W / 2, DESIGN_H + o.y);
    this.dialog?.relayout();
    if (!this.promptPanel) return;
    // 下方介面列：觸控時避開兩邊的按鈕；玩家資訊框靠右對齊選單
    const b = bottomBand(this);
    this.drawPromptPanel();
    this.promptW = Math.max(160, b.right - b.left - 384 - 56);
    this.fitPrompt();
    const pb = this.boxes.player;
    if (pb) { pb.rect.x = b.right - pb.rect.w; this.placeBox('player'); }
    if (this.menu && this.reopenMenu) {
      // 轉手機、切全螢幕：用新尺寸重開同一個選單，游標留在原本的位置
      const idx = this.menu.index;
      this.reopenMenu();
      this.menu?.setIndex(idx);
    }
  }

  private monTex(m: Mon, view: 'front' | 'back') {
    const k = session.tex(data().species.get(m.species)!.art[view]);
    return this.textures.exists(k) ? k : session.tex('wanglai_front'); // 圖還沒做好先借用
  }

  private makeBox(side: Side, rect: { x: number; y: number; w: number; h: number }): InfoBox {
    const t = this.theme;
    const g = this.add.graphics().setDepth(800);
    const name = this.add.text(0, 0, '', textStyle(t)).setDepth(801);
    const bar = this.add.graphics().setDepth(801);
    const box: InfoBox = { g, name, bar, shownHp: 0, rect };
    this.shown[side] = this.st[side].active;
    if (side === 'player') {
      box.hpText = this.add.text(0, 0, '', textStyle(t, t.smallSize)).setOrigin(1, 0).setDepth(801);
      box.exp = this.add.graphics().setDepth(801);
    }
    const m = this.st[side].party[this.shown[side]];
    box.shownHp = m.hp;
    this.boxes[side] = box;
    this.placeBox(side);
    return box;
  }

  private placeBox(side: Side) {
    const b = this.boxes[side], r = b.rect;
    b.g.clear();
    drawPanel(b.g, this.theme, r.x, r.y, r.w, r.h);
    b.name.setPosition(r.x + 22, r.y + 14);
    b.hpText?.setPosition(r.x + r.w - 22, r.y + 16);
    this.refreshBox(side);
  }

  private refreshBox(side: Side) {
    const t = this.theme;
    const b = this.boxes[side];
    if (!b) return;
    const m = this.st[side].party[this.shown[side]];
    const d = data();
    const sp = d.species.get(m.species)!;
    const type = d.types.get(sp.type)!;
    b.name.setText(`${displayName(m)}　Lv${m.level}`);
    const tagX = b.rect.x + 22 + b.name.width + 12;
    const mx = maxHp(m);
    const ratio = Math.max(0, Math.min(1, b.shownHp / mx));
    const bx = b.rect.x + 70, by = b.rect.y + 56, bw = b.rect.w - 96, bh = COMPACT ? 16 : 12;
    if (b.hpText) b.hpText.setVisible(true);
    b.bar.clear();
    // 屬性標籤
    b.bar.fillStyle(darkenForWhite(Phaser.Display.Color.HexStringToColor(type.color).color), 1);
    if (t.radius) b.bar.fillRoundedRect(tagX, b.rect.y + 16, 34, 26, 8); else b.bar.fillRect(tagX, b.rect.y + 16, 34, 26);
    if (!b.name.getData('tag')) {
      const tag = this.add.text(0, 0, '', textStyle(t, t.smallSize, '#ffffff')).setOrigin(0.5).setDepth(802);
      b.name.setData('tag', tag);
    }
    (b.name.getData('tag') as Phaser.GameObjects.Text).setText(type.name).setPosition(tagX + 17, b.rect.y + 29);
    // 體力條。風颱仔那一場換成「擋風」格：這場不是要打倒牠（v1.1.11 盲測 Codex 圖 31、32：滿格的綠條最醒目，縮進傘裡了還是滿格）
    const blocks = side === 'enemy' ? this.blocksShown : null;
    if (blocks) this.drawBlocks(b.bar, blocks, bx, by, bw, bh);
    else {
      b.bar.fillStyle(t.hpBack, 1).fillRect(bx, by, bw, bh);
      const col = ratio > 0.5 ? t.hpGood : ratio > 0.2 ? t.hpMid : t.hpLow;
      b.bar.fillStyle(col, 1).fillRect(bx, by, bw * ratio, bh);
      b.bar.lineStyle(2, t.border, 1).strokeRect(bx, by, bw, bh);
    }
    if (!b.name.getData('hp')) {
      const hp = this.add.text(b.rect.x + 22, by - 7, '體力', textStyle(t, t.smallSize - 2, t.textDim)).setDepth(802);
      b.name.setData('hp', hp);
    }
    (b.name.getData('hp') as Phaser.GameObjects.Text).setText(blocks ? '擋風' : '體力');
    // 擋了幾陣寫成數字，放在跟主角體力數字一樣的位置（v1.1.29 盲測 Codex：寫成「已擋住 1/3」）
    if (blocks && !b.name.getData('blk')) b.name.setData('blk', this.add.text(0, 0, '', textStyle(t, t.smallSize)).setOrigin(1, 0).setDepth(801));
    const blk = b.name.getData('blk') as Phaser.GameObjects.Text | undefined;
    blk?.setVisible(!!blocks).setText(blocks ? `擋住 ${Math.min(blocks.filled, blocks.of)}/${blocks.of}` : '').setPosition(b.rect.x + b.rect.w - 22, b.rect.y + 16);
    if (b.hpText) b.hpText.setText(`${Math.round(b.shownHp)} / ${mx}`);
    if (b.exp) {
      const lo = expForLevel(m.level), hi = expForLevel(m.level + 1);
      const r = Math.max(0, Math.min(1, (m.exp - lo) / Math.max(1, hi - lo)));
      b.exp.clear().fillStyle(t.hpBack, 1).fillRect(b.rect.x + 22, b.rect.y + b.rect.h - 13, b.rect.w - 44, 5);
      b.exp.fillStyle(0x5aa0e0, 1).fillRect(b.rect.x + 22, b.rect.y + b.rect.h - 13, (b.rect.w - 44) * r, 5);
    }
  }

  /** 擋風格：擋住一陣亮一格（傘的橘色），新亮的那格外面擴散一圈 */
  private drawBlocks(g: Phaser.GameObjects.Graphics, k: { filled: number; of: number }, bx: number, by: number, bw: number, bh: number) {
    const t = this.theme, gap = 10, h = bh + 6, y = by - 3;
    const w = (bw - gap * (k.of - 1)) / k.of;
    for (let i = 0; i < k.of; i++) {
      const x = bx + i * (w + gap), on = i < k.filled;
      g.fillStyle(on ? UMBRELLA : t.hpBack, 1).fillRoundedRect(x, y, w, h, 5);
      g.lineStyle(2, t.border, 1).strokeRoundedRect(x, y, w, h, 5);
    }
    if (k.filled > this.shownBlocked && k.filled <= k.of && !reducedMotion()) {
      const i = k.filled - 1, cx = bx + i * (w + gap) + w / 2, cy = y + h / 2;
      const ring = this.add.graphics().setDepth(803).setPosition(cx, cy);
      ring.lineStyle(3, UMBRELLA, 1).strokeRoundedRect(-w / 2, -h / 2, w, h, 5);
      this.tweens.add({ targets: ring, scale: 1.5, alpha: 0, duration: 520, ease: 'Quad.out', onComplete: () => ring.destroy() });
    }
    this.shownBlocked = k.filled;
  }

  /** 習性的小牌子：對方體力框正下方（Codex 審查：預告一翻頁就得靠記憶，狀態要一直留在體力條旁） */
  private refreshHabit() {
    const label = this.habitText();
    const t = this.theme;
    if (!label) { this.habitTag?.g.setVisible(false); this.habitTag?.text.setVisible(false); this.refreshStages('enemy'); return; }
    if (!this.habitTag) {
      this.habitTag = {
        g: this.add.graphics().setDepth(800),
        text: this.add.text(0, 0, '', textStyle(t, t.smallSize)).setOrigin(0, 0.5).setDepth(801),
      };
    }
    const { g, text } = this.habitTag;
    const r = this.boxes.enemy.rect;
    // 最終戰的牌子用一般字級（寫現在該做什麼）；擋了幾陣畫在體力框的擋風格（drawBlocks）
    const spin = this.st.habit?.id === 'spin' ? this.st.habit : null;
    text.setFontSize(spin ? t.fontSize : t.smallSize);
    text.setText(label).setVisible(true);
    const w = text.width + 32, h = t.smallSize + 18, y = r.y + r.h + 6;
    g.clear().setVisible(true);
    drawPanel(g, t, r.x, y, w, h);
    text.setPosition(r.x + 16, y + h / 2);
    this.refreshStages('enemy');
  }

  /** 升降的小牌子：對方的在體力框下面（習性牌子右邊），自己的在體力框右上方（左邊是對方的影子） */
  private refreshStages(side: Side) {
    const s = this.stagesShown[side];
    const label = (Object.keys(STAGE_NAME) as StageKey[]).filter((k) => s[k] !== 0)
      .map((k) => `${STAGE_NAME[k]}${(s[k] > 0 ? '↑' : '↓').repeat(Math.min(3, Math.abs(s[k])))}`).join('　');
    let tag = this.stageTags[side];
    if (!label || !this.boxes[side]) { tag?.g.setVisible(false); tag?.text.setVisible(false); return; }
    const t = this.theme;
    if (!tag) tag = this.stageTags[side] = { g: this.add.graphics().setDepth(800), text: this.add.text(0, 0, '', textStyle(t, t.smallSize)).setOrigin(0, 0.5).setDepth(801) };
    tag.text.setText(label).setVisible(true);
    const w = tag.text.width + 32, h = t.smallSize + 18, r = this.boxes[side].rect;
    const habitOn = side === 'enemy' && !!this.habitTag?.text.visible;
    const x = side === 'player' ? r.x + r.w - w : habitOn ? this.habitTag!.text.x + this.habitTag!.text.width + 16 + 8 : r.x;
    const y = side === 'player' ? r.y - h - 6 : r.y + r.h + 6;
    tag.g.clear().setVisible(true);
    drawPanel(tag.g, t, x, y, w, h);
    tag.text.setPosition(x + 16, y + h / 2);
  }

  private habitText(): string | null {
    if (this.shown.enemy !== this.st.enemy.active) return null; // 換下一隻的動畫還沒播到
    const m = activeMon(this.st.enemy);
    if (m.hp <= 0 || this.st.result) return null;
    const d = data();
    // 第一次收服（還沒收過任何島獸）：打到一半以下，提示現在可以撐傘（v1.1.13 盲測 Codex 圖 4：怕把牠打倒、不知道什麼時候撐傘）
    // 傘用完了就不提示（Codex review v1.1.14：最後一把傘沒收成，牌子還叫你去「道具」）
    const hasUmbrella = Object.entries(session.game.bag).some(([id, n]) => (n ?? 0) > 0 && d.items.get(id)?.kind === 'capture');
    if (!this.st.habit && this.st.firstCatch && hasUmbrella && m.hp * 2 <= maxHp(m, d)) return '牠累了：從「道具」撐傘讓牠躲進來';
    return habitLabel(this.spinShown ?? this.st.habit, m.status === 'soaked', (id) => d.moves.get(id)?.name ?? id);
  }

  // ---------- 選單 ----------
  private showPrompt(text: string, shrinkOnly = false) {
    this.promptPanel.setVisible(true);
    this.prompt.setVisible(true).setText(text);
    if (!shrinkOnly) { this.setPromptGrow(0); return this.fitPrompt(); }
    // 自己分好行的（招式說明）：只縮小不換行（Phaser 的進階換行遇到 \n 會多空一行）
    this.prompt.setScale(1).setWordWrapWidth(null);
    // 小手機（667×375）縮到 78% 還放不下：照寬度重新分行（12/05 Codex review：「威力 40　還能用 30 次」被右邊的選單蓋住）
    if (this.promptW / this.prompt.width < 0.78) this.prompt.setText(this.packLines(text, this.promptW / 0.78));
    const maxH = BAND.h - 36;
    // 字最小縮到 78%；還是太高就讓說明框往上長，不再縮字
    // （v1.1.27 多了相剋那行，小手機要 7 行：以前縮到 70% 也會掉到框外）
    const k = Math.max(0.78, Math.min(1, this.promptW / this.prompt.width, maxH / this.prompt.height));
    this.prompt.setScale(k);
    this.setPromptGrow(Math.max(0, Math.ceil(this.prompt.height * k - maxH)));
  }

  /** 說明框往上多長多少（只有招式說明在小手機放不下時不是 0） */
  private promptGrow = 0;
  private setPromptGrow(g: number) {
    if (g === this.promptGrow) return;
    this.promptGrow = g;
    this.drawPromptPanel();
  }

  /** 下方介面列的底框；往上長的那塊只到玩家體力框左邊（體力框比說明框低一層，不能蓋到） */
  private drawPromptPanel() {
    const b = bottomBand(this), g = this.promptGrow;
    this.promptPanel.clear();
    drawPanel(this.promptPanel, this.theme, b.left, BAND.y, b.right - b.left, BAND.h);
    if (g > 0) drawPanel(this.promptPanel, this.theme, b.left, BAND.y - g, b.right - 384 - 2 - b.left, BAND.h + g);
    this.prompt.setPosition(b.left + 28, BAND.y + 24 - g);
  }

  /** 照寬度分行：第一行（說明）和沒有「　」的行（相剋）一個字一個字排，標點不放行首；其他行照「　」分段排 */
  private packLines(text: string, maxW: number) {
    const measure = (t: string) => this.prompt.setText(t).width;
    const out: string[] = [];
    text.split('\n').forEach((line, li) => {
      const byChar = li === 0 || !line.includes('　');
      const parts = byChar ? [...line] : line.split('　');
      const sep = byChar ? '' : '　';
      const start = out.length;
      let cur = '';
      for (const part of parts) {
        const next = cur ? cur + sep + part : part;
        if (!cur || measure(next) <= maxW) { cur = next; continue; }
        // 標點不放行首（core/kinsoku.ts；12/06 纏線說明的「；」掉到行首）。一個字一個字排的行：跟對話框一樣把前一個字一起帶下去，
        // 不掛在行尾（v1.1.27 小手機「雨：打晴很有效，」的逗號凸出框外）；照「　」分段的行照舊掛在後面
        if (!NO_START.includes(part[0])) { out.push(cur); cur = part; }
        else if (byChar && [...cur].length > 1) { const cs = [...cur]; out.push(cs.slice(0, -1).join('')); cur = cs[cs.length - 1] + part; }
        else cur = next;
      }
      if (cur) out.push(cur);
      // 最後一行只剩一個字（「攻擊下／降。」，v1.1.32 盲測）：跟對話框同一條規則往回補
      if (byChar) out.push(...noWidow(out.splice(start), (l) => measure(l) <= maxW));
    });
    return out.join('\n');
  }

  /** 提示放不下一行時先縮小字（最多縮到 78%），還是放不下才換行；免得只剩一個問號掉到第二行 */
  private fitPrompt() {
    const w = this.promptW;
    this.prompt.setScale(1).setWordWrapWidth(null);
    const nat = this.prompt.width;
    if (nat > w) {
      const k = Math.max(0.78, w / nat);
      this.prompt.setScale(k).setWordWrapWidth(w / k, true);
    }
  }

  private hidePrompt() {
    this.promptPanel.setVisible(false);
    this.prompt.setVisible(false);
  }

  /** 下方整條的選單（招式、道具、隊伍） */
  private wideRect() {
    const b = bottomBand(this);
    return { x: b.left, y: BAND.y, w: b.right - b.left, h: BAND.h };
  }

  private setMenu(m: Menu | null) {
    this.menu?.destroy();
    this.menu = m;
  }

  private commandMenu() {
    this.spinShown = null; // 回到指令：牌子照現在的狀態
    this.refreshHabit();
    if (needSwitch(this.st)) return this.partyMenu(true);
    this.phase = 'command';
    this.showPrompt(`${displayName(activeMon(this.st.player))}要做什麼？`);
    const b = bottomBand(this);
    this.reopenMenu = () => this.commandMenu();
    // 野生的：「道具」下面直接寫撐傘的機會（v0.3 盲測：做決定最需要的數字藏在下一層；沒收成回來也一眼看得到現在幾成）
    let best = 0;
    if (this.st.wild) {
      const d = data();
      for (const [id, n] of Object.entries(session.game.bag)) {
        const it = d.items.get(id);
        if (n && n > 0 && it?.kind === 'capture') best = Math.max(best, battleCaptureChance(this.st, it.bonus));
      }
    }
    const itemSub = best > 0 ? `撐傘約 ${Math.round(best * 100)}%` : undefined;
    // 風颱仔那一場：「逃跑」那格換成傘鍵（Codex 審查：玩家會照習慣進「道具」；空背包也要能過關）
    const spin = this.st.habit?.id === 'spin' ? this.st.habit : null;
    const last = !spin ? { label: '逃跑' }
      : spin.calm ? { label: '讓牠躲', sub: '牠想躲進傘裡' }
      : { label: `替${displayName(this.enemy)}擋風`, sub: spin.guard ? '傘撐著' : spin.gustNext ? '大風要來了！' : '先撐著等風' };
    const m = new Menu(this, this.theme, [{ label: '招式' }, { label: '道具', sub: itemSub }, { label: '隊伍' }, last], { x: b.right - 384, y: BAND.y, w: 384, h: BAND.h });
    m.onSelect = (i) => {
      if (i === 0) this.moveMenu();
      else if (i === 1) this.itemMenu();
      else if (i === 2) this.partyMenu(false);
      else this.act(spin ? { kind: 'umbrella' } : { kind: 'run' });
    };
    this.setMenu(m);
    if (this.calmPulse) { this.calmPulse = false; m.pulse(spin ? 3 : 1); }
    else if (spin && spin.gustNext && !spin.guard) m.pulse(3);
    // 大風要來、或放心了：游標直接停在傘鍵（v1.1.3 盲測 Codex：起大風的回合游標還停在「招式」）
    if (spin && (spin.calm || (spin.gustNext && !spin.guard))) m.setIndex(3);
  }

  private moveMenu() {
    const d = data();
    const me = activeMon(this.st.player);
    const out = outOfMoves(me);
    const foeType = d.species.get(activeMon(this.st.enemy).species)!.type;
    // 打牠有沒有效直接寫在每一招下面（v1.1.5 盲測 Gemini；手機上點一下就出招，左邊的說明只看得到游標那一招）。
    // 格子放不下「屬性、次數、有效」三樣：有效的時候寫屬性和有效，次數移到左邊的說明，剩 5 次以下才擠回來
    const items = out
      ? [{ label: d.moves.get(STRUGGLE)!.name, sub: '招式都用完了　自己也會受傷' }]
      : me.moves.map((s) => {
        const mv = d.moves.get(s.id)!;
        const e = mv.power ? effectiveness(mv.type, foeType, d) : 1;
        const tag = e > 1 ? '很有效' : e < 1 ? '不太有效' : '';
        const tn = d.types.get(mv.type)!.name;
        const sub = !tag ? `${tn}　${s.pp}/${mv.pp} 次` : s.pp <= 5 ? `${tag}　剩 ${s.pp} 次` : `${tn}　${tag}`;
        // 「不太有效」不用淡色：textDim 在框上對比只有 3.97:1，字本身已經寫了不太有效（12/05 Codex review）
        const say = `${mv.name}，${tn}${tag ? `，${tag}` : ''}，還能用 ${s.pp} 次`;
        return { label: mv.name, sub, subColor: e > 1 ? this.theme.textGood : undefined, disabled: s.pp <= 0, say };
      });
    this.reopenMenu = () => this.moveMenu();
    // 招式選單放右邊（跟主指令一樣寬），左邊的提示框寫游標停的那一招做什麼、打牠有沒有效
    // （v0.5 盲測 Codex：撐傘的機會寫得很清楚，招式卻只有名字、屬性、次數，沒辦法照這個決定出招或換隊）
    const b = bottomBand(this);
    const m = new Menu(this, this.theme, items, { x: b.right - 384, y: BAND.y, w: 384, h: BAND.h });
    const explain = (i: number) => {
      if (out) return '招式都用完了，只能硬撞一下，\n自己也會受傷。';
      const s = me.moves[i], mv = d.moves.get(s.id)!;
      if (!mv.power) return `${mv.text}\n不會造成傷害`;
      const e = effectiveness(mv.type, foeType, d);
      // 次數：按鈕上寫了（沒有很有效／不太有效、或剩 5 次以下）就不重複，小手機省一行（v1.1.27）
      const left = e !== 1 && s.pp > 5 ? `　還能用 ${s.pp} 次` : '';
      // 最後一行寫這個屬性的相剋（v1.1.27）：阿伯只講過一次，選招的時候要看得到
      return `${mv.text}\n威力 ${powerText(mv)}${left}${e > 1 ? '　對牠效果很好' : e < 1 ? '　對牠效果不好' : ''}\n${typeRule(mv.type, d)}`;
    };
    m.onMove = (i) => this.showPrompt(explain(i), true);
    this.showPrompt(explain(0), true);
    m.onSelect = (i) => this.act({ kind: 'move', index: out ? -1 : i });
    m.onCancel = () => this.commandMenu();
    this.setMenu(m);
  }

  private itemMenu() {
    const d = data();
    const bag = session.game.bag;
    const ids = Object.keys(bag).filter((k) => bag[k] > 0 && d.items.has(k));
    if (!ids.length) {
      this.showPrompt('背包裡沒有可以用的東西。');
      return;
    }
    this.hidePrompt();
    const me = activeMon(this.st.player);
    const full = me.hp >= maxHp(me);
    const wild = this.st.wild;
    const spin = this.st.habit?.id === 'spin' ? this.st.habit : null;
    const items = ids.map((id) => {
      const it = d.items.get(id)!;
      let sub = `剩 ${bag[id]} 個`;
      if (it.kind === 'capture' && spin) return { label: it.name, sub: spin.calm ? '讓牠躲進來（不會用掉）' : '拿來擋風（不會用掉）', disabled: false };
      if (it.kind === 'capture') sub += wild ? `　收服機會約 ${Math.round(battleCaptureChance(this.st, it.bonus) * 100)}%` : '　這場不能用';
      // 體力滿的時候補品反灰：12/04 v0.2.1 錄影裡喝了一瓶「恢復了 0 點體力」，白白浪費一回合和一瓶
      if (it.kind === 'heal' && full) sub += '　體力是滿的';
      // 補多少看得到（v1.0 盲測：紙傘有收服機會，青草茶卻只看得到剩幾個）：目前 → 喝完
      else if (it.kind === 'heal') sub += `　體力 ${me.hp} → ${Math.min(maxHp(me), me.hp + (it.amount ?? 0))}`;
      return { label: it.name, sub, disabled: (it.kind === 'capture' && !wild) || (it.kind === 'heal' && full) };
    });
    this.reopenMenu = () => this.itemMenu();
    const m = new Menu(this, this.theme, items, this.wideRect());
    // 游標放在最可能要用的：提示過「現在撐傘」就放在傘上，不然放在第一個能用的
    const kinds = ids.map((id) => d.items.get(id)!.kind);
    const capture = this.st.calmHinted ? items.findIndex((x, i) => kinds[i] === 'capture' && !x.disabled) : -1;
    const first = items.findIndex((x) => !x.disabled);
    m.setIndex(capture >= 0 ? capture : Math.max(0, first));
    m.onSelect = (i) => this.act({ kind: 'item', itemId: ids[i] });
    m.onCancel = () => this.commandMenu();
    this.setMenu(m);
  }

  private partyMenu(forced: boolean) {
    const party = session.game.party;
    this.phase = 'command';
    this.showPrompt(forced ? '換哪一隻上場？' : '');
    if (!forced) this.hidePrompt();
    // 每隻旁邊寫對上現在這隻是有利還是不利（照屬性；v0.3 盲測：新夥伴要有用、要看得出來）
    const d = data();
    const foeType = d.species.get(activeMon(this.st.enemy).species)!.type;
    const items = party.map((p, i) => {
      const mt = matchup(d.species.get(p.species)!.type, foeType);
      const tag = mt === 'good' ? '　對牠有利' : mt === 'bad' ? '　對牠不利' : '';
      return {
        label: `${displayName(p)} Lv${p.level}`,
        // 倒下的不寫「上場中」（12/05 截圖：體力 0/20　上場中，看起來還能打）
        sub: `體力 ${p.hp}/${maxHp(p)}${p.hp <= 0 ? '　倒下了' : (i === this.st.player.active ? '　上場中' : '') + tag}`,
        disabled: p.hp <= 0 || i === this.st.player.active,
      };
    });
    this.reopenMenu = () => this.partyMenu(forced);
    const m = new Menu(this, this.theme, items, forced ? { x: bottomBand(this).right - 464, y: 330, w: 464, h: 294 } : this.wideRect(), forced ? 1 : 2);
    m.onSelect = async (i) => {
      if (forced) {
        this.setMenu(null);
        this.hidePrompt();
        this.phase = 'anim';
        await this.play(forcedSwitch(this.st, i));
        this.commandMenu();
      } else this.act({ kind: 'switch', index: i });
    };
    if (!forced) m.onCancel = () => this.commandMenu();
    // 被打倒要換上場：游標放在第一隻還能打的（12/05 錄影卡住：游標停在倒下那隻上，按 A 沒反應）
    if (forced) m.setIndex(Math.max(0, items.findIndex((x) => !x.disabled)));
    this.setMenu(m);
  }

  private async act(a: Action) {
    this.setMenu(null);
    this.hidePrompt();
    this.phase = 'anim';
    let ev: BattleEvent[];
    try {
      // 風颱仔的牌子照「播到哪」寫，不照這回合算完的結果（v1.1.15 盲測 Codex 圖 31：牌子寫慢慢轉、下面說越轉越快）
      const h0 = this.st.habit;
      this.spinShown = h0?.id === 'spin' ? { ...h0 } : null;
      ev = resolveTurn(this.st, a, session.rng, session.game.bag);
    } catch (e) {
      await this.dialog.show([String((e as Error).message)], MSG_AUTO);
      return this.commandMenu();
    }
    await this.play(ev);
    if (this.st.result) return this.finish();
    this.commandMenu();
  }

  /**
   * 頭目頭上一個逆時針轉的漩渦：對白說牠「被怪風吹得暈頭轉向」，戰鬥畫面也要看得出來（v0.3 盲測：頭目戰跟一般戰鬥看起來一樣）。
   * 跟作業角落的漩渦同一種畫法（逆時針），但沒有眼睛。冷靜下來就飄走。
   */
  private startDaze() {
    const s = this.sprites.enemy;
    const g = this.add.graphics().setDepth(s.depth + 1);
    const spiral = (w: number, color: number, a: number) => {
      g.lineStyle(w, color, a);
      g.beginPath();
      const n = 56, turns = 2.2, R = 32;
      for (let i = 0; i <= n; i++) {
        const t = i / n, ang = -t * turns * Math.PI * 2;
        const px = Math.cos(ang) * R * t, py = Math.sin(ang) * R * t * 0.75;
        if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
      }
      g.strokePath();
    };
    spiral(8, 0xffffff, 0.75); // 白邊：石板地、紅牆上都看得到
    spiral(3.5, 0x3d4a63, 0.95);
    const place = () => { if (g.active && s.active) g.setPosition(s.x, s.getTopCenter().y - 18); };
    place();
    this.events.on(Phaser.Scenes.Events.UPDATE, place);
    g.once(Phaser.GameObjects.Events.DESTROY, () => this.events.off(Phaser.Scenes.Events.UPDATE, place));
    if (!reducedMotion()) this.tweens.add({ targets: g, angle: -360, duration: 2400, repeat: -1 });
    this.daze = g;
  }

  private endDaze() {
    const g = this.daze;
    if (!g) return;
    this.daze = undefined;
    if (reducedMotion()) { g.destroy(); return; }
    this.tweens.killTweensOf(g);
    this.tweens.add({ targets: g, alpha: 0, scale: 1.6, duration: 700, ease: 'Quad.out', onComplete: () => g.destroy() });
  }

  // ---------- 風颱仔（v1.0，docs/design/v10_設計.md 第 4 節） ----------
  private isSpin() { return this.st.habit?.id === 'spin'; }

  /** 它整隻就是一團風，一直逆時針轉（跟作業上的漩渦、地圖上的小風同一個方向）。轉圈繞著身體中間：原點從腳底改到中間，位置跟著往上移。 */
  private startSpin() {
    const s = this.sprites.enemy;
    s.setOrigin(0.5, 0.5);
    s.y = this.home.enemy.y - s.displayHeight / 2;
    if (reducedMotion()) return;
    this.spinTw = this.tweens.add({ targets: s, angle: -360, duration: 2600, repeat: -1 });
  }

  /** 平常轉多快：擋過越多陣轉越慢（v1.1.28：盲測說最後一場三次一模一樣；訊息也照擋過幾陣換） */
  private spinBase() { return Math.max(0.45, 1 - 0.22 * (this.blocksShown?.filled ?? 0)); }

  /** 換表情（圖還沒做好就不換） */
  private spinFace(face: 'front' | 'wide' | 'calm') {
    const k = session.tex(`fengtai_${face}`);
    if (this.textures.exists(k)) this.sprites.enemy.setTexture(k);
  }

  /** 擋風：一把打開的傘擋在我方島獸前面，斜斜對著風來的方向 */
  private async raiseShield() {
    sfx(this, 'open');
    if (this.shield) return;
    const t = this.umbrellaTex(true);
    const k = 200 / this.textures.getFrame(t.key).width;
    const x = this.home.player.x + 150, y = this.home.player.y - 160;
    const u = this.add.image(x, y, t.key).setOrigin(0.5, 0.42).setDepth(700).setAngle(-24);
    this.shield = u;
    if (reducedMotion()) { u.setScale(k * t.squash, k); return; }
    u.setScale(k * 0.2, k);
    await this.tweenTo({ targets: u, scaleX: k * t.squash, duration: 240, ease: 'Back.out' });
  }

  private dropShield() {
    const u = this.shield;
    if (!u) return;
    this.shield = undefined;
    if (reducedMotion()) { u.destroy(); return; }
    this.tweens.add({ targets: u, scaleX: u.scaleX * 0.2, alpha: 0, duration: 260, ease: 'Quad.in', onComplete: () => u.destroy() });
  }

  /** 大風：一排白色的風從它那邊掃過來。擋住了：風打在傘上停下來，它睜大眼睛看著傘；沒擋住：整個畫面被吹得晃 */
  private async playGust(blocked: boolean) {
    const rm = reducedMotion();
    sfx(this, 'gust');
    if (this.spinTw) this.spinTw.timeScale = this.spinBase();
    const en = this.sprites.enemy;
    const stopX = blocked && this.shield ? this.shield.x + 60 : this.home.player.x - 260;
    if (!rm) {
      for (let i = 0; i < 9; i++) {
        const len = 110 + (i % 3) * 50;
        const y0 = en.y - 90 + i * 24;
        const g = this.add.graphics().setDepth(690);
        g.lineStyle(i % 2 ? 6 : 9, 0xffffff, 0.85).beginPath().moveTo(0, 0).lineTo(len, -len * 0.12).strokePath();
        g.setPosition(en.x - 60, y0);
        this.tweens.add({
          targets: g, x: stopX + (blocked ? 0 : -len), y: y0 + 150, alpha: blocked ? 0.15 : 0, delay: i * 45, duration: 430, ease: 'Quad.in',
          onComplete: () => g.destroy(),
        });
      }
      await this.wait(380);
    }
    if (blocked) {
      if (this.shield && !rm) await this.tweenTo({ targets: this.shield, angle: -8, duration: 90, yoyo: true, repeat: 2, ease: 'Sine.inOut' });
      this.spinFace('wide');
      if (!rm) {
        const s0 = en.scaleX;
        await this.tweenTo({ targets: en, scale: s0 * 1.08, duration: 200, yoyo: true, ease: 'Sine.out' });
        // 往傘這邊靠一點再回去：看得出這陣風替「牠」擋住了（v1.1.3 盲測 Codex：要猜「牠」是誰）
        // 演到一半打開「減少動態」就不靠了（v1.1.4 Codex review）
        if (!reducedMotion()) await this.tweenTo({ targets: en, x: en.x - 46, y: en.y + 10, duration: 280, yoyo: true, hold: 420, ease: 'Sine.inOut' });
      }
      this.time.delayedCall(1400, () => { if (!this.st.habit?.calm) this.spinFace('front'); });
      this.dropShield();
      return;
    }
    if (!rm) {
      this.cameras.main.shake(260, 0.01);
      const p = this.sprites.player;
      await this.tweenTo({ targets: p, x: p.x - 34, duration: 140, yoyo: true, ease: 'Quad.out' });
    }
  }

  /** 放心了：慢慢停下來（停在正的角度）、換成笑眼，輕輕上下飄 */
  private async playSettle() {
    sfx(this, 'calm');
    this.calmPulse = true;
    this.dropShield();
    const en = this.sprites.enemy;
    const tw = this.spinTw;
    this.spinTw = null;
    if (tw) {
      tw.stop();
      const a = en.angle; // -180..180
      const to = a <= 0 ? -360 : 0; // 繼續往逆時針轉到正
      en.setAngle(a <= 0 ? a : a - 360);
      await this.tweenTo({ targets: en, angle: to, duration: 1100, ease: 'Cubic.out' });
    }
    en.setAngle(0);
    this.spinFace('calm');
    if (!reducedMotion()) this.tweens.add({ targets: en, y: en.y - 8, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
  }

  /** 讓牠躲：傘在我方這邊撐開，它自己飄過來、縮進傘裡；傘收起來、冒幾點亮光（不擲骰、不探頭猶豫） */
  /** 影子收掉（ms＝0 直接收） */
  private shadowOff(side: Side, ms = 0) {
    const sh = this.shadows[side];
    this.tweens.killTweensOf(sh);
    if (ms <= 0) sh.setAlpha(0);
    else this.tweens.add({ targets: sh, alpha: 0, duration: ms, ease: 'Quad.in' });
  }

  private async playHide() {
    const rm = reducedMotion();
    const en = this.sprites.enemy;
    this.tweens.killTweensOf(en);
    const openT = this.umbrellaTex(true), closedT = this.umbrellaTex(false);
    const k = 230 / this.textures.getFrame(openT.key).width;
    const ux = this.home.player.x + 190, uy = this.home.player.y - 190;
    const u = this.add.image(ux, uy, openT.key).setOrigin(0.5, 0.42).setDepth(700).setScale(k * openT.squash, k);
    sfx(this, 'open');
    if (rm) { en.setVisible(false); this.shadowOff('enemy'); u.setTexture(closedT.key).setScale(k * closedT.squash, k); sfx(this, 'caught'); return; }
    u.setScale(k * 0.2, k);
    await this.tweenTo({ targets: u, scaleX: k * openT.squash, duration: 240, ease: 'Back.out' });
    await this.wait(300);
    const s0 = en.scaleX;
    await this.tweenTo({ targets: en, x: ux, y: uy + 40, scale: s0 * 0.35, duration: 1100, ease: 'Sine.inOut' });
    this.shadowOff('enemy', 320);
    await this.tweenTo({ targets: en, y: uy + 20, scale: 0, alpha: 0, duration: 320, ease: 'Back.in' });
    en.setVisible(false);
    await this.tweenTo({ targets: u, scaleX: k * 0.25, duration: 180, ease: 'Quad.in' });
    u.setTexture(closedT.key).setScale(k * closedT.squash, k);
    sfx(this, 'caught');
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const dot = this.add.circle(ux, uy, 5, 0xffe9a8).setDepth(701);
      this.tweens.add({ targets: dot, x: ux + Math.cos(a) * 70, y: uy + Math.sin(a) * 50, alpha: 0, duration: 420, ease: 'Quad.out', onComplete: () => dot.destroy() });
    }
    await this.tweenTo({ targets: u, scale: u.scaleY * 1.12, duration: 150, yoyo: true });
  }

  /** 最近跳過的數字（自動試玩用） */
  private floats: string[] = [];
  /** 最後一次跳數字的時間（scene 時鐘）：倒下要等數字看清楚了再倒 */
  private floatAt: Record<Side, number> = { player: -1e9, enemy: -1e9 };
  /** 頭上的數字全部飄完的時間（換人選單等到這時候才開） */
  private floatUntil = 0;
  /**
   * 打中、補血時頭上跳出數字（v1.1.25 盲測 Gemini：打中沒有手感，看不出一下打掉多少）。
   * 不等它跳完，戰鬥節奏不變。減少動態：不彈不飄，原地停一下再淡掉。
   */
  /** tag：數字下面的小字（要害、很有效、不太有效）。戰鬥訊息自己往下時一秒多就換掉，數字旁邊留一份（v1.1.29 盲測 Gemini） */
  private floatNum(side: Side, text: string, kind: 'hit' | 'strong' | 'heal', tag = '') {
    const s = this.sprites[side], t = this.theme;
    // 比內文大一倍：手機上 1.4 倍還是像一般的字，看不出是打中的數字（v1.1.27 第一版截圖）
    const size = Math.round(t.fontSize * (kind === 'strong' ? 2.5 : kind === 'heal' ? 1.8 : 2));
    const color = kind === 'heal' ? '#b6f2a8' : kind === 'strong' ? '#ffd166' : '#ffffff';
    // 偏向畫面中間一點，不要壓到對方左上角的體力框、我方右邊的體力框
    const x = s.x + s.displayWidth * (side === 'enemy' ? -0.4 : 0.35);
    const y = s.y - s.displayHeight * 0.82;
    const n = this.add.text(x, y, text, { ...textStyle(t, size, color), stroke: '#4a2c14', strokeThickness: Math.max(6, Math.round(size * 0.16)) })
      .setOrigin(0.5).setDepth(760);
    const ts = Math.round(t.fontSize * 1.05);
    const tg = tag ? this.add.text(x, y + size * 0.72, tag, { ...textStyle(t, ts, color), stroke: '#4a2c14', strokeThickness: Math.max(5, Math.round(ts * 0.2)) })
      .setOrigin(0.5, 0).setDepth(760) : null;
    const all = tg ? [n, tg] : [n];
    this.floats.push(`${side}:${text}${tag ? `:${tag}` : ''}`);
    this.floatAt[side] = this.time.now;
    if (this.floats.length > 10) this.floats.shift();
    // 有小字的多停一下：兩行要讀
    const hold = tag ? 950 : 650;
    this.floatUntil = Math.max(this.floatUntil, this.time.now + hold + 450);
    if (reducedMotion()) {
      this.tweens.add({ targets: all, alpha: 0, delay: hold + 150, duration: 300, onComplete: () => all.forEach((o) => o.destroy()) });
      return;
    }
    for (const o of all) o.setScale(0.5);
    this.tweens.add({ targets: all, scale: 1, duration: 170, ease: 'Back.out' });
    this.tweens.add({ targets: all, y: '-=44', alpha: 0, delay: hold, duration: 420, ease: 'Quad.in', onComplete: () => all.forEach((o) => o.destroy()) });
  }

  /** 打到時從身體中間噴出一圈小點（減少動態時不叫這個） */
  private impact(s: Phaser.GameObjects.Image, strong: boolean) {
    const cx = s.x, cy = s.y - s.displayHeight * 0.5;
    const n = strong ? 10 : 8, r = strong ? 120 : 90;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.4;
      // 暖黃色＋深一點的邊：天空、路面這種亮的背景上也看得到（第一版淡黃白色，手機截圖裡幾乎看不到）
      const dot = this.add.circle(cx, cy, strong ? 11 : 8, i % 2 ? 0xffd166 : 0xfff1b8).setStrokeStyle(2, 0xc9822e, 0.9).setDepth(s.depth + 1);
      this.tweens.add({
        targets: dot, x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r * 0.7, alpha: 0, scale: 0.4,
        duration: strong ? 320 : 240, ease: 'Quad.out', onComplete: () => dot.destroy(),
      });
    }
  }

  // ---------- 播事件 ----------
  private wait(ms: number) {
    return new Promise<void>((r) => this.time.delayedCall(ms, r));
  }

  /** 招式動畫要的東西：誰出招、打誰 */
  private curAnim: string | undefined;
  /**
   * 這一下是誰打的（'move'、'hit' 記下，第一個 'damage' 用掉）：被打的往後彈一下。回合結束的扣血（曬傷、大風）不彈。
   * lunge：沒有專屬動畫的招（撞一下這類），往前衝留到打中那一刻才衝。
   * v1.1.32 盲測 Gemini 第四輪「撞一下沒有位移、像沒打到」：以前衝在「使出了〇〇！」之前，扣血要等那句讀完（1.1 秒），衝跟打中對不上。
   */
  private striker: { side: Side; lunge: boolean } | null = null;

  /** 打中那一刻的衝撞：衝過去（0.11 秒），回傳「退回原位」 */
  private async contactLunge(side: Side): Promise<() => void> {
    const s = this.sprites[side], x0 = s.x, y0 = s.y;
    await this.tweenTo({ targets: s, x: x0 + (side === 'player' ? 44 : -44), y: y0 - 10, duration: 110, ease: 'Quad.in' });
    return () => this.tweens.add({ targets: s, x: x0, y: y0, duration: 180, ease: 'Quad.out' });
  }

  /** 被打中往後彈一下（離出招的那邊遠一點） */
  private recoil(side: Side, strong: boolean) {
    const s = this.sprites[side], k = strong ? 1.6 : 1, away = side === 'enemy' ? 1 : -1;
    this.tweens.add({ targets: s, x: s.x + 12 * k * away, y: s.y - 4 * k * away, duration: 70, yoyo: true, ease: 'Quad.out' });
  }
  private animCtx(side: Side): AnimCtx {
    return { scene: this, user: this.sprites[side], target: this.sprites[side === 'player' ? 'enemy' : 'player'], fromPlayer: side === 'player', rm: reducedMotion() };
  }

  private tweenTo(cfg: Phaser.Types.Tweens.TweenBuilderConfig) {
    return new Promise<void>((r) => this.tweens.add({ ...cfg, onComplete: () => r() }));
  }

  /**
   * 野生的島獸發抖：腳底為軸左右小晃（角度 ±4 度）四下，停一秒多再抖。
   * 用角度不用位置：出招、受傷的動畫動的是位置和透明度，不會打架。減少動態：不抖。
   */
  private startTremble() {
    if (reducedMotion()) return;
    const s = this.sprites.enemy;
    this.tremble = this.tweens.add({
      targets: s, angle: { from: -4, to: 4 }, duration: 55, yoyo: true, repeat: 3, ease: 'Sine.inOut',
      loop: -1, loopDelay: 1300, onStop: () => s.setAngle(0), onLoop: () => s.setAngle(0),
    });
  }

  private stopTremble() {
    this.tremble?.stop();
    this.tremble = null;
    this.sprites.enemy.setAngle(0);
  }

  private async play(events: BattleEvent[]) {
    const rm = reducedMotion();
    this.striker = null;
    await this.playEvents(events, rm);
    // 倒下要換人：等頭上的數字飄完再開換人選單（v1.1.32 盲測 Gemini 593–596 秒：選單跳出來時柿餅仔頭上還在跳「+3 曬太陽」）
    if (needSwitch(this.st)) { const left = this.floatUntil - this.time.now; if (left > 0) await this.wait(left); }
  }

  private async playEvents(events: BattleEvent[], rm: boolean) {
    for (const [i, e] of events.entries()) {
      // 習性的牌子：核心已經算到回合結束了，播到一半就換字會先劇透（「退潮」比「潮水退了」早出現）；回到指令時再換
      if (e.t === 'faint' || e.t === 'switch' || e.t === 'end') this.refreshHabit();
      switch (e.t) {
        case 'msg':
          await this.dialog.show([e.text], MSG_AUTO);
          break;
        case 'move': {
          // 蓄力的大招：打到時用重的聲音、震大一點
          const mv = data().moves.get(e.moveId);
          this.heavyNext = !!mv?.charge;
          // 每一招自己的動畫（v1.7，src/ui/moveanim.ts）；沒寫的往前衝一下，留到打中那一刻（見 striker）
          this.curAnim = mv?.anim;
          // 接下來（跳過訊息）真的會打到或落空才算；被擋下來（擋浪）、不攻擊的招照舊先衝
          const next = events.slice(i + 1).find((x) => x.t !== 'msg');
          const hits = !!next && (next.t === 'hit' || next.t === 'miss' || (next.t === 'damage' && next.side !== e.side));
          const lunge = hits && !this.curAnim && (mv?.power ?? 0) > 0 && !rm;
          this.striker = hits ? { side: e.side, lunge } : null;
          if (!lunge) await playMove(this.animCtx(e.side), this.curAnim);
          break;
        }
        case 'hit':
          // 連打的每一下（貓貓拳左右手輪流拍）；第一下沒有專屬動畫的話，衝撞留給打中那一刻
          if (!(e.index === 0 && this.striker?.lunge)) await playHit(this.animCtx(e.side), this.curAnim, e.index);
          this.striker = { side: e.side, lunge: e.index === 0 && !!this.striker?.lunge };
          break;
        case 'damage': {
          // 打擊感（盲測 v0.2.1：沒有特效、閃爍、震動、音效）：閃白、一圈小點噴開、輕輕震一下，效果很好／會心一擊震大一點
          const s = this.sprites[e.side];
          const by = this.striker && this.striker.side !== e.side ? this.striker : null;
          this.striker = null;
          const back = by?.lunge ? await this.contactLunge(by.side) : null;
          const heavy = this.heavyNext && e.side === 'player';
          this.heavyNext = false;
          const strong = e.eff > 1 || e.crit || heavy;
          sfx(this, heavy ? 'hitHeavy' : strong ? 'hitStrong' : e.eff < 1 ? 'hitWeak' : 'hit');
          // 打掉多少跳在頭上（風颱仔那場對方是擋風格、不是體力，不跳）
          const lost = Math.round(this.boxes[e.side].shownHp - e.hp);
          const tag = e.crit ? '要害！' : e.eff > 1 ? '很有效' : e.eff < 1 ? '不太有效' : '';
          if (lost > 0 && !(e.side === 'enemy' && this.blocksShown)) this.floatNum(e.side, `${lost}`, strong ? 'strong' : 'hit', tag);
          if (!rm) {
            s.setTintFill(0xffffff);
            this.time.delayedCall(80, () => s.clearTint());
            this.tweens.add({ targets: s, alpha: 0.25, delay: 80, duration: 70, yoyo: true, repeat: 1 });
            this.impact(s, strong);
            this.cameras.main.shake(heavy ? 320 : strong ? 200 : 110, heavy ? 0.012 : strong ? 0.008 : 0.0035);
            if (by) this.recoil(e.side, strong);
          }
          back?.();
          await this.animateHp(e.side, e.hp);
          break;
        }
        case 'heal': {
          sfx(this, 'heal');
          const gain = Math.round(e.hp - this.boxes[e.side].shownHp);
          if (gain > 0) this.floatNum(e.side, `+${gain}`, 'heal', e.tag ?? '');
          await this.animateHp(e.side, e.hp);
          break;
        }
        case 'faint': {
          sfx(this, 'faint');
          if (e.side === 'enemy') { this.stopTremble(); this.endDaze(); }
          const s = this.sprites[e.side];
          if (e.side === 'enemy' && this.st.foe?.guardian) {
            // 頭目不是倒下，是冷靜下來：頭上的漩渦飄走，縮一下再坐好，留在場上（v0.3 盲測：說「慢慢冷靜下來了」，畫面上牠卻已經不見、只剩影子）
            if (!rm) {
              const sy = s.scaleY, y0 = s.y;
              await this.tweenTo({ targets: s, scaleY: sy * 0.9, y: y0 + 6, duration: 280, ease: 'Quad.out' });
              await this.tweenTo({ targets: s, scaleY: sy, y: y0, duration: 320, ease: 'Back.out' });
            }
            break;
          }
          // 最後一下的數字還浮在頭上，身體已經不見：看不出打到誰（v1.1.29 盲測 Codex t0182）→ 數字停好了再倒
          const left = this.floatAt[e.side] + 600 - this.time.now;
          if (left > 0) await this.wait(left);
          this.shadowOff(e.side, rm ? 0 : 450);
          this.stagesShown[e.side] = freshStages(); this.refreshStages(e.side);
          if (rm) s.setVisible(false);
          else await this.tweenTo({ targets: s, y: s.y + 80, alpha: 0, duration: 450, ease: 'Quad.in' });
          break;
        }
        case 'switch': {
          const side = e.side;
          this.shown[side] = e.index;
          this.stagesShown[side] = freshStages(); this.refreshStages(side);
          const m = this.st[side].party[e.index];
          const s = this.sprites[side];
          s.setTexture(this.monTex(m, side === 'player' ? 'back' : 'front')).setAlpha(1).setVisible(true);
          this.tweens.killTweensOf(this.shadows[side]); this.shadows[side].setAlpha(1);
          s.setFlipX(side === 'player' && m.species !== 'orange_cat');
          s.setPosition(this.home[side].x, side === 'player' ? this.home.player.y + 40 : this.home.enemy.y);
          this.boxes[side].shownHp = m.hp;
          this.refreshBox(side);
          break;
        }
        case 'throw': {
          if (this.isSpin()) { await this.playHide(); break; }
          const was = this.tremble !== null;
          this.stopTremble();
          await this.playThrowPaced(e.shakes, e.success);
          // 沒收成、牠也還沒冷靜下來：繼續發抖（12/04 Codex review：丟一次傘就永遠不抖了）
          if (!e.success && was && !this.st.calmHinted) this.startTremble();
          break;
        }
        case 'charge': {
          // 頭目蓄力：原地抖幾下，讓玩家注意到下一句預告
          sfx(this, 'charge');
          if (this.spinShown && e.moveId === 'gust') { this.spinShown.gustNext = true; this.refreshHabit(); }
          if (this.spinTw) this.spinTw.timeScale = this.spinBase() * 2.6; // 越轉越快（擋過的話，快也比第一次慢）
          if (rm) break;
          const s = this.sprites[e.side];
          await this.tweenTo({ targets: s, x: s.x + 6, duration: 50, yoyo: true, repeat: 4, ease: 'Sine.inOut' });
          break;
        }
        case 'wake':
          this.refreshHabit();
          break;
        case 'calm':
          sfx(this, 'calm');
          this.calmPulse = true;
          this.stopTremble();
          break;
        case 'guard':
          if (this.spinShown) { this.spinShown.guard = true; this.refreshHabit(); }
          await this.raiseShield();
          break;
        case 'gust':
          if (this.spinShown) { this.spinShown.gustNext = false; this.spinShown.guard = false; this.refreshHabit(); }
          await this.playGust(e.blocked);
          break;
        case 'settle':
          if (this.spinShown) { this.spinShown.calm = true; this.spinShown.gustNext = false; this.spinShown.guard = false; this.refreshHabit(); }
          await this.playSettle();
          break;
        case 'blocks': {
          // 擋住的那一刻亮一格、轉慢了變一格、放心了全滿；螢幕閱讀器也唸（Codex review v1.1.12 第 5 點）
          const was = this.blocksShown;
          this.blocksShown = { filled: e.filled, of: e.of };
          this.refreshBox('enemy');
          if (this.spinTw) this.spinTw.timeScale = this.spinBase();
          if (this.spinShown && this.st.habit?.id === 'spin') { this.spinShown.tired = this.st.habit.tired; this.refreshHabit(); }
          if (!was || was.filled !== e.filled || was.of !== e.of) announce(`擋風 ${e.filled}／${e.of}`);
          break;
        }
        case 'exp':
          this.boxes.player.shownHp = activeMon(this.st.player).hp;
          this.refreshBox('player');
          break;
        case 'levelup': {
          sfx(this, 'levelup');
          this.boxes.player.shownHp = activeMon(this.st.player).hp;
          this.refreshBox('player');
          const m = this.st.player.party.find((x) => x.uid === e.uid);
          if (m) for (const mv of e.result.pending) await this.learnMove(m, mv);
          break;
        }
        case 'miss':
          // 沒打中也衝一下（留給打中那一刻的衝撞，這裡補上）
          if (this.striker?.lunge) (await this.contactLunge(this.striker.side))();
          this.striker = null;
          sfx(this, 'miss');
          this.heavyNext = false; // 大招落空：回合末的扣血（曬傷）不要用重音效（Codex review v1.1.14）
          break;
        case 'stat': {
          const s = this.stagesShown[e.side];
          s[e.stat] = Math.max(-6, Math.min(6, s[e.stat] + e.delta));
          this.refreshStages(e.side);
          break;
        }
        case 'end':
          for (const side of ['player', 'enemy'] as const) { this.stagesShown[side] = freshStages(); this.refreshStages(side); }
          break;
        case 'status':
          break;
      }
    }
  }

  /** 招式滿四個了：問要換掉哪一招，或先不帶（v1.7：換下來的招不會忘，在選單的「隊伍」裡換得回來） */
  private async learnMove(m: Mon, moveId: string) {
    const d = data();
    const mv = d.moves.get(moveId)!;
    const name = mv.name;
    // 新招的屬性和威力：跟選單裡現在四招的寫法一樣，選的時候比得出來（之前選單只列舊的四招）
    const info = `${d.types.get(mv.type)!.name}　威力 ${powerText(mv)}`;
    await this.dialog.show([`${displayName(m)}想學${name}（${info}），可是已經帶了四招。`, '要換掉哪一招？換下來的招不會忘記，之後在選單的「隊伍」裡換得回來。'], 0);
    const pick = await new Promise<number | null>((resolve) => {
      const items = [...m.moves.map((s) => ({ label: d.moves.get(s.id)!.name, sub: `${d.types.get(d.moves.get(s.id)!.type)!.name}　威力 ${powerText(d.moves.get(s.id)!)}` })), { label: `先不帶${name}`, sub: info }]; // 跟上面四招同一種寫法（「新招：」在最小的手機上會被縮小）
      const build = () => {
        // 三欄：五項排成兩列，框不用往上長、不會蓋到自己這隻的體力框（兩欄要三列，手機上會往上長）
        const menu = new Menu(this, this.theme, items, this.wideRect(), 3);
        this.setMenu(menu);
        this.phase = 'learn';
        menu.onSelect = (i) => resolve(i < m.moves.length ? i : null);
        menu.onCancel = () => resolve(null);
      };
      this.reopenMenu = build; // 選到一半轉手機：重開的還是這個選單，答案照樣傳回來
      build();
    });
    this.reopenMenu = null;
    this.setMenu(null);
    this.phase = 'anim';
    if (pick === null) { await this.dialog.show([`${displayName(m)}記住了${name}，先不帶。`], MSG_AUTO); return; }
    const old = d.moves.get(m.moves[pick].id)!.name;
    replaceMove(m, pick, moveId);
    await this.dialog.show([`${displayName(m)}換下${old}，帶上了${name}！`], MSG_AUTO);
  }

  private animateHp(side: Side, to: number) {
    const b = this.boxes[side];
    const from = b.shownHp;
    if (reducedMotion() || from === to) {
      b.shownHp = to;
      this.refreshBox(side);
      return Promise.resolve();
    }
    return new Promise<void>((r) => this.tweens.addCounter({
      from, to, duration: Math.min(800, 200 + Math.abs(from - to) * 25),
      onUpdate: (tw) => { b.shownHp = tw.getValue() ?? to; this.refreshBox(side); },
      onComplete: () => { b.shownHp = to; this.refreshBox(side); r(); },
    }));
  }

  /** 撐開紙傘：飛過去、打開、島獸躲進去、搖幾下。 */
  /** 撐傘動畫播放中（按 A／B 快轉）；上一次播了多久（毫秒）、幾倍速、有沒有按快轉（自動試玩用） */
  private throwing = false;
  private lastThrow: { ms: number; speed: number; skipped: boolean } | null = null;

  /**
   * 撐傘動畫：收服過一隻以後放快 1.5 倍；播的時候按 A 或 B 快轉 4 倍
   * （v1.1.25 盲測 Gemini D9、D14：收服動畫偏長，失敗也要看完）。第一次收服照原本的速度，讓人看清楚在做什麼。
   * 動畫的 tween 和 wait（time.delayedCall）一起調快，播完還原；雨的粒子不跟著快，看起來只是雨下得比較短。
   */
  private async playThrowPaced(shakes: number, success: boolean) {
    const speed = session.game.caught.length > 1 ? 1.5 : 1; // caught 一開始就有阿橘
    this.setAnimSpeed(speed);
    this.throwing = true;
    this.lastThrow = { ms: 0, speed, skipped: false };
    const t0 = performance.now();
    try { await this.playThrow(shakes, success); } finally {
      this.throwing = false;
      this.setAnimSpeed(1);
      this.lastThrow.ms = Math.round(performance.now() - t0);
    }
  }
  private setAnimSpeed(k: number) { this.tweens.timeScale = k; this.time.timeScale = k; }
  /** A 鍵上面的「快轉」：換了才動（每格都會叫）。戰鬥裡 A 上面平常不寫字 */
  private skipShown = false;
  private showSkip(on: boolean) {
    if (on === this.skipShown) return;
    this.skipShown = on;
    setActionLabel(on ? '快轉' : null);
  }

  /** 收服用的傘：有畫好的圖就用（打開、收起兩張），沒有就用程式畫的小傘（收起時壓扁） */
  private umbrellaTex(open: boolean) {
    if (session.set.pixelArt) return { key: 'umbrella:pixel', squash: open ? 1 : 0.3 };
    const k = open ? 'umbrella_open' : 'umbrella_closed';
    if (this.textures.exists(k)) return { key: k, squash: 1 };
    return { key: 'umbrella:ehon', squash: open ? 1 : 0.3 };
  }

  /**
   * 撐傘收服（研究：story_research.md 第 4 節「收服演出」；不做成任何現有作品的抓怪動畫）：
   * 1. 收著的傘從主角這邊飄到島獸頭上，「啪」一聲打開
   * 2. 四周下起細雨，只有傘下沒有雨；島獸縮一點、躲到傘下
   * 3. 猶豫幾次（shakes）：每次從傘緣探頭出去又縮回來
   * 4. 成功：跳進傘裡、傘收起來、冒出幾點亮光；失敗：跳回原位，傘被風吹走
   */
  private async playThrow(shakes: number, success: boolean) {
    const rm = reducedMotion();
    const en = this.sprites.enemy;
    const hi = session.set.hiDpi ? 0.5 : 1;
    const ex = this.home.enemy.x, ey = this.home.enemy.y;
    const openT = this.umbrellaTex(true), closedT = this.umbrellaTex(false);
    // 傘打開時寬 230 個設計單位；收著的傘用同一個倍率（兩張圖是同一張原圖切的）
    const k = 230 / this.textures.getFrame(openT.key).width;
    const tuck = 0.72; // 躲到傘下時島獸縮成幾倍
    const monH = en.displayHeight * tuck;
    const canopyY = ey - monH - 8; // 傘面下緣，剛好蓋過島獸頭頂
    const openH = this.textures.getFrame(openT.key).height * k;
    const u = this.add.image(this.home.player.x + 70, this.home.player.y - 170, closedT.key)
      .setOrigin(0.5, 0.42).setScale(k * closedT.squash, k).setDepth(700);
    const uy = canopyY - openH * 0.1; // 傘的位置（原點在傘面中間偏上）
    if (rm) {
      u.setTexture(openT.key).setScale(k * openT.squash, k).setPosition(ex, uy);
      en.setScale(hi * tuck);
      await this.wait(400);
      if (success) { en.setVisible(false); this.shadowOff('enemy'); u.setTexture(closedT.key).setScale(k * closedT.squash, k); return; }
      u.destroy();
      en.setScale(hi);
      return;
    }
    // 1. 飄過去（小小的弧線、不旋轉），打開
    sfx(this, 'throw');
    await this.tweenTo({ targets: u, x: ex, y: uy, duration: 480, ease: 'Sine.inOut' });
    sfx(this, 'open');
    u.setTexture(openT.key).setScale(k * 0.25, k);
    await this.tweenTo({ targets: u, scaleX: k * openT.squash, duration: 220, ease: 'Back.out' });
    // 2. 下雨（傘面擋雨）、島獸躲到傘下
    const cw = this.textures.getFrame(openT.key).width * k;
    const shelter = new Phaser.Geom.Rectangle(ex - cw * 0.46, uy - openH * 0.42, cw * 0.92, openH * 0.55);
    const { width: W } = viewSize(this);
    const o = uiOffset(this);
    const rain = startRain(this, { x0: -o.x, x1: W - o.x, top: -o.y, bottom: DESIGN_H + o.y }, shelter, 690);
    await this.tweenTo({ targets: en, scale: hi * tuck, duration: 260, ease: 'Quad.out' });
    // 3. 猶豫：左右輪流從傘緣探頭
    // 每次探頭之間的停頓縮短一點（v1.1.5 盲測 Gemini：收服一次要十秒，失敗幾次就很拖）
    for (let i = 0; i < shakes; i++) {
      await this.wait(190);
      const dx = (i % 2 === 0 ? -1 : 1) * cw * 0.27; // 探出半個身體就好，整隻跑出去像要走了
      sfx(this, 'peek');
      await this.tweenTo({ targets: en, x: ex + dx, y: ey - 10, duration: 170, ease: 'Quad.out' });
      await this.wait(120);
      await this.tweenTo({ targets: en, x: ex, y: ey, duration: 170, ease: 'Quad.in' });
    }
    await this.wait(200);
    if (success) {
      // 4. 收起戒備：不抖了、雨停了、身體鬆下來（往下沉一下再回來），傘邊冒一顆愛心
      //    v0.3 盲測（Codex）：「旺來仔躲進傘裡之後，我也想看到牠終於安心的樣子」
      this.stopTremble();
      stopRain(this, rain);
      sfx(this, 'calm');
      const s0 = en.scaleX;
      await this.tweenTo({ targets: en, scaleX: s0 * 1.06, scaleY: s0 * 0.9, duration: 260, ease: 'Sine.out' });
      void showEmote(this, this.theme, { x: ex + cw * 0.3, y: ey - monH * 0.35, displayHeight: monH * 0.3 }, 'heart', 1000, 1.7);
      await this.tweenTo({ targets: en, scaleX: s0, scaleY: s0, duration: 320, ease: 'Sine.inOut' });
      await this.wait(300);
      // 5. 跳進傘裡、傘收起來、冒亮光
      this.shadowOff('enemy', 320);
      await this.tweenTo({ targets: en, y: canopyY + 10, scale: 0, alpha: 0, duration: 320, ease: 'Back.in' });
      en.setVisible(false);
      await this.tweenTo({ targets: u, scaleX: k * 0.25, duration: 180, ease: 'Quad.in' });
      u.setTexture(closedT.key).setScale(k * closedT.squash, k);
      sfx(this, 'caught');
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const dot = this.add.circle(ex, uy, 5, 0xffe9a8).setDepth(701);
        this.tweens.add({ targets: dot, x: ex + Math.cos(a) * 70, y: uy + Math.sin(a) * 50, alpha: 0, duration: 420, ease: 'Quad.out', onComplete: () => dot.destroy() });
      }
      await this.tweenTo({ targets: u, scale: u.scaleY * 1.12, duration: 150, yoyo: true });
      return;
    }
    // 失敗：跳回原位，傘被風吹走
    sfx(this, 'escape');
    stopRain(this, rain);
    this.tweens.add({ targets: u, x: ex + 260, y: uy - 220, angle: 35, alpha: 0, duration: 520, ease: 'Quad.in', onComplete: () => u.destroy() });
    await this.tweenTo({ targets: en, x: ex, y: ey, scale: hi, duration: 260, ease: 'Back.out' });
  }

  /** 隊伍滿了又收服：問要讓誰去島獸之家。選新來的（或按取消）回傳 null */
  private async askWhoGoesHome(): Promise<{ index: number; mon: Mon } | null> {
    const g = session.game;
    const name = displayName(this.enemy);
    await this.dialog.show([`隊伍滿了（最多四隻）。要讓誰去島獸之家休息？`], 0);
    const items = [
      ...g.party.map((m) => m.species === STAYS_IN_PARTY
        ? { label: `${displayName(m)}　Lv${m.level}`, sub: '家裡的貓，一直跟著你', disabled: true }
        : { label: `${displayName(m)}　Lv${m.level}`, sub: `換${name}進隊伍` }),
      { label: `${name}（新來的）`, sub: '直接去島獸之家' },
    ];
    const pick = await new Promise<number | null>((resolve) => {
      const build = () => {
        // 三欄兩列：五項排得下，框不用往上長（跟學新招一樣）
        const menu = new Menu(this, this.theme, items, this.wideRect(), 3);
        menu.setIndex(items.length - 1);
        this.setMenu(menu);
        this.phase = 'home';
        menu.onSelect = (i) => resolve(i < g.party.length ? i : null);
        menu.onCancel = () => resolve(null);
      };
      this.reopenMenu = build;
      build();
    });
    this.reopenMenu = null;
    this.setMenu(null);
    this.phase = 'done';
    return pick === null ? null : { index: pick, mon: g.party[pick] };
  }

  private async finish() {
    this.phase = 'done';
    const g = session.game;
    const tr = this.trainer ? data().trainers.get(this.trainer) : undefined;
    const out: OverworldData = { fromBattle: true };
    if (this.st.result === 'caught') {
      const first = !g.caught.includes(this.enemy.species);
      // 隊伍滿了：當場問要讓誰去島獸之家（v1.7，Steve「隨時換＋收服時問」）；按取消就是新來的去
      const out1 = g.party.length >= MAX_PARTY ? await this.askWhoGoesHome() : null;
      const where = out1 === null ? addCaught(g, this.enemy) : (addCaughtSwap(g, this.enemy, out1.index), 'party');
      out.message = [where === 'party' ? `${displayName(this.enemy)}加入隊伍了！` : `${displayName(this.enemy)}被送到島獸之家了。`];
      if (out1) out.message[0] += `${displayName(out1.mon)}去島獸之家休息。`;
      // 第一次收服這種：交代家在哪、誰在等（之後每隻都要送回家）
      const home = data().species.get(this.enemy.species)?.home;
      if (first && home) out.message.push(home);
      if (first) out.rescued = this.enemy.species;
    } else if (this.st.result === 'win' && tr) {
      g.flags[tr.flag] = true;
      const lines = [...tr.lose];
      if (tr.money) { g.money += tr.money; lines.push(`得到了 ${tr.money} 元！`); }
      if (this.after) g.pending = this.after; // 跟勝利旗標一起存
      // 先存再講話：最後一場打贏、勝利的話還沒講完就關掉網頁，不用重打（v1.0 Codex review）
      saveGame();
      await this.dialog.show(lines, 0);
    } else if (this.st.result === 'lose' && tr?.retry) {
      // 最後一場打輸：不回休息的地方，回到門口再來一次（體力恢復）
      for (const m of g.party) restore(m);
      g.map = tr.retry.map; g.x = tr.retry.x; g.y = tr.retry.y; g.facing = tr.retry.facing ?? 'up';
      out.message = [...tr.retry.say];
    } else if (this.st.result === 'lose') {
      for (const m of g.party) restore(m);
      const home = g.lastHeal ?? { map: START_MAP, ...MAPS[START_MAP].spawn };
      g.map = home.map; g.x = home.x; g.y = home.y; g.facing = home.facing;
      out.message = ['眼前一片黑……', '醒來的時候，大家已經回到休息的地方，體力都恢復了。'];
    }
    saveGame();
    if (reducedMotion()) this.scene.start('overworld', out);
    else {
      const [r, g, b] = rgbOf(this.theme.panel);
      this.cameras.main.fadeOut(350, r, g, b);
      this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('overworld', out));
    }
  }

  update(t: number, dt: number) {
    const keys = takePressed();
    // 子選單（招式、道具、換人、學新招）按 B 會回上一層；最上層的指令選單沒有上一層
    setBackLabel(!this.dialog.isOpen && !this.throwing && (this.phase === 'command' || this.phase === 'learn' || this.phase === 'home') && !!this.menu?.onCancel);
    // 剛進戰鬥的一小段時間不收按鍵（地圖上最後按的那一下，不要把開場那句跳掉）
    if (t < this.inputGraceUntil) keys.length = 0;
    // 撐傘動畫中 A 上面寫「快轉」，按過就收起來（v1.1.30 盲測 Gemini D9、D14：還是嫌太長；畫面上沒寫可以按）
    this.showSkip(this.throwing && !this.lastThrow?.skipped);
    // 撐傘動畫中按 A／B：快轉。鍵不交給對話框，免得連下一句也跳掉
    if (this.throwing && keys.length) {
      if (keys.some((k) => k === 'confirm' || k === 'cancel')) { this.setAnimSpeed(4); this.lastThrow!.skipped = true; }
      keys.length = 0;
    }
    if (this.dialog.isOpen) {
      this.dialog.handle(keys);
      this.dialog.update(dt);
      return;
    }
    if ((this.phase === 'command' || this.phase === 'learn' || this.phase === 'home') && this.menu) this.menu.handle(keys);
  }

  /** 自動試玩用 */
  snapshot() {
    const p = activeMon(this.st.player), e = activeMon(this.st.enemy);
    return {
      phase: this.phase, result: this.st.result, dialog: this.dialog.isOpen ? this.dialog.currentText : null,
      autoLog: this.dialog.autoLog.slice(-10),
      menu: this.menu ? this.menu.index : null,
      sfx: sfxLog.slice(-10),
      daze: !!this.daze,
      shield: !!this.shield,
      spinning: !!this.spinTw && this.spinTw.isPlaying(),
      /** 撐傘動畫：正在播、上一次播了多久（v1.1.28） */
      throwing: this.throwing, lastThrow: this.lastThrow,
      /** 風颱仔轉多快（1＝一開始；擋過風越慢，預告大風時 ×2.6）（v1.1.28） */
      spinSpeed: this.spinTw ? Math.round(this.spinTw.timeScale * 100) / 100 : null,
      blocksText: (this.boxes.enemy?.name.getData('blk') as Phaser.GameObjects.Text | undefined)?.visible ? (this.boxes.enemy!.name.getData('blk') as Phaser.GameObjects.Text).text : null,
      habit: this.habitText(),
      /** 畫面上那塊牌子現在寫的（habit 是核心算到回合結束的；兩個會差一段，v1.1.26 測醒來時牌子有沒有跟著換） */
      habitShown: this.habitTag?.text.visible ? this.habitTag.text.text : null,
      /** 最近跳過的數字，例 'enemy:12'、'player:+3'（v1.1.27） */
      floats: this.floats.slice(),
      blocks: spinBlocks(this.st.habit),
      blocksShown: this.blocksShown,
      enemyShown: this.sprites.enemy.visible && this.sprites.enemy.alpha > 0.5,
      /** 升降的小牌子（v1.1.34） */
      stagesShown: { player: this.stageTags.player?.text.visible ? this.stageTags.player.text.text : null, enemy: this.stageTags.enemy?.text.visible ? this.stageTags.enemy.text.text : null },
      /** 影子看得到嗎（v1.1.34） */
      shadowShown: { player: this.shadows.player.alpha > 0.5, enemy: this.shadows.enemy.alpha > 0.5 },
      menuItems: this.menu ? this.menu.entries : null,
      prompt: this.prompt.visible ? this.prompt.text : null,
      /** 說明框往上長了多少；字超出框多少（遊戲座標，0 以下＝整段在框裡；右邊以選單和體力框的左緣為界）（v1.1.27） */
      promptGrow: this.promptGrow,
      promptOver: this.prompt.visible ? (() => {
        const b = bottomBand(this), r = this.prompt.getBounds();
        return Math.round(Math.max(BAND.y - this.promptGrow + 4 - r.top, r.bottom - (BAND.y + BAND.h - 4), r.right - (b.right - 384 - 6), b.left + 4 - r.left));
      })() : null,
      itemColor: this.phase === 'command' ? this.menu?.colorOf(1) ?? null : null,
      charging: this.st.enemy.charging !== null,
      player: { species: p.species, hp: p.hp, max: maxHp(p), level: p.level }, enemy: { species: e.species, hp: e.hp, max: maxHp(e), level: e.level },
    };
  }
}
