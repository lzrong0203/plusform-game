// 開場小過場：一陣會轉圈的怪風從田那邊捲過來，把主角攤在地上的作業吹上天（故事 A 的前五分鐘第 2 步，沒有字）。
// 一張飄到村子左下（就是第一張要撿的作業），其他飛走。全部用程式畫，不用圖。
import Phaser from 'phaser';
import { reducedMotion } from '../input';
import { paperTexture } from './page';
import { RES } from './view';

interface WindOpts {
  /** 作業堆在哪（地圖座標，像素） */
  pile: { x: number; y: number };
  /** 怪風從多左邊出發（像素） */
  fromX: number;
  /** 一格多大 */
  T: number;
  /** 第一張作業落在哪；落地時呼叫 show（把地上那張紙顯示出來） */
  landing?: { x: number; y: number; show: () => void };
  /** 怪風靠近時（阿橘嚇一跳）、作業被捲起來時（主角嚇一跳） */
  onNear?: () => void;
  onLift?: () => void;
}

const NEAR = 700, ARRIVE = 1400, LIFT = 700, FLY = 1300;

/** 演完 resolve。減少動態時不演，直接把第一張作業放到地上。 */
export function playWind(scene: Phaser.Scene, o: WindOpts): Promise<void> {
  if (reducedMotion()) { o.landing?.show(); return Promise.resolve(); }
  const T = o.T;
  const key = paperTexture(scene);
  const rnd = (i: number, k: number) => ((Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1 + 1) % 1;
  const sheets = Array.from({ length: 6 }, (_, i) =>
    scene.add.image(o.pile.x - 14 + i * 6, o.pile.y + 10 - (i % 2) * 4, key).setScale(1 / RES).setDepth(0.7).setAngle(-30 + rnd(i, 1) * 60));
  const shadow = scene.add.ellipse(o.fromX, o.pile.y + 16, 56, 14, 0x000000, 0.16).setDepth(0.65);
  const g = scene.add.graphics().setDepth(5000);
  const leaves = Array.from({ length: 9 }, (_, i) =>
    scene.add.ellipse(0, 0, 7, 4, i % 3 === 0 ? 0xa07a46 : 0x6f9a4a, 0.95).setDepth(5001));

  return new Promise((resolve) => {
    // 過場自己的時鐘：每一格最多前進 1/30 秒。剛進地圖時大圖上傳到顯示卡會卡一下，
    // 用 scene.time.now 直接相減的話，卡住的那幾秒過場就「演完了」，玩家只看到紙已經在地上
    // （12/04 v0.2 錄影：沒有顯示卡的瀏覽器卡了約 4 秒，整段怪風都沒錄到；慢一點的手機也會這樣）。
    let t = 0;
    let near = false, lifted = false, landed = false;
    const start = sheets.map((s) => ({ x: s.x, y: s.y, a: s.angle }));
    // 飛走的方向：第 0 張落到 landing，其他往右上飛出畫面
    const away = sheets.map((_, i) => ({ dx: (8 + rnd(i, 2) * 8) * T, dy: -(3 + rnd(i, 3) * 6) * T }));
    const tick = (_time: number, delta: number) => {
      t += Math.min(delta, 1000 / 30);
      const ease = (u: number) => Phaser.Math.Easing.Sine.InOut(Phaser.Math.Clamp(u, 0, 1));
      // 怪風的位置：先往作業堆移動，捲完繼續往右走、慢慢散掉
      let vx: number, fade = 1;
      if (t < ARRIVE) vx = Phaser.Math.Linear(o.fromX, o.pile.x, ease(t / ARRIVE));
      else {
        const u = (t - ARRIVE - LIFT) / FLY;
        vx = o.pile.x + Math.max(0, u) * 6 * T;
        fade = 1 - Phaser.Math.Clamp(u, 0, 1);
      }
      const vy = o.pile.y + 16;
      shadow.setPosition(vx, vy).setAlpha(0.16 * fade);
      // 漩渦：幾圈越往上越大的橢圓弧，一直逆時針轉
      g.clear();
      for (let i = 0; i < 5; i++) {
        const rx = 9 + i * 7, ry = rx * 0.32, cy = vy - 6 - i * 15;
        const ph = -t / 140 + i * 1.3;
        g.lineStyle(2.4, 0xeef3f8, 0.75 * fade);
        g.beginPath();
        for (let k = 0; k <= 20; k++) {
          const a = ph + (k / 20) * Math.PI * 1.35;
          const px = vx + Math.cos(a) * rx, py = cy + Math.sin(a) * ry;
          if (k === 0) g.moveTo(px, py); else g.lineTo(px, py);
        }
        g.strokePath();
      }
      leaves.forEach((l, i) => {
        const a = -t / (180 + i * 25) + i;
        const r = 12 + (i % 4) * 8, h = 8 + i * 8;
        l.setPosition(vx + Math.cos(a) * r, vy - h + Math.sin(a) * r * 0.32).setRotation(a * 2).setAlpha(fade);
      });
      if (!near && t > NEAR) { near = true; o.onNear?.(); }
      // 作業被捲起來：繞著怪風轉、越轉越高
      if (t > ARRIVE) {
        if (!lifted) { lifted = true; o.onLift?.(); sheets.forEach((s) => s.setDepth(5002)); }
        const u = Phaser.Math.Clamp((t - ARRIVE) / LIFT, 0, 1);
        const f = Phaser.Math.Clamp((t - ARRIVE - LIFT) / FLY, 0, 1);
        sheets.forEach((s, i) => {
          const a = -(t - ARRIVE) / 160 + i * (Math.PI / 3);
          const r = 18 + (i % 3) * 9;
          const ox = o.pile.x + Math.cos(a) * r, oy = start[i].y - u * (30 + i * 6) + Math.sin(a) * r * 0.35;
          if (f <= 0) { s.setPosition(Phaser.Math.Linear(start[i].x, ox, u), Phaser.Math.Linear(start[i].y, oy, u)).setAngle(start[i].a + (t - ARRIVE) * 0.6); return; }
          if (i === 0 && o.landing) {
            // 第一張：先往上飄，再左右晃著落到 landing
            const e = Phaser.Math.Easing.Sine.Out(f);
            const x = Phaser.Math.Linear(ox, o.landing.x, e) + Math.sin(f * Math.PI * 3) * T * 0.6 * (1 - f);
            const y = Phaser.Math.Linear(oy, o.landing.y, Phaser.Math.Easing.Quadratic.In(f)) - Math.sin(f * Math.PI) * T * 1.5;
            s.setPosition(x, y).setAngle(Math.sin(f * 9) * 25);
            if (f >= 1 && !landed) { landed = true; s.setVisible(false); o.landing.show(); }
            return;
          }
          s.setPosition(ox + away[i].dx * Phaser.Math.Easing.Quadratic.In(f), oy + away[i].dy * f).setAngle(s.angle + 9).setAlpha(1 - f * f);
        });
      }
      if (t > ARRIVE + LIFT + FLY + 120) {
        scene.events.off(Phaser.Scenes.Events.UPDATE, tick);
        if (!landed) o.landing?.show();
        [...sheets, ...leaves, shadow, g].forEach((x) => x.destroy());
        resolve();
      }
    };
    scene.events.on(Phaser.Scenes.Events.UPDATE, tick);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { scene.events.off(Phaser.Scenes.Events.UPDATE, tick); resolve(); });
  });
}
