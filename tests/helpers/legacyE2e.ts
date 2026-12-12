import { test as base } from '@playwright/test';
import { isolatedApp } from './isolatedApp';

/**
 * Admin account for the legacy browser specs. These specs were written against
 * an empty store with the development demo seed: demo@le3eb.club / demo123 as
 * the only buyer, plus an admin from ADMIN_EMAIL. The fixture recreates that
 * on a disposable server for each test.
 */
export const LEGACY_ADMIN = { email: 'e2e-admin@local.invalid', password: 'e2e-admin-local-only-2026' };
export const DEMO_BUYER = { email: 'demo@le3eb.club', password: 'demo123' };

type LegacyFixtures = { app: Awaited<ReturnType<typeof isolatedApp>> };

/** Playwright test whose page, request and baseURL point at a fresh disposable server. */
export const test = base.extend<LegacyFixtures & { appEnv: NodeJS.ProcessEnv }>({
  // These legacy scenarios explicitly exercise Arabic; the product default is English.
  locale: 'ar-SA',
  appEnv: [{}, { option: true }],
  app: async ({ appEnv }, provide) => {
    const app = await isolatedApp({
      client: true, seeded: false, demoFlag: 'unset',
      env: { ALLOW_DEMO_SEED: 'true', ADMIN_EMAIL: LEGACY_ADMIN.email, ADMIN_PASSWORD: LEGACY_ADMIN.password, ...appEnv },
    });
    try { await provide(app); } finally { await app.stop(); }
  },
  baseURL: async ({ app }, provide) => { await provide(app.origin); },
});

// Public API assertions in these legacy journeys intentionally preview the Arabic ecosystem.
test.use({ extraHTTPHeaders: { 'Accept-Language': 'ar' } });

export { expect } from '@playwright/test';
