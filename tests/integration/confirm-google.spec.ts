import express from 'express';
import request from 'supertest';
import { beforeEach, expect, it, vi } from 'vitest';
import { registerWelcomeAuth } from '../../backend/routes/welcomeAuth.js';
import { hashEmailCode, localVerificationCodeStore } from '../../backend/auth/emailCode.js';
import type { AppContext } from '../../backend/app/context.js';
import { verifyGoogleIdentity } from '../../backend/auth/googleIdentity.js';
vi.mock('../../backend/auth/googleIdentity.js', () => ({ verifyGoogleIdentity: vi.fn() }));

beforeEach(() => { vi.stubEnv('GOOGLE_AUTH_CLIENT_ID', 'mock-client'); vi.stubEnv('NODE_ENV', 'test'); });
function fixture() {
  const users = [{ id: 'original-user', email: 'one@example.invalid', role: 'USER', accountStatus: 'ACTIVE' },
    { id: 'second-user', email: 'two@example.invalid', role: 'USER', accountStatus: 'ACTIVE' }];
  const wallets = { 'original-user': { balance: 150, userId: 'original-user' } };
  const orders = [{ id: 'existing-order', userId: 'original-user', totalPrice: 30 }];
  const persistState = vi.fn();
  const app = express(); app.use(express.json());
  registerWelcomeAuth(app, { users, wallets, orders, deviceBans: [], persistState,
    sendError: (res: express.Response, status: number, code: string) => res.status(status).json({ error: { code } }),
  } as unknown as AppContext, async user => { persistState(); return { user }; });
  const google = async (email: string) => {
    vi.mocked(verifyGoogleIdentity).mockResolvedValue({ subject: 'same-google', email, authoritativeEmail: true });
    const start = await request(app).post('/api/auth/welcome/google/start').send();
    return request(app).post('/api/auth/welcome/google').send({ credential: 'mock-google', nonce: start.body.nonce });
  };
  const confirm = async (email: string, ticket: string) => {
    // Mock mailbox delivery: create the same hashed one-time code the mail service stores.
    await localVerificationCodeStore.create({ email, purpose: 'login', codeHash: hashEmailCode('123456'), ttlSec: 300 });
    return request(app).post('/api/auth/welcome/email').send({ email, code: '123456', googleTicket: ticket });
  };
  return { app, users, wallets, orders, google, confirm, persistState };
}
it('requires email verification before linking an existing account and preserves its userId, wallet and orders', async () => {
  const f = fixture(); const before = JSON.stringify({ wallets: f.wallets, orders: f.orders });
  const pending = await f.google(f.users[0].email);
  expect(pending.status).toBe(200); expect(pending.body.kind).toBe('confirm-google');
  expect(f.users[0]).not.toHaveProperty('googleSubject');
  const invalid = await request(f.app).post('/api/auth/welcome/email').send({ email: f.users[0].email, code: '000000', googleTicket: pending.body.ticket });
  expect(invalid.status).toBe(401); expect(f.users[0]).not.toHaveProperty('googleSubject');
  const result = await f.confirm(f.users[0].email, pending.body.ticket);
  expect(result.status).toBe(200);
  expect(result.body.session.user).toMatchObject({ id: 'original-user', googleSubject: 'same-google' });
  expect(f.users).toHaveLength(2); expect(f.persistState).toHaveBeenCalled();
  expect(JSON.stringify({ wallets: f.wallets, orders: f.orders })).toBe(before);
});
it('rejects the same Google subject for a second email with 409 AUTH_GOOGLE_ALREADY_LINKED', async () => {
  const f = fixture();
  const first = await f.google(f.users[0].email);
  const second = await f.google(f.users[1].email);
  expect((await f.confirm(f.users[0].email, first.body.ticket)).status).toBe(200);
  const conflict = await f.confirm(f.users[1].email, second.body.ticket);
  expect(conflict.status).toBe(409); expect(conflict.body.error.code).toBe('AUTH_GOOGLE_ALREADY_LINKED');
  const repeated = await f.google(f.users[1].email);
  expect(repeated.status).toBe(409); expect(repeated.body.error.code).toBe('AUTH_GOOGLE_ALREADY_LINKED');
  expect(f.users[1]).not.toHaveProperty('googleSubject');
});
