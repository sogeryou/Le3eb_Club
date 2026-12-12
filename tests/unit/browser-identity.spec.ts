import express from 'express';
import request from 'supertest';
import { createHash, randomBytes } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import { registerBrowserIdentity } from '../../backend/routes/browserIdentity';
import { verifyAppleIdentity } from '../../backend/auth/appleIdentity';
import { MOBILE_AUTH_REDIRECT } from '../../shared/browserAuth';
import type { AppContext } from '../../backend/app/context';
vi.mock('../../backend/auth/appleIdentity', () => ({ verifyAppleIdentity: vi.fn() }));
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); vi.clearAllMocks(); });

function fixture() {
  vi.stubEnv('APPLE_AUTH_SERVICE_ID', 'fixture.service');
  vi.stubEnv('APPLE_AUTH_REDIRECT_URI', 'https://fixture.invalid/api/auth/welcome/browser/callback');
  vi.mocked(verifyAppleIdentity).mockResolvedValue({ subject: 'fixture-subject' });
  const app = express(); app.use(express.json());
  const finish = vi.fn(async (res: express.Response) => res.json({ kind: 'session', session: { token: 'fixture-only' } }));
  registerBrowserIdentity(app, { sendError: (res: express.Response, status: number, code: string) => res.status(status).json({ error: { code } }) } as AppContext, finish);
  const verifier = randomBytes(32).toString('hex');
  const body = { provider: 'apple', redirectUri: MOBILE_AUTH_REDIRECT,
    challenge: createHash('sha256').update(verifier).digest('hex') };
  const start = () => request(app).post('/api/auth/welcome/browser/start').send(body);
  const callback = (state: string) => request(app).post('/api/auth/welcome/browser/callback').type('form').send({ state, id_token: 'fixture-signed-identity' });
  const exchange = (body: object) => request(app).post('/api/auth/welcome/browser/result').send(body);
  const completed = async () => {
    const started = await start(); const returned = await callback(started.body.state);
    const url = new URL(returned.headers.location);
    return { started, returned, proof: { state: started.body.state, code: url.searchParams.get('code'), verifier, redirectUri: MOBILE_AUTH_REDIRECT } };
  };
  return { app, body, start, callback, exchange, completed, finish };
}
it('requires an app challenge and exact allowlisted destination before starting', async () => {
  const f = fixture();
  for (const body of [{ provider: 'apple' }, { ...f.body, challenge: undefined }, { ...f.body, redirectUri: 'https://fixture.invalid/' },
    { ...f.body, redirectUri: MOBILE_AUTH_REDIRECT + '/extra' }]) {
    expect((await request(f.app).post('/api/auth/welcome/browser/start').send(body)).status).toBe(422);
  }
});
it('returns only state and a 60-second one-time code in the callback and never permits result polling', async () => {
  const f = fixture(); const { started, returned, proof } = await f.completed();
  expect(Object.keys(started.body).sort()).toEqual(['state', 'url']);
  const providerUrl = new URL(started.body.url);
  expect(providerUrl.origin).toBe('https://appleid.apple.com');
  expect(providerUrl.searchParams.get('response_mode')).toBe('form_post');
  expect(verifyAppleIdentity).toHaveBeenCalledWith('fixture-signed-identity', 'fixture.service', providerUrl.searchParams.get('nonce'));
  expect(returned.status).toBe(303);
  expect(returned.headers['cache-control']).toBe('no-store');
  expect(returned.headers['referrer-policy']).toBe('no-referrer');
  expect([...new URL(returned.headers.location).searchParams.keys()].sort()).toEqual(['code', 'state']);
  expect(JSON.stringify(returned.body)).not.toContain('fixture-only');
  for (const field of ['state', 'code', 'verifier', 'redirectUri'] as const) {
    expect((await f.exchange({ ...proof, [field]: undefined })).status).toBe(422);
  }
  expect((await request(f.app).get('/api/auth/welcome/browser/result').query({ state: proof.state })).status).toBe(404);
  expect(f.finish).not.toHaveBeenCalled();
  expect((await f.exchange(proof)).body.kind).toBe('session');
  expect((await f.exchange(proof)).status).toBe(401);
  expect((await f.callback(proof.state)).status).toBe(401);
  expect(f.finish).toHaveBeenCalledTimes(1);
});
it('rejects mismatched transaction, code, verifier and destination without issuing a session', async () => {
  const f = fixture(); const first = await f.completed(); const second = await f.completed();
  for (const proof of [{ ...first.proof, state: second.proof.state }, { ...first.proof, code: second.proof.code },
    { ...first.proof, verifier: 'b'.repeat(64) }, { ...first.proof, redirectUri: 'club.le3eb.mobile://other' }]) {
    expect((await f.exchange(proof)).status).toBeGreaterThanOrEqual(400);
  }
  expect(f.finish).not.toHaveBeenCalled();
  const results = await Promise.all([f.exchange(first.proof), f.exchange(first.proof)]);
  expect(results.map(result => result.status).sort()).toEqual([200, 401]);
  expect(f.finish).toHaveBeenCalledTimes(1);
});
it('rejects unknown state, unfinished exchanges, expired transactions and expired callback codes', async () => {
  const f = fixture(); const now = Date.now();
  expect((await f.callback('a'.repeat(43))).status).toBe(401);
  const pending = await f.start();
  expect((await f.exchange({ state: pending.body.state, code: 'a'.repeat(43), verifier: 'a'.repeat(64), redirectUri: MOBILE_AUTH_REDIRECT })).status).toBe(401);
  const completed = await f.completed();
  const clock = vi.spyOn(Date, 'now').mockReturnValue(now + 61_000);
  expect((await f.exchange(completed.proof)).status).toBe(401);
  clock.mockReturnValue(now + 601_000);
  expect((await f.callback(pending.body.state)).status).toBe(401);
  expect(f.finish).not.toHaveBeenCalled();
});
it('never issues a session for provider failure', async () => {
  const f = fixture(); vi.mocked(verifyAppleIdentity).mockRejectedValueOnce(Error('fixture rejection'));
  const { proof } = await f.completed();
  expect((await f.exchange(proof)).body.error.code).toBe('AUTH_PROVIDER_FAILED');
  expect((await f.exchange(proof)).status).toBe(401);
  expect(f.finish).not.toHaveBeenCalled();
});
