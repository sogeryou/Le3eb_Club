import { defineConfig } from '@playwright/test';

// Evidence capture only; not part of `pnpm test:e2e`.
export default defineConfig({
  testDir: '.',
  testMatch: 'capture.spec.ts',
  timeout: 600_000,
  workers: 1,
  reporter: 'list',
});
