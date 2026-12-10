// 對話框與選單：兩種畫風共用，外觀照 Theme。鍵盤、觸控、滑鼠都能操作。
import Phaser from 'phaser';
import { announce } from './announce';
import { isTouch } from '../input';
import type { Key } from '../input';
import { reducedMotion } from '../input';
import { drawPanel, textStyle, type Theme } from '../theme';
import { COMPACT, viewSize } from './view';
import { voice } from '../voice';
import { kinsoku } from '../core/kinsoku';

/**
 * 照標點規則排好行（core/kinsoku.ts），每一行都不超過 measure 的換行寬度。
 * 顯示用的文字物件不要再開自動換行：已經排好的行剛好滿寬時，Phaser 會再換一次，多出一行空白、最後幾個字掉到框外（v1.1 Codex review）。
 */
export function laidOut(measure: Phaser.GameObjects.Text, s: string) {
  const fit = (l: string) => { const w = measure.getWrappedText(l); while (w.length > 1 && w[w.length - 1] === '') w.pop(); return w; };
  return kinsoku(s, fit).split('\n').flatMap(fit).join('\n');
}

/** 介面設計尺寸。手機橫放時畫布會比這個寬（Phaser EXPAND），介面放在正中間這塊。 */
export const DESIGN_W = 960;
export const DESIGN_H = 640;

/** 畫面下方那一條（對話框、戰鬥提示、指令選單）的位置和高度。手機上加高，字和按鈕才放得下。 */
export const BAND = COMPACT ? { y: 448, h: 176 } : { y: 470, h: 154 };
/** 對話框放上方時離上緣多遠 */
export const TOP_Y = 16;
/** 選單每一列最矮多高（手機上約 46 點） */
const MIN_ROW = COMPACT ? 76 : 0;

/** 設計區塊左上角在畫面上的位置（畫布比設計尺寸寬或高時置中）。 */
export function uiOffset(scene: Phaser.Scene) {
  const v = viewSize(scene);
  return { x: Math.round((v.width - DESIGN_W) / 2), y: Math.round((v.height - DESIGN_H) / 2) };
}

/**
 * 觸控裝置上，畫面下緣左右被方向鍵、A/B 蓋住的寬度（遊戲座標）。
 * 對話框與選單避開這兩塊，字才不會壓在半透明按鈕底下。
 */
export function touchInsets(scene: Phaser.Scene) {
  if (!document.documentElement.classList.contains('touch')) return { left: 0, right: 0 };
  const c = scene.game.canvas.getBoundingClientRect();
  const d = document.getElementById('dpad')?.getBoundingClientRect();
  const ab = document.querySelector('#pad .ab')?.getBoundingClientRect();
  if (!c.width || !d?.width || !ab?.width) return { left: 0, right: 0 };
  const k = viewSize(scene).width / c.width;
  return { left: (d.right - c.left + 10) * k, right: (c.right - ab.left + 10) * k };
}

/** 畫面下方介面列可以用的左右範圍（設計座標：960×640 那塊的左上角是 0,0；可以超出 0–960） */
export function bottomBand(scene: Phaser.Scene) {
  const o = uiOffset(scene), t = touchInsets(scene);
  const left = Math.round(Math.max(16, t.left - o.x)), right = Math.round(Math.min(944, viewSize(scene).width - t.right - o.x));
  // 太窄（例如手機拿直的，反正會蓋上「請轉橫」提示）就不避了，用整條
  return right - left >= 560 ? { left, right } : { left: 16, right: 944 };
}

/** 暫停選單「戰鬥訊息」的設定記在瀏覽器的這個鍵（1＝等我按） */
const MANUAL_KEY = 'plusform-battle-manual';

/** 一次顯示一句，逐字出現；按確認先顯示完整句子，再按一次換下一句。 */
export class DialogBox {
  private g: Phaser.GameObjects.Graphics;
  private txt: Phaser.GameObjects.Text;
  /** 量字寬、排行用（看不見）；txt 本身不自動換行 */
  private measure: Phaser.GameObjects.Text;
  private more: Phaser.GameObjects.Text;
  private hint: Phaser.GameObjects.Text;
  /** 玩家自己翻過幾句對話（全部對話框一起算）：翻過幾句就知道怎麼翻了，提示不再出現 */
  private static advanced = 0;
  /** 暫停選單的「戰鬥訊息：按了才往下」：自己往下的訊息也等玩家按（XAG 116：限時的東西要能關掉計時） */
  static manual = (() => { try { return localStorage.getItem(MANUAL_KEY) === '1'; } catch { return false; } })();
  static setManual(v: boolean) {
    DialogBox.manual = v;
    try { localStorage.setItem(MANUAL_KEY, v ? '1' : '0'); } catch { /* 無痕模式：只記在這次 */ }
  }
  private lines: string[] = [];
  private full = '';
  /** 畫在框裡的樣子：full 照標點規則先換好行（core/kinsoku.ts）；逐字出現用這個 */
  private laid = '';
  private shown = 0;
  private acc = 0;
  private resolve: (() => void) | null = null;
  private autoMs = 0;
  private waited = 0;
  /**
   * 時間到自己往下的訊息，每一句實際停了多久（遊戲時鐘，從出現到換掉，含打字）：UX 檢查 T2 讀這個。
   * 以前檢查程式自己輪詢畫面量，按下去到開始量中間有約 180 毫秒，訊息一按就出來的話會少算（v1.1.33：衝撞移到打中那一刻以後量到 1563，實際 1742）
   */
  readonly autoLog: { text: string; ms: number }[] = [];
  private lineAt = -1;
  readonly container: Phaser.GameObjects.Container;
  private zone: Phaser.GameObjects.Zone;
  private rect: { x: number; y: number; w: number; h: number };
  /** 放在畫面上方（v1.1：v1.0 盲測，對話框蓋住正在講的東西，例如工寮門口的土豆仔） */
  private onTop = false;
  /** 每次開對話框時問一次要不要放上方（地圖場景給：主角或面前的東西會被下方的框蓋住就放上方）。first：第一句，看是誰在說話 */
  chooseTop: ((lines: string[]) => boolean) | null = null;
  private shownLines: string[] = [];

  /** 不給 rect 就放在畫面下方，觸控時避開兩邊的按鈕 */
  constructor(private scene: Phaser.Scene, private theme: Theme, private fixedRect?: { x: number; y: number; w: number; h: number }) {
    this.rect = fixedRect ?? { x: 16, y: BAND.y, w: 928, h: BAND.h };
    this.g = scene.add.graphics();
    this.txt = scene.add.text(0, 0, '', textStyle(theme));
    this.measure = scene.add.text(0, 0, '', { ...textStyle(theme), wordWrap: { width: 100, useAdvancedWrap: true } }).setVisible(false);
    this.more = scene.add.text(0, 0, '▼', textStyle(theme, theme.smallSize));
    this.hint = scene.add.text(0, 0, isTouch() ? '點一下繼續' : '按 Z 或空白鍵繼續', textStyle(theme, theme.smallSize)).setOrigin(1, 0).setAlpha(0.75).setVisible(false);
    this.container = scene.add.container(0, 0, [this.g, this.txt, this.more, this.hint]).setDepth(1000).setVisible(false);
    if (!reducedMotion()) scene.tweens.add({ targets: this.more, alpha: 0.2, duration: 450, yoyo: true, repeat: -1 });
    // 對話開著時，點畫面任何地方都能翻（不只對話框）；關掉時不擋其他東西
    this.zone = scene.add.zone(0, 0, 10, 10).setOrigin(0);
    this.zone.on('pointerdown', () => this.isOpen && this.handle(['confirm']));
    this.container.add(this.zone);
    this.container.setScrollFactor(0, 0, true);
    this.relayout();
  }

  /** 畫布大小變了（轉螢幕、全螢幕）就重新置中、重畫 */
  relayout() {
    const o = uiOffset(this.scene);
    this.container.setPosition(o.x, o.y);
    if (!this.fixedRect) { const b = bottomBand(this.scene); this.rect = { x: b.left, y: this.onTop ? TOP_Y : BAND.y, w: b.right - b.left, h: BAND.h }; }
    const r = this.rect;
    this.g.clear();
    drawPanel(this.g, this.theme, r.x, r.y, r.w, r.h);
    this.txt.setPosition(r.x + 28, r.y + 24);
    this.measure.setWordWrapWidth(r.w - 70, true);
    if (this.full) { const done = this.shown >= this.laid.length; this.laid = this.layout(this.full); if (done) this.shown = this.laid.length; this.txt.setText(this.laid.slice(0, this.shown)); }
    this.more.setPosition(r.x + r.w - 40, r.y + r.h - 40);
    this.hint.setPosition(r.x + r.w - 52, r.y + r.h - 40);
    const { width: W, height: H } = viewSize(this.scene);
    this.zone.setPosition(-o.x, -o.y).setSize(W, H);
    if (this.zone.input) this.zone.input.hitArea.setSize(W, H);
  }

  get isOpen() {
    return this.container.visible;
  }

  /** 在畫布上的位置（遊戲座標） */
  get screenRect() {
    return { x: this.container.x + this.rect.x, y: this.container.y + this.rect.y, w: this.rect.w, h: this.rect.h };
  }

  /** 字的範圍（遊戲座標），自動試玩檢查字有沒有超出框 */
  get textRect() {
    const b = this.txt.getBounds();
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  }

  private layout(line: string) { return laidOut(this.measure, line); }

  get currentText() {
    return this.full;
  }

  /** 畫面大小變了（手機網址列收起、轉向）、鏡頭重算以後：開著的對話框再看一次要不要換到上方（v1.1 Codex review） */
  recheckTop() {
    if (this.fixedRect || !this.isOpen) return;
    const top = this.chooseTop?.(this.shownLines) ?? false;
    if (top !== this.onTop) { this.onTop = top; this.relayout(); }
  }

  /** 顯示幾句話，全部看完後 resolve。autoMs > 0 時字出完等這麼久自動下一句（戰鬥訊息用）。 */
  show(lines: string[], autoMs = 0): Promise<void> {
    if (!this.fixedRect && !this.isOpen) {
      this.shownLines = [...lines];
      const top = this.chooseTop?.(lines) ?? false;
      if (top !== this.onTop) { this.onTop = top; this.relayout(); }
    }
    this.lines = [...lines];
    voice.prefetch(this.scene, lines);
    this.autoMs = autoMs;
    this.container.setVisible(true);
    this.zone.setInteractive();
    this.next();
    return new Promise((r) => (this.resolve = r));
  }

  /** byTimer：時間到自己往下（只記這種的停留時間；按鍵跳過的不算） */
  private next(byTimer = false) {
    if (byTimer && this.lineAt >= 0) {
      this.autoLog.push({ text: this.full, ms: Math.round(this.scene.time.now - this.lineAt) });
      if (this.autoLog.length > 20) this.autoLog.shift();
    }
    const line = this.lines.shift();
    this.lineAt = line !== undefined && this.autoMs > 0 && !DialogBox.manual ? this.scene.time.now : -1;
    if (line === undefined) {
      voice.stop();
      this.container.setVisible(false);
      this.zone.disableInteractive();
      const r = this.resolve;
      this.resolve = null;
      r?.();
      return;
    }
    this.full = line;
    this.laid = this.layout(line);
    announce(line);
    voice.line(this.scene, line);
    this.shown = reducedMotion() ? this.laid.length : 0;
    this.acc = 0;
    this.waited = 0;
    this.txt.setText(this.laid.slice(0, this.shown));
    this.more.setVisible(this.shown >= this.laid.length);
    this.syncHint();
  }

  /** 前三句（玩家還沒自己翻過三次）在 ▼ 旁邊提示怎麼翻 */
  private syncHint() {
    this.hint.setVisible((this.autoMs === 0 || DialogBox.manual) && this.shown >= this.laid.length && DialogBox.advanced < 3);
  }

  handle(keys: Key[]) {
    if (!this.isOpen) return;
    if (keys.includes('confirm') || keys.includes('cancel')) {
      if (this.autoMs === 0 && this.shown >= this.laid.length) DialogBox.advanced++;
      if (this.shown < this.laid.length) {
        this.shown = this.laid.length;
        this.txt.setText(this.laid);
        this.more.setVisible(true);
        this.syncHint();
      } else this.next();
    }
  }

  update(dt: number) {
    if (!this.isOpen) return;
    if (this.shown < this.laid.length) {
      this.acc += dt;
      const step = 28;
      while (this.acc >= step && this.shown < this.laid.length) { this.acc -= step; this.shown++; }
      this.txt.setText(this.laid.slice(0, this.shown));
      if (this.shown >= this.laid.length) { this.more.setVisible(true); this.syncHint(); }
    } else if (this.autoMs > 0 && !DialogBox.manual) {
      // 自己往下的訊息（戰鬥）：字越多停越久（遊戲 UX 檢查 T2，12/06：一律 1.1 秒，二十幾個字的句子來不及讀）
      this.waited += dt;
      if (this.waited >= Math.max(this.autoMs, 500 + 110 * [...this.laid].length)) this.next(true);
    }
  }
}

/** say：給螢幕閱讀器的完整說法（畫面上的小字放不下全部時用；12/05 Codex review：招式有相剋時唸不到剩幾次） */
export interface MenuItem { label: string; sub?: string; disabled?: boolean; color?: string; subColor?: string; say?: string }

/** 格狀選單：方向鍵移動、確認選擇、取消返回。也可以用滑鼠或手指點。 */
export class Menu {
  private g: Phaser.GameObjects.Graphics;
  private hl: Phaser.GameObjects.Graphics;
  private texts: Phaser.GameObjects.Text[] = [];
  private subs: Phaser.GameObjects.Text[] = [];
  private cursor: Phaser.GameObjects.Text;
  index = 0;
  readonly container: Phaser.GameObjects.Container;
  onSelect: (i: number) => void = () => {};
  onCancel: (() => void) | null = null;
  onMove: (i: number) => void = () => {};
  private spoken = -1;
  /** 剛唸完整個選單的那一下（還沒真的送給螢幕閱讀器）：這時移游標要重唸整句，不然後一句會蓋掉前一句（v1.1.4 Codex review） */
  private fullUntil = 0;

  constructor(scene: Phaser.Scene, private theme: Theme, private items: MenuItem[], private rect: { x: number; y: number; w: number; h: number },
    private cols = 2, private intro = '') {
    // 手機上每一列至少 MIN_ROW 高：框不夠高就加高，超出畫面下緣就往上移
    const rows0 = Math.ceil(items.length / cols);
    if ((rect.h - 24) / rows0 < MIN_ROW) {
      const h = rows0 * MIN_ROW + 24;
      rect = { ...rect, h, y: Math.max(16, Math.min(rect.y, DESIGN_H - 16 - h)) };
      this.rect = rect;
    }
    this.g = scene.add.graphics();
    drawPanel(this.g, theme, rect.x, rect.y, rect.w, rect.h);
    this.hl = scene.add.graphics();
    this.cursor = scene.add.text(0, 0, theme.cursor, textStyle(theme, theme.fontSize, theme.text));
    this.container = scene.add.container(0, 0, [this.g, this.hl]).setDepth(1000).setScrollFactor(0);
    const rows = Math.ceil(items.length / cols);
    const cw = (rect.w - 32) / cols, ch = (rect.h - 24) / rows;
    items.forEach((it, i) => {
      const cx = rect.x + 16 + (i % cols) * cw, cy = rect.y + 12 + Math.floor(i / cols) * ch;
      const t = scene.add.text(cx + 36, cy + ch / 2, it.label, textStyle(theme, theme.fontSize, it.disabled ? theme.textDim : (it.color ?? theme.text))).setOrigin(0, it.sub ? 1 : 0.5);
      this.texts.push(t);
      // 第二行小字（盲測 v0.2.1：剩幾個、收服機會又小又淡，偏偏是做決定時最想看的）：格子夠高就跟其他小字一樣大，顏色用比較深的 textSub
      const roomy = ch >= theme.fontSize + theme.smallSize + 12;
      const subSize = theme.pixel || roomy ? theme.smallSize : theme.smallSize - 2;
      const s = scene.add.text(cx + 36, cy + ch / 2 + 2, it.sub ?? '', textStyle(theme, subSize, it.disabled ? theme.textDim : (it.subColor ?? theme.textSub))).setOrigin(0, 0);
      this.subs.push(s);
      // 格子比字窄（小手機、觸控時要避開按鈕）就把字縮小，不要擠到隔壁格
      const room = cw - 48;
      for (const o of [t, s]) if (o.width > room) o.setScale(room / o.width);
      const z = scene.add.zone(cx, cy, cw, ch).setOrigin(0).setInteractive({ useHandCursor: true });
      z.on('pointerdown', () => { this.index = i; this.refresh(); if (!it.disabled) this.onSelect(i); });
      this.container.add([t, s, z]);
    });
    this.container.add(this.cursor);
    this.container.setScrollFactor(0, 0, true);
    this.cellW = cw; this.cellH = ch;
    this.scene = scene;
    this.relayout();
    this.refresh();
  }

  private scene: Phaser.Scene;

  relayout() {
    const o = uiOffset(this.scene);
    this.container.setPosition(o.x, o.y);
  }

  private cellW: number;
  private cellH: number;

  setVisible(v: boolean) {
    this.container.setVisible(v);
    return this;
  }

  /** 第 i 個選項亮一下（變成強調色、放大縮小三次），提醒玩家現在可以用。減少動態：只變色。 */
  pulse(i: number, color = '#c2410c') {
    const t = this.texts[i];
    if (!t) return this;
    t.setColor(color);
    if (!reducedMotion()) {
      const s = t.scaleX;
      this.scene.tweens.add({ targets: t, scaleX: s * 1.18, scaleY: s * 1.18, duration: 220, yoyo: true, repeat: 2, ease: 'Sine.inOut' });
    }
    return this;
  }

  /** 第 i 個選項現在的顏色（測試用） */
  colorOf(i: number) {
    return this.texts[i]?.style.color;
  }

  /** 游標移到第 i 個 */
  /** 自動試玩用：每一項的字和能不能選 */
  get entries() { return this.items.map((x) => ({ label: x.label, sub: x.sub ?? '', disabled: !!x.disabled })); }
  /** 選單框的位置（框太矮會加高、往上移；測試用） */
  get box() { return { ...this.rect }; }

  setIndex(i: number) {
    this.index = Math.max(0, Math.min(this.items.length - 1, i));
    this.refresh();
    return this;
  }

  get visible() {
    return this.container.visible;
  }

  private refresh() {
    const { rect, cols } = this;
    const i = this.index;
    const cx = rect.x + 16 + (i % cols) * this.cellW, cy = rect.y + 12 + Math.floor(i / cols) * this.cellH;
    this.cursor.setPosition(cx + 8, cy + this.cellH / 2).setOrigin(0, 0.5);
    this.hl.clear();
    this.hl.fillStyle(this.theme.highlight, this.theme.pixel ? 1 : 0.8);
    if (this.theme.radius) this.hl.fillRoundedRect(cx + 2, cy + 4, this.cellW - 8, this.cellH - 8, 10);
    else this.hl.fillRect(cx + 2, cy + 4, this.cellW - 8, this.cellH - 8);
    if (i !== this.spoken) {
      const it = this.items[i];
      const what = `${it.say ?? `${it.label}${it.sub ? `，${it.sub}` : ''}`}${it.disabled ? '，不能選' : ''}`;
      // 選單剛打開：先唸有哪些選項
      // intro：選單旁邊只畫在畫面上的字（「接下來」），跟選單合成一句唸，分兩次唸後一句會蓋掉前一句（v1.1 Codex review）
      const full = this.spoken < 0 || performance.now() < this.fullUntil;
      announce(full ? `${this.intro ? `${this.intro}。` : ''}選單：${this.items.map((x) => x.label).join('、')}。目前選${what}` : what);
      if (full) this.fullUntil = performance.now() + 60;
      this.spoken = i;
    }
    this.onMove(i);
  }

  handle(keys: Key[]) {
    if (!this.visible) return;
    const n = this.items.length, cols = this.cols;
    for (const k of keys) {
      if (k === 'left' && this.index % cols > 0) this.index--;
      else if (k === 'right' && this.index % cols < cols - 1 && this.index + 1 < n) this.index++;
      else if (k === 'up' && this.index - cols >= 0) this.index -= cols;
      else if (k === 'down' && this.index + cols < n) this.index += cols;
      else if (k === 'confirm') { if (!this.items[this.index].disabled) this.onSelect(this.index); return; }
      else if (k === 'cancel') { this.onCancel?.(); return; }
      this.refresh();
    }
  }

  destroy() {
    this.container.destroy();
  }
}
