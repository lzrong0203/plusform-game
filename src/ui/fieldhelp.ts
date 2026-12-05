// 地圖上幫忙（v0.5，docs/design/v05_設計.md 第 4 節）：擋路的東西怎麼畫、島獸（或主角和阿橘）怎麼把它清掉。
// 有正式圖（prop_rockfall、prop_spring_dry／prop_spring_wet、prop_pole，v0.6）就用圖；沒有就用程式畫的色塊：
// 坍方是一堆灰石頭、山泉是一圈石頭圍著乾掉的泉眼、竹竿是幾根倒在路上的曬魚竹竿。
// v0.5 盲測（Codex）：色塊「太像圖示」，跟旁邊有紋理的地圖落差很大，偏偏是解謎要盯著看的東西。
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
  /** 正式圖：坍方、乾掉的泉眼、竹竿（竹竿的圖放在 poles 裡跟著轉） */
  img?: Phaser.GameObjects.Image;
  /** 泉眼有水的圖：疊在乾的上面，用透明度表示水有多少 */
  wet?: Phaser.GameObjects.Image;
}

/** 動畫要知道主角在哪、要用哪張島獸圖 */
export interface HelpCtx {
  hero: { x: number; y: number };
  /** 島獸圖的 key（找不到就借一張） */
  monKey: (species: string) => string;
  /** 主角和阿橘出力時頭上冒汗 */
  sweat: () => void;
  /** 阿橘站的位置：島獸不要站在牠身上（v1.1.12 截圖：土豆仔、風吹仔都躲在阿橘後面，只露出一角） */
  cat?: { x: number; y: number };
  /** 這個位置（世界座標）能不能站：不能走的格子（山壁、水）不站（Codex review v1.1.12 第 7 點：換邊換進山壁） */
  canStand?: (x: number, y: number) => boolean;
  /** 島獸冒出來、站好以後講一句（講牠在做什麼）；講完才接著幫忙 */
  say?: () => Promise<unknown>;
}

const ROCK = [0x8d8a82, 0x9c988f, 0x7b776f, 0xa7a297];
const ROCK_EDGE = 0x4f4c46;
const DIRT = 0x8a6a48;
const DUST = [0xece3d0, 0xdcd0b8, 0xf3ecdf];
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
  const has = (k: string) => scene.textures.exists(k);
  if (ob.kind === 'rockfall' && has('prop_rockfall')) {
    // 正式圖比路寬（壓到兩邊山壁），底下留一點土：石頭推開以後剩這片土
    const pw = b.w + T * 1.1;
    // 底下的土先藏起來（圖裡已經有泥巴），推開以後才露出一點
    v.dirt = scene.add.ellipse(0, -T * 0.2, pw * 0.85, T * 0.7, DIRT, 0.95).setAlpha(0);
    v.img = scene.add.image(0, T * 0.1, 'prop_rockfall').setOrigin(0.5, 1);
    v.img.setScale(pw / v.img.width);
    c.add([v.dirt, v.img]);
  } else if (ob.kind === 'rockfall') {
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
  } else if (ob.kind === 'spring' && has('prop_spring_dry') && has('prop_spring_wet')) {
    // 乾的圖在下、有水的圖疊在上面（同一個構圖），水越多越不透明
    const cy = -(b.h / 2) + T * 0.1;
    v.img = scene.add.image(0, cy, 'prop_spring_dry');
    v.img.setScale((b.w * 1.2) / v.img.width);
    v.wet = scene.add.image(0, cy, 'prop_spring_wet').setAlpha(cleared ? 1 : 0);
    v.wet.setScale((b.w * 1.2) / v.wet.width);
    v.water = scene.add.container(0, cy);
    c.add([v.img, v.wet, v.water]);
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
  } else if (has('prop_pole')) {
    // 正式圖：左端是轉軸（圖裡竹竿的左端綁在一起），扶起來就是整張圖往上轉。
    // 第一版跟色塊一樣寬（3 格），手機上竹竿細得像幾條線（v0.6 截圖）：放大到兩邊都壓出堤防
    v.shade = scene.add.ellipse(0, -T * 0.35, b.w + T * 1.8, T * 0.9, 0x000000, 0.14);
    const poles = scene.add.container(-b.w / 2 - T * 0.9, -T * 0.4);
    v.img = scene.add.image(0, 0, 'prop_pole').setOrigin(0.03, 0.5);
    v.img.setScale((b.w + T * 2.2) / v.img.width);
    poles.add(v.img);
    if (cleared) poles.setAngle(-78);
    v.poles = poles;
    c.add([v.shade, poles]);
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
  v.wet?.setAlpha(1);
  if (v.ob.kind === 'rockfall') v.img?.setVisible(false);
}

/** 水有多少（0–1）：正式圖用透明度，色塊用大小 */
function setWater(v: ObstacleView, k: number) {
  if (v.wet) v.wet.setAlpha(k);
  else v.water?.setScale(k);
}

/** 一團灰塵從 (x, y) 往兩邊、往上散開淡掉（v1.1.7 盲測 Gemini：推石頭、扶竹竿「缺乏推動的物理感」） */
function dust(scene: Phaser.Scene, x: number, y: number, T: number, n = 8, spread = 1) {
  for (let i = 0; i < n; i++) {
    const dir = i % 2 ? 1 : -1;
    const r = T * (0.4 + (i % 3) * 0.1);
    // 蓋在主角前面（主角站在坍方前一格）：灰是往人身上撲過來的
    const d = scene.add.ellipse(x + dir * T * 0.18 * (i % 4), y - T * 0.45, r, r * 0.75, DUST[i % DUST.length], 0.72).setDepth(y + T * 1.5);
    scene.tweens.add({
      targets: d, x: d.x + dir * T * spread * (0.6 + (i % 3) * 0.3), y: d.y - T * (0.4 + (i % 4) * 0.15),
      scale: 1.9, alpha: 0, duration: 700 + (i % 3) * 140, ease: 'Quad.out', onComplete: () => d.destroy(),
    });
  }
}

/** 正式圖的坍方被推開：碎石往兩邊飛、整堆塌下去淡掉，揚起一團灰、地面震一下 */
async function crumble(scene: Phaser.Scene, v: ObstacleView, T: number) {
  const img = v.img!;
  sfx(scene, 'rumble');
  scene.cameras.main.shake(260, 0.004);
  dust(scene, v.x, v.y - T * 0.2, T, 10, 1.3);
  const bits = Array.from({ length: 9 }, (_, i) => {
    const r = T * (0.2 + (i % 3) * 0.07);
    const b = scene.add.ellipse(v.x + ((i % 5) - 2) * T * 0.3, v.y - T * (0.35 + (i % 3) * 0.3), r, r * 0.8, ROCK[i % ROCK.length])
      .setStrokeStyle(2, ROCK_EDGE, 0.9).setDepth(v.y + 1);
    const dir = i % 2 ? 1 : -1;
    return tween(scene, { targets: b, x: b.x + dir * T * (0.9 + (i % 3) * 0.35), y: b.y - T * 0.25, alpha: 0, duration: 460, ease: 'Quad.out', onComplete: () => b.destroy() });
  });
  const dirt = v.dirt ? [tween(scene, { targets: v.dirt, alpha: 0.3, scaleX: 0.7, scaleY: 0.6, duration: 460 })] : [];
  await Promise.all([...bits, ...dirt, tween(scene, { targets: img, alpha: 0, scaleY: img.scaleY * 0.55, y: img.y + T * 0.1, duration: 460, ease: 'Quad.in' })]);
}

const wait = (scene: Phaser.Scene, ms: number) => new Promise<void>((r) => scene.time.delayedCall(ms, r));
// cfg 自己的 onComplete 也要跑：v0.6 截圖抓到泉眼上留著三顆水滴（水滴要在 onComplete 裡刪掉，原本被這裡蓋掉了）
const tween = (scene: Phaser.Scene, cfg: Phaser.Types.Tweens.TweenBuilderConfig) =>
  new Promise<void>((r) => scene.tweens.add({ ...cfg, onComplete: (...a: unknown[]) => { (cfg.onComplete as ((...x: unknown[]) => void) | undefined)?.(...a); r(); } }));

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
 * 第一次收服一種島獸，回到地圖時演一小段（v0.5 盲測 Codex：「首次收服成功時，讓那隻島獸自己鑽到傘下，靠著阿橘安定下來」）：
 * 牠從主角身上的傘冒出來、跳到阿橘旁邊、靠過去蹭一下，兩個都冒愛心，再跳回傘裡。
 */
export async function playRescued(scene: Phaser.Scene, key: string, hero: { x: number; y: number }, cat: Phaser.GameObjects.Sprite | Phaser.GameObjects.Image, T: number, catHeart: () => Promise<void>) {
  if (reducedMotion()) return;
  // 跳到阿橘外側（離主角遠的那一邊），隔一點距離先停一下，再靠過去
  // 第一版直接跳到阿橘旁邊，三個擠成一團，手機截圖看不出誰是誰
  const side = cat.x >= hero.x ? 1 : -1;
  const spot = { x: cat.x + side * T * 1.0, y: cat.y + 2 };
  const mon = await popMon(scene, key, hero, spot, T);
  await wait(scene, 380);
  const s = mon.scaleX;
  await tween(scene, { targets: mon, x: cat.x + side * T * 0.5, angle: -side * 14, scaleX: s * 1.05, scaleY: s * 0.94, duration: 420, ease: 'Sine.out' });
  void catHeart();
  await heart(scene, mon.x + side * 6, mon.y - mon.displayHeight - 6);
  await wait(scene, 350);
  await tween(scene, { targets: mon, angle: 0, scaleX: s, scaleY: s, duration: 220, ease: 'Sine.inOut' });
  await goHome(scene, mon, hero);
}

/**
 * 演一次幫忙，演完 v 就是清掉以後的樣子。by：島獸 id，或 hero（主角和阿橘自己來）。
 * 擋路的旗標由腳本接著設（{"flag": ...}），這裡只管畫面。
 */
/** 減少動態：不演，響一聲直接變成清掉的樣子 */
async function quiet(scene: Phaser.Scene, v: ObstacleView) {
  sfx(scene, v.ob.kind === 'rockfall' ? 'rumble' : v.ob.kind === 'spring' ? 'splash' : 'creak');
  showCleared(v);
  await wait(scene, 300);
}

export async function playHelp(scene: Phaser.Scene, v: ObstacleView, by: string, ctx: HelpCtx, T: number): Promise<void> {
  if (reducedMotion()) {
    await ctx.say?.();
    return quiet(scene, v);
  }
  // 島獸站的位置：障礙前面、主角旁邊那一格（站在主角正後面會被擋住：第一版截圖看不到土豆仔）
  let side = ctx.hero.x <= v.x ? 1 : -1;
  const below = ctx.hero.y > v.y;
  // 主角旁邊：先這一邊、再另一邊、再兩邊往下一格（斜前方）；不站阿橘那格、不站山壁（Codex review v1.1.12 第 7 點）。
  // 坍方那條路只有兩格寬：左右都不行時站斜前方
  let near = { x: v.x - side * (v.w / 2 + T * 0.5), y: v.y };
  if (below) {
    const catAt = (x: number, y: number) => !!ctx.cat && Math.abs(ctx.cat.x - x) < T * 0.6 && Math.abs(ctx.cat.y - y) < T * 0.6;
    const spots = [[side, 0], [-side, 0], [-side, 1], [side, 1]].map(([sd, dy]) => ({ sd, x: ctx.hero.x + sd * T, y: ctx.hero.y + dy * T }));
    const ok = spots.find((p) => !catAt(p.x, p.y) && (ctx.canStand?.(p.x, p.y - T * 0.1) ?? true)) ?? spots[0];
    side = ok.sd;
    near = { x: ok.x, y: ok.y - T * 0.1 };
  }
  if (v.ob.kind === 'rockfall' && v.img) {
    if (by === 'hero') {
      // 主角和阿橘一起推：整堆晃三下才推開
      ctx.sweat();
      for (let k = 0; k < 3; k++) {
        sfx(scene, 'rumble');
        await tween(scene, { targets: v.img, x: 5, duration: 60, yoyo: true, repeat: 2 });
        await wait(scene, 180);
      }
      await crumble(scene, v, T);
    } else {
      const mon = await popMon(scene, ctx.monKey(by), ctx.hero, near, T);
      await ctx.say?.();
      if (reducedMotion()) { mon.destroy(); return quiet(scene, v); }
      // 跳到石頭堆底下的小洞，鑽進去
      await hop(scene, mon, { x: v.x, y: v.y - T * 0.05 }, 360);
      await tween(scene, { targets: mon, scaleY: 0, y: mon.y + 8, duration: 280, ease: 'Quad.in' });
      sfx(scene, 'rumble');
      await tween(scene, { targets: v.c, x: v.x + 4, duration: 50, yoyo: true, repeat: 5 });
      await crumble(scene, v, T);
      mon.setPosition(v.x, v.y).setDepth(v.y + 3);
      const s = (T * 1.05) / mon.height;
      await tween(scene, { targets: mon, scaleY: s, duration: 260, ease: 'Back.out' });
      await heart(scene, mon.x, mon.y - mon.displayHeight - 8);
      await goHome(scene, mon, ctx.hero);
    }
  } else if (v.ob.kind === 'rockfall') {
    if (by === 'hero') {
      ctx.sweat();
      for (const [i, r] of v.rocks.entries()) {
        if (i % 3 === 0) sfx(scene, 'rumble');
        void tween(scene, { targets: r, x: r.x + (r.x < 0 ? -1 : 1) * T * 1.2, alpha: 0, duration: 380, ease: 'Quad.in' });
        await wait(scene, 160);
      }
    } else {
      const mon = await popMon(scene, ctx.monKey(by), ctx.hero, near, T);
      await ctx.say?.();
      if (reducedMotion()) { mon.destroy(); return quiet(scene, v); }
      // 鑽進石頭堆：壓扁、往下沉
      await tween(scene, { targets: mon, scaleY: 0, y: mon.y + 8, duration: 280, ease: 'Quad.in' });
      sfx(scene, 'rumble');
      await tween(scene, { targets: v.c, x: v.x + 4, duration: 50, yoyo: true, repeat: 5 });
      // 從裡面把石頭推開：往兩邊飛、淡掉
      scene.cameras.main.shake(260, 0.004);
      dust(scene, v.x, v.y - T * 0.2, T, 10, 1.3);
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
        setWater(v, k / 3);
        await new Promise<void>((r) => { cam.fadeIn(260, 0, 0, 0); cam.once('camerafadeincomplete', () => r()); });
        sfx(scene, 'splash');
        await wait(scene, 280);
      }
    } else {
      const mon = await popMon(scene, ctx.monKey(by), ctx.hero, near, T);
      await ctx.say?.();
      if (reducedMotion()) { mon.destroy(); return quiet(scene, v); }
      // 一滴一滴滴到泉眼，水慢慢冒出來
      const top = { x: mon.x, y: mon.y - mon.displayHeight * 0.7 };
      for (let i = 0; i < 6; i++) {
        const drop = scene.add.ellipse(top.x, top.y, 9, 12, WATER).setDepth(9000);
        void tween(scene, {
          targets: drop, x: v.x + (i % 3 - 1) * 10, y: v.y + water.y, duration: 300, ease: 'Quad.in',
          onComplete: () => drop.destroy(),
        });
        await wait(scene, 170);
        setWater(v, (i + 1) / 6 * 0.5);
      }
      sfx(scene, 'splash');
      if (v.wet) await tween(scene, { targets: v.wet, alpha: 1, duration: 420, ease: 'Sine.out' });
      else await tween(scene, { targets: water, scale: 1, duration: 420, ease: 'Back.out' });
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
        if (k === 1) dust(scene, v.x, v.y, T, 6, 0.8);
        await tween(scene, { targets: poles, angle: -26 * k, duration: 380, ease: 'Back.out' });
        await wait(scene, 220);
      }
      // 立起來那一下：多晃一點再回正
      await tween(scene, { targets: poles, angle: -84, duration: 140, ease: 'Sine.out', yoyo: true });
    } else {
      // 風吹仔飛上去，用線把竹竿拉起來
      const mon = await popMon(scene, ctx.monKey(by), ctx.hero, near, T);
      await ctx.say?.();
      if (reducedMotion()) { mon.destroy(); return quiet(scene, v); }
      const line = scene.add.graphics().setDepth(9000);
      const tip = () => {
        const a = Phaser.Math.DegToRad(poles.angle);
        const len = v.w + T * 0.2;
        return { x: v.c.x + poles.x + Math.cos(a) * len * 0.8, y: v.c.y + poles.y + Math.sin(a) * len * 0.8 };
      };
      const draw = () => { const t = tip(); line.clear().lineStyle(1.5, 0xf3efe2, 0.95).lineBetween(mon.x, mon.y - mon.displayHeight * 0.5, t.x, t.y); };
      await tween(scene, { targets: mon, x: v.x + v.w * 0.1, y: v.y - T * 2.4, duration: 520, ease: 'Sine.inOut', onUpdate: draw });
      sfx(scene, 'creak');
      // 竹竿離地那一刻揚起一點灰；拉到頭多晃一下再回正（原本平平地轉上去，Gemini：只是簡單的圖片旋轉）
      dust(scene, v.x, v.y, T, 6, 0.9);
      await tween(scene, { targets: poles, angle: -64, duration: 700, ease: 'Sine.in', onUpdate: draw });
      await tween(scene, { targets: poles, angle: -86, duration: 220, ease: 'Quad.out', onUpdate: draw });
      await tween(scene, { targets: poles, angle: -78, duration: 260, ease: 'Back.out', onUpdate: draw });
      line.destroy();
      await heart(scene, mon.x, mon.y - mon.displayHeight - 8);
      await goHome(scene, mon, ctx.hero);
    }
  }
  showCleared(v);
}
