import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  // Use Playwright's bundled Chromium, not channel: 'chrome'. Branded Chrome starts
  // crashpad and GoogleUpdater, which outlive the browser while holding its
  // stderr pipe, so the worker waits 5 minutes at shutdown and the run fails.
  // CI runners start cold: the first disposable app pays tsx/Vite warm-up and
  // can exceed the per-test timeout under parallel load. One worker plus one
  // retry keeps the gate stable; a retried pass is still reported as flaky.
  workers: process.env.CI ? 1 : undefined,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://127.0.0.1:3000',
    viewport: { width: 375, height: 812 },
    trace: process.env.CI ? 'retain-on-failure' : 'off',
    screenshot: process.env.CI ? 'only-on-failure' : 'off',
  },
});
