import express from 'express';
import request from 'supertest';
import { createHash, randomBytes } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import { registerWelcomeAuth } from '../../backend/routes/welcomeAuth';
import { verifyGoogleIdentity } from '../../backend/auth/googleIdentity';
import { MOBILE_AUTH_REDIRECT } from '../../shared/browserAuth';
import { hashEmailCode, localVerificationCodeStore } from '../../backend/auth/emailCode';
import type { AppContext } from '../../backend/app/context';
vi.mock('../../backend/auth/googleIdentity', () => ({ verifyGoogleIdentity: vi.fn() }));
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.clearAllMocks(); });
function fixture() {
  vi.stubEnv('GOOGLE_AUTH_CLIENT_ID', 'fixture-client'); vi.stubEnv('GOOGLE_AUTH_CLIENT_SECRET', 'fixture-secret');
  vi.stubEnv('GOOGLE_AUTH_REDIRECT_URI', 'https://fixture.invalid/api/auth/welcome/browser/callback');
  const user = { id: 'retained-user', email: 'fixture@local.invalid', googleSubject: 'fixture-subject', role: 'USER', accountStatus: 'ACTIVE' };
  const ctx = { users: [user], deviceBans: [], wallets: { 'retained-user': { balance: 10 } }, persistState: vi.fn(),
    sendError: (res: express.Response, status: number, code: string) => res.status(status).json({ error: { code } }) } as unknown as AppContext;
  const issue = vi.fn(async (account: typeof user & { deletion?: { requestId: string; executeAfter: number; anonymizedAt?: number } }) => {
    if (account.deletion) {
      return { kind: 'deletion' as const, cancellationToken: 'fixture-cancel-token', executeAfter: account.deletion.executeAfter };
    }
    if (account.accountStatus === 'FROZEN' || account.accountStatus === 'RISK_HOLD') {
      return { kind: 'deletion-request' as const, deletionToken: 'fixture-del-req-token', accountStatus: account.accountStatus };
    }
    return { token: 'fixture-session' };
  });
  const app = express(); app.use(express.json()); registerWelcomeAuth(app, ctx, issue);
  vi.mocked(verifyGoogleIdentity).mockResolvedValue({ subject: 'fixture-subject', email: user.email, authoritativeEmail: true });
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ id_token: 'fixture-identity' }) })));
  const web = async () => {
    const start = await request(app).post('/api/auth/welcome/google/start').send({});
    return request(app).post('/api/auth/welcome/google').send({ nonce: start.body.nonce, credential: 'fixture-identity' });
  };
  const browser = async () => {
    const verifier = randomBytes(32).toString('hex');
    const start = await request(app).post('/api/auth/welcome/browser/start').send({ provider: 'google', redirectUri: MOBILE_AUTH_REDIRECT,
      challenge: createHash('sha256').update(verifier).digest('hex') });
    const callback = await request(app).get('/api/auth/welcome/browser/callback').query({ state: start.body.state, code: 'fixture-provider-code' });
    return request(app).post('/api/auth/welcome/browser/result').send({ state: start.body.state, verifier, redirectUri: MOBILE_AUTH_REDIRECT,
      code: new URL(callback.headers.location).searchParams.get('code') });
  };
  return { app, user, ctx, issue, web, browser };
}
it.each(['web', 'browser'] as const)('%s Google sign-in requires the already-linked email to match and preserves data', async channel => {
  const f = fixture();
  vi.mocked(verifyGoogleIdentity).mockResolvedValueOnce({ subject: f.user.googleSubject, email: 'changed@local.invalid', authoritativeEmail: true });
  const rejected = await f[channel]();
  expect(rejected.status).toBe(409); expect(rejected.body.error.code).toBe('AUTH_GOOGLE_ALREADY_LINKED');
  expect(f.issue).not.toHaveBeenCalled(); expect(f.user.email).toBe('fixture@local.invalid');
  f.user.email = 'Fixture@Local.Invalid';
  expect((await f[channel]()).body.kind).toBe('session');
  expect(f.ctx.wallets[f.user.id].balance).toBe(10); expect(f.ctx.users).toHaveLength(1);
});
it.each(['web', 'browser'] as const)('%s Google sign-in routes pending deletion to restricted cancellation without issuing a normal session or linking', async channel => {
  const f = fixture(); const executeAfter = Date.now() + 60000;
  Object.assign(f.user, { deletion: { requestId: 'fixture-deletion', executeAfter }, accountStatus: 'ACTIVE' });
  const linkedRes = await f[channel]();
  expect(linkedRes.status).toBe(200);
  expect(linkedRes.body).toEqual({ kind: 'deletion', cancellationToken: 'fixture-cancel-token', executeAfter });
  expect(linkedRes.body.token).toBeUndefined();
  expect(linkedRes.body.session).toBeUndefined();

  // Unlinked subject matching the same email requires email proof first, then returns deletion without linking.
  vi.mocked(verifyGoogleIdentity).mockResolvedValueOnce({ subject: 'unlinked-subject', email: f.user.email, authoritativeEmail: true });
  const pending = await f[channel]();
  expect(pending.body.kind).toBe('confirm-google');
  await localVerificationCodeStore.create({ email: f.user.email, purpose: 'login', codeHash: hashEmailCode('654321'), ttlSec: 60 });
  const confirmed = await request(f.app).post('/api/auth/welcome/email').send({ email: f.user.email, code: '654321', googleTicket: pending.body.ticket });
  expect(confirmed.body).toEqual({ kind: 'deletion', cancellationToken: 'fixture-cancel-token', executeAfter });
  expect(f.user.googleSubject).toBe('fixture-subject'); expect(f.ctx.users).toHaveLength(1);
});
it('requires valid email proof before returning a deletion notice and never links or registers the cooling account', async () => {
  const f = fixture(); const executeAfter = Date.now() + 60000;
  Object.assign(f.user, { deletion: { requestId: 'fixture-deletion', executeAfter }, accountStatus: 'ACTIVE' });
  const login = () => request(f.app).post('/api/auth/welcome/email').send({ email: f.user.email, code: '123456' });
  expect((await login()).status).toBe(401);
  expect(f.issue).not.toHaveBeenCalled();
  await localVerificationCodeStore.create({ email: f.user.email, purpose: 'login', codeHash: hashEmailCode('123456'), ttlSec: 60 });
  const res = await login();
  expect(res.body).toEqual({ kind: 'deletion', cancellationToken: 'fixture-cancel-token', executeAfter });
  expect(res.body.session).toBeUndefined();
});
it.each(['web', 'browser'] as const)('%s Google sign-in retains same-email confirmation, restricts frozen accounts to deletion-request, and blocks anonymized accounts', async channel => {
  const f = fixture(); vi.mocked(verifyGoogleIdentity).mockResolvedValue({ subject: 'new-subject', email: f.user.email, authoritativeEmail: true });
  expect((await f[channel]()).body.kind).toBe('confirm-google');
  f.user.accountStatus = 'FROZEN';
  const frozenPending = await f[channel]();
  expect(frozenPending.body.kind).toBe('confirm-google');
  await localVerificationCodeStore.create({ email: f.user.email, purpose: 'login', codeHash: hashEmailCode('111222'), ttlSec: 60 });
  const frozenEmail = await request(f.app).post('/api/auth/welcome/email').send({ email: f.user.email, code: '111222', googleTicket: frozenPending.body.ticket });
  expect(frozenEmail.body).toEqual({ kind: 'deletion-request', deletionToken: 'fixture-del-req-token', accountStatus: 'FROZEN' });
  expect(f.user.googleSubject).toBe('fixture-subject');

  // Anonymized tombstone is strictly rejected with 403.
  Object.assign(f.user, { deletion: { requestId: 'done', executeAfter: 1, anonymizedAt: Date.now() } });
  expect((await f[channel]()).status).toBe(403);
});
it('keeps banned devices blocked even when the account has a pending deletion marker', async () => {
  const f = fixture();
  Object.assign(f.user, { deletion: { requestId: 'fixture-deletion' }, accountStatus: 'FROZEN' });
  f.ctx.deviceBans.push({ id: 'ban-1', deviceId: 'banned-device', reason: 'test', createdAt: Date.now(), createdBy: 'admin' });
  await localVerificationCodeStore.create({ email: f.user.email, purpose: 'login', codeHash: hashEmailCode('123456'), ttlSec: 60 });
  const emailRes = await request(f.app).post('/api/auth/welcome/email').send({ email: f.user.email, code: '123456', deviceId: 'banned-device' });
  expect(emailRes.status).toBe(403); expect(emailRes.body.error.code).toBe('AUTH_ACCOUNT_UNAVAILABLE');
  const start = await request(f.app).post('/api/auth/welcome/google/start').send({});
  const googleRes = await request(f.app).post('/api/auth/welcome/google').send({ nonce: start.body.nonce, credential: 'fixture-identity', deviceId: 'banned-device' });
  expect(googleRes.status).toBe(403); expect(googleRes.body.error.code).toBe('AUTH_ACCOUNT_UNAVAILABLE');
  expect(f.issue).not.toHaveBeenCalled();
});
