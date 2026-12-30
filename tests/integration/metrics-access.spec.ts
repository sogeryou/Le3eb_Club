import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { isolatedApp, type IsolatedApp } from '../helpers/isolatedApp.js';

const TOKEN = 'metrics-token-for-tests-0123456789';
const get = (app: IsolatedApp, path: string, token?: string) =>
  fetch(app.origin + path, token === undefined ? undefined : { headers: { Authorization: 'Bearer ' + token } });

describe.sequential('metrics endpoint access', () => {
  let open: IsolatedApp;
  let closed: IsolatedApp;
  beforeAll(async () => {
    [open, closed] = await Promise.all([isolatedApp(), isolatedApp({ env: { METRICS_TOKEN: TOKEN } })]);
  }, 60000);
  afterAll(async () => { await Promise.all([open?.stop(), closed?.stop()]); });

  it('needs the token once one is configured, and leaves the health checks alone', async () => {
    expect((await get(closed, '/metrics')).status).toBe(401);
    expect((await get(closed, '/metrics', 'wrong-token')).status).toBe(401);
    const allowed = await get(closed, '/metrics', TOKEN);
    expect(allowed.status).toBe(200);
    expect(await allowed.text()).toContain('http_requests_total');
    for (const path of ['/healthz', '/ready']) expect((await get(closed, path)).status).toBe(200);
  }, 30000);

  it('stays open in a local run without a token', async () => {
    const res = await get(open, '/metrics');
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('http_requests_total');
    expect((await get(open, '/healthz')).status).toBe(200);
  }, 30000);
});
