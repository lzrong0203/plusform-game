import Phaser from 'phaser';
import type { Prop } from '../core/map';
import { reducedMotion } from '../input';

/** 旗標設了才畫的小東西（v0.5 第二天颱風倒數）。畫在地圖上、人物後面（depth 0.5）。
 *  v1.1 起木板、繩子有貼圖（artBox）；像素風那套沒有，照舊程式畫。 */
const WOOD = 0xa9784a, WOOD_DARK = 0x6e4a2c, LINE = 0x3d2a1a, NAIL = 0x2b2b2b, ROPE = 0xd8bf86, ROPE_DARK = 0x8a7040;

export function drawProp(scene: Phaser.Scene, p: Prop, T: number, kiteKey?: string, artKey?: string, font?: Phaser.Types.GameObjects.Text.TextStyle): Phaser.GameObjects.GameObject {
  const x = p.x * T, y = p.y * T, w = p.w * T, h = p.h * T;
  if (p.kind === 'sign') {
    // 木牌掛回柑仔店門口：圖是空白木牌，字用遊戲字型寫（不讓生圖畫字）；風一吹輕輕晃
    const c = scene.add.container(x + w / 2, y).setDepth(y + h);
    if (artKey && scene.textures.exists(artKey)) {
      const img = scene.add.image(0, 0, artKey).setOrigin(0.5, 0);
      img.setScale(Math.min(w / img.width, h / img.height));
      c.add(img);
      if (p.text) c.add(scene.add.text(0, img.displayHeight * 0.56, p.text, { ...font, fontSize: `${Math.round(img.displayHeight * 0.3)}px`, color: '#5a2e14' }).setOrigin(0.5).setResolution(3));
    }
    if (!reducedMotion()) scene.tweens.add({ targets: c, angle: 3, duration: 1300, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    return c;
  }
  if (p.artBox && artKey && scene.textures.exists(artKey)) {
    // 地圖原圖那一小塊請 Gemini 加上木板、繩子，邊緣羽化，整塊疊回去（tools/storm_props.py）
    const [bx, by, bw, bh] = p.artBox;
    return scene.add.image(bx * T, by * T, artKey).setOrigin(0).setDisplaySize(bw * T, bh * T).setDepth(0.5);
  }
  const g = scene.add.graphics().setDepth(0.5);
  if (p.kind === 'kite') {
    // 樹枝（右下角）綁著線，線往左上飄，另一頭是風吹仔，跟著風晃（畫在樹上面）
    g.setDepth(99000);
    const kite = kiteKey && scene.textures.exists(kiteKey) ? scene.add.image(x + w * 0.2, y + h * 0.2, kiteKey).setDepth(99001) : null;
    kite?.setScale((T * 1.1) / (kite.height || 1));
    const anchor = { x: x + w, y: y + h };
    const draw = () => {
      const kx = kite ? kite.x : x, ky = kite ? kite.y + (kite.displayHeight * 0.4) : y;
      g.clear().lineStyle(1.6, 0xf4ecd8, 0.95).beginPath();
      const midX = (anchor.x + kx) / 2 + T * 0.15, midY = (anchor.y + ky) / 2 + T * 0.35;
      const curve = new Phaser.Curves.QuadraticBezier(new Phaser.Math.Vector2(anchor.x, anchor.y), new Phaser.Math.Vector2(midX, midY), new Phaser.Math.Vector2(kx, ky));
      g.strokePoints(curve.getPoints(16));
    };
    draw();
    if (kite && !reducedMotion()) {
      scene.tweens.add({ targets: kite, x: kite.x - T * 0.25, y: kite.y - T * 0.15, angle: -8, duration: 1600, yoyo: true, repeat: -1, ease: 'Sine.inOut', onUpdate: draw });
    }
    return g;
  }
  if (p.kind === 'planks') {
    // 窗戶釘兩片木板，一片斜一點；兩頭超出窗框、四個釘子
    const bh = Math.max(6, h * 0.24);
    const board = (cy: number, ang: number) => {
      const cx = x + w / 2, len = w * 1.12;
      const c = Math.cos(ang), s = Math.sin(ang);
      const pts = [[-len / 2, -bh / 2], [len / 2, -bh / 2], [len / 2, bh / 2], [-len / 2, bh / 2]].map(([u, v]) => ({ x: cx + u * c - v * s, y: cy + u * s + v * c }));
      g.fillStyle(WOOD, 1).fillPoints(pts, true);
      g.lineStyle(2, LINE, 1).strokePoints(pts, true);
      g.lineStyle(1, WOOD_DARK, 0.7).lineBetween((pts[0].x + pts[3].x) / 2 + 4 * c, (pts[0].y + pts[3].y) / 2 + 4 * s, (pts[1].x + pts[2].x) / 2 - 4 * c, (pts[1].y + pts[2].y) / 2 - 4 * s);
      for (const k of [-0.42, 0.42]) g.fillStyle(NAIL, 1).fillCircle(cx + k * len * c, cy + k * len * s, Math.max(1.5, bh * 0.12));
    };
    board(y + h * 0.3, -0.06);
    board(y + h * 0.72, 0.09);
  } else {
    // 繩子：斜斜繞幾圈
    const n = Math.max(2, Math.round(p.w * 2));
    for (let i = 0; i < n; i++) {
      const x0 = x + (w * (i + 0.5)) / n - T * 0.08, x1 = x0 + T * 0.16;
      g.lineStyle(5, ROPE_DARK, 1).lineBetween(x0, y, x1, y + h);
      g.lineStyle(3, ROPE, 1).lineBetween(x0, y, x1, y + h);
    }
  }
  return g;
}
