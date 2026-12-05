// 選單裡的「現在要做什麼」（v1.1，v1.0 盲測 Codex：「只想用手機玩十分鐘的人，放下手機回來得重新猜上次是在找水、找島獸，還是要上山找阿明」）。
// 照旗標和現在在哪張地圖決定一句話；劇情自己會往下走的時候（天黑、送它回去、颱風夜）不寫。
// 撿到還沒還的零用錢東西另外列一行。句尾不加句號：框窄的時候「。」會自己掉到下一行。
import type { GameState } from './game';

export function goal(g: GameState, mapId: string): string | null {
  const f = g.flags;
  if (!f.introSeen) return null;
  if (!f.page1) return '找被風吹走的作業：阿嬤說有一張飄到左邊去了';
  if (!f.beat_ming) return '往右邊走，到竹林小路看看';
  if (!f.page2) return '竹林小路上還有一張作業';
  if (!f.beat_lion) return '阿明說怪風往廟埕跑了：穿過竹林小路，一直往右走';
  if (!f.day2) return null;
  if (!f.page4) {
    if (mapId !== 'mountain_tea') return '山上的山泉乾掉了：坐阿伯的小貨車上山（村子的榕樹下）';
    if (!f.rockfall_cleared) return '路被坍方堵住了：找會鑽洞的島獸（工寮那邊好像有什麼在動）';
    if (!f.spring_on) return '茶園的山泉乾掉了：到左上方的泉眼看看';
    return '往山頂走';
  }
  if (!f.calm_fengtai) {
    if (mapId === 'lighthouse') return '跟著小風，爬到燈塔頂樓';
    if (mapId !== 'sea_harbor') return '坐阿伯的小貨車去海邊漁港：那邊的鐘一直自己響';
    if (!f.poles_up) return '堤防上的竹竿倒了，擋住去燈塔的路';
    return '去燈塔門口看看';
  }
  if (!f.finished) return null;
  return '颱風過去了。可以到處逛逛，找還沒遇過的島獸';
}

/** 零用錢：撿到、還沒還的東西（v1.1，docs/design/v11_零用錢.md） */
const LOST: [string, string, string][] = [
  ['lost_hat', '斗笠', '阿伯'],
  ['lost_sign', '柑仔店的木牌', '頭家娘'],
  ['lost_lantern', '燈籠', '廟公'],
  ['lost_basket', '茶簍', '茶園阿婆'],
  ['lost_float', '浮球', '船長伯'],
];

export function toReturn(g: GameState): string | null {
  const have = LOST.filter(([id]) => g.flags[id] && !g.flags[`${id}_back`]).map(([, what, who]) => `${what}（${who}）`);
  return have.length ? `要還的東西：${have.join('、')}` : null;
}
