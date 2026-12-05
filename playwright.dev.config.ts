import base from './playwright.config';
import { defineConfig } from '@playwright/test';

// 開發中對 vite dev server（5190）跑少數幾條：完整的自動試玩還在用 5189 的打包版時，不用動到它。
// 用法：npx vite --port 5190 & ; npx playwright test -c playwright.dev.config.ts -g "<名稱>"
// 另一個 worktree 的伺服器：PW_PORT=5191 npx playwright test -c playwright.dev.config.ts
export default defineConfig({
  ...base,
  use: { ...base.use, baseURL: `http://localhost:${process.env.PW_PORT ?? 5190}` },
  outputDir: 'test-results-dev',
  webServer: undefined,
});
