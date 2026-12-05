// 標題畫面：插畫＋遊戲名＋「繼續／新遊戲」。新遊戲會蓋掉舊存檔，先問一次。
import Phaser from 'phaser';
import { ambience } from '../ambience';
import { music } from '../audio';
import { takePressed } from '../input';
import { hasSave, savedFlags, session, startSession } from '../session';
import { textStyle } from '../theme';
import { DESIGN_H, DESIGN_W, DialogBox, Menu, uiOffset } from '../ui/widgets';
import { flatCamera, viewSize } from '../ui/view';
import { keepOnly, loadOnly } from '../ui/lazy';
import { GAME_NAME, VERSION } from '../version';

export class TitleScene extends Phaser.Scene {
  private menu: Menu | null = null;
  private dialog!: DialogBox;
  private bg!: Phaser.GameObjects.Image;
  private ui!: Phaser.GameObjects.Container;

  constructor() {
    super('title');
  }

  /** 標題畫面只用開頭就載好的圖：大圖全放掉（src/ui/lazy.ts） */
  preload() {
    // 標題圖沒載到時改用村子地圖墊底：那張是用到才載的，要排進來（v1.1.4 Codex review）
    if (this.textures.exists(session.tex('title'))) keepOnly(this, []);
    else loadOnly(this, [session.tex('map_village')]);
  }

  create() {
    flatCamera(this);
    const t = session.theme;
    const key = this.textures.exists(session.tex('title')) ? session.tex('title') : session.tex('map_village');
    this.bg = this.add.image(0, 0, key).setOrigin(0.5);
    const shade = this.add.rectangle(0, 0, 10, 10, 0x000000, 0.18).setOrigin(0);
    this.ui = this.add.container(0, 0).setScrollFactor(0);
    const title = this.add.text(DESIGN_W / 2, 150, GAME_NAME, { ...textStyle(t, 86, '#fff8ea'), stroke: '#3a2a1c', strokeThickness: 10 }).setOrigin(0.5);
    const tag = this.add.text(DESIGN_W / 2 + 170, 104, '暫定名稱', { ...textStyle(t, 18, '#3a2a1c'), backgroundColor: '#f2c14e', padding: { x: 8, y: 4 } }).setOrigin(0.5);
    const sub = this.add.text(DESIGN_W / 2, 232, '颱風來之前，把島獸找回家', { ...textStyle(t, 26, '#fff8ea'), stroke: '#3a2a1c', strokeThickness: 6 }).setOrigin(0.5);
    const foot = this.add.text(DESIGN_W / 2, DESIGN_H - 28, `${VERSION} 製作中　不會寫程式 plusForm`, { ...textStyle(t, 20, '#fff8ea'), stroke: '#3a2a1c', strokeThickness: 5 }).setOrigin(0.5);
    this.ui.add([title, tag, sub, foot]);
    this.dialog = new DialogBox(this, t);
    const layout = () => {
      const { width: W, height: H } = viewSize(this);
      const k = Math.max(W / this.bg.width, H / this.bg.height);
      this.bg.setPosition(W / 2, H / 2).setScale(k);
      shade.setSize(W, H);
      const o = uiOffset(this);
      this.ui.setPosition(o.x, o.y);
      this.dialog.relayout();
      this.menu?.relayout();
    };
    layout();
    this.scale.on('resize', layout);
    this.events.once('shutdown', () => this.scale.off('resize', layout));
    // 標題的選單直接點就好：方向鍵和 B 先收起來，不蓋住標題圖（v1.1.5 盲測 Gemini：B 鍵擋到右下角的島獸）。A 留著，按 A 也能開始
    // 不用 setCinema：那個連右上角「選單」也收，標題要留著（全螢幕、加入主畫面的說明在裡面；12/05 Codex review）
    document.documentElement.classList.add('on-title');
    this.events.once('shutdown', () => document.documentElement.classList.remove('on-title'));
    this.openMenu();
    music.play(this, 'bgm_title');
    ambience.set(this, 'none');
    music.prefetch(this, 'bgm_village');
    this.events.once('shutdown', () => takePressed());
  }

  private openMenu() {
    const saved = hasSave();
    // 破關過（看過片尾）的存檔：多一個「看片尾」
    const ended = saved && !!savedFlags().finished;
    const items = saved ? [{ label: '繼續' }, { label: '新遊戲' }, ...(ended ? [{ label: '看片尾' }] : [])] : [{ label: '開始' }];
    const m = new Menu(this, session.theme, items, { x: DESIGN_W / 2 - 170, y: 330, w: 340, h: saved ? (ended ? 216 : 150) : 84 }, 1);
    m.onSelect = async (i) => {
      if (ended && i === 2) {
        this.menu?.destroy();
        this.menu = null;
        this.cameras.main.fadeOut(300, 0, 0, 0);
        this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('credits', { from: 'title' }));
        return;
      }
      if (saved && i === 1) {
        this.menu?.setVisible(false);
        const sure = await this.confirm(['開新遊戲會蓋掉原本的存檔，確定嗎？']);
        if (!sure) { this.menu?.setVisible(true); return; }
        startSession(true);
      } else if (saved) startSession(false); // 按下去當下重新讀檔（別的分頁可能存了比較新的進度；網址有 ?new=1 也照讀存檔）
      else startSession(true);
      this.go(saved && i === 0);
    };
    this.menu = m;
  }

  private confirm(lines: string[]): Promise<boolean> {
    return new Promise((resolve) => {
      this.dialog.show(lines).then(() => {
        const m = new Menu(this, session.theme, [{ label: '確定' }, { label: '不要' }], { x: DESIGN_W / 2 - 150, y: 330, w: 300, h: 130 }, 1);
        m.setIndex(1);
        const prev = this.menu;
        this.menu = m;
        m.onSelect = (i) => { m.destroy(); this.menu = prev; resolve(i === 0); };
        m.onCancel = () => { m.destroy(); this.menu = prev; resolve(false); };
      });
    });
  }

  private go(resumed = false) {
    this.menu?.destroy();
    this.menu = null;
    this.cameras.main.fadeOut(300, 0, 0, 0);
    // 傳空的資料：不傳的話沿用上次進地圖的資料（例如看完片尾回村子的那次，會再演一次落葉）
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('overworld', resumed ? { resumed: true } : {}));
  }

  update(_t: number, dt: number) {
    const keys = takePressed();
    if (this.dialog.isOpen) { this.dialog.handle(keys); this.dialog.update(dt); return; }
    this.menu?.handle(keys);
  }

  snapshot() {
    return { title: true, dialog: this.dialog.isOpen ? this.dialog.currentText : null, menu: this.menu?.index ?? null };
  }
}
