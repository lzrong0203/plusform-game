// 片尾（v1.0，docs/design/v10_設計.md 第 6 節）：工作人員名單往上捲。from 'game'：看完回到村子（演榕樹梢那團落葉）；'title'：回標題畫面。
// 按 A（確認）捲快一點。「減少動態」時不捲，一段一段換。
import Phaser from 'phaser';
import { music } from '../audio';
import { reducedMotion, takePressed } from '../input';
import { session } from '../session';
import { textStyle } from '../theme';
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
  }

  create() {
    flatCamera(this);
    const t = session.theme;
    const { width: W, height: H } = viewSize(this);
    // 背景：隔天早上的插畫（還沒有就用標題插畫）
    const key = ['ill_morning', 'title', 'map_village'].map((k) => session.tex(k)).find((k) => this.textures.exists(k))!;
    const bg = this.add.image(W / 2, H / 2, key);
    bg.setScale(Math.max(W / bg.width, H / bg.height));
    this.add.rectangle(0, 0, W, H, 0x101826, 0.74).setOrigin(0);
    this.roll = this.add.container(W / 2, 0);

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
    this.stopY = H / 2 - (y + eh / 2);

    music.play(this, 'bgm_credits');
    this.cameras.main.fadeIn(reducedMotion() ? 0 : 600, 0, 0, 0);
    if (reducedMotion()) this.pageMode(H);
    else this.roll.setY(H + 20);
    document.documentElement.classList.add('credits');
    this.events.once('shutdown', () => { takePressed(); document.documentElement.classList.remove('credits'); });
  }

  /** 減少動態：一段一段換，每段放在畫面中間 */
  private pageMode(H: number) {
    const show = (i: number) => {
      this.index = i;
      this.blocks.forEach((b, k) => b.setVisible(k === i));
      this.roll.setY(H / 2 - this.blocks[i].y - this.blocks[i].height / 2);
      if (i === this.blocks.length - 1) { this.done = true; this.time.delayedCall(3200, () => this.leave()); return; }
      this.time.delayedCall(2800, () => { if (this.index === i) show(i + 1); });
    };
    show(0);
  }

  update(_t: number, dt: number) {
    const keys = takePressed();
    if (keys.includes('confirm') || keys.includes('cancel')) {
      if (reducedMotion() && !this.done) {
        const i = this.index + 1;
        this.blocks.forEach((b, k) => b.setVisible(k === i));
        this.index = i;
        this.roll.setY(viewSize(this).height / 2 - this.blocks[i].y - this.blocks[i].height / 2);
        if (i === this.blocks.length - 1) { this.done = true; this.time.delayedCall(2400, () => this.leave()); }
      } else this.fast = true;
    }
    if (reducedMotion() || this.done) return;
    const y = this.roll.y - (SPEED * (this.fast ? 4 : 1) * dt) / 1000;
    if (y <= this.stopY) {
      this.roll.setY(this.stopY);
      this.done = true;
      this.time.delayedCall(this.fast ? 1600 : 3200, () => this.leave());
    } else this.roll.setY(y);
    // 正中間是第幾段（快照用）
    const mid = viewSize(this).height / 2 - this.roll.y;
    this.index = Math.max(0, this.blocks.findIndex((b) => b.y + b.height >= mid));
  }

  private leave() {
    if (this.leaving) return;
    this.leaving = true;
    const next = () => (this.from === 'game' ? this.scene.start('overworld', { afterCredits: true }) : this.scene.start('title'));
    if (reducedMotion()) { next(); return; }
    this.cameras.main.fadeOut(700, 0, 0, 0);
    this.cameras.main.once('camerafadeoutcomplete', next);
  }

  snapshot() {
    const b = this.blocks[this.index];
    const texts = (b?.list ?? []).filter((o): o is Phaser.GameObjects.Text => o instanceof Phaser.GameObjects.Text).map((o) => o.text);
    return { credits: true, from: this.from, done: this.done, index: this.index, of: this.blocks.length, text: texts.join('／'), res: RES };
  }
}
