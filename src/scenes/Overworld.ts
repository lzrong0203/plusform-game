// 地圖：一格一格走、撞牆、草叢遇敵、對著東西按確認會說話。人物是紙偶式：一張圖，走路時上下彈、左右搖。
import Phaser from 'phaser';
import { DIRS, interactionAt, isEncounterTile, step, type Dir } from '../core/map';
import { markSeen, rollEncounter } from '../core/game';
import { heldDir, isTouch, reducedMotion, takePressed } from '../input';
import { saveGame, session } from '../session';
import { DialogBox } from '../ui/widgets';

const STEP_MS = 170;

interface Walker {
  sprite: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Ellipse;
  tx: number;
  ty: number;
  facing: Dir;
  moving: boolean;
  phase: number;
  prefix: 'hero' | 'cat';
  baseY: number;
}

export class OverworldScene extends Phaser.Scene {
  private hero!: Walker;
  private cat!: Walker;
  private dialog!: DialogBox;
  private busy = false;
  private stepsSinceSave = 0;

  constructor() {
    super('overworld');
  }

  create(data: { message?: string[] } = {}) {
    const m = session.map;
    this.busy = false;
    this.add.image(0, 0, session.tex('map')).setOrigin(0).setDepth(0);
    // 畫面比地圖寬（手機橫放）時，四邊補上鏡像的地圖：邊緣是樹林和路，接起來很自然，不會留黑邊
    const mw = m.width * m.tileSize, mh = m.height * m.tileSize;
    this.add.image(0, 0, session.tex('map')).setOrigin(1, 0).setFlipX(true).setDepth(0);
    this.add.image(mw, 0, session.tex('map')).setOrigin(0, 0).setFlipX(true).setDepth(0);
    this.add.image(0, 0, session.tex('map')).setOrigin(0, 1).setFlipY(true).setDepth(0);
    this.add.image(0, mh, session.tex('map')).setOrigin(0, 0).setFlipY(true).setDepth(0);
    if (session.debugGrid) this.drawGrid();
    const g = session.game;
    this.hero = this.makeWalker('hero', g.x, g.y, g.facing);
    // 橘貓跟在後面一格
    const back = DIRS[g.facing];
    const cx = g.x - back.dx, cy = g.y - back.dy;
    const catOk = m.legend[m.rows[cy]?.[cx]]?.walk;
    this.cat = this.makeWalker('cat', catOk ? cx : g.x, catOk ? cy : g.y, g.facing);
    this.cameras.main.startFollow(this.hero.sprite, true, 0.2, 0.2, 0, 30);
    this.cameras.main.setRoundPixels(session.set.pixelArt);
    this.dialog = new DialogBox(this, session.theme);
    this.layout();
    this.scale.on('resize', this.layout, this);
    this.events.once('shutdown', () => this.scale.off('resize', this.layout, this));
    if (!reducedMotion()) this.cameras.main.fadeIn(250, 0, 0, 0);
    const msg = data.message ?? (session.game.flags.introSeen ? null : ['颱風要來了，島上的守護小獸被一陣怪風吹散了。', '「阿橘，我們去田邊看看有沒有島獸躲在草叢裡。」', isTouch() ? '（左下的方向鍵走路，右下的 A 確認、B 取消。走進深色的草叢會遇到野生島獸。）' : '（方向鍵走路，Z 或空白鍵確認。走進深色的草叢會遇到野生島獸。）']);
    if (msg) {
      this.busy = true;
      this.dialog.show(msg).then(() => { this.busy = false; session.game.flags.introSeen = true; saveGame(); });
    }
    this.events.once('shutdown', () => takePressed());
  }

  /** 畫布比地圖寬（手機橫放）時，讓地圖置中，兩邊留森林色；不然鏡頭跟著主角捲動。 */
  private layout() {
    const m = session.map, T = m.tileSize;
    const mw = m.width * T, mh = m.height * T;
    const { width: W, height: H } = this.scale;
    const bx = mw < W ? (mw - W) / 2 : 0, by = mh < H ? (mh - H) / 2 : 0;
    this.cameras.main.setBounds(bx, by, Math.max(mw, W), Math.max(mh, H));
    this.dialog.relayout();
  }

  private makeWalker(prefix: 'hero' | 'cat', tx: number, ty: number, facing: Dir): Walker {
    const T = session.map.tileSize;
    const shadow = this.add.ellipse(0, 0, prefix === 'hero' ? 34 : 30, 10, 0x000000, 0.18);
    const sprite = this.add.image(0, 0, session.tex(`${prefix}_front`)).setOrigin(0.5, 1);
    const w: Walker = { sprite, shadow, tx, ty, facing, moving: false, phase: 0, prefix, baseY: 0 };
    this.place(w, tx * T + T / 2, ty * T + T - 4);
    this.applyFacing(w);
    return w;
  }

  private place(w: Walker, x: number, y: number) {
    w.baseY = y;
    w.sprite.setPosition(x, y);
    w.shadow.setPosition(x, y - 2);
    w.sprite.setDepth(y);
    w.shadow.setDepth(y - 1);
  }

  private applyFacing(w: Walker) {
    const view = w.facing === 'up' ? 'back' : w.facing === 'down' ? 'front' : 'side';
    w.sprite.setTexture(session.tex(`${w.prefix}_${view}`));
    w.sprite.setScale(session.set.hiDpi ? 0.5 : 1);
    // 側面圖畫的是朝右，往左走就翻過來
    w.sprite.setFlipX(w.facing === 'left');
  }

  private walk(w: Walker, tx: number, ty: number, facing: Dir) {
    const T = session.map.tileSize;
    w.facing = facing;
    this.applyFacing(w);
    w.moving = true;
    const from = { x: w.sprite.x, y: w.sprite.y };
    const to = { x: tx * T + T / 2, y: ty * T + T - 4 };
    w.tx = tx; w.ty = ty;
    this.tweens.addCounter({
      from: 0, to: 1, duration: STEP_MS,
      onUpdate: (tw) => {
        const p = tw.getValue() ?? 0;
        this.place(w, from.x + (to.x - from.x) * p, from.y + (to.y - from.y) * p);
      },
      onComplete: () => { w.moving = false; },
    });
  }

  update(_t: number, dt: number) {
    const keys = takePressed();
    this.animate(this.hero, dt);
    this.animate(this.cat, dt);
    if (this.dialog.isOpen) {
      this.dialog.handle(keys);
      this.dialog.update(dt);
      return;
    }
    if (this.busy || this.hero.moving) return;
    if (keys.includes('confirm')) {
      const d = DIRS[this.hero.facing];
      const it = interactionAt(session.map, this.hero.tx + d.dx, this.hero.ty + d.dy);
      if (it) {
        this.busy = true;
        this.dialog.show(it.text).then(() => (this.busy = false));
        return;
      }
    }
    const dir = heldDir();
    if (dir) this.tryStep(dir);
  }

  private tryStep(dir: Dir) {
    const m = session.map;
    const r = step(m, this.hero.tx, this.hero.ty, dir);
    if (!r.moved) {
      this.hero.facing = dir;
      this.applyFacing(this.hero);
      session.game.facing = dir;
      if (r.exit) {
        this.busy = true;
        this.dialog.show(['再過去的路還沒做好。', '（畫風實測只有這一張地圖）']).then(() => (this.busy = false));
      }
      return;
    }
    const prevX = this.hero.tx, prevY = this.hero.ty;
    this.walk(this.hero, r.x, r.y, dir);
    // 貓走到主角剛剛的位置
    if (this.cat.tx !== prevX || this.cat.ty !== prevY) {
      const cdir: Dir = prevX > this.cat.tx ? 'right' : prevX < this.cat.tx ? 'left' : prevY > this.cat.ty ? 'down' : 'up';
      this.walk(this.cat, prevX, prevY, cdir);
    }
    const g = session.game;
    g.x = r.x; g.y = r.y; g.facing = dir;
    if (++this.stepsSinceSave >= 8) { this.stepsSinceSave = 0; saveGame(); }
    if (isEncounterTile(m, r.x, r.y) && m.encounters && session.encounters &&
        (session.forceEncounter || session.rng.chance(m.encounters.rate))) {
      session.forceEncounter = false;
      this.time.delayedCall(STEP_MS, () => this.startBattle());
    }
  }

  private startBattle() {
    const m = session.map;
    this.busy = true;
    const enemy = rollEncounter(m.encounters!.table, session.rng);
    markSeen(session.game, enemy.species);
    saveGame();
    const go = () => this.scene.start('battle', { enemy });
    if (reducedMotion()) {
      this.cameras.main.fadeOut(200, 0, 0, 0);
      this.cameras.main.once('camerafadeoutcomplete', go);
    } else {
      this.cameras.main.flash(120, 255, 255, 255);
      this.time.delayedCall(140, () => {
        this.cameras.main.flash(120, 255, 255, 255);
        this.time.delayedCall(160, () => {
          this.cameras.main.fadeOut(220, 0, 0, 0);
          this.cameras.main.once('camerafadeoutcomplete', go);
        });
      });
    }
  }

  /** 紙偶式走路：上下彈、左右搖。「減少動態」時只平移，不彈不搖。 */
  private animate(w: Walker, dt: number) {
    const s = session.set.hiDpi ? 0.5 : 1;
    if (w.moving && !reducedMotion()) {
      w.phase += dt / STEP_MS * Math.PI;
      const bob = Math.abs(Math.sin(w.phase)) * (w.prefix === 'hero' ? 5 : 3);
      w.sprite.setY(w.baseY - bob);
      w.sprite.setRotation(Math.sin(w.phase) * 0.07);
      w.sprite.setScale(s * (1 + Math.abs(Math.sin(w.phase)) * 0.03), s * (1 - Math.abs(Math.sin(w.phase)) * 0.03));
    } else {
      w.phase = 0;
      w.sprite.setY(w.baseY);
      w.sprite.setRotation(0);
      w.sprite.setScale(s);
    }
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

  /** 自動試玩用 */
  dialogRect() {
    return this.dialog.screenRect;
  }

  snapshot() {
    return {
      x: this.hero.tx, y: this.hero.ty, facing: this.hero.facing, moving: this.hero.moving,
      cat: { x: this.cat.tx, y: this.cat.ty }, dialog: this.dialog.isOpen ? this.dialog.currentText : null, busy: this.busy,
    };
  }
}
