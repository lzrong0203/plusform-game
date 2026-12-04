import Phaser from 'phaser';
import { initInput, testInput, type Key } from './input';
import { BootScene } from './scenes/Boot';
import { OverworldScene } from './scenes/Overworld';
import { BattleScene } from './scenes/Battle';
import { saveGame, session, startSession, type ArtSet } from './session';

const params = new URLSearchParams(location.search);

async function boot() {
  const manifest = await (await fetch('./assets/styletest/manifest.json')).json() as { sets: ArtSet[] };
  session.sets = manifest.sets;
  const want = params.get('set') ?? localStorage.getItem('plusform-art-set') ?? manifest.sets[0].key;
  session.set = manifest.sets.find((s) => s.key === want) ?? manifest.sets[0];
  startSession();

  // 字型先載好，不然 Phaser 會先用系統字型畫字
  await Promise.all([document.fonts.load('24px Huninn'), document.fonts.load('22px Cubic11')]).catch(() => {});

  const gameEl = document.getElementById('game')!;
  initInput(gameEl);
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: gameEl,
    width: 960,
    height: 640,
    backgroundColor: '#1f2d26',
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    render: { antialias: true, roundPixels: false },
    scene: [BootScene, OverworldScene, BattleScene],
  });
  // 畫布可以拿到焦點（鍵盤操作時看得到外框）
  game.events.once(Phaser.Core.Events.READY, () => {
    game.canvas.setAttribute('tabindex', '0');
    game.canvas.setAttribute('aria-label', '遊戲畫面：方向鍵走路，Z 確認，X 取消');
    game.canvas.addEventListener('pointerdown', () => game.canvas.focus());
  });

  buildSetPicker(game);
  exposeTestHooks(game);
}

function buildSetPicker(game: Phaser.Game) {
  const box = document.getElementById('sets')!;
  const buttons: HTMLButtonElement[] = [];
  const select = (s: ArtSet, focus = false) => {
    session.set = s;
    localStorage.setItem('plusform-art-set', s.key);
    for (const b of buttons) {
      const on = b.dataset.key === s.key;
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
      if (on && focus) b.focus();
    }
    const url = new URL(location.href);
    url.searchParams.set('set', s.key);
    history.replaceState(null, '', url);
    // 重新開目前的場景，素材和介面一起換
    saveGame();
    for (const key of ['overworld', 'battle']) {
      const sc = game.scene.getScene(key);
      if (sc && sc.scene.isActive()) sc.scene.restart(key === 'battle' ? { enemy: (sc as BattleScene)['enemy'] } : {});
    }
  };
  for (const s of session.sets) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = s.label;
    b.dataset.key = s.key;
    b.setAttribute('role', 'radio');
    b.addEventListener('click', () => select(s));
    b.addEventListener('keydown', (e) => {
      const i = session.sets.indexOf(s);
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); select(session.sets[(i + 1) % session.sets.length], true); }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); select(session.sets[(i - 1 + session.sets.length) % session.sets.length], true); }
    });
    box.appendChild(b);
    buttons.push(b);
  }
  for (const b of buttons) {
    const on = b.dataset.key === session.set.key;
    b.setAttribute('aria-checked', String(on));
    b.tabIndex = on ? 0 : -1;
  }
  (window as unknown as { __selectSet: (k: string) => void }).__selectSet = (k) => select(session.sets.find((s) => s.key === k)!);
}

function exposeTestHooks(game: Phaser.Game) {
  const active = () => game.scene.getScenes(true)[0];
  (window as unknown as Record<string, unknown>).__pf = {
    scene: () => active()?.scene.key,
    snapshot: () => {
      const s = active() as unknown as { snapshot?: () => unknown };
      return s?.snapshot ? s.snapshot() : null;
    },
    press: (k: Key) => testInput.press(k),
    release: (k: Key) => testInput.release(k),
    tap: (k: Key) => { testInput.press(k); setTimeout(() => testInput.release(k), 30); },
    forceEncounter: () => { session.forceEncounter = true; },
    game: () => JSON.parse(JSON.stringify(session.game)),
    set: () => session.set.key,
  };
}

boot();
