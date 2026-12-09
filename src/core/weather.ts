// 颱風倒數：故事越往後，天越陰（docs/research/story_research.md 第 4 節「倒數要看得到」）。
// 俯視的地圖看不到天空，用飄過地面的雲影表現：雲越來越多、越來越暗，整張地圖也再暗一點。
// 只暗地圖、不暗人物，越暗人物反而越清楚。純資料，畫面在 src/ui/clouds.ts。

export interface Weather {
  /** 第幾段（0 早上、1 近中午、2 下午），對應故事 A 的時間表 */
  stage: number;
  /** 地面上同時有幾片雲影 */
  clouds: number;
  /** 每片雲影最深處的不透明度 */
  cloudAlpha: number;
  /** 整張地圖再蓋一層深藍灰的不透明度 */
  dim: number;
  /** 雲飄的速度（設計單位／秒，往右） */
  wind: number;
  /** 細雨的濃淡（雨絲的不透明度，0 或沒寫就不下雨） */
  rain?: number;
}

const STAGES: Omit<Weather, 'stage'>[] = [
  { clouds: 2, cloudAlpha: 0.1, dim: 0, wind: 14 },
  { clouds: 3, cloudAlpha: 0.15, dim: 0.06, wind: 22 },
  { clouds: 4, cloudAlpha: 0.22, dim: 0.15, wind: 32 },
  // 第二天（颱風前一晚以後）：雲更多、風更快；早上比前一天傍晚亮一點
  { clouds: 5, cloudAlpha: 0.26, dim: 0.12, wind: 46 },
  // 第二天的海邊：颱風今晚就到，開始飄細雨（v0.5 盲測 Gemini：到漁港風雨應該更大）。
  // 雨絲要淡：手機上人物要清楚，比氣氛重要（Steve 12/04 手機試玩：畫面有點亂）
  { clouds: 6, cloudAlpha: 0.3, dim: 0.16, wind: 62, rain: 0.32 },
  // v1.0 颱風夜（送它回去以後）：雨最大。天黑的那層由颱風夜的過場另外蓋（src/ui/night.ts 的 storm）
  { clouds: 6, cloudAlpha: 0.32, dim: 0.18, wind: 90, rain: 0.55 },
  // v1.0 隔天早上：雨停了、雲散了，比第一天早上還亮
  { clouds: 1, cloudAlpha: 0.06, dim: 0, wind: 10 },
];

/** 風雨的環境音（src/ambience.ts）：燈塔裡隔著牆、第二天的漁港細雨、第二天其他地方起風、送它回去以後到颱風夜大雨，其他時候安靜。
 *  戰鬥接著地圖的；風颱仔那一場另外換成最大（Battle），打贏以後在陽台送它回去也是最大。 */
export function ambienceFor(flags: Record<string, boolean>, map: string): 'none' | 'breeze' | 'drizzle' | 'indoor' | 'storm' | 'rain' {
  if (flags.storm_night) return 'none';
  if (flags.sent_off) return 'rain';
  // 打贏風颱仔以後就在陽台上送它回去（地圖還是燈塔）：跟戰鬥一樣最大（Codex review v1.1.12 第 4 點）
  if (map === 'lighthouse') return flags.calm_fengtai ? 'storm' : 'indoor';
  if (flags.day2 && map === 'sea_harbor') return 'drizzle';
  // 第二天早上寫「風比昨天大，電線一直在晃」，村子、山上卻安靜（v1.1.29 盲測 Gemini）：只有風、沒有雨，跟颱風前一晚門口那種一樣
  if (flags.day2) return 'breeze';
  return 'none';
}

/** 照劇情進度：打贏阿明是近中午、石獅仔回座是下午、過了颱風前一晚是第二天；送它回去以後是颱風夜，過了颱風夜是隔天早上。 */
export function weatherFor(flags: Record<string, boolean>, map?: string): Weather {
  const stage = flags.storm_night ? 6 : flags.sent_off ? 5 : flags.day2 ? (map === 'sea_harbor' ? 4 : 3) : flags.beat_lion ? 2 : flags.beat_ming ? 1 : 0;
  return { stage, ...STAGES[stage] };
}
