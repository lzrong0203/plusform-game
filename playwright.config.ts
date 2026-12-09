import { defineConfig, devices } from '@playwright/test';

// 自動試玩：對 vite preview（正式打包後的版本）跑，跟玩家拿到的一樣
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5189',
    viewport: { width: 960, height: 640 },
    screenshot: 'only-on-failure',
  },
  // 不出聲（12/09 Steve：「測試可以不要有聲音嗎？」）：遊戲照常播、照常記錄，只是不從喇叭出來。WebKit 那支另外處理（e2e/iphone_rotate.spec.ts）
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 960, height: 640 }, launchOptions: { args: ['--mute-audio'] } } }],
  webServer: {
    command: 'npm run build && npm run preview',
    url: 'http://localhost:5189',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
