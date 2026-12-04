// 這次遊玩的共用狀態：進度、亂數、目前用哪一套素材。場景之間透過這裡溝通。
import village from './data/maps/village_road.json';
import { load, newGame, save, type GameState } from './core/game';
import type { MapDef } from './core/map';
import { makeRng, type Rng } from './core/rng';
import { THEMES, type Theme } from './theme';

export interface ArtSet {
  key: string;
  label: string;
  style: 'ehon' | 'pixel';
  source: string;
  pixelArt: boolean;
  hiDpi: boolean;
  files: Record<string, string>;
}

export const MAPS: Record<string, MapDef> = { [village.id]: village as MapDef };

const params = new URLSearchParams(location.search);
const seedParam = params.get('seed');

export const session = {
  game: null as unknown as GameState,
  rng: makeRng(seedParam ? Number(seedParam) : Date.now() & 0x7fffffff) as Rng,
  sets: [] as ArtSet[],
  set: null as unknown as ArtSet,
  /** 自動試玩可以關掉遇敵（?encounters=0） */
  encounters: params.get('encounters') !== '0',
  /** 自動試玩可以讓下一步必定遇敵 */
  forceEncounter: false,
  debugGrid: params.get('debug') === '1',
  get theme(): Theme {
    return THEMES[this.set.style];
  },
  get map(): MapDef {
    return MAPS[this.game.map];
  },
  tex(name: string): string {
    return `${this.set.key}:${name}`;
  },
};

const storage = (() => {
  try { localStorage.setItem('_t', '1'); localStorage.removeItem('_t'); return localStorage; } catch { return null; }
})();

export function startSession() {
  const fresh = params.get('new') === '1';
  session.game = (!fresh && storage && load(storage)) || newGame(MAPS[village.id], session.rng);
  if (!MAPS[session.game.map]) session.game = newGame(MAPS[village.id], session.rng);
}

export function saveGame() {
  if (storage) save(session.game, storage);
}
