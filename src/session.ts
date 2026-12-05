// 這次遊玩的共用狀態：進度、亂數、目前用哪一套素材。場景之間透過這裡溝通。
import { load, newGame, save, type GameState } from './core/game';
import { safeSpot, type MapDef } from './core/map';
import { npcShown } from './core/script';
import { makeRng, type Rng } from './core/rng';
import { MAPS, START_MAP } from './core/world';
import { fitTheme, THEMES, type Theme } from './theme';

/** 一套素材。正式版是 key 'game'（繪本風・Codex 畫，12/04 Steve 選的）；畫風實測的其他三套用 ?styletest=1 才載入。 */
export interface ArtSet {
  key: string;
  label: string;
  style: 'ehon' | 'pixel';
  source: string;
  pixelArt: boolean;
  hiDpi: boolean;
  files: Record<string, string>;
}

export { MAPS };

const params = new URLSearchParams(location.search);
const seedParam = params.get('seed');

export const session = {
  game: null as unknown as GameState,
  rng: makeRng(seedParam ? Number(seedParam) : Date.now() & 0x7fffffff) as Rng,
  sets: [] as ArtSet[],
  set: null as unknown as ArtSet,
  /** 曲名 → [opus, m4a]（Phaser 挑瀏覽器能放的那個） */
  audio: {} as Record<string, string[]>,
  /** 自動試玩可以關掉遇敵（?encounters=0） */
  encounters: params.get('encounters') !== '0',
  /** 自動試玩可以讓下一步必定遇敵 */
  forceEncounter: false,
  /** 自動試玩指定遇到哪一種、幾級（測習性用）；用一次就清掉 */
  forceSpecies: null as { species: string; level: number } | null,
  debugGrid: params.get('debug') === '1',
  get theme(): Theme {
    return fitTheme(THEMES[this.set.style]);
  },
  get map(): MapDef {
    return MAPS[this.game.map];
  },
  /** 素材的 key：正式版直接用名字；畫風實測的套有那張圖就用那套的 */
  tex(name: string): string {
    const s = this.set;
    return s && s.key !== 'game' && s.files[name] ? `${s.key}:${name}` : name;
  },
};

export const storage = (() => {
  try { localStorage.setItem('_t', '1'); localStorage.removeItem('_t'); return localStorage; } catch { return null; }
})();

export const hasSave = () => !!(storage && load(storage));
/** 存檔裡的旗標（標題畫面看要不要多「看片尾」） */
export const savedFlags = (): Record<string, boolean> => (storage && load(storage))?.flags ?? {};

/** 讀存檔（沒有或 ?new=1 就開新遊戲） */
export function startSession(fresh = params.get('new') === '1') {
  session.game = (!fresh && storage && load(storage)) || newGame(MAPS[START_MAP], session.rng);
  if (!MAPS[session.game.map]) session.game = newGame(MAPS[START_MAP], session.rng);
  // 舊版存的位置在新版地圖上變成牆：搬到旁邊走得出去的格子（下次自動存檔就存新的位置）
  const g = session.game, s = safeSpot(MAPS[g.map], g.x, g.y, g.flags, (n) => npcShown(n, g));
  g.x = s.x; g.y = s.y;
}

/** 存檔。瀏覽器不讓網頁存資料（部分無痕模式、空間滿了）時回傳 false，不丟例外，遊戲照常進行。 */
export function saveGame(): boolean {
  if (!storage) return false;
  try { save(session.game, storage); return true; } catch { return false; }
}
