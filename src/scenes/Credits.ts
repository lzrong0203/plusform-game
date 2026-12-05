// 片尾（v1.0，docs/design/v10_設計.md 第 6 節）：工作人員名單往上捲。from 'game'：看完回到村子（演榕樹梢那團落葉）；'title'：回標題畫面。
// 按 A（確認）捲快一點。「減少動態」時不捲，一段一段換。
import Phaser from 'phaser';
import { ambience } from '../ambience';
import { music } from '../audio';
import { reducedMotion, takePressed } from '../input';
import { saveGame, session } from '../session';
import { loadOnly } from '../ui/lazy';
import { textStyle } from '../theme';
import { announce } from '../ui/announce';
import { flatCamera, RES, viewSize } from '../ui/view';
import { GAME_NAME } from '../version';

interface Section { role?: string; name: string; note?: string; big?: boolean }

/** 誰做了什麼（素材一張一張的來源在 ATTRIBUTION.md） */
const SECTIONS: Section[] = [
  { name: GAME_NAME, note: '（暫定名稱）', big: true },
  { role: '想點子、試玩、做決定', name: 'Steve', note: '不會寫程式 plusForm' },
  { role: '程式、劇情、對話、音效、自動試玩', name: 'Claude' },
  { role: '地圖、配樂、幫忙審圖、看錄影試玩', name: 'Gemini' },
  { role: '島獸、人物、作業、標題插畫、幫忙審圖、程式審查、試玩', name: 'Codex' },
  { role: '字型', name: 'jf open 粉圓（justfont）\n俐方體 11 號（ACh-K）' },
  { role: '每一張圖、每一首歌用什麼做的、誰挑的', name: '都寫在原始碼的 ATTRIBUTION.md' },
];
const LAST = '謝謝你玩到最後。';

const SPEED = 46; // 設計單位／秒
const GAP = 150;
const ROLE = '#f2c14e', CREAM = '#fff8ea';

export class CreditsScene extends Phaser.Scene {
  private from: 'game' | 'title' = 'title';
  private roll!: Phaser.GameObjects.Container;
  private blocks: Phaser.GameObjects.Container[] = [];
  private fast = false;
  private stopY = 0;
  private done = false;
  private index = 0;
  private leaving = false;
  /** 一段一段換（「減少動態」）；看到一半打開「減少動態」也切過來 */
  private paged = false;
  private pageTimer?: Phaser.Time.TimerEvent;
  private bg!: Phaser.GameObjects.Image;
  private veil!: Phaser.GameObjects.Rectangle;
  private endY = 0;
  private endH = 0;
  private lastH = 640;
  private spoken = -1;

  constructor() {
    super('credits');
  }

  init(d: { from?: 'game' | 'title' }) {
    this.from = d.from ?? 'title';
    this.blocks = [];
    this.fast = false;
    this.done = false;
    this.index = 0;
    this.leaving = false;
    this.paged = false;
    this.pageTimer = undefined;
    this.spoken = -1;
  }

  /** 片尾的背景插畫和最後一張作業用到才載，其他大圖放掉（src/ui/lazy.ts） */
  preload() {
    loadOnly(this, ['ill_morning', 'diary_last'].map((k) => session.tex(k)));
  }

  create() {
    flatCamera(this);
    const t = session.theme;
    const { width: W, height: H } = viewSize(this);
    // 背景：隔天早上的插畫（還沒有就用標題插畫）
    const key = ['ill_morning', 'title', 'map_village'].map((k) => session.tex(k)).find((k) => this.textures.exists(k))!;
    this.bg = this.add.image(W / 2, H / 2, key);
    this.bg.setScale(Math.max(W / this.bg.width, H / this.bg.height));
    this.veil = this.add.rectangle(0, 0, W, H, 0x101826, 0.74).setOrigin(0);
    this.roll = this.add.container(W / 2, 0);
    this.lastH = H;

    let y = 0;
    for (const s of SECTIONS) {
      const b = this.add.container(0, y);
      let h = 0;
      if (s.role) { b.add(this.add.text(0, h, s.role, { ...textStyle(t, 26, ROLE), align: 'center', wordWrap: { width: Math.min(W - 80, 760), useAdvancedWrap: true } }).setOrigin(0.5, 0)); h += (b.list[b.list.length - 1] as Phaser.GameObjects.Text).height + 10; }
      const name = this.add.text(0, h, s.name, { ...textStyle(t, s.big ? 72 : 46, CREAM), align: 'center', stroke: '#1d2330', strokeThickness: s.big ? 8 : 0 }).setOrigin(0.5, 0);
      b.add(name); h += name.height + 6;
      if (s.note) { b.add(this.add.text(0, h, s.note, textStyle(t, 24, '#c9d2e0')).setOrigin(0.5, 0)); h += 34; }
      b.setSize(10, h);
      this.roll.add(b); this.blocks.push(b);
      y += h + GAP;
    }
    // 最後：第五張作業（小張）和一句謝謝，停在畫面中間
    const end = this.add.container(0, y);
    let eh = 0;
    if (this.textures.exists(session.tex('diary_last'))) {
      const img = this.add.image(0, 0, session.tex('diary_last')).setOrigin(0.5, 0);
      img.setScale(260 / img.height).setAngle(reducedMotion() ? 0 : -2);
      const frame = this.add.rectangle(0, -10, img.displayWidth + 20, img.displayHeight + 20, 0xfbf7ec).setOrigin(0.5, 0).setAngle(img.angle);
      end.add([frame, img]);
      eh = img.displayHeight + 40;
    }
    end.add(this.add.text(0, eh, LAST, textStyle(t, 40, CREAM)).setOrigin(0.5, 0));
    eh += 56;
    end.setSize(10, eh);
    this.roll.add(end); this.blocks.push(end);
    // 最後那段停在畫面正中間
    this.endY = y; this.endH = eh;
    this.stopY = H / 2 - (y + eh / 2);

    music.play(this, 'bgm_credits');
    ambience.set(this, 'none');
    this.cameras.main.fadeIn(reducedMotion() ? 0 : 600, 0, 0, 0);
    this.paged = reducedMotion();
    if (this.paged) this.showPage(0);
    else this.roll.setY(H + 20);
    document.documentElement.classList.add('credits');
    // 看片尾的時候畫面大小變了（手機網址列收起、轉向、全螢幕）：背景、名單跟著重排，捲到哪裡不變（v1.0 Codex review）
    this.scale.on(Phaser.Scale.Events.RESIZE, this.relayout, this);
    this.events.once('shutdown', () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.relayout, this);
      takePressed();
      document.documentElement.classList.remove('credits');
    });
  }

  private relayout() {
    const { width: W, height: H } = viewSize(this);
    this.bg.setPosition(W / 2, H / 2).setScale(Math.max(W / this.bg.width, H / this.bg.height));
    this.veil.setSize(W, H);
    this.roll.x = W / 2;
    this.roll.y += (H - this.lastH) / 2;
    this.lastH = H;
    this.stopY = H / 2 - (this.endY + this.endH / 2);
    if (this.done && !this.paged) this.roll.setY(this.stopY);
  }

  /** 減少動態：一段一段換，每段放在畫面中間。手動（按 A）和自動都走這裡，舊的計時器先取消（v1.0 Codex review：按過 A 以後不會自己往下換） */
  private showPage(i: number) {
    this.pageTimer?.remove();
    const last = this.blocks.length - 1;
    i = Math.min(i, last);
    this.index = i;
    this.blocks.forEach((b, k) => b.setVisible(k === i));
    this.roll.setY(viewSize(this).height / 2 - this.blocks[i].y - this.blocks[i].height / 2);
    this.speak(i);
    if (i === last) {
      if (!this.done) { this.done = true; this.pageTimer = this.time.delayedCall(3200, () => this.leave()); }
      return;
    }
    this.pageTimer = this.time.delayedCall(2800, () => this.showPage(i + 1));
  }

  /** 名單畫在畫布上，螢幕閱讀器念不到：每換一段念一次 */
  private speak(i: number) {
    if (i === this.spoken) return;
    this.spoken = i;
    announce(this.texts(i).join('，'));
  }

  private texts(i: number) {
    return (this.blocks[i]?.list ?? []).filter((o): o is Phaser.GameObjects.Text => o instanceof Phaser.GameObjects.Text).map((o) => o.text.replace(/\n/g, '、'));
  }

  update(_t: number, dt: number) {
    const keys = takePressed();
    // 捲到一半打開「減少動態」：從現在這段開始改成一段一段換
    if (!this.paged && !this.done && reducedMotion()) { this.paged = true; this.showPage(this.index); }
    if (keys.includes('confirm') || keys.includes('cancel')) {
      if (this.paged) { if (!this.done) this.showPage(this.index + 1); }
      else this.fast = true;
    }
    if (this.paged || this.done) return;
    const y = this.roll.y - (SPEED * (this.fast ? 4 : 1) * dt) / 1000;
    if (y <= this.stopY) {
      this.roll.setY(this.stopY);
      this.done = true;
      this.time.delayedCall(this.fast ? 1600 : 3200, () => this.leave());
    } else this.roll.setY(y);
    // 正中間是第幾段（快照用）
    const mid = viewSize(this).height / 2 - this.roll.y;
    this.index = Math.max(0, this.blocks.findIndex((b) => b.y + b.height >= mid));
    this.speak(this.index);
  }

  private leave() {
    if (this.leaving) return;
    this.leaving = true;
    // 從遊戲進來的：看完了，下次讀檔不用再補播（v1.0 Codex review）
    if (this.from === 'game') { delete session.game.flags.credits_owed; saveGame(); }
    const next = () => (this.from === 'game' ? this.scene.start('overworld', { afterCredits: true }) : this.scene.start('title'));
    if (reducedMotion()) { next(); return; }
    this.cameras.main.fadeOut(700, 0, 0, 0);
    this.cameras.main.once('camerafadeoutcomplete', next);
  }

  snapshot() {
    const texts = (this.blocks[this.index]?.list ?? []).filter((o): o is Phaser.GameObjects.Text => o instanceof Phaser.GameObjects.Text).map((o) => o.text);
    return { credits: true, from: this.from, done: this.done, index: this.index, of: this.blocks.length, text: texts.join('／'), paged: this.paged, res: RES };
  }
}
