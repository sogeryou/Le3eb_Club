import { afterAll, beforeAll, expect, it } from 'vitest';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';
import { isolatedApp } from '../helpers/isolatedApp.js';

let app: Awaited<ReturnType<typeof isolatedApp>>;
let token: string;
const placement = { companionId: 'local_cp_pubg', surface: 'home', position: 1 };

beforeAll(async () => {
  app = await isolatedApp();
  const login = await fetch(app.origin + '/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'buyer1@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD }),
  });
  expect(login.ok).toBe(true);
  token = (await login.json()).token;
}, 30_000);

afterAll(async () => { if (app) await app.stop(); });

function send(events: unknown[], bearer?: string) {
  return fetch(app.origin + '/api/exposure/batch', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json', 'X-Viewer-Id': 'someone-else',
      ...(bearer ? { Authorization: 'Bearer ' + bearer } : {}),
    },
    body: JSON.stringify({ events }),
  });
}

it('stores authenticated home impressions and distinguishes profile from booking clicks', async () => {
  expect((await send([{ ...placement, type: 'impression' }])).status).toBe(401);
  expect((await send([{ ...placement, position: 0, type: 'impression' }], token)).status).toBe(400);
  const response = await send([
    { ...placement, type: 'impression', ts: 1 },
    { ...placement, type: 'click', action: 'profile' },
    { ...placement, type: 'click', action: 'book' },
    { ...placement, companionId: 'missing', type: 'impression' },
  ], token);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ ok: true, accepted: 3 });
  const rows = app.state().exposureLogs;
  expect(rows).toHaveLength(3);
  expect(rows.map(({ viewerId, eventType, companionId, surface, position, action }) => ({
    viewerId, eventType, companionId, surface, position, action,
  }))).toEqual([
    { viewerId: 'local_buyer_1', eventType: 'impression', ...placement, action: undefined },
    { viewerId: 'local_buyer_1', eventType: 'click', ...placement, action: 'profile' },
    { viewerId: 'local_buyer_1', eventType: 'click', ...placement, action: 'book' },
  ]);
  expect(rows[0].createdAt).toBeGreaterThan(1);
});
