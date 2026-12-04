// 對話框與選單：兩種畫風共用，外觀照 Theme。鍵盤、觸控、滑鼠都能操作。
import Phaser from 'phaser';
import type { Key } from '../input';
import { reducedMotion } from '../input';
import { drawPanel, textStyle, type Theme } from '../theme';

/** 一次顯示一句，逐字出現；按確認先顯示完整句子，再按一次換下一句。 */
export class DialogBox {
  private g: Phaser.GameObjects.Graphics;
  private txt: Phaser.GameObjects.Text;
  private more: Phaser.GameObjects.Text;
  private lines: string[] = [];
  private full = '';
  private shown = 0;
  private acc = 0;
  private resolve: (() => void) | null = null;
  private autoMs = 0;
  private waited = 0;
  readonly container: Phaser.GameObjects.Container;

  constructor(scene: Phaser.Scene, theme: Theme, rect = { x: 16, y: 470, w: 928, h: 154 }) {
    this.g = scene.add.graphics();
    drawPanel(this.g, theme, rect.x, rect.y, rect.w, rect.h);
    this.txt = scene.add.text(rect.x + 28, rect.y + 24, '', { ...textStyle(theme), wordWrap: { width: rect.w - 70, useAdvancedWrap: true } });
    this.more = scene.add.text(rect.x + rect.w - 40, rect.y + rect.h - 40, '▼', textStyle(theme, theme.smallSize));
    this.container = scene.add.container(0, 0, [this.g, this.txt, this.more]).setDepth(1000).setScrollFactor(0).setVisible(false);
    if (!reducedMotion()) scene.tweens.add({ targets: this.more, alpha: 0.2, duration: 450, yoyo: true, repeat: -1 });
    const zone = scene.add.zone(rect.x, rect.y, rect.w, rect.h).setOrigin(0).setScrollFactor(0).setInteractive().setDepth(1001);
    zone.on('pointerdown', () => this.isOpen && this.handle(['confirm']));
    this.container.add(zone);
  }

  get isOpen() {
    return this.container.visible;
  }

  get currentText() {
    return this.full;
  }

  /** 顯示幾句話，全部看完後 resolve。autoMs > 0 時字出完等這麼久自動下一句（戰鬥訊息用）。 */
  show(lines: string[], autoMs = 0): Promise<void> {
    this.lines = [...lines];
    this.autoMs = autoMs;
    this.container.setVisible(true);
    this.next();
    return new Promise((r) => (this.resolve = r));
  }

  private next() {
    const line = this.lines.shift();
    if (line === undefined) {
      this.container.setVisible(false);
      const r = this.resolve;
      this.resolve = null;
      r?.();
      return;
    }
    this.full = line;
    this.shown = reducedMotion() ? line.length : 0;
    this.acc = 0;
    this.waited = 0;
    this.txt.setText(line.slice(0, this.shown));
    this.more.setVisible(this.shown >= line.length);
  }

  handle(keys: Key[]) {
    if (!this.isOpen) return;
    if (keys.includes('confirm') || keys.includes('cancel')) {
      if (this.shown < this.full.length) {
        this.shown = this.full.length;
        this.txt.setText(this.full);
        this.more.setVisible(true);
      } else this.next();
    }
  }

  update(dt: number) {
    if (!this.isOpen) return;
    if (this.shown < this.full.length) {
      this.acc += dt;
      const step = 28;
      while (this.acc >= step && this.shown < this.full.length) { this.acc -= step; this.shown++; }
      this.txt.setText(this.full.slice(0, this.shown));
      if (this.shown >= this.full.length) this.more.setVisible(true);
    } else if (this.autoMs > 0) {
      this.waited += dt;
      if (this.waited >= this.autoMs) this.next();
    }
  }
}

export interface MenuItem { label: string; sub?: string; disabled?: boolean; color?: string }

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

  constructor(scene: Phaser.Scene, private theme: Theme, private items: MenuItem[], private rect: { x: number; y: number; w: number; h: number },
    private cols = 2) {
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
      const s = scene.add.text(cx + 36, cy + ch / 2 + 2, it.sub ?? '', textStyle(theme, theme.smallSize - (theme.pixel ? 0 : 2), theme.textDim)).setOrigin(0, 0);
      this.subs.push(s);
      const z = scene.add.zone(cx, cy, cw, ch).setOrigin(0).setInteractive({ useHandCursor: true });
      z.on('pointerdown', () => { this.index = i; this.refresh(); if (!it.disabled) this.onSelect(i); });
      this.container.add([t, s, z]);
    });
    this.container.add(this.cursor);
    this.cellW = cw; this.cellH = ch;
    this.refresh();
  }

  private cellW: number;
  private cellH: number;

  setVisible(v: boolean) {
    this.container.setVisible(v);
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
