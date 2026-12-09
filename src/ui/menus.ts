// 地圖上的選單：暫停選單、隊伍、背包、商店、學新招。都用 widgets 的 Menu 疊起來，按取消一層一層退回。
import Phaser from 'phaser';
import { data } from '../core/data';
import type { GameState } from '../core/game';
import { displayName, maxHp, type Mon } from '../core/monster';
import { drawPanel, textStyle, type Theme } from '../theme';
import { laidOut, Menu, uiOffset, type MenuItem } from './widgets';

type Rect = { x: number; y: number; w: number; h: number };

/** 一次問一個選擇：回傳選了第幾個，按取消回傳 null。scene 每格要把按鍵交給 stack 最上面的選單。 */
export class MenuStack {
  private stack: Menu[] = [];
  constructor(private scene: Phaser.Scene, private theme: Theme) {}

  get open() {
    return this.stack.length > 0;
  }

  get top() {
    return this.stack[this.stack.length - 1];
  }

  handle(keys: Parameters<Menu['handle']>[0]) {
    this.top?.handle(keys);
  }

  relayout() {
    for (const m of this.stack) m.relayout();
  }

  /** start：游標一開始停在第幾項（回到上一層時停在剛剛選的那項） */
  /** onMove：游標移動時（換招時把招式說明寫在上面） */
  ask(items: MenuItem[], rect: Rect, cols = 1, start = 0, intro = '', onMove?: (i: number) => void): Promise<number | null> {
    return new Promise((resolve) => {
      const m = new Menu(this.scene, this.theme, items, rect, cols, intro);
      if (start) m.setIndex(start);
      if (onMove) { m.onMove = onMove; onMove(m.index); }
      m.container.setDepth(1100 + this.stack.length * 10);
      const done = (v: number | null) => {
        const i = this.stack.indexOf(m);
        if (i >= 0) this.stack.splice(i, 1);
        m.destroy();
        resolve(v);
      };
      m.onSelect = (i) => done(i);
      m.onCancel = () => done(null);
      this.stack.push(m);
    });
  }

  closeAll() {
    for (const m of this.stack.slice()) m.onCancel?.();
  }
}

/** 右上角的小資訊框（錢、提示），跟著設計區塊置中 */
export class InfoPanel {
  private g: Phaser.GameObjects.Graphics;
  private t: Phaser.GameObjects.Text;
  private c: Phaser.GameObjects.Container;
  constructor(private scene: Phaser.Scene, theme: Theme, rect: Rect) {
    this.g = scene.add.graphics();
    drawPanel(this.g, theme, rect.x, rect.y, rect.w, rect.h);
    this.t = scene.add.text(rect.x + 20, rect.y + rect.h / 2, '', textStyle(theme, theme.smallSize + 2)).setOrigin(0, 0.5);
    this.c = scene.add.container(0, 0, [this.g, this.t]).setDepth(1090).setScrollFactor(0, 0, true);
    this.relayout();
  }
  set(text: string) { this.t.setText(text); return this; }
  relayout() { const o = uiOffset(this.scene); this.c.setPosition(o.x, o.y); }
  setVisible(v: boolean) { this.c.setVisible(v); }
  destroy() { this.c.destroy(); }
}

/** 好幾行字的框（選單裡的「接下來」）：照字的高度畫框，字太長自己換行 */
export class NotePanel {
  private c: Phaser.GameObjects.Container;
  constructor(private scene: Phaser.Scene, theme: Theme, x: number, y: number, w: number, lines: string[]) {
    // 先開自動換行量寬、排好行，再關掉自動換行顯示（不然剛好滿寬的行會多一行空白，見 laidOut）
    const t = scene.add.text(x + 20, y + 14, '', { ...textStyle(theme, theme.smallSize + 2), wordWrap: { width: w - 40, useAdvancedWrap: true } });
    const laid = lines.map((l) => laidOut(t, l)).join('\n');
    t.setWordWrapWidth(null).setText(laid);
    const g = scene.add.graphics();
    drawPanel(g, theme, x, y, w, Math.ceil(t.height) + 28);
    this.c = scene.add.container(0, 0, [g, t]).setDepth(1090).setScrollFactor(0, 0, true);
    this.relayout();
  }
  relayout() { const o = uiOffset(this.scene); this.c.setPosition(o.x, o.y); }
  setVisible(v: boolean) { this.c.setVisible(v); }
  destroy() { this.c.destroy(); }
}

export const partyItems = (g: GameState): MenuItem[] => g.party.map((m) => partyItem(m));

export function partyItem(m: Mon): MenuItem {
  const d = data();
  const sp = d.species.get(m.species)!;
  return { label: `${displayName(m)}　Lv${m.level}`, sub: `${d.types.get(sp.type)!.name}　體力 ${m.hp}/${maxHp(m)}${m.hp <= 0 ? '　累倒了' : ''}` };
}
