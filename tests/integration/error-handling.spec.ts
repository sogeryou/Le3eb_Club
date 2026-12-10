import { afterAll, beforeAll, expect, it } from 'vitest';
import { isolatedApp } from '../helpers/isolatedApp.js';

let app: Awaited<ReturnType<typeof isolatedApp>>;
beforeAll(async () => { app = await isolatedApp(); }, 30_000);
afterAll(async () => { if (app) await app.stop(); }, 10_000);

it('answers a malformed JSON body on an API route with the JSON error shape', async () => {
  const response = await fetch(app.origin + '/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"email":',
  });
  expect(response.status).toBe(400);
  expect(response.headers.get('content-type')).toContain('application/json');
  expect((await response.json()).error.code).toBe('INVALID_JSON');
});
