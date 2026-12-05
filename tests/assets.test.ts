// 素材清單（manifest.json）列出的每個檔案都要在 public/ 裡。
// 部署時 CI 從 git 拿乾淨的一份先跑這個測試：檔案被 .gitignore 擋掉沒進 git，這裡就會失敗，不會上線後才 404。
// （12/04：配樂的 .m4a 一直被 *.m4a 擋掉，網站上 iPhone 備用的配樂全部 404。）
import { describe, expect, it } from 'vitest';
import game from '../public/assets/game/manifest.json';
import styletest from '../public/assets/styletest/manifest.json';
import { MAPS } from '../src/core/world';

// public/assets 底下實際有的檔案（只要路徑，不載入內容）
const have = new Set(
  Object.keys(import.meta.glob('../public/assets/**/*.{webp,png,opus,m4a}')).map((p) => p.replace('../public/', '')),
);

function files(v: unknown): string[] {
  if (typeof v === 'string') return /\.(webp|png|opus|m4a)$/.test(v) ? [v] : [];
  if (Array.isArray(v)) return v.flatMap(files);
  if (v && typeof v === 'object') return Object.values(v).flatMap(files);
  return [];
}

describe('素材', () => {
  for (const [name, m] of [['assets/game/manifest.json', game], ['assets/styletest/manifest.json', styletest]] as const) {
    it(`${name} 列的檔案都在`, () => {
      const list = files(m);
      expect(list.length).toBeGreaterThan(0);
      expect(list.filter((f) => !have.has(f)), '缺的檔案').toEqual([]);
    });
  }
  it('地圖的前景（v1.1 電線桿、樹冠）都有圖', () => {
    const keys = new Set(Object.keys((game as { images: Record<string, unknown> }).images));
    const occ = Object.values(MAPS).flatMap((m) => (m.occluders ?? []).map((o) => o.art));
    expect(occ.length).toBeGreaterThan(5);
    expect(occ.filter((k) => !keys.has(k)), '沒有圖的前景').toEqual([]);
  });
  it('每首配樂都有 opus 和 m4a 兩種', () => {
    for (const [k, v] of Object.entries(game.audio as Record<string, string[]>)) {
      expect(v.some((f) => f.endsWith('.opus')), `${k} 的 opus`).toBe(true);
      expect(v.some((f) => f.endsWith('.m4a')), `${k} 的 m4a`).toBe(true);
    }
  });
});
