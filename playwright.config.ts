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
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 960, height: 640 } } }],
  webServer: {
    command: 'npm run build && npm run preview',
    url: 'http://localhost:5189',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
