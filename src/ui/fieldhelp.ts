// 地圖上幫忙（v0.5，docs/design/v05_設計.md 第 4 節）：擋路的東西怎麼畫、島獸（或主角和阿橘）怎麼把它清掉。
// 圖還沒畫之前先用程式畫的色塊：坍方是一堆灰石頭、山泉是一圈石頭圍著乾掉的泉眼、竹竿是幾根倒在路上的曬魚竹竿。
// 「減少動態」時不演，直接換成清掉以後的樣子。
import Phaser from 'phaser';
import { reducedMotion } from '../input';
import type { Obstacle } from '../core/map';
import { sfx } from '../sfx';

export interface ObstacleView {
  ob: Obstacle;
  /** 腳底中心（設計座標） */
  x: number;
  y: number;
  w: number;
  c: Phaser.GameObjects.Container;
  cleared: boolean;
  /** 坍方的石頭、竹竿、泉水：動畫要個別動 */
  rocks: Phaser.GameObjects.Ellipse[];
  dirt?: Phaser.GameObjects.Ellipse;
  poles?: Phaser.GameObjects.Container;
  /** 竹竿倒在路上的影子（扶起來就收掉） */
  shade?: Phaser.GameObjects.Ellipse;
  water?: Phaser.GameObjects.Container;
}

/** 動畫要知道主角在哪、要用哪張島獸圖 */
export interface HelpCtx {
  hero: { x: number; y: number };
  /** 島獸圖的 key（找不到就借一張） */
  monKey: (species: string) => string;
  /** 主角和阿橘出力時頭上冒汗 */
  sweat: () => void;
}

const ROCK = [0x8d8a82, 0x9c988f, 0x7b776f, 0xa7a297];
const ROCK_EDGE = 0x4f4c46;
const DIRT = 0x8a6a48;
const BAMBOO = 0xc2a868, BAMBOO_NODE = 0x8c7a45;
const WATER = 0x6fb3e0, WATER_HI = 0xbfe3f7;

/** 擋住的格子範圍 */
function box(ob: Obstacle, T: number) {
  const xs = ob.tiles.map(([x]) => x), ys = ob.tiles.map(([, y]) => y);
  const x0 = Math.min(...xs) * T, x1 = (Math.max(...xs) + 1) * T;
  const y0 = Math.min(...ys) * T, y1 = (Math.max(...ys) + 1) * T;
  return { x0, x1, y0, y1, cx: (x0 + x1) / 2, w: x1 - x0, h: y1 - y0 };
}

export function drawObstacle(scene: Phaser.Scene, ob: Obstacle, T: number, cleared: boolean): ObstacleView {
  const b = box(ob, T);
  const foot = b.y1 - T * 0.15;
  const c = scene.add.container(b.cx, foot).setDepth(foot);
  const v: ObstacleView = { ob, x: b.cx, y: foot, w: b.w, c, cleared, rocks: [] };
  if (ob.kind === 'rockfall') {
    // 一大堆石頭：比路寬一點（壓到兩邊山壁），疊三層、大的在下面；位置用編號算，每次都一樣。
    // 第一版石頭只有半格大，主角站在前面就看不到了（手機截圖）
    const pw = b.w + T * 0.7;
    v.dirt = scene.add.ellipse(0, -T * 0.2, pw, T * 0.8, DIRT, 0.95);
    c.add(v.dirt);
    const layers: [number, number, number][] = [[5, 0.78, -T * 0.25], [4, 0.7, -T * 0.72], [2, 0.62, -T * 1.12]];
    let i = 0;
    for (const [n, size, y] of layers) {
      for (let k = 0; k < n; k++, i++) {
        const span = pw * (n === 5 ? 0.82 : n === 4 ? 0.62 : 0.32);
        const x = -span / 2 + (n === 1 ? span / 2 : (k * span) / (n - 1)) + (((i * 29) % 7) - 3) * 1.5;
        const r = T * size * (0.88 + ((i * 37) % 10) / 45);
        const rock = scene.add.ellipse(x, y + (((i * 13) % 5) - 2) * 1.5, r, r * 0.8, ROCK[i % ROCK.length]).setStrokeStyle(2.5, ROCK_EDGE, 0.9);
        v.rocks.push(rock);
        c.add(rock);
      }
    }
    // 上層的石頭在後面
    v.rocks.slice().sort((a, z) => a.y - z.y).forEach((r) => c.bringToTop(r));
  } else if (ob.kind === 'spring') {
    // 一圈石頭圍著泉眼；乾的時候是龜裂的泥土，流出來是水
    const rw = b.w * 0.92, rh = b.h * 0.62;
    // 泉眼在擋住的格子正中間（2×2 的話中心在上面那排的下緣）
    const cy = -(b.h / 2) + T * 0.1;
    const bed = scene.add.ellipse(0, cy, rw, rh, 0x9a7b55);
    const crack = scene.add.graphics().lineStyle(2.5, 0x6b5238, 0.9)
      .lineBetween(-rw * 0.28, cy - rh * 0.1, 0, cy + rh * 0.05).lineBetween(0, cy + rh * 0.05, rw * 0.22, cy - rh * 0.15).lineBetween(0, cy + rh * 0.05, rw * 0.06, cy + rh * 0.3)
      .lineBetween(-rw * 0.1, cy - rh * 0.3, -rw * 0.02, cy - rh * 0.05);
    c.add([bed, crack]);
    const water = scene.add.container(0, cy);
    water.add([scene.add.ellipse(0, 0, rw * 0.92, rh * 0.86, WATER), scene.add.ellipse(-rw * 0.15, -rh * 0.12, rw * 0.35, rh * 0.22, WATER_HI, 0.9)]);
    water.setScale(cleared ? 1 : 0);
    v.water = water;
    c.add(water);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const s = scene.add.ellipse(Math.cos(a) * rw * 0.53, cy + Math.sin(a) * rh * 0.56, T * 0.34, T * 0.26, ROCK[i % ROCK.length]).setStrokeStyle(2, ROCK_EDGE, 0.9);
      c.add(s);
    }
  } else {
    // 曬魚的竹竿：三根斜倒在路上，掛著幾條小魚乾。轉軸在左端，扶起來就是往上轉
    // 第一版三根細竹竿只蓋到路的一半，手機上看不出「擋住」：改成四根粗一點、兩頭超出路面，下面一道影子
    v.shade = scene.add.ellipse(0, -T * 0.1, b.w + T * 0.8, T * 0.9, 0x000000, 0.16);
    c.add(v.shade);
    const poles = scene.add.container(-b.w / 2 - T * 0.4, -T * 0.25);
    const len = b.w + T * 0.9;
    [[-5, T * 0.05], [4, -T * 0.2], [-3, -T * 0.45], [2, -T * 0.7]].forEach(([ang, dy], i) => {
      const p = scene.add.container(0, dy).setAngle(ang);
      const g = scene.add.graphics();
      g.lineStyle(2, 0x6b5428, 1).strokeRoundedRect(0, -6, len, 12, 6);
      g.fillStyle(BAMBOO, 1).fillRoundedRect(0, -6, len, 12, 6);
      g.lineStyle(2, BAMBOO_NODE, 1);
      for (let x = T * 0.5; x < len; x += T * 0.7) g.lineBetween(x, -6, x, 6);
      if (i === 1 || i === 3) {
        // 小魚乾：銀灰色的小橢圓＋尾巴
        for (let x = T * 0.4; x < len - T * 0.2; x += T * 0.55) {
          g.lineStyle(1.5, 0x5e5a50, 0.9).lineBetween(x, 4, x, 12);
          g.fillStyle(0xc9d2d6, 1).fillEllipse(x, 18, 8, 13);
          g.fillTriangle(x - 4, 26, x + 4, 26, x, 21);
        }
      }
      p.add(g);
      poles.add(p);
    });
    if (cleared) poles.setAngle(-78);
    v.poles = poles;
    c.add(poles);
  }
  if (cleared) showCleared(v);
  return v;
}

/** 清掉以後的樣子（沒有動畫）：坍方只剩一點土、竹竿靠在旁邊、山泉有水 */
function showCleared(v: ObstacleView) {
  v.cleared = true;
  for (const r of v.rocks) r.setVisible(false);
  v.dirt?.setAlpha(0.3).setScale(0.7, 0.6);
  v.poles?.setAngle(-78);
  v.shade?.setVisible(false);
  v.water?.setScale(1);
}

const wait = (scene: Phaser.Scene, ms: number) => new Promise<void>((r) => scene.time.delayedCall(ms, r));
const tween = (scene: Phaser.Scene, cfg: Phaser.Types.Tweens.TweenBuilderConfig) =>
  new Promise<void>((r) => scene.tweens.add({ ...cfg, onComplete: () => r() }));

/** 島獸從主角身邊冒出來、跳到 (x,y)；回傳那張圖 */
async function popMon(scene: Phaser.Scene, key: string, from: { x: number; y: number }, to: { x: number; y: number }, T: number) {
  const img = scene.add.image(from.x, from.y, key).setOrigin(0.5, 1);
  const s = (T * 1.05) / img.height;
  img.setScale(0).setDepth(from.y + 2);
  await tween(scene, { targets: img, scale: s, duration: 220, ease: 'Back.out' });
  await hop(scene, img, to, 420);
  return img;
}

/** 一跳一跳過去：x、y 直線走，另外加一個往上的拋物線 */
async function hop(scene: Phaser.Scene, img: Phaser.GameObjects.Image, to: { x: number; y: number }, ms: number) {
  const x0 = img.x, y0 = img.y;
  const lift = 26;
  const o = { t: 0 };
  await tween(scene, {
    targets: o, t: 1, duration: ms, ease: 'Sine.inOut',
    onUpdate: () => {
      img.setPosition(x0 + (to.x - x0) * o.t, y0 + (to.y - y0) * o.t - Math.sin(o.t * Math.PI * 2) ** 2 * lift);
      img.setDepth(img.y + 2);
    },
  });
}

async function goHome(scene: Phaser.Scene, img: Phaser.GameObjects.Image, hero: { x: number; y: number }) {
  await hop(scene, img, hero, 380);
  await tween(scene, { targets: img, scale: 0, duration: 180, ease: 'Back.in' });
  img.destroy();
}

/** 頭上冒一顆愛心（簡單版，不用對話框的樣式） */
async function heart(scene: Phaser.Scene, x: number, y: number) {
  const g = scene.add.graphics().setDepth(9500).setPosition(x, y);
  g.fillStyle(0xe0605a, 1).fillCircle(-5, -2, 6).fillCircle(5, -2, 6).fillTriangle(-10.5, 0, 10.5, 0, 0, 11);
  g.setScale(0);
  await tween(scene, { targets: g, scale: 1.3, duration: 200, ease: 'Back.out' });
  await wait(scene, 450);
  await tween(scene, { targets: g, alpha: 0, y: y - 12, duration: 220 });
  g.destroy();
}

/**
 * 演一次幫忙，演完 v 就是清掉以後的樣子。by：島獸 id，或 hero（主角和阿橘自己來）。
 * 擋路的旗標由腳本接著設（{"flag": ...}），這裡只管畫面。
 */
export async function playHelp(scene: Phaser.Scene, v: ObstacleView, by: string, ctx: HelpCtx, T: number): Promise<void> {
  if (reducedMotion()) {
    sfx(scene, v.ob.kind === 'rockfall' ? 'rumble' : v.ob.kind === 'spring' ? 'splash' : 'creak');
    showCleared(v);
    await wait(scene, 300);
    return;
  }
  // 島獸站的位置：障礙前面、主角旁邊那一格（站在主角正後面會被擋住：第一版截圖看不到土豆仔）
  const side = ctx.hero.x <= v.x ? 1 : -1;
  const below = ctx.hero.y > v.y;
  const near = below ? { x: ctx.hero.x + side * T, y: ctx.hero.y - T * 0.1 } : { x: v.x - side * (v.w / 2 + T * 0.5), y: v.y };
  if (v.ob.kind === 'rockfall') {
    if (by === 'hero') {
      ctx.sweat();
      for (const [i, r] of v.rocks.entries()) {
        if (i % 3 === 0) sfx(scene, 'rumble');
        void tween(scene, { targets: r, x: r.x + (r.x < 0 ? -1 : 1) * T * 1.2, alpha: 0, duration: 380, ease: 'Quad.in' });
        await wait(scene, 160);
      }
    } else {
      const mon = await popMon(scene, ctx.monKey(by), ctx.hero, near, T);
      // 鑽進石頭堆：壓扁、往下沉
      await tween(scene, { targets: mon, scaleY: 0, y: mon.y + 8, duration: 280, ease: 'Quad.in' });
      sfx(scene, 'rumble');
      await tween(scene, { targets: v.c, x: v.x + 4, duration: 50, yoyo: true, repeat: 5 });
      // 從裡面把石頭推開：往兩邊飛、淡掉
      await Promise.all(v.rocks.map((r, i) => tween(scene, {
        targets: r, x: r.x + (r.x < 0 ? -1 : 1) * T * (0.9 + (i % 3) * 0.25), y: r.y - T * 0.2, alpha: 0, duration: 420, ease: 'Quad.out',
      })));
      // 從土堆中間冒出來
      mon.setPosition(v.x, v.y).setDepth(v.y + 3);
      const s = (T * 1.05) / mon.height;
      await tween(scene, { targets: mon, scaleY: s, duration: 260, ease: 'Back.out' });
      await heart(scene, mon.x, mon.y - mon.displayHeight - 8);
      await goHome(scene, mon, ctx.hero);
    }
  } else if (v.ob.kind === 'spring') {
    const water = v.water!;
    if (by === 'hero') {
      // 提水來回三趟：畫面暗一下、亮回來，水多一點
      ctx.sweat();
      const cam = scene.cameras.main;
      for (let k = 1; k <= 3; k++) {
        await new Promise<void>((r) => { cam.fadeOut(260, 0, 0, 0); cam.once('camerafadeoutcomplete', () => r()); });
        water.setScale(k / 3);
        await new Promise<void>((r) => { cam.fadeIn(260, 0, 0, 0); cam.once('camerafadeincomplete', () => r()); });
        sfx(scene, 'splash');
        await wait(scene, 280);
      }
    } else {
      const mon = await popMon(scene, ctx.monKey(by), ctx.hero, near, T);
      // 一滴一滴滴到泉眼，水慢慢冒出來
      const top = { x: mon.x, y: mon.y - mon.displayHeight * 0.7 };
      for (let i = 0; i < 6; i++) {
        const drop = scene.add.ellipse(top.x, top.y, 9, 12, WATER).setDepth(9000);
        void tween(scene, {
          targets: drop, x: v.x + (i % 3 - 1) * 10, y: v.y + water.y, duration: 300, ease: 'Quad.in',
          onComplete: () => drop.destroy(),
        });
        await wait(scene, 170);
        water.setScale((i + 1) / 6 * 0.5);
      }
      sfx(scene, 'splash');
      await tween(scene, { targets: water, scale: 1, duration: 420, ease: 'Back.out' });
      await heart(scene, mon.x, mon.y - mon.displayHeight - 8);
      await goHome(scene, mon, ctx.hero);
    }
    // 水波一圈一圈散開
    for (let i = 0; i < 2; i++) {
      const ring = scene.add.ellipse(v.x, v.y + v.water!.y, T * 0.5, T * 0.28).setStrokeStyle(2, WATER_HI, 0.9).setDepth(v.y + 1);
      void tween(scene, { targets: ring, scaleX: 3, scaleY: 3, alpha: 0, duration: 700, delay: i * 260, onComplete: () => ring.destroy() });
    }
    await wait(scene, 700);
  } else {
    const poles = v.poles!;
    if (by === 'hero') {
      // 主角和阿橘拉繩子：分三下拉起來，每下晃一晃
      ctx.sweat();
      for (let k = 1; k <= 3; k++) {
        sfx(scene, 'creak');
        await tween(scene, { targets: poles, angle: -26 * k, duration: 380, ease: 'Back.out' });
        await wait(scene, 220);
      }
    } else {
      // 風吹仔飛上去，用線把竹竿拉起來
      const mon = await popMon(scene, ctx.monKey(by), ctx.hero, near, T);
      const line = scene.add.graphics().setDepth(9000);
      const tip = () => {
        const a = Phaser.Math.DegToRad(poles.angle);
        const len = v.w + T * 0.2;
        return { x: v.c.x + poles.x + Math.cos(a) * len * 0.8, y: v.c.y + poles.y + Math.sin(a) * len * 0.8 };
      };
      const draw = () => { const t = tip(); line.clear().lineStyle(1.5, 0xf3efe2, 0.95).lineBetween(mon.x, mon.y - mon.displayHeight * 0.5, t.x, t.y); };
      await tween(scene, { targets: mon, x: v.x + v.w * 0.1, y: v.y - T * 2.4, duration: 520, ease: 'Sine.inOut', onUpdate: draw });
      sfx(scene, 'creak');
      await tween(scene, { targets: poles, angle: -78, duration: 900, ease: 'Sine.inOut', onUpdate: draw });
      line.destroy();
      await heart(scene, mon.x, mon.y - mon.displayHeight - 8);
      await goHome(scene, mon, ctx.hero);
    }
  }
  showCleared(v);
}
