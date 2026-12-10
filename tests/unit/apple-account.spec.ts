import express from 'express';
import request from 'supertest';
import { afterEach, expect, it, vi } from 'vitest';
import { registerWelcomeAuth } from '../../backend/routes/welcomeAuth';
import { localVerificationCodeStore, hashEmailCode } from '../../backend/auth/emailCode';
import { verifyAppleIdentity } from '../../backend/auth/appleIdentity';
import type { AppContext } from '../../backend/app/context';
vi.mock('../../backend/auth/appleIdentity', () => ({ verifyAppleIdentity: vi.fn() }));

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.clearAllMocks(); });
function fixture(subject = 'apple-user', existing = true) {
  vi.stubEnv('APPLE_AUTH_CLIENT_ID', 'club.le3eb.mobile');
  const user = { id: 'retained-id', email: 'existing@local.le3eb.invalid', username: 'Player', role: 'USER',
    accountStatus: 'ACTIVE', googleSubject: 'existing-google', appleSubject: undefined as string | undefined };
  const ctx = { users: existing ? [user] : [], wallets: { 'retained-id': { balance: 523 } }, deviceBans: [],
    persistState: vi.fn(), sendError: (res: express.Response, status: number, code: string) => res.status(status).json({ error: { code } }),
  } as unknown as AppContext;
  const issueSession = vi.fn(async (account: AppContext['users'][number]) => ({ token: 'session', refreshToken: 'refresh', user: { id: account.id } }));
  const app = express(); app.use(express.json()); registerWelcomeAuth(app, ctx, issueSession);
  vi.mocked(verifyAppleIdentity).mockResolvedValue({ subject, email: user.email });
  const apple = async () => {
    const start = await request(app).post('/api/auth/welcome/apple/start').send({});
    return request(app).post('/api/auth/welcome/apple').send({ credential: 'signed-token', nonce: start.body.nonce });
  };
  const emailCode = async () => {
    await localVerificationCodeStore.create({ email: user.email, purpose: 'login', codeHash: hashEmailCode('123456'), ttlSec: 300 });
  };
  return { app, ctx, user, issueSession, apple, emailCode };
}
it('requires email proof before linking Apple and preserves ID, Google binding and business data', async () => {
  const f = fixture();
  const result = await f.apple();
  expect(result.body.kind).toBe('confirm-apple');
  expect(f.user.appleSubject).toBeUndefined();
  expect(f.issueSession).not.toHaveBeenCalled();
  await f.emailCode();
  const linked = await request(f.app).post('/api/auth/welcome/email').send({ email: f.user.email, code: '123456', appleTicket: result.body.ticket });
  expect(linked.body).toMatchObject({ kind: 'session', session: { user: { id: 'retained-id' } } });
  expect(f.user.appleSubject).toBe('apple-user');
  expect(f.user.googleSubject).toBe('existing-google');
  expect(f.ctx.wallets['retained-id'].balance).toBe(523);
  expect(f.ctx.users).toHaveLength(1);
  expect((await request(f.app).post('/api/auth/welcome/email').send({ email: f.user.email, code: '123456', appleTicket: result.body.ticket })).status).toBe(401);
});
it('rejects replacing an existing Apple identity', async () => {
  const f = fixture('another-apple'); f.user.appleSubject = 'already-linked';
  const result = await f.apple(); await f.emailCode();
  const linked = await request(f.app).post('/api/auth/welcome/email').send({ email: f.user.email, code: '123456', appleTicket: result.body.ticket });
  expect(linked.status).toBe(409); expect(f.user.appleSubject).toBe('already-linked');
});
it('rejects an Apple subject claimed by another account after the email proof was issued', async () => {
  const f = fixture('racing-subject');
  const proof = await f.apple();
  expect(proof.body.kind).toBe('confirm-apple');
  f.ctx.users.push({ ...f.ctx.users[0], id: 'other-account', email: 'other@local.le3eb.invalid', appleSubject: 'racing-subject' });
  await f.emailCode();
  const linked = await request(f.app).post('/api/auth/welcome/email').send({ email: f.user.email, code: '123456', appleTicket: proof.body.ticket });
  expect(linked.status).toBe(409);
  expect(linked.body.error.code).toBe('AUTH_APPLE_ALREADY_LINKED');
  expect(f.user.appleSubject).toBeUndefined();
  expect(f.ctx.wallets['retained-id'].balance).toBe(523);
  expect(f.issueSession).not.toHaveBeenCalled();
});
it('logs a returning Apple subject into its original account without requiring email/name again', async () => {
  const f = fixture(); f.user.appleSubject = 'apple-user';
  vi.mocked(verifyAppleIdentity).mockResolvedValue({ subject: 'apple-user', email: undefined });
  expect((await f.apple()).body).toMatchObject({ kind: 'session', session: { user: { id: 'retained-id' } } });
});
it('rejects frozen accounts and replayed native nonces', async () => {
  const f = fixture(); f.user.accountStatus = 'FROZEN';
  const start = await request(f.app).post('/api/auth/welcome/apple/start').send({});
  const body = { credential: 'signed-token', nonce: start.body.nonce };
  expect((await request(f.app).post('/api/auth/welcome/apple').send(body)).status).toBe(403);
  expect((await request(f.app).post('/api/auth/welcome/apple').send(body)).status).toBe(401);
});
it('requires profile completion for new relay identities and rejects duplicate profile completion', async () => {
  const f = fixture('relay-subject', false);
  vi.mocked(verifyAppleIdentity).mockResolvedValue({ subject: 'relay-subject', email: 'hidden@privaterelay.appleid.com' });
  const proof = await f.apple(); expect(proof.body.kind).toBe('profile');
  const profile = { username: 'New Player', gender: 'F', country: 'TR', birthDate: '2000-01-01', genderConfirmed: true, useDefaultAvatar: true };
  const complete = () => request(f.app).post('/api/auth/welcome/complete').set('Authorization', 'Bearer ' + proof.body.ticket).send(profile);
  expect((await complete()).status).toBe(201);
  expect(f.ctx.users[0]).toMatchObject({ appleSubject: 'relay-subject', email: 'hidden@privaterelay.appleid.com' });
  expect((await complete()).status).toBe(401);
});
it('binds an Android Apple browser result to its initiating secret and consumes it once', async () => {
  const f = fixture();
  vi.stubEnv('APPLE_AUTH_SERVICE_ID', 'club.le3eb.web');
  vi.stubEnv('APPLE_AUTH_REDIRECT_URI', 'https://api.fixture.invalid/api/auth/welcome/browser/callback');
  const start = await request(f.app).post('/api/auth/welcome/browser/start').send({ provider: 'apple' });
  expect(start.status).toBe(200);
  const url = new URL(start.body.url);
  expect(url.origin).toBe('https://appleid.apple.com');
  expect(url.searchParams.get('response_mode')).toBe('form_post');
  const callback = await request(f.app).post('/api/auth/welcome/browser/callback').type('form').send({ state: start.body.state, id_token: 'signed-token' });
  expect(callback.status).toBe(303);
  expect(callback.headers.location).toBe('club.le3eb.mobile://oauth?state=' + start.body.state);
  expect(verifyAppleIdentity).toHaveBeenCalledWith('signed-token', 'club.le3eb.web', url.searchParams.get('nonce'));
  const exchange = (flowToken: string) => request(f.app).post('/api/auth/welcome/browser/result').send({ state: start.body.state, flowToken });
  expect((await exchange('a'.repeat(43))).status).toBe(401);
  expect((await exchange(start.body.flowToken)).body.kind).toBe('confirm-apple');
  expect((await exchange(start.body.flowToken)).status).toBe(401);
  expect((await request(f.app).post('/api/auth/welcome/browser/callback').type('form').send({ state: start.body.state, id_token: 'signed-token' })).status).toBe(401);
});
