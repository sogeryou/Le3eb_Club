import { describe, expect, it } from 'vitest';
import { isolatedApp } from '../helpers/isolatedApp.js';

describe.skipIf(!process.env.PG_READY_TEST_URL)('HTTP readiness with real PG', () => {
  it('reports reachable PG as healthy', async () => {
    const app = await isolatedApp({ seeded: false, databaseUrl: process.env.PG_READY_TEST_URL });
    try {
      const response = await fetch(app.origin + '/ready');
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ ok: true, pg: true });
    } finally { await app.stop(); }
  }, 30_000);
  it('reports unreachable PG as HTTP 503 while liveness stays healthy', async () => {
    const app = await isolatedApp({ seeded: false, databaseUrl: 'postgresql://test:test@127.0.0.1:1/absent' });
    try {
      const response = await fetch(app.origin + '/ready');
      expect(response.status).toBe(503);
      expect(await response.json()).toMatchObject({ ok: false, pg: false });
      expect((await fetch(app.origin + '/healthz')).status).toBe(200);
    } finally { await app.stop(); }
  }, 30_000);
});
