import { describe, expect, it } from 'vitest';
import { data } from '../src/core/data';
import { load, newGame, save } from '../src/core/game';
import { exitAt, isWalkable, npcPlace, trainerSees, type MapDef } from '../src/core/map';
import { createMon, maxHp } from '../src/core/monster';
import { makeRng } from '../src/core/rng';
import { check, runScript, type ScriptHost } from '../src/core/script';
import { gotos, MAPS, START_MAP, validateWorld } from '../src/core/world';

describe('整個世界', () => {
  it('地圖之間對得上（出口、落腳點、村民、腳本、訓練師）', () => {
    expect(validateWorld(data())).toEqual([]);
  });
  it('每張地圖都走得到另一張（沒有孤島）', () => {
    const seen = new Set([START_MAP]);
    const q = [START_MAP];
    // 走出地圖邊界、或坐阿伯的小貨車（腳本的 goto）都算
    const next = (id: string) => [...(MAPS[id].exits ?? []).map((e) => e.map), ...gotos(data(), MAPS[id]).map((t) => t.goto)];
    while (q.length) for (const k of next(q.shift()!)) if (!seen.has(k)) { seen.add(k); q.push(k); }
    expect([...seen].sort()).toEqual(Object.keys(MAPS).sort());
  });
  it('出口換算落腳點：同一段出口的位移照原本的差距', () => {
    const v = MAPS.village_road;
    expect(exitAt(v, 26, 6, 'right')).toEqual({ map: 'bamboo_path', x: 0, y: 5, facing: 'right' });
    expect(exitAt(v, 26, 7, 'right')).toEqual({ map: 'bamboo_path', x: 0, y: 6, facing: 'right' });
    expect(exitAt(v, 26, 8, 'right')).toBeNull();
    expect(exitAt(v, 26, 6, 'down')).toBeNull();
  });
  it('來回走得回原處', () => {
    for (const m of Object.values(MAPS)) for (const e of m.exits ?? []) {
      const to = MAPS[e.map];
      const back = (to.exits ?? []).find((b) => b.map === m.id);
      expect(back, `${m.id} → ${e.map} 要有回來的路`).toBeTruthy();
    }
  });
});

describe('訓練師的視線', () => {
  const m = MAPS.bamboo_path as MapDef;
  const ming = m.npcs!.find((n) => n.id === 'ming')!;
  it('面向那一邊、視線內看得到', () => {
    expect(trainerSees(m, ming, ming.sight!, ming.x - 1, ming.y)).toBe(true);
    expect(trainerSees(m, ming, ming.sight!, ming.x - ming.sight!, ming.y)).toBe(true);
  });
  it('超過距離、背後、不同列都看不到', () => {
    expect(trainerSees(m, ming, ming.sight!, ming.x - ming.sight! - 1, ming.y)).toBe(false);
    expect(trainerSees(m, ming, ming.sight!, ming.x + 1, ming.y)).toBe(false);
    expect(trainerSees(m, ming, ming.sight!, ming.x - 1, ming.y + 1)).toBe(false);
  });
  it('打贏以後讓開，橋走得過去', () => {
    expect(npcPlace(ming, {})).toMatchObject({ x: ming.x, y: ming.y });
    expect(npcPlace(ming, { beat_ming: true })).toMatchObject({ x: ming.moved!.x, y: ming.moved!.y });
  });
});

/** 假的畫面：記下說了什麼、開了什麼 */
function fakeHost() {
  const g = newGame(MAPS[START_MAP], makeRng(1));
  const log: string[] = [];
  const host: ScriptHost & { battles: [string, string | undefined][]; healedAt: number; ended: boolean; went: string[] } = {
    game: g,
    battles: [],
    healedAt: 0,
    ended: false,
    went: [],
    say: async (lines) => { log.push(...lines); },
    shop: async (items) => { log.push(`shop:${items.join(',')}`); },
    battle(id, win) { this.battles.push([id, win]); },
    healed() { this.healedAt += 1; },
    emote: async (who, icon) => { log.push(`emote:${who}:${icon}`); },
    page: async (id, lines) => { log.push(`page:${id}`, ...lines); },
    cutscene: async (id) => { log.push(`cutscene:${id}`); },
    ending: async () => { host.ended = true; },
    goto: (map, x, y, _f, then) => { host.went.push(`${map}@${x},${y}${then ? `→${then}` : ''}`); },
  };
  return { g, log, host };
}

describe('腳本', () => {
  it('阿伯的車：拿到第四張作業以前直接上山；之後問要去哪，選海邊、選山上、按取消都對（v0.5）', async () => {
    const { g, host } = fakeHost();
    g.flags.day2 = true;
    expect(await runScript('uncle', host)).toBe('goto');
    expect(host.went.at(-1)).toBe('mountain_tea@11,28');
    g.flags.page4 = true;
    let asked = '';
    host.choose = async (q, labels) => { asked = `${q}:${labels.join('/')}`; return 0; };
    expect(await runScript('uncle', host)).toBe('goto');
    expect(asked).toBe('阿伯：「要去哪？」:海邊漁港/山上茶園');
    expect(host.went.at(-1)).toBe('sea_harbor@2,16');
    host.choose = async () => 1;
    await runScript('uncle', host);
    expect(host.went.at(-1)).toBe('mountain_tea@11,28');
    host.choose = async () => null;
    const n = host.went.length;
    expect(await runScript('uncle', host), '按取消：不坐車').toBe('done');
    expect(host.went.length).toBe(n);
  });
  it('第二天的村子：窗戶釘好木板、泡麵賣光、長椅綁起來（颱風倒數）', async () => {
    for (const [id, d1, d2] of [['shop_village', '颱風天還出門', '泡麵'], ['bench', '下棋', '綁了'], ['sign', '有點歪', '麻繩'], ['grandma_home', '明天傍晚登陸', '暴風圈']] as const) {
      const { g, host, log } = fakeHost();
      await runScript(id, host);
      expect(log.join(), `${id} 第一天`).toContain(d1);
      g.flags.day2 = true; log.length = 0;
      await runScript(id, host);
      expect(log.join(), `${id} 第二天`).toContain(d2);
    }
    const { g, host, log } = fakeHost();
    g.flags.beat_lion = true; g.flags.day2 = true;
    await runScript('grandma', host);
    expect(log.join(), '第二天回阿嬤家：窗戶釘了木板').toContain('木板');
  });
  it('開場：先演怪風吹走作業，再由阿嬤給紙傘、設旗標', async () => {
    const { g, host, log } = fakeHost();
    expect(await runScript('intro', host)).toBe('done');
    expect(log[0]).toBe('cutscene:wind');
    expect(log[1]).toContain('作業');
    expect(g.bag.paper_umbrella).toBeGreaterThan(0);
    expect(g.flags.introSeen).toBe(true);
  });
  it('阿嬤會補體力、記下休息點', async () => {
    const { g, host } = fakeHost();
    g.party[0].hp = 1;
    await runScript('grandma', host);
    expect(g.party[0].hp).toBe(maxHp(g.party[0]));
    expect(host.healedAt).toBe(1);
  });
  it('阿橘的反應：阿嬤補完體力冒愛心、石獅仔開打前冒汗（照順序，在開打之前）', async () => {
    const a = fakeHost(); await runScript('grandma', a.host);
    expect(a.log).toContain('emote:cat:heart');
    expect(a.log.indexOf('emote:cat:heart')).toBeLessThan(a.log.indexOf('隊伍的體力都恢復了！'));
    const b = fakeHost(); await runScript('lion', b.host);
    expect(b.log).toEqual(['emote:cat:sweat']);
    expect(b.host.battles).toHaveLength(1);
  });
  it('條件：a|b、a&b、!a（v1.1：颱風夜阿伯回家，sent_off&!storm_night）', () => {
    const { g } = fakeHost();
    expect(check('sent_off&!storm_night', g)).toBe(false);
    g.flags.sent_off = true;
    expect(check('sent_off&!storm_night', g)).toBe(true);
    g.flags.storm_night = true;
    expect(check('sent_off&!storm_night', g)).toBe(false);
    expect(check('nope|storm_night', g)).toBe(true);
    const uncle = MAPS.village_road.npcs!.find((n) => n.id === 'uncle')!;
    expect(uncle.hideIf).toBe('sent_off&!storm_night');
  });
  it('阿嬤的招呼跟著日子換（v1.0 盲測：第二天窗戶都釘上木板了，還是一字不差講「喝碗鹹粥再出門」）', async () => {
    const d1 = fakeHost(); await runScript('grandma', d1.host);
    expect(d1.log[0]).toBe('阿嬤：「辛苦了！來，喝碗鹹粥再出門。」');
    const d2 = fakeHost(); d2.g.flags.day2 = true; d2.g.flags.beat_lion = true; d2.g.party[0].hp = 1;
    await runScript('grandma', d2.host);
    expect(d2.log).not.toContain('阿嬤：「辛苦了！來，喝碗鹹粥再出門。」');
    expect(d2.log.indexOf('隊伍的體力都恢復了！')).toBeLessThan(d2.log.findIndex((l) => l.includes('天黑以前要回來喔')));
    expect(d2.g.party[0].hp).toBe(maxHp(d2.g.party[0]));
    expect(d2.host.healedAt).toBe(1);
    const d3 = fakeHost(); d3.g.flags.day2 = true; d3.g.flags.beat_lion = true; d3.g.flags.storm_night = true;
    await runScript('grandma', d3.host);
    expect(d3.log.join('')).toContain('颱風走了');
    expect(d3.log.join('')).not.toContain('今天晚上就到了');
  });
  it('沒有畫面的 host（不會冒符號）也跑得完', async () => {
    const { host } = fakeHost();
    delete (host as Partial<ScriptHost>).emote;
    expect(await runScript('grandma', host)).toBe('done');
  });
  it('撿作業：設旗標、攤開那一張；沒有畫面的 host 只說話', async () => {
    const a = fakeHost();
    await runScript('page1_get', a.host);
    expect(a.g.flags.page1).toBe(true);
    expect(a.log[0]).toBe('page:page1');
    const b = fakeHost();
    delete (b.host as Partial<ScriptHost>).page;
    delete (b.host as Partial<ScriptHost>).cutscene;
    await runScript('page2_get', b.host);
    await runScript('intro', b.host);
    expect(b.g.flags.page2).toBe(true);
    expect(b.log[0]).toContain('第二張');
  });
  it('漩渦一張比一張清楚，作業號碼照順序', () => {
    const pages = [...data().pages.values()];
    expect(pages.map((p) => p.n)).toEqual(pages.map((_, i) => i + 1));
    for (let i = 1; i < pages.length; i++) expect(pages[i].swirl).toBeGreaterThanOrEqual(pages[i - 1].swirl);
  });
  it('第三張作業在石獅仔打完之後拿到，廟公講風颱仔', async () => {
    const { g, host, log } = fakeHost();
    g.flags.beat_lion = true;
    await runScript('lion_after', host);
    expect(g.flags.page3).toBe(true);
    expect(log.join()).toContain('風颱仔');
  });
  it('第三張作業之後三張並排看，天黑回阿嬤家（v0.5 中場）；贈禮只說一句', () => {
    const steps = data().scripts.lion_after;
    const i = steps.findIndex((s) => 'cutscene' in s && s.cutscene === 'pages');
    const page3 = steps.findIndex((s) => 'page' in s && s.page === 'page3');
    const home = steps.findIndex((s) => 'goto' in s && s.goto === 'village_road' && s.then === 'night');
    expect(page3).toBeGreaterThanOrEqual(0);
    expect(i).toBeGreaterThan(page3);
    expect(home).toBeGreaterThan(i);
    for (const s of steps) if ('give' in s) expect(s.quiet, `${s.give} 不另外說「得到了」`).toBe(true);
  });
  it('v0.1 已經打完石獅仔的舊存檔：讀檔時補上第三張作業，不重發道具（12/04 Codex review）', () => {
    const mem = new Map<string, string>();
    const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) } as unknown as Storage;
    const g = newGame(MAPS[START_MAP], makeRng(1));
    g.flags.beat_lion = true; g.flags.demoEnd = true;
    const umbrellas = g.bag.good_umbrella ?? 0;
    save(g, store);
    const back = load(store)!;
    expect(back.flags.page3).toBe(true);
    expect(back.bag.good_umbrella ?? 0).toBe(umbrellas);
    // 還沒打過石獅仔的不會多拿
    const g2 = newGame(MAPS[START_MAP], makeRng(2)); save(g2, store);
    expect(load(store)!.flags.page3).toBeFalsy();
  });
  it('阿嬤的話跟著進度變', async () => {
    const a = fakeHost(); await runScript('grandma', a.host);
    const b = fakeHost(); b.g.flags.beat_ming = true; await runScript('grandma', b.host);
    const c = fakeHost(); c.g.flags.beat_ming = true; c.g.flags.beat_lion = true; await runScript('grandma', c.host);
    expect(a.log.join()).not.toEqual(b.log.join());
    expect(b.log.join()).not.toEqual(c.log.join());
  });
  it('石獅仔：開打就停，打贏的腳本給獎勵、天黑回阿嬤家', async () => {
    const { g, host } = fakeHost();
    expect(await runScript('lion', host)).toBe('battle');
    expect(host.battles).toEqual([['lion', 'lion_after']]);
    g.flags.beat_lion = true;
    expect(await runScript('lion_after', host)).toBe('goto');
    expect(g.bag.good_umbrella).toBeGreaterThan(0);
    expect(host.went).toEqual(['village_road@22,6→night']);
    // 中場：補滿、第二天，再回到門口接早上的話
    expect(await runScript('night', host)).toBe('goto');
    expect(g.flags.day2).toBe(true);
    expect(host.healedAt).toBeGreaterThan(0);
    expect(host.went.at(-1)).toBe('village_road@22,6→morning');
    // 打完再找牠只會說話，不會再打
    host.battles.length = 0;
    expect(await runScript('lion', host)).toBe('done');
    expect(host.battles).toEqual([]);
  });
  it('每個腳本都跑得完（不會繞圈、不會找不到東西）', async () => {
    for (const id of Object.keys(data().scripts)) {
      for (const flags of [{}, { beat_ming: true }, { beat_ming: true, beat_lion: true }]) {
        const { g, host } = fakeHost();
        Object.assign(g.flags, flags);
        await expect(runScript(id, host)).resolves.toMatch(/done|battle|goto/);
      }
    }
  });
});

describe('訓練師資料', () => {
  it('每個訓練師都有人站在地圖上，或由腳本叫出來', () => {
    const onMap = new Set(Object.values(MAPS).flatMap((m) => (m.npcs ?? []).map((n) => n.trainer)));
    const inScript = new Set(Object.values(data().scripts).flat().flatMap((s) => ('battle' in s ? [s.battle] : [])));
    for (const id of data().trainers.keys()) expect(onMap.has(id) || inScript.has(id), id).toBe(true);
  });
});

// v1.0 Codex review：破關以後重玩、讀舊存檔、關掉網頁再回來，劇情不能重跑或跳過
describe('v1.0 結局的存檔與重跑', () => {
  const v10 = () => {
    const a = fakeHost();
    const saves: number[] = [];
    a.host.save = () => { saves.push(1); };
    return { ...a, saves };
  };
  it('破關以後再推陽台的門：不會再打風颱仔', async () => {
    const { g, host, log } = v10();
    expect(await runScript('lighthouse_top', host)).toBe('battle');
    host.battles.length = 0;
    g.flags.calm_fengtai = true;
    expect(await runScript('lighthouse_top', host)).toBe('done');
    expect(host.battles).toEqual([]);
    expect(log.at(-1)).toContain('看得好遠');
  });
  it('v0.6 的存檔（門打不開就存了 sea_door）：再推一次門，補看小風開門、走進燈塔', async () => {
    const { g, host, log } = v10();
    g.flags.sea_door = true; // v0.6 結尾的存檔
    expect(await runScript('lighthouse_door', host)).toBe('goto');
    expect(log).toContain('cutscene:bell_wind_go');
    expect(host.went.at(-1)).toBe('lighthouse@10,29→tower_enter');
    expect(g.flags.door_open).toBe(true);
    // 進過一次以後：直接進去，不再演
    log.length = 0;
    expect(await runScript('lighthouse_door', host)).toBe('goto');
    expect(log).not.toContain('cutscene:bell_wind_go');
    expect(host.went.at(-1)).toBe('lighthouse@10,29');
  });
  it('第一次在 v1.0 推門：演完開門、設 door_open', async () => {
    const { g, host, log } = v10();
    await runScript('lighthouse_door', host);
    expect(log).toContain('cutscene:bell_wind');
    expect(log).toContain('cutscene:bell_wind_go');
    expect(g.flags.sea_door && g.flags.door_open).toBe(true);
  });
  it('線放完馬上存檔；關掉網頁再回來，從插畫接著演，不用再撐傘、放線', async () => {
    const { g, host, log, saves } = v10();
    expect(await runScript('send_off', host)).toBe('goto');
    const at = log.indexOf('cutscene:sendoff_far');
    expect(at).toBeGreaterThan(0);
    expect(g.flags.sent_off).toBe(true);
    expect(saves.length).toBe(1);
    expect(log.indexOf('cutscene:card_sendoff')).toBeGreaterThan(at);
    expect(host.went.at(-1)).toBe('village_road@22,6→storm_night');
    // 讀檔：pending 還是 send_off，但線已經放完了
    log.length = 0;
    expect(await runScript('send_off', host)).toBe('goto');
    expect(log[0]).toBe('cutscene:card_sendoff');
    expect(log).not.toContain('cutscene:sendoff_line');
    expect(host.went.at(-1)).toBe('village_road@22,6→storm_night');
  });
  it('颱風過後：阿嬤和電視講颱風走了（不再說今晚才到）', async () => {
    const { g, host, log } = v10();
    Object.assign(g.flags, { beat_ming: true, beat_lion: true, day2: true, storm_night: true });
    await runScript('grandma', host);
    expect(log.join('')).toContain('颱風走了');
    expect(log.join('')).not.toContain('今天晚上就到了');
    log.length = 0;
    await runScript('grandma_home', host);
    expect(log.join('')).toContain('颱風過後');
    expect(log.join('')).not.toContain('接近');
  });
  it('隔天早上：旺來仔在隊伍裡才跑去找阿伯；寄放在島獸之家的不會從傘裡跑出來（Codex review v1.1.14）', async () => {
    for (const where of ['party', 'storage'] as const) {
      const { g, host, log } = fakeHost();
      g.flags.finished = false;
      g[where].push(createMon('wanglai', 8));
      host.choose = async () => 0;
      await runScript('last_morning', host);
      const ran = log.includes('cutscene:wanglai_home');
      expect(ran, `旺來仔在 ${where}`).toBe(where === 'party');
      expect(!!g.flags.wanglai_uncle, `旺來仔在 ${where}：相認旗標`).toBe(where === 'party');
    }
  });
  it('開發中的存檔（看完片尾、待辦還留著隔天早上）讀進來時清掉待辦', () => {
    const { g } = v10();
    g.flags.finished = true;
    g.pending = 'last_morning';
    const store = new Map<string, string>();
    const st = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } } as unknown as Storage;
    save(g, st);
    expect(load(st)?.pending).toBeUndefined();
  });
});

describe('v1.1 零用錢：把風吹走的東西還給鄰居', () => {
  const ITEMS = [
    ['hat', 'village_road', 'uncle', 150],
    ['sign', 'bamboo_path', 'shop_village', 200],
    ['lantern', 'temple_square', 'keeper', 0], // v1.8：廟公改送平安符（隨身小物），不給錢
    ['basket', 'mountain_tea', 'tea_granny', 150],
    ['float', 'sea_harbor', 'fisher', 200],
  ] as const;
  it('五樣東西都在地上、有圖，主人的腳本先包一層（還東西、提一句），再接原本的對話', () => {
    for (const [k, map, owner] of ITEMS) {
      const m = MAPS[map];
      const pk = (m.pickups ?? []).find((p) => p.id === `lost_${k}`);
      expect(pk?.art, `${k} 有圖`).toBe(`prop_${k}`);
      const wrapped = [...(m.npcs ?? []).map((n) => n.script), ...(m.interactions ?? []).map((i) => i.script)];
      const ownerMap = Object.values(MAPS).find((mm) => [...(mm.npcs ?? []).map((n) => n.script), ...(mm.interactions ?? []).map((i) => i.script)].includes(`lost_${k}_owner`));
      expect(ownerMap, `${k} 的主人在某張地圖上`).toBeTruthy();
      expect(wrapped.includes(owner), `${owner} 不再直接掛在地圖上`).toBe(false);
      expect(data().scripts[`lost_${k}_return`].some((st) => 'next' in st && st.next === owner), `${k} 還完接 ${owner}`).toBe(true);
    }
  });
  it('還沒撿到：主人提一次就好；撿到以後還東西、拿零用錢，只拿一次', async () => {
    for (const [k, , , money] of ITEMS) {
      const { g, host, log } = fakeHost();
      host.choose = async () => null;
      const m0 = g.money;
      await runScript(`lost_${k}_owner`, host);
      const hint = data().scripts[`lost_${k}_hint`].find((st) => 'say' in st) as { say: string[] };
      expect(log, `${k}：第一次講話有提`).toContain(hint.say[0]);
      log.length = 0;
      await runScript(`lost_${k}_owner`, host);
      expect(log, `${k}：第二次不再提`).not.toContain(hint.say[0]);
      expect(g.money).toBe(m0);
      await runScript(`lost_${k}_get`, host);
      expect(g.flags[`lost_${k}`]).toBe(true);
      await runScript(`lost_${k}_owner`, host);
      expect(g.money, `${k}：拿到 ${money} 元`).toBe(m0 + money);
      expect(g.flags[`lost_${k}_back`]).toBe(true);
      await runScript(`lost_${k}_owner`, host);
      expect(g.money, `${k}：只拿一次`).toBe(m0 + money);
      if (k === 'lantern') expect(g.charms, '廟公送平安符，只送一次').toEqual(['amulet']);
    }
  });
  it('整場的錢：開局＋阿明兩場＋四樣東西 = 1650（v1.8 廟公改送平安符）；賣的小物合計 1450；第二天柑仔店賣好紙傘', () => {
    const g = newGame(MAPS[START_MAP], makeRng(1));
    const trainers = [...data().trainers.values()].reduce((a, t) => a + (t.money ?? 0), 0);
    expect(g.money + trainers + ITEMS.reduce((a, [, , , m]) => a + m, 0)).toBe(1650);
    // 錢要有地方花（系統設計準則 EC1）：全部小物買下來 1450，剩的只夠買兩三把傘，要取捨
    const sold = new Set(Object.values(data().scripts).flat().flatMap((st) => ('shop' in st ? st.shop : [])));
    expect([...data().charms.values()].filter((c) => sold.has(c.id)).reduce((a, c) => a + c.price, 0)).toBe(1450);
    const shop2 = data().scripts.shop_day2.find((st) => 'shop' in st) as { shop: string[] };
    expect(shop2.shop).toContain('good_umbrella');
    const shop1 = data().scripts.shop_d1.find((st) => 'shop' in st) as { shop: string[] };
    expect(shop1.shop, '第一天還沒賣').not.toContain('good_umbrella');
  });
  it('柑仔店的木牌還回去才掛', () => {
    const p = (MAPS.village_road.props ?? []).find((q) => q.kind === 'sign');
    expect(p?.flag).toBe('lost_sign_back');
    expect(p?.text).toBe('營業中');
  });
});

// v1.1.29：盲測 Gemini、Codex D12「風吹仔到燈塔才第一次出現，解線送傘時還沒感情」→ 第一次走上廟埕的橋，看它從大榕樹那邊飛走
describe('風吹仔先在廟埕露面一次', () => {
  it('廟埕入口的橋上有一次性的觸發點，從竹林過來一定會踩到', () => {
    const m = MAPS.temple_square;
    const t = m.triggers?.find((x) => x.script === 'kite_flyby');
    expect(t?.once).toBe('kite_flyby');
    // 從竹林進來站在 (0,3)，往右第一步就踩到；第 3 列 x 1–3 上下都是樹，繞不過去
    expect(t!.x0).toBeLessThanOrEqual(1);
    for (let x = t!.x0; x <= t!.x1; x++) {
      expect(m.rows[3][x]).toBe('=');
      expect(isWalkable(m, x, 2) || isWalkable(m, x, 4), `(${x},3) 上下可以繞過`).toBe(false);
    }
  });
  it('過場演完講兩句、記旗標；榕樹多一句；送它回去說「在廟口看過的那隻」', async () => {
    const { g, host, log } = fakeHost();
    await runScript('kite_flyby', host);
    expect(log[0]).toBe('cutscene:kite');
    expect(log.join('')).toContain('斷掉的線');
    // 飛走以後把注意力拉回廟口（v1.1.29 盲測：最直覺想追風箏）
    expect(log.at(-1)).toContain('廟公');
    expect(g.flags.kite_flyby).toBe(true);
    log.length = 0;
    await runScript('banyan_temple', host);
    expect(log.at(-1)).toContain('從這裡飛走');
    log.length = 0;
    await runScript('send_off_wild', host);
    expect(log.join('')).toContain('在廟口看過的那隻風吹仔');
  });
  it('到了廟埕，「接下來」講廟埕的事，不再叫你往廟埕走（v1.1.29 盲測）', async () => {
    const { goal } = await import('../src/core/goal');
    const g = newGame(MAPS[START_MAP], makeRng(1));
    Object.assign(g.flags, { introSeen: true, page1: true, beat_ming: true, page2: true });
    expect(goal(g, 'bamboo_path')).toContain('往廟埕跑了');
    expect(goal(g, 'temple_square')).toContain('廟公');
    g.flags.beat_lion = true;
    expect(goal(g, 'temple_square') ?? '').not.toContain('廟公');
  });
  it('沒看過飛走（舊存檔）：榕樹照舊，送它回去照舊分「路上看過」和「第一次看到」', async () => {
    const { g, host, log } = fakeHost();
    await runScript('banyan_temple', host);
    expect(log.join('')).not.toContain('從這裡飛走');
    log.length = 0;
    await runScript('send_off_wild', host);
    expect(log.join('')).toContain('一隻風吹仔追著鐘聲飛上來');
    log.length = 0;
    g.seen.push('kite');
    await runScript('send_off_wild', host);
    expect(log.join('')).toContain('是路上看過的風吹仔');
  });
});
