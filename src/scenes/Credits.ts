// 片尾（v1.0，docs/design/v10_設計.md 第 6 節）：工作人員名單往上捲。from 'game'：看完回到村子（演榕樹梢那團落葉）；'title'：回標題畫面。
// 按 A（確認）捲快一點。「減少動態」時不捲，一段一段換。
import Phaser from 'phaser';
import { ambience } from '../ambience';
import { data } from '../core/data';
import { music } from '../audio';
import { reducedMotion, takePressed } from '../input';
import { saveGame, session } from '../session';
import { loadOnly } from '../ui/lazy';
import { textStyle } from '../theme';
import { announce } from '../ui/announce';
import { setActionLabel } from '../ui/hints';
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
const HOME_GAP = 230;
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
    for (const [si, s] of SECTIONS.entries()) {
      const b = this.add.container(0, y);
      let h = 0;
      if (s.role) { b.add(this.add.text(0, h, s.role, { ...textStyle(t, 26, ROLE), align: 'center', wordWrap: { width: Math.min(W - 80, 760), useAdvancedWrap: true } }).setOrigin(0.5, 0)); h += (b.list[b.list.length - 1] as Phaser.GameObjects.Text).height + 10; }
      const name = this.add.text(0, h, s.name, { ...textStyle(t, s.big ? 72 : 46, CREAM), align: 'center', stroke: '#1d2330', strokeThickness: s.big ? 8 : 0 }).setOrigin(0.5, 0);
      b.add(name); h += name.height + 6;
      if (s.note) { b.add(this.add.text(0, h, s.note, textStyle(t, 24, '#c9d2e0')).setOrigin(0.5, 0)); h += 34; }
      b.setSize(10, h);
      this.roll.add(b); this.blocks.push(b);
      y += h + GAP;
      // 從遊戲進來：遊戲名字之後先交代這次收服的島獸，每一隻的家在哪裡（monsters.json 的 homeAt）。
      // 以前排在名單最後、ATTRIBUTION.md 下面：一起捲上來時，視線先被大字的檔名拉走（v1.1.33 盲測 Codex P7）。
      // 前後多留一點空，盡量一個畫面只有這一段
      if (si === 0 && this.from === 'game') {
        const home = this.homeBlock(W, y + HOME_GAP - GAP);
        if (home) { this.roll.add(home); this.blocks.push(home); y += home.height + HOME_GAP * 2 - GAP; }
      }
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
      this.showHint(null);
      document.documentElement.classList.remove('credits');
    });
  }

  /**
   * 「颱風過後，每一隻都有家可以回」：隊伍和島獸之家裡有的每一種，加上放回石座的石獅仔，各一行家在哪裡。
   * 第一版設計就寫了「收集的島獸最後要送回家」（monsters.json 的 home），結局一直沒交代
   * （v1.1.15 盲測 Codex：標題說「把島獸找回家」，我答不出自己幫了哪幾隻、牠們後來在哪裡）。
   * 不寫「回家了」：片尾以後島獸還跟著你（阿伯也說旺來仔「先跟著你，有空帶牠回來田裡看看」）。
   */
  private homeBlock(W: number, y: number) {
    const g = session.game, d = data(), t = session.theme;
    const have = new Set([...g.party, ...g.storage].map((m) => m.species));
    if (g.flags.beat_lion) have.add('stone_lion');
    const list = [...d.species.values()].filter((s) => have.has(s.id) && s.homeAt);
    if (!list.length) return null;
    const b = this.add.container(0, y);
    const title = this.add.text(0, 0, '颱風過後，每一隻都有家可以回', textStyle(t, 34, ROLE)).setOrigin(0.5, 0);
    b.add(title);
    const cols = list.length > 3 ? 2 : 1, colW = 330, rowH = 76, top = title.height + 22;
    list.forEach((sp, i) => {
      const col = i % cols, row = Math.floor(i / cols);
      const cx = (col - (cols - 1) / 2) * (colW + 40), cy = top + row * rowH + rowH / 2;
      const left = cx - colW / 2;
      const key = session.tex(sp.art.front);
      if (this.textures.exists(key)) {
        const img = this.add.image(left + 30, cy, key);
        img.setScale(58 / Math.max(img.width, img.height));
        b.add(img);
      }
      b.add(this.add.text(left + 72, cy + 2, sp.name, textStyle(t, 28, CREAM)).setOrigin(0, 1));
      b.add(this.add.text(left + 72, cy + 6, sp.homeAt!, textStyle(t, 21, '#c9d2e0')).setOrigin(0, 0));
    });
    const h = top + Math.ceil(list.length / cols) * rowH;
    b.setSize(Math.min(W, cols * colW + 40), h);
    b.setData('ms', 2800 + list.length * 500); // 一段一段換的時候多停一下，讀得完
    return b;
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
    this.pageTimer = this.time.delayedCall((this.blocks[i].getData('ms') as number | undefined) ?? 2800, () => this.showPage(i + 1));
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

  /** A 上面寫按了會怎樣：捲動時「快轉」（按過就收）、一段一段換時「下一段」（v1.1.30 盲測 Codex UX5：片尾只剩 A，看不出是加速還是離開） */
  private hint: string | null = null;
  private showHint(text: string | null) {
    if (text === this.hint) return;
    this.hint = text;
    setActionLabel(text);
  }

  update(_t: number, dt: number) {
    const keys = takePressed();
    this.showHint(this.done ? null : this.paged ? '下一段' : this.fast ? null : '快轉');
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
