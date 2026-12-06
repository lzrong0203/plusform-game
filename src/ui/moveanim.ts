// 招式的戰鬥動畫（v1.7，Steve：「可以先讓橘貓更多特點，例如貓貓拳是有不同動畫等」）。
// 全部用程式畫（圓、橢圓、線），不用圖檔。每一招在 moves.json 的 anim 寫用哪一種；沒寫的照舊往前衝一下。
// 減少動態（prefers-reduced-motion）：不移動、不晃，只留淡入淡出的記號（貓貓拳的肉球）讓人知道打了幾下。
import Phaser from 'phaser';
import { sfx } from '../sfx';

export interface AnimCtx {
  scene: Phaser.Scene;
  user: Phaser.GameObjects.Image;
  target: Phaser.GameObjects.Image;
  /** 出招的是玩家這邊（在左下，往右上打） */
  fromPlayer: boolean;
  rm: boolean;
}

const tweenTo = (scene: Phaser.Scene, cfg: Phaser.Types.Tweens.TweenBuilderConfig) =>
  new Promise<void>((r) => scene.tweens.add({ ...cfg, onComplete: () => r() }));
const wait = (scene: Phaser.Scene, ms: number) => new Promise<void>((r) => scene.time.delayedCall(ms, r));
const center = (s: Phaser.GameObjects.Image) => ({ x: s.x, y: s.y - s.displayHeight * 0.5 });

// 阿橘的毛色和肉球（跟立繪一樣是橘白色、粉紅肉球；深咖啡的邊，亮的背景上也看得到）
const FUR = 0xf2a14a, FUR_LIGHT = 0xffd9a8, PAD = 0xf59ab0, EDGE = 0x6b3d17;

/**
 * 一隻貓掌：掌心朝前。外形是一大塊掌心加上緣四顆凸出來的趾頭（不是圓形徽章：12/06 手機截圖第一版看起來像一枚硬幣），
 * 裡面是粉紅肉球。先用深咖啡畫大一圈當外框，再疊橘色的毛和肉球。原點在掌心。
 */
function paw(scene: Phaser.Scene, x: number, y: number, size: number, depth: number) {
  const g = scene.add.graphics({ x, y }).setDepth(depth);
  const r = size / 2;
  const toes: [number, number][] = [[-0.62, -0.5], [-0.24, -0.86], [0.24, -0.86], [0.62, -0.5]];
  const shapes = (grow: number) => {
    g.fillEllipse(0, r * 0.18, r * 1.7 + grow * 2, r * 1.45 + grow * 2);
    for (const [tx, ty] of toes) g.fillCircle(tx * r, ty * r, r * 0.34 + grow);
  };
  g.fillStyle(EDGE, 1); shapes(4);
  g.fillStyle(FUR, 1); shapes(0);
  // 掌心淺色的毛
  g.fillStyle(FUR_LIGHT, 1);
  g.fillEllipse(0, r * 0.3, r * 1.2, r * 0.95);
  // 掌心大肉球（像倒過來的愛心：三個圓疊起來）和四顆趾頭肉球
  g.fillStyle(PAD, 1);
  g.fillEllipse(0, r * 0.38, r * 0.86, r * 0.6);
  g.fillCircle(-r * 0.22, r * 0.24, r * 0.24);
  g.fillCircle(r * 0.22, r * 0.24, r * 0.24);
  for (const [tx, ty] of toes) g.fillEllipse(tx * r, ty * r + r * 0.06, r * 0.36, r * 0.42);
  return g;
}

/** 愛心（翻肚撒嬌） */
function heart(scene: Phaser.Scene, x: number, y: number, size: number, depth: number) {
  const g = scene.add.graphics({ x, y }).setDepth(depth);
  const r = size * 0.28;
  g.fillStyle(0xff6f96, 1);
  g.lineStyle(3, 0xffffff, 1);
  g.fillCircle(-r, -r * 0.4, r);
  g.fillCircle(r, -r * 0.4, r);
  g.fillTriangle(-r * 2, -r * 0.1, r * 2, -r * 0.1, 0, r * 2.1);
  return g;
}

/** 四角的小星星（伸懶腰、理毛的亮點） */
function sparkle(scene: Phaser.Scene, x: number, y: number, size: number, depth: number, color = 0xfff3b0) {
  const g = scene.add.graphics({ x, y }).setDepth(depth);
  const s = size / 2, w = size * 0.14;
  g.fillStyle(color, 1);
  g.lineStyle(2, 0xc9822e, 0.9);
  const poly = new Phaser.Geom.Polygon([0, -s, w, -w, s, 0, w, w, 0, s, -w, w, -s, 0, -w, -w]);
  g.fillPoints(poly.points, true);
  g.strokePoints(poly.points, true);
  return g;
}

/** 腳邊揚起的一小團灰塵 */
function dust(scene: Phaser.Scene, x: number, y: number, depth: number) {
  for (let i = 0; i < 3; i++) {
    const c = scene.add.circle(x + (i - 1) * 18, y - 4, 10, 0xd9cbb4, 0.85).setStrokeStyle(2, 0x9c8a6e, 0.7).setDepth(depth);
    scene.tweens.add({ targets: c, x: c.x + (i - 1) * 26, y: c.y - 16, scale: 1.8, alpha: 0, duration: 380, ease: 'Quad.out', onComplete: () => c.destroy() });
  }
}

/** 留一個殘影（半夜暴衝） */
function ghost(scene: Phaser.Scene, s: Phaser.GameObjects.Image) {
  const g = scene.add.image(s.x, s.y, s.texture.key).setOrigin(s.originX, s.originY).setScale(s.scaleX, s.scaleY)
    .setFlipX(s.flipX).setAlpha(0.4).setTint(0xffc27a).setDepth(s.depth - 0.5);
  scene.tweens.add({ targets: g, alpha: 0, duration: 320, ease: 'Quad.out', onComplete: () => g.destroy() });
}

/** 原本的出招：往前衝一下 */
async function lunge(c: AnimCtx) {
  const s = c.user;
  await tweenTo(c.scene, { targets: s, x: s.x + (c.fromPlayer ? 40 : -40), y: s.y - 10, duration: 120, yoyo: true, ease: 'Quad.out' });
}

/** 出招那一下（「使出了〇〇！」之前） */
export async function playMove(c: AnimCtx, anim: string | undefined): Promise<void> {
  if (c.rm) return;
  const { scene, user: s } = c;
  const dir = c.fromPlayer ? 1 : -1;
  const sx = s.scaleX, sy = s.scaleY, x0 = s.x, y0 = s.y;
  switch (anim) {
    case 'paws': {
      // 貓貓拳：先左右晃一下準備（真的打在 hit 那幾下）
      await tweenTo(scene, { targets: s, angle: -6 * dir, duration: 90, yoyo: true, ease: 'Sine.inOut' });
      await tweenTo(scene, { targets: s, angle: 6 * dir, duration: 90, yoyo: true, ease: 'Sine.inOut' });
      s.angle = 0;
      return;
    }
    case 'pounce': {
      // 撲過去：壓低身體、屁股扭兩下，跳一個弧線撲過去再回來
      await tweenTo(scene, { targets: s, scaleY: sy * 0.84, scaleX: sx * 1.06, duration: 150, ease: 'Quad.out' });
      await tweenTo(scene, { targets: s, x: x0 - 6 * dir, duration: 55, yoyo: true, repeat: 1, ease: 'Sine.inOut' });
      s.x = x0;
      const t = center(c.target), u = center(s);
      const dx = (t.x - u.x) * 0.42, dy = (t.y - u.y) * 0.42;
      s.setScale(sx, sy);
      sfx(scene, 'swipe', 0.7);
      await new Promise<void>((r) => scene.tweens.addCounter({
        from: 0, to: 1, duration: 260, ease: 'Quad.in',
        onUpdate: (tw) => { const k = tw.getValue() ?? 0; s.x = x0 + dx * k; s.y = y0 + dy * k - Math.sin(k * Math.PI) * 70; },
        onComplete: () => r(),
      }));
      await tweenTo(scene, { targets: s, x: x0, y: y0, duration: 220, ease: 'Quad.out' });
      dust(scene, x0, y0, s.depth + 1);
      return;
    }
    case 'stretch': {
      // 伸懶腰：身體慢慢拉長、壓扁，頭上冒小星星，再放鬆彈回來
      sfx(scene, 'stretch', 0.8);
      await tweenTo(scene, { targets: s, scaleX: sx * 1.2, scaleY: sy * 0.84, duration: 380, ease: 'Sine.inOut' });
      const top = s.y - s.displayHeight;
      for (let i = 0; i < 3; i++) {
        const st = sparkle(scene, s.x + (i - 1) * 50, top + 10, 26, s.depth + 1).setScale(0);
        scene.tweens.add({ targets: st, scale: 1, y: st.y - 30, duration: 260, delay: i * 90, yoyo: true, hold: 120, ease: 'Back.out', onComplete: () => st.destroy() });
      }
      await wait(scene, 220);
      await tweenTo(scene, { targets: s, scaleX: sx, scaleY: sy, duration: 260, ease: 'Back.out' });
      return;
    }
    case 'cute': {
      // 翻肚撒嬌：左右扭、愛心一顆顆飄向對方
      sfx(scene, 'cute', 0.8);
      const t = center(c.target), u = center(s);
      for (let i = 0; i < 3; i++) {
        const h = heart(scene, u.x + (i - 1) * 36, u.y - 40, 48, s.depth + 1).setScale(0.3).setAlpha(0);
        scene.tweens.add({ targets: h, alpha: 1, scale: 1, duration: 160, delay: i * 140 });
        scene.tweens.add({
          targets: h, x: t.x + (i - 1) * 40, y: t.y - 20, duration: 620, delay: i * 140 + 80, ease: 'Sine.inOut',
          onComplete: () => scene.tweens.add({ targets: h, alpha: 0, scale: 1.4, duration: 180, onComplete: () => h.destroy() }),
        });
      }
      await tweenTo(scene, { targets: s, angle: -12, duration: 160, ease: 'Sine.out' });
      await tweenTo(scene, { targets: s, angle: 12, duration: 260, ease: 'Sine.inOut' });
      await tweenTo(scene, { targets: s, angle: 0, duration: 160, ease: 'Sine.in' });
      await wait(scene, 260);
      return;
    }
    case 'zoomies': {
      // 半夜暴衝：左右亂衝留殘影，最後整隻撞過去
      sfx(scene, 'scramble', 0.9);
      for (const off of [-70, 60, -40, 30]) {
        ghost(scene, s);
        dust(scene, s.x, y0, s.depth + 1);
        await tweenTo(scene, { targets: s, x: x0 + off, duration: 80, ease: 'Quad.inOut' });
      }
      const t = center(c.target), u = center(s);
      ghost(scene, s);
      await tweenTo(scene, { targets: s, x: x0 + (t.x - u.x) * 0.5, y: y0 + (t.y - u.y) * 0.5, duration: 150, ease: 'Quad.in' });
      ghost(scene, s);
      await tweenTo(scene, { targets: s, x: x0, y: y0, duration: 240, ease: 'Quad.out' });
      return;
    }
    case 'glare': {
      // 瞪你喔：眼睛的位置亮一下、整隻抖一下
      const st = sparkle(scene, s.x + 30 * dir, s.y - s.displayHeight * 0.72, 40, s.depth + 1, 0xffffff).setScale(0);
      scene.tweens.add({ targets: st, scale: 1.3, angle: 45, duration: 160, yoyo: true, ease: 'Quad.out', onComplete: () => st.destroy() });
      await tweenTo(scene, { targets: s, x: x0 + 4, duration: 40, yoyo: true, repeat: 2 });
      s.x = x0;
      return;
    }
    case 'groom': {
      // 理毛：低頭點兩下，身邊冒亮點
      for (let i = 0; i < 3; i++) {
        const st = sparkle(scene, s.x + (i - 1) * 60, s.y - s.displayHeight * (0.3 + i * 0.2), 22, s.depth + 1).setScale(0);
        scene.tweens.add({ targets: st, scale: 1, duration: 180, delay: i * 120, yoyo: true, hold: 100, onComplete: () => st.destroy() });
      }
      await tweenTo(scene, { targets: s, y: y0 + 6, duration: 130, yoyo: true, repeat: 1, ease: 'Sine.inOut' });
      s.y = y0;
      return;
    }
    case 'curl': {
      await tweenTo(scene, { targets: s, scaleX: sx * 0.86, scaleY: sy * 0.86, duration: 200, ease: 'Quad.out' });
      await wait(scene, 160);
      await tweenTo(scene, { targets: s, scaleX: sx, scaleY: sy, duration: 240, ease: 'Back.out' });
      return;
    }
    default:
      await lunge(c);
  }
}

/** 連打的第 index 下（扣血之前）：貓貓拳左右手輪流拍 */
export async function playHit(c: AnimCtx, anim: string | undefined, index: number): Promise<void> {
  if (anim !== 'paws') {
    if (!c.rm && index > 0) await lunge(c);
    return;
  }
  const { scene } = c;
  const t = center(c.target);
  const side = index % 2 === 0 ? -1 : 1; // 先左手再右手
  const size = 104;
  const depth = c.target.depth + 2;
  const endX = t.x + side * 34, endY = t.y + (index % 2 ? -10 : 8);
  sfx(scene, 'swipe', 0.8);
  if (c.rm) {
    const p = paw(scene, endX, endY, size, depth).setAlpha(0);
    await tweenTo(scene, { targets: p, alpha: 1, duration: 90 });
    scene.tweens.add({ targets: p, alpha: 0, delay: 220, duration: 200, onComplete: () => p.destroy() });
    return;
  }
  // 從旁邊斜斜揮進來，碰到時壓扁一下（像拍下去），再淡掉
  const p = paw(scene, t.x + side * 190, t.y - 90, size, depth).setAngle(side * 40).setScale(0.8);
  // 揮過的弧線
  const arc = scene.add.graphics().setDepth(depth - 1);
  arc.lineStyle(6, 0xffffff, 0.8);
  arc.beginPath();
  arc.arc(t.x + side * 120, t.y + 20, 120, side < 0 ? Math.PI * 1.1 : Math.PI * 1.6, side < 0 ? Math.PI * 1.4 : Math.PI * 1.9);
  arc.strokePath();
  arc.setAlpha(0);
  scene.tweens.add({ targets: arc, alpha: 1, duration: 80, yoyo: true, hold: 60, onComplete: () => arc.destroy() });
  await tweenTo(scene, { targets: p, x: endX, y: endY, angle: side * 10, scale: 1, duration: 130, ease: 'Quad.in' });
  scene.tweens.add({ targets: p, scaleY: 0.82, scaleX: 1.12, duration: 60, yoyo: true, ease: 'Quad.out' });
  scene.tweens.add({ targets: p, alpha: 0, x: p.x + side * 30, delay: 200, duration: 220, ease: 'Quad.in', onComplete: () => p.destroy() });
}
