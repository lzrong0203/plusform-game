import { defineConfig } from 'vite';

// base 用相對路徑：GitHub Pages 放在 /<repo>/ 底下也能直接開
export default defineConfig({
  base: './',
  server: { port: 5188, strictPort: true },
  preview: { port: 5189, strictPort: true },
  build: { chunkSizeWarningLimit: 2000 },
  test: {
    include: ['tests/**/*.test.ts'],
  },
} as any);
