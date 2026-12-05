// 送它回去（v1.0，docs/design/v10_設計.md 第 5 節）：燈塔頂的陽台。字在 scripts.json 的 send_off 幾段，這裡只演畫面：
// open 傘撐在陽台上、風颱仔躲在傘底下，探頭看海上的大雲 → kite 風吹仔把線綁在傘柄上、另一頭交到主角手上
// → line 玩家按 A 放線，一下一段，傘越飛越高（遊戲裡第一次讓玩家自己做送別的動作）
// → far 線放完，傘飛進雲裡；燈塔的燈掃過去，雲裡亮一下。風雨照舊（Codex：傘一入雲風就小，像送把傘就能消災）。
// 整段畫在介面層（scrollFactor 0）蓋住地圖，深度在對話框下面。「減少動態」時不飄、不轉、不下雨，按一下直接換位置。
import Phaser from 'phaser';
import { isTouch, reducedMotion } from '../input';
import { music } from '../audio';
import { sfx } from '../sfx';
import { announce } from './announce';
import { setCinema } from './hints';
import { startRain, stopRain } from './rain';
import { RES, viewSize } from './view';
import { BAND, TOP_Y, uiOffset } from './widgets';

const DEPTH = 900;
/** 按幾下線放完 */
export const PULLS = 5;
/** 背景圖（battlebg_lighthouse_top，1920×1280）上颱風眼的位置 */
const EYE = { x: 1480, y: 490 };

const tween = (scene: Phaser.Scene, cfg: Phaser.Types.Tweens.TweenBuilderConfig) =>
  new Promise<void>((r) => scene.tweens.add({ ...cfg, onComplete: () => r() }));
const wait = (scene: Phaser.Scene, ms: number) => new Promise<void>((r) => scene.time.delayedCall(ms, r));

/** 雲裡亮一下用的光：一圈一圈疊上去，中間最亮（跟颱風前一晚的燈同一個畫法） */
function glowTexture(scene: Phaser.Scene) {
  const key = 'sendoff_glow';
  if (scene.textures.exists(key)) return key;
  const r = 64;
  const g = scene.make.graphics({}, false);
  for (let i = 16; i >= 1; i--) g.fillStyle(0xfff1cf, 0.07).fillCircle(r, r, (r * i) / 16);
  g.generateTexture(key, r * 2, r * 2);
  g.destroy();
  return key;
}

type Obj = Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Depth & Phaser.GameObjects.Components.ScrollFactor;

export class SendOff {
  stage: 'open' | 'kite' | 'line' | 'far' | 'done' = 'open';
  pulls = 0;
  /** 等玩家按 A 放線 */
  waiting = false;
  private objs: Obj[] = [];
  private W = 960;
  private H = 640;
  private s = 1;
  private ox = 0;
  private oy = 0;
  /** 傘（連同躲在底下的風颱仔）：原點在傘柄最下面，線綁在這裡 */
  private umb!: Phaser.GameObjects.Container;
  private sway!: Phaser.GameObjects.Container;
  private wisp!: Phaser.GameObjects.Image;
  private hero!: Phaser.GameObjects.Image;
  private lineG!: Phaser.GameObjects.Graphics;
  /** 線在人這頭的位置（放完的時候會被拉走） */
  private hand = { x: 0, y: 0 };
  /** 阿明（有背面圖的話）握線的地方：線從主角手上先到阿明手上，再到傘 */
  private mingHand?: { x: number; y: number };
  private ming?: Phaser.GameObjects.Image;
  private tied = false;
  private prompt?: Phaser.GameObjects.Container;
  private rain: Phaser.GameObjects.Particles.ParticleEmitter | null = null;
  private start = { x: 0, y: 0 };
  private resolvePull?: () => void;
  private draw = () => this.drawLine();
  /** 全部東西都放在這個容器裡，用打開那一刻的畫面大小排；之後畫面大小變了（網址列收起、轉向、全螢幕）整個等比縮放置中（v1.0 Codex review） */
  private root!: Phaser.GameObjects.Container;
  /** 縮放以後兩邊空出來的地方塗暗 */
  private backdrop?: Phaser.GameObjects.Rectangle;
  /** 放線時點畫面任何地方都算按一下（觸控 A 鍵在螢幕閱讀器裡讀不到，v1.0 Codex review） */
  private tapZone?: Phaser.GameObjects.Zone;
  private refit = () => this.fit();

  constructor(private scene: Phaser.Scene) {}

  private add<T extends Obj>(o: T, depth = 0): T {
    o.setScrollFactor(0).setDepth(DEPTH + depth);
    this.root.add(o);
    this.root.sort('depth');
    this.objs.push(o);
    return o;
  }

  private rainArea() {
    const { width: W, height: H } = viewSize(this.scene);
    return { x0: -40, x1: W, top: 0, bottom: H };
  }

  private fit() {
    if (!this.root?.active) return;
    const sc = this.scene;
    const { width: W, height: H } = viewSize(sc);
    const k = Math.min(W / this.W, H / this.H);
    this.root.setScale(k).setPosition((W - this.W * k) / 2, (H - this.H * k) / 2);
    this.backdrop?.setSize(W, H);
    this.placePrompt();
    if (this.rain) {
      const old = this.rain;
      stopRain(sc, old);
      this.rain = startRain(sc, this.rainArea(), new Phaser.Geom.Rectangle(0, 0, 0, 0), DEPTH + 20, { alpha: 0.55, quantity: 2 });
      this.rain?.setScrollFactor(0);
      this.objs = this.objs.filter((o) => o !== old);
      if (this.rain) this.objs.push(this.rain);
    }
  }

  /** 放線提示：送別畫面座標的 (W/2, H×0.12)，換成畫面座標 */
  private placePrompt() {
    const r = this.root, p = this.prompt;
    if (!p?.active || !r?.active) return;
    p.setScale(r.scaleX).setPosition(r.x + (this.W / 2) * r.scaleX, r.y + this.H * 0.12 * r.scaleY);
  }

  /** 背景圖上的點 → 畫面座標 */
  private at(px: number, py: number) {
    return { x: this.ox + px * this.s, y: this.oy + py * this.s };
  }

  /** 第 k 下以後傘在哪、多大（k = 0 還在地上；PULLS 是線放完那一刻） */
  private flight(k: number) {
    const e = this.at(EYE.x, EYE.y);
    const t = k / PULLS;
    // 先往上被風拉起來，再往右上的颱風眼飄：二次曲線，控制點在起點正上方
    const cx = this.start.x, cy = this.start.y - this.H * 0.35;
    const u = 1 - t * 0.82;
    const x = u * u * this.start.x + 2 * u * (1 - u) * cx + (1 - u) * (1 - u) * e.x;
    const y = u * u * this.start.y + 2 * u * (1 - u) * cy + (1 - u) * (1 - u) * e.y;
    return { x, y, scale: 1 - 0.68 * t };
  }

  /** 收起方向鍵、B 了沒（destroy 時放回來） */
  private cinema = false;

  async open() {
    // 送別的配樂（Lyria）：一直放到颱風夜結束
    music.play(this.scene, 'bgm_sendoff');
    if (!this.cinema) { this.cinema = true; setCinema(true); }
    const sc = this.scene;
    const { width: W, height: H } = viewSize(sc);
    this.W = W; this.H = H;
    this.root = sc.add.container(0, 0).setScrollFactor(0).setDepth(DEPTH);
    this.backdrop = sc.add.rectangle(0, 0, W, H, 0x0b1018, 1).setOrigin(0).setScrollFactor(0).setDepth(DEPTH - 1);
    sc.scale.on(Phaser.Scale.Events.RESIZE, this.refit);
    this.s = Math.max(W / 1920, H / 1280);
    this.ox = (W - 1920 * this.s) / 2;
    this.oy = (H - 1280 * this.s) / 2;
    const veil = this.add(sc.add.rectangle(0, 0, W, H, 0x000000, 1).setOrigin(0), 40);
    this.add(sc.add.image(this.ox, this.oy, 'battlebg_lighthouse_top').setOrigin(0).setScale(this.s));
    this.rain = startRain(sc, this.rainArea(), new Phaser.Geom.Rectangle(0, 0, 0, 0), DEPTH + 20, { alpha: 0.55, quantity: 2 });
    this.rain?.setScrollFactor(0);
    if (this.rain) this.objs.push(this.rain);

    // 傘：撐開、斜斜地立在陽台最外邊（欄杆前面）。風颱仔躲在傘面底下。
    // 放在右上：說話時對話框蓋住畫面下方中間（12/05 截圖：第一版放在中間偏右的地上，三句話都看不到風颱仔）
    this.start = { x: W * 0.77, y: H * 0.7 };
    this.umb = this.add(sc.add.container(this.start.x, this.start.y), 5);
    this.sway = sc.add.container(0, 0);
    this.umb.add(this.sway);
    const umbrella = sc.add.image(0, 0, 'umbrella_open').setOrigin(0.5, 1);
    umbrella.setScale(210 / umbrella.width);
    this.wisp = sc.add.image(14, -umbrella.displayHeight * 0.36, 'fengtai_calm').setOrigin(0.5, 0.5);
    this.wisp.setScale(96 / this.wisp.height);
    this.sway.add([umbrella, this.wisp]);
    this.sway.setAngle(-10);

    // 主角（背面）、阿橘、阿明（有背面圖的話），站在左前方看海
    // 阿橘在主角左邊（手機上方向鍵在左下角，別放太左）
    const hx = W * 0.28;
    this.hero = this.add(sc.add.image(hx, H + 6, 'hero_back_big').setOrigin(0.5, 1), 10);
    this.hero.setScale(262 / this.hero.height);
    const cat = this.add(sc.add.image(hx - 95, H - 2, 'cat_battle_back').setOrigin(0.5, 1), 11);
    cat.setScale(96 / cat.height);
    if (sc.textures.exists('ming_back')) {
      // 阿明一開始不在：放線之前才從樓梯口跑過來（ming()）
      const ming = this.add(sc.add.image(hx + 140, H + 6, 'ming_back').setOrigin(0.5, 1), 9);
      ming.setScale(250 / ming.height).setVisible(false);
      this.ming = ming;
    }
    this.hand = { x: hx + 44, y: H - 104 };
    this.lineG = this.add(sc.add.graphics(), 6);
    sc.events.on('update', this.draw);

    if (reducedMotion()) { veil.destroy(); this.wisp.x += 26; return; }
    sfx(sc, 'gust', 0.4);
    await tween(sc, { targets: veil, alpha: 0, duration: 700, ease: 'Sine.inOut' });
    veil.destroy();
    // 一直被風吹得輕輕晃
    sc.tweens.add({ targets: this.sway, angle: 4, duration: 1500, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    sc.tweens.add({ targets: this.wisp, angle: -360, duration: 5200, repeat: -1 });
    // 探頭：從傘底下往右挪出來一點、往上抬，看颱風眼
    await wait(sc, 400);
    await tween(sc, { targets: this.wisp, x: this.wisp.x + 30, y: this.wisp.y - 10, duration: 900, ease: 'Sine.inOut' });
    sfx(sc, 'peek', 0.5);
  }

  /** 風吹仔飛過來，把自己的線綁在傘柄上；另一頭交到主角手上。mine：隊伍或島獸之家裡有風吹仔（從主角旁邊飛出來） */
  async kite(mine: boolean) {
    const sc = this.scene;
    this.stage = 'kite';
    const from = mine ? { x: this.hero.x, y: this.hero.y - 200 } : { x: -80, y: this.H * 0.12 };
    const k = this.add(sc.add.image(from.x, from.y, 'kite_front'), 8);
    k.setScale(110 / k.height);
    const handle = { x: this.umb.x, y: this.umb.y - 12 };
    // 停在上方對話框下緣再往下（送別的對話框放上面；12/05 Codex review：原本停在 y 137，框到 170，蓋住頭）
    // 110 高、中心點對齊，上下晃 10：頭頂最高到 rest.y - 65
    const rest = { x: this.W * 0.1, y: Math.max(this.H * 0.3, uiOffset(sc).y + TOP_Y + BAND.h + 12 + 65) };
    if (reducedMotion()) { this.tied = true; k.setPosition(rest.x, rest.y); return; }
    if (mine) k.setScale(0);
    sfx(sc, 'throw', 0.5);
    await tween(sc, { targets: k, scale: 110 / k.height, x: handle.x - 30, y: handle.y - 60, angle: 12, duration: 1100, ease: 'Sine.inOut' });
    // 綁：繞著傘柄抖兩下
    for (let i = 0; i < 2; i++) await tween(sc, { targets: k, angle: -14, y: handle.y - 50, duration: 160, yoyo: true, ease: 'Sine.inOut' });
    this.tied = true;
    sfx(sc, 'peek', 0.4);
    await tween(sc, { targets: k, x: rest.x, y: rest.y, angle: -6, duration: 1000, ease: 'Sine.inOut' });
    sc.tweens.add({ targets: k, y: rest.y - 10, angle: 6, duration: 1300, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
  }

  /** 阿明從左邊（樓梯口）跑過來，站到主角旁邊抓住線 */
  async mingIn() {
    const sc = this.scene, m = this.ming;
    if (!m) return;
    const x = m.x, y = m.y;
    m.setVisible(true);
    this.mingHand = { x: x + 4, y: y - m.displayHeight * 0.6 };
    if (reducedMotion()) return;
    m.setPosition(-80, y);
    this.mingHand = undefined;
    sc.tweens.add({ targets: m, y: y - 8, duration: 140, yoyo: true, repeat: 3, ease: 'Sine.out' });
    await tween(sc, { targets: m, x, duration: 1100, ease: 'Quad.out' });
    m.y = y;
    this.mingHand = { x: x + 4, y: y - m.displayHeight * 0.6 };
  }

  /** 等玩家按 A 放線，按 PULLS 下 */
  async line() {
    const sc = this.scene;
    this.stage = 'line';
    this.tied = true;
    // 「點一下」：不是按住、不是連點；下面一排線圈，每放一段少一圈，最後一段寫「放手」
    // （v1.1.7 盲測 Codex 圖 32、33：兩張隔 26 秒提示都一樣，不知道還要按幾下、哪一下線會脫手）
    const key = isTouch() ? 'A' : 'Z 或空白鍵';
    const t = sc.add.text(0, -14, `點一下 ${key} 放線`, { fontFamily: 'Huninn, sans-serif', fontSize: '28px', color: '#fff6d8', resolution: RES * 2 }).setOrigin(0.5);
    const g = sc.add.graphics();
    const coils = sc.add.graphics();
    const paint = () => {
      const w = Math.max(t.width, PULLS * 30) + 40, top = -14 - t.height / 2 - 8, h = t.height + 50;
      g.clear().fillStyle(0x1d2633, 0.8).fillRoundedRect(-w / 2, top, w, h, 18);
      coils.clear();
      const left = PULLS - this.pulls;
      for (let i = 0; i < PULLS; i++) {
        const x = (i - (PULLS - 1) / 2) * 30, y = t.height / 2 + 10;
        if (i < left) coils.fillStyle(0xf4ecd8, 1).fillCircle(x, y, 9).lineStyle(2, 0xb9a77c, 1).strokeCircle(x, y, 5);
        else coils.lineStyle(2, 0xf4ecd8, 0.35).strokeCircle(x, y, 9);
      }
    };
    paint();
    // 放在雨的上面（雨在 DEPTH + 20，整個送別畫面的 root 在雨下面），雨絲不要劃過提示字
    // 不在 root 裡，位置、大小照 root 的縮放自己算（fit() 也會跟著調）
    this.prompt = sc.add.container(0, 0, [g, coils, t]).setScrollFactor(0).setDepth(DEPTH + 40);
    this.objs.push(this.prompt);
    this.placePrompt();
    if (!reducedMotion()) sc.tweens.add({ targets: this.prompt, alpha: 0.7, duration: 800, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    this.tapZone = this.add(sc.add.zone(0, 0, this.W, this.H).setOrigin(0), 50);
    this.tapZone.setInteractive().on('pointerdown', () => this.pull());
    announce(`你和阿明一起抓著線。按確認鍵，或點一下畫面，放一段線。總共放 ${PULLS} 段。`);
    while (this.pulls < PULLS) {
      if (this.pulls > 0) announce(`傘往上飛了一段。還要放 ${PULLS - this.pulls} 段。`);
      if (this.pulls === PULLS - 1) t.setText(`最後一段：點一下 ${key} 放手`);
      paint();
      this.waiting = true;
      await new Promise<void>((r) => { this.resolvePull = r; });
      this.waiting = false;
      this.pulls++;
      await this.rise(this.pulls);
    }
    this.prompt.destroy();
    this.prompt = undefined;
    this.tapZone.destroy();
    this.tapZone = undefined;
    announce('線放完了。');
  }

  /** 玩家按了 A（Overworld 的 update 轉過來） */
  pull() {
    if (!this.waiting) return;
    this.waiting = false;
    this.resolvePull?.();
  }

  private async rise(k: number) {
    const sc = this.scene;
    const p = this.flight(k);
    sfx(sc, k === 1 ? 'gust' : 'throw', k === 1 ? 0.6 : 0.35);
    if (reducedMotion()) { this.umb.setPosition(p.x, p.y).setScale(p.scale); return; }
    // 人被線拉了一下
    sc.tweens.add({ targets: this.hero, y: this.hero.y - 6, duration: 120, yoyo: true, ease: 'Quad.out' });
    await tween(sc, { targets: this.umb, x: p.x, y: p.y, scale: p.scale, duration: k === 1 ? 900 : 650, ease: 'Sine.out' });
  }

  /** 線放完：線從手裡滑出去，傘飛進颱風眼、越來越小；燈塔的燈掃過去，雲裡亮一下 */
  async far() {
    const sc = this.scene;
    this.stage = 'far';
    const e = this.at(EYE.x, EYE.y);
    if (reducedMotion()) { this.umb.setVisible(false); this.tied = false; this.stage = 'done'; return; }
    await wait(sc, 300);
    sfx(sc, 'gust', 0.5);
    // 線的這頭跟著傘飛走
    if (this.mingHand) this.hand = { ...this.mingHand };
    sc.tweens.add({ targets: this.hand, x: this.umb.x - 60, y: this.umb.y + 80, duration: 1300, ease: 'Quad.in', onComplete: () => { this.tied = false; } });
    await tween(sc, { targets: this.umb, x: e.x, y: e.y, scale: 0.04, alpha: 0.6, duration: 2400, ease: 'Sine.inOut' });
    this.umb.setVisible(false);
    await wait(sc, 500);
    await this.beam(e);
    this.stage = 'done';
  }

  /** 燈塔的燈（在畫面右邊外面）從天上往下掃過來，經過颱風眼那一刻雲裡亮一下，再掃向海面 */
  private async beam(e: { x: number; y: number }) {
    const sc = this.scene;
    const lamp = { x: this.W + 30, y: this.H * 0.2 };
    const g = this.add(sc.add.graphics(), 3);
    const len = this.W * 1.3;
    // 角度：0 度朝右，往順時針（畫面往下）變大；朝左上大約 200 度
    const target = Phaser.Math.RadToDeg(Math.atan2(e.y - lamp.y, e.x - lamp.x));
    const sweep = { a: target + 38 };
    const paint = () => {
      const a = Phaser.Math.DegToRad(sweep.a);
      g.clear();
      // 外面一層寬而淡、裡面一層窄一點：邊緣不要一刀切
      for (const [w, alpha] of [[7, 0.14], [3.5, 0.16]] as const) {
        const d = Phaser.Math.DegToRad(w);
        g.fillStyle(0xfff3d6, alpha);
        g.fillTriangle(lamp.x, lamp.y, lamp.x + Math.cos(a - d) * len, lamp.y + Math.sin(a - d) * len, lamp.x + Math.cos(a + d) * len, lamp.y + Math.sin(a + d) * len);
      }
    };
    const glow = this.add(sc.add.image(e.x, e.y, glowTexture(sc)), 2).setDisplaySize(260, 190).setAlpha(0).setBlendMode(Phaser.BlendModes.ADD);
    const gs = glow.scale;
    await tween(sc, { targets: sweep, a: target, duration: 1500, ease: 'Sine.inOut', onUpdate: paint });
    sfx(sc, 'calm', 0.5);
    await tween(sc, { targets: glow, alpha: 0.7, scale: gs * 1.3, duration: 300, ease: 'Quad.out' });
    sc.tweens.add({ targets: glow, alpha: 0, scale: gs * 1.8, duration: 1400, ease: 'Sine.in' });
    await tween(sc, { targets: sweep, a: target - 16, duration: 1500, ease: 'Sine.inOut', onUpdate: paint });
    await tween(sc, { targets: g, alpha: 0, duration: 500 });
  }

  private drawLine() {
    const g = this.lineG;
    if (!g?.active) return;
    g.clear();
    if (!this.tied || !this.umb.visible) return;
    let a = this.hand;
    // 兩個人一起拉：主角手上到阿明手上那段是緊的（線放完、被拉走以後就不畫這段）
    if (this.mingHand && this.stage !== 'far') {
      g.lineStyle(2.5, 0xf4ecd8, 0.95).lineBetween(a.x, a.y, this.mingHand.x, this.mingHand.y);
      a = this.mingHand;
    }
    const b = { x: this.umb.x, y: this.umb.y - 4 * this.umb.scale };
    // 線垂下來一點：越拉越緊。被風吹著一直輕輕抖（v1.1.7 盲測 Gemini：一條筆直的白線，看起來像程式畫的）
    const sag = 50 * (1 - this.pulls / PULLS) + 14;
    const tt = this.scene.time.now / 1000;
    const wob = reducedMotion() ? 0 : Math.sin(tt * 5.3) * 7 + Math.sin(tt * 8.7 + 1) * 3;
    const V = Phaser.Math.Vector2;
    const p1 = new V(a.x + (b.x - a.x) / 3, a.y + (b.y - a.y) / 3 + sag + wob);
    const p2 = new V(a.x + (b.x - a.x) * 2 / 3, a.y + (b.y - a.y) * 2 / 3 + sag * 0.55 - wob * 0.8);
    const curve = new Phaser.Curves.CubicBezier(new V(a.x, a.y), p1, p2, new V(b.x, b.y));
    // 底下一條淡的影子線，讓線有一點粗細不勻的手感
    g.lineStyle(4, 0x6b5a3e, 0.25);
    curve.draw(g, 32);
    g.lineStyle(2.2, 0xf4ecd8, 0.95);
    curve.draw(g, 32);
  }

  /** 換地圖前收掉（場景重開時也會一起清掉，這裡是保險） */
  destroy() {
    if (this.cinema) { this.cinema = false; setCinema(false); }
    this.scene.events.off('update', this.draw);
    this.scene.scale.off(Phaser.Scale.Events.RESIZE, this.refit);
    const rain = this.rain;
    stopRain(this.scene, rain); // 雨自己淡掉再收
    this.rain = null;
    for (const o of this.objs) if (o !== rain && o.active) o.destroy();
    this.objs = [];
    this.backdrop?.destroy();
    this.backdrop = undefined;
    if (this.root?.active) this.root.destroy();
  }
}
