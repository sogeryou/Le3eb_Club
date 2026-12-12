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
  const issueSession = vi.fn(async (account: AppContext['users'][number]) => {
    if (account.deletion) {
      return { kind: 'deletion' as const, cancellationToken: 'apple-cancel-token', executeAfter: account.deletion.executeAfter };
    }
    if (account.accountStatus === 'FROZEN' || account.accountStatus === 'RISK_HOLD') {
      return { kind: 'deletion-request' as const, deletionToken: 'apple-del-req-token', accountStatus: account.accountStatus };
    }
    return { token: 'session', refreshToken: 'refresh', user: { id: account.id } };
  });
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
it('restricts frozen accounts to deletion-request without linking, blocks anonymized/banned devices, and rejects replayed native nonces', async () => {
  const f = fixture(); f.user.accountStatus = 'FROZEN'; f.user.appleSubject = 'apple-user';
  const start = await request(f.app).post('/api/auth/welcome/apple/start').send({});
  const body = { credential: 'signed-token', nonce: start.body.nonce };
  const first = await request(f.app).post('/api/auth/welcome/apple').send(body);
  expect(first.status).toBe(200);
  expect(first.body).toEqual({ kind: 'deletion-request', deletionToken: 'apple-del-req-token', accountStatus: 'FROZEN' });
  expect(first.body.session).toBeUndefined();
  expect((await request(f.app).post('/api/auth/welcome/apple').send(body)).status).toBe(401);

  // Banned device is blocked with 403 immediately.
  f.ctx.deviceBans.push({ deviceId: 'banned-ios', reason: 'risk', createdAt: Date.now(), createdBy: 'admin' });
  const startBanned = await request(f.app).post('/api/auth/welcome/apple/start').send({});
  expect((await request(f.app).post('/api/auth/welcome/apple').send({ credential: 'signed-token', nonce: startBanned.body.nonce, deviceId: 'banned-ios' })).status).toBe(403);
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
