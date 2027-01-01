import { afterAll, beforeAll, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { isolatedApp } from '../helpers/isolatedApp';
import { MobileClient } from '../../mobile/src/lib/client';
import { deletionDeadline, loginDestination } from '../../mobile/src/lib/login-result';
import { buildMobileRegionSignals } from '../../mobile/src/lib/region-signals';
import type { AuthSession, DirectoryGame, PublicCompanion, WelcomeResult } from '../../shared/contracts';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';

let app: Awaited<ReturnType<typeof isolatedApp>>;
beforeAll(async () => { app = await isolatedApp({ client: true, env: { JWT_ACCESS_TTL_SEC: '5' } }); }, 25000);
afterAll(async () => { if (app) await app.stop(); });

const usedMailLines = new Set<string>();
async function readEmailCode(email: string, purpose: string) {
  let code: string | undefined;
  await expect.poll(() => {
    try {
      const line = readFileSync(path.join(app.root, 'logs/dev.log'), 'utf8')
        .split('\n')
        .reverse()
        .find(value => value.includes('auth_email_code') && value.includes(email) && !usedMailLines.has(value) && JSON.parse(value).purpose === purpose);
      if (line) {
        usedMailLines.add(line);
        code = JSON.parse(line).code;
      }
    } catch { /* logger is asynchronous */ }
    return code;
  }, { timeout: 5000 }).toMatch(/^\d{6}$/);
  return code!;
}

it('uses real discovery APIs, registers through email proof with #47 server placement, rotates a rejected access token and revokes on logout', async () => {
  let stored: string | null = null;
  const client = new MobileClient(app.origin, { get: async () => stored, set: async value => { stored = value; }, remove: async () => { stored = null; } });
  const games = await client.request<DirectoryGame[]>('/api/games?region=ar', { public: true });
  const companions = await client.request<PublicCompanion[]>('/api/companions?region=ar', { public: true });
  expect(games.some(game => game.id === 'pubg')).toBe(true);
  expect(companions.length).toBeGreaterThan(0);
  const detail = await client.request<PublicCompanion>('/api/companions/' + companions[0].id + '?region=ar', { public: true });
  expect(detail.id).toBe(companions[0].id);
  expect(Array.isArray(detail.services)).toBe(true);
  expect(Array.isArray(detail.reviews)).toBe(true);
  expect((await fetch(app.origin + games[0].imageUrl)).status).toBe(200);
  const email = 'mobile-fixture@local.le3eb.invalid';
  await client.request('/api/auth/email-code/send', { method: 'POST', public: true, body: { email, purpose: 'login' } });
  const code = await readEmailCode(email, 'login');
  const pending = await client.request<WelcomeResult>('/api/auth/welcome/email', { method: 'POST', public: true, body: { email, code } });
  expect(pending.kind).toBe('profile');
  if (pending.kind !== 'profile') throw new Error('Expected profile proof');
  // Invalid country code cannot bypass #47 registration schema.
  await expect(client.request<AuthSession>('/api/auth/welcome/complete', {
    method: 'POST', public: true, proof: pending.ticket,
    body: { username: 'Mobile Fixture', country: 'XX', birthDate: '2000-01-01', gender: 'F', genderConfirmed: true, useDefaultAvatar: true },
  })).rejects.toThrow('AUTH_PROFILE_INVALID');
  const session = await client.request<AuthSession>('/api/auth/welcome/complete', { method: 'POST', public: true, proof: pending.ticket,
    body: { username: 'Mobile Fixture', country: 'TR', birthDate: '2000-01-01', gender: 'F', genderConfirmed: true, useDefaultAvatar: true,
      regionSignals: buildMobileRegionSignals('ios', 'tr-TR', 'Europe/Istanbul') } });
  const createdUser = app.state().users.find((u: { id: string }) => u.id === session.user.id);
  expect(createdUser).toMatchObject({ country: 'TR', region: 'tr', regionReviewRequired: false });
  expect(createdUser.regionDecision?.source).toBe('registration');
  await client.accept(session);
  // #47 isolation: the newly placed 'tr' user does not see seeded 'ar' companions.
  expect(await client.request<PublicCompanion[]>('/api/companions')).toEqual([]);
  const original = JSON.parse(stored!);
  // Wait for natural expiry. Logout ends the whole login, so it cannot simulate an expired access JWT.
  await expect.poll(async () => (await fetch(app.origin + '/api/auth/session', {
    headers: { Authorization: 'Bearer ' + original.token },
  })).status, { interval: 250, timeout: 9000 }).toBe(401);
  const users = await Promise.all(Array.from({ length: 4 }, () => client.request<AuthSession['user']>('/api/auth/session')));
  expect(users.every(user => user.id === session.user.id)).toBe(true);
  const rotated = JSON.parse(stored!);
  expect(rotated.refreshToken).not.toBe(original.refreshToken);
  await client.logout();
  expect(stored).toBeNull();
  expect(client.user).toBeNull();
  const refreshed = await fetch(app.origin + '/api/auth/refresh', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken: rotated.refreshToken }) });
  expect(refreshed.status).toBe(401);
  await app.restart({ JWT_ACCESS_TTL_SEC: '900' });
}, 30000);

it('places mobile email registration with ZZ via #47 fallback + review and prioritizes banned devices', async () => {
  const post = async (url: string, body: unknown, token?: string) => fetch(app.origin + url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify(body),
  });
  const admin = await (await post('/api/auth/login', { email: 'admin@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD })).json();
  expect((await post('/api/admin/device-bans', { deviceId: 'mobile-banned-dev', reason: 'Risk device test' }, admin.token)).status).toBe(201);

  let stored: string | null = null;
  const client = new MobileClient(app.origin, { get: async () => stored, set: async value => { stored = value; }, remove: async () => { stored = null; } });
  const email = 'mobile-zz@local.le3eb.invalid';
  // Banned device is rejected immediately before sending email code.
  await expect(client.request('/api/auth/email-code/send', {
    method: 'POST', public: true, body: { email, purpose: 'login', deviceId: 'mobile-banned-dev' },
  })).rejects.toThrow('DEVICE_BANNED');

  await client.request('/api/auth/email-code/send', { method: 'POST', public: true, body: { email, purpose: 'login' } });
  const code = await readEmailCode(email, 'login');
  const pending = await client.request<WelcomeResult>('/api/auth/welcome/email', { method: 'POST', public: true, body: { email, code } });
  expect(pending.kind).toBe('profile');
  if (pending.kind !== 'profile') throw new Error('Expected profile proof');

  // Banned device cannot complete registration either.
  await expect(client.request<AuthSession>('/api/auth/welcome/complete', {
    method: 'POST', public: true, proof: pending.ticket,
    body: { username: 'ZZ Player', country: 'ZZ', birthDate: '2000-01-01', gender: 'M', genderConfirmed: true, useDefaultAvatar: true, deviceId: 'mobile-banned-dev' },
  })).rejects.toThrow('AUTH_ACCOUNT_UNAVAILABLE');

  // Completing with ZZ + neutral iOS signals falls back to default 'en' and queues ops review (never unplaced).
  const session = await client.request<AuthSession>('/api/auth/welcome/complete', {
    method: 'POST', public: true, proof: pending.ticket,
    body: { username: 'ZZ Player', country: 'ZZ', birthDate: '2000-01-01', gender: 'M', genderConfirmed: true, useDefaultAvatar: true,
      regionSignals: buildMobileRegionSignals('ios', 'en-US', 'UTC') },
  });
  const placed = app.state().users.find((u: { id: string }) => u.id === session.user.id);
  expect(placed).toMatchObject({ country: 'ZZ', region: 'en', regionReviewRequired: true });
  expect(placed.regionDecision?.reason).toBe('default-fallback-review');
}, 20000);

it('recognizes #46 deletion cooling-off on mobile email login without saving credentials and recovers after web cancellation', async () => {
  const call = (url: string, body?: unknown, token?: string) => fetch(app.origin + url, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let stored: string | null = null;
  const client = new MobileClient(app.origin, { get: async () => stored, set: async value => { stored = value; }, remove: async () => { stored = null; } });
  const email = 'mobile-cooling@local.le3eb.invalid';

  // 1. Register user via mobile welcome flow and store normal session.
  await client.request('/api/auth/email-code/send', { method: 'POST', public: true, body: { email, purpose: 'login' } });
  const regCode = await readEmailCode(email, 'login');
  const regPending = await client.request<WelcomeResult>('/api/auth/welcome/email', { method: 'POST', public: true, body: { email, code: regCode } });
  if (regPending.kind !== 'profile') throw new Error('Expected profile proof');
  const regSession = await client.request<AuthSession>('/api/auth/welcome/complete', {
    method: 'POST', public: true, proof: regPending.ticket,
    body: { username: 'Cooling Mobile', country: 'SA', birthDate: '1998-04-12', gender: 'M', genderConfirmed: true, useDefaultAvatar: true,
      regionSignals: buildMobileRegionSignals('android', 'ar-SA', 'Asia/Riyadh') },
  });
  await client.accept(regSession);
  expect(stored).not.toBeNull();

  // 2. Request account deletion (enters 7-day cooling-off period) and verify active mobile session is immediately revoked.
  const preview = await (await call('/api/account/deletion', undefined, regSession.token)).json();
  expect(preview.blocker).toBeNull();
  expect((await call('/api/account/deletion/code', {}, regSession.token)).status).toBe(200);
  const delCode = await readEmailCode(email, 'delete:' + regSession.user.id);
  expect((await call('/api/account/deletion', {
    code: delCode, confirmCoins: true, abandonDiamonds: true, diamondBalance: 0, assetRevision: preview.revision,
  }, regSession.token)).status).toBe(202);

  await expect(client.request('/api/auth/session')).rejects.toThrow();
  expect(stored).toBeNull();
  expect(client.user).toBeNull();

  // 3. Mobile email login recognizes cooling-off: returns kind 'deletion', never issues/stores a session.
  await app.restart(); // clear email code cooldown
  await client.request('/api/auth/email-code/send', { method: 'POST', public: true, body: { email, purpose: 'login' } });
  const coolingCode = await readEmailCode(email, 'login');
  const coolingResult = await client.request<WelcomeResult>('/api/auth/welcome/email', {
    method: 'POST', public: true, body: { email, code: coolingCode },
  });
  expect(coolingResult.kind).toBe('deletion');
  expect(loginDestination(coolingResult)).toBe('web');
  expect(deletionDeadline(coolingResult)).toBeTypeOf('number');
  expect('session' in coolingResult).toBe(false);
  expect('token' in coolingResult).toBe(false);
  expect(stored).toBeNull();
  expect(client.user).toBeNull();

  // 4. Web cancels deletion using the restricted cancellationToken.
  if (coolingResult.kind !== 'deletion' || !coolingResult.cancellationToken) throw new Error('Expected cancellation token');
  expect((await call('/api/account/deletion/cancel', {}, coolingResult.cancellationToken)).status).toBe(200);

  // 5. After web cancellation, mobile email login recovers cleanly and issues a normal session.
  await app.restart();
  await client.request('/api/auth/email-code/send', { method: 'POST', public: true, body: { email, purpose: 'login' } });
  const recoverCode = await readEmailCode(email, 'login');
  const recovered = await client.request<WelcomeResult>('/api/auth/welcome/email', {
    method: 'POST', public: true, body: { email, code: recoverCode },
  });
  expect(recovered.kind).toBe('session');
  if (recovered.kind !== 'session') throw new Error('Expected recovered session');
  await client.accept(recovered.session);
  expect((await client.request<AuthSession['user']>('/api/auth/session')).id).toBe(regSession.user.id);
}, 40000);

it('refuses refresh for a newly frozen account and after #51 password set while keeping administrator refresh available', async () => {
  const post = async (url: string, body: unknown, token?: string) => fetch(app.origin + url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(body) });
  const buyer = await (await post('/api/auth/login', { email: 'buyer2@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD })).json();
  const admin = await (await post('/api/auth/login', { email: 'admin@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD })).json();
  expect((await post('/api/admin/operations/users/' + buyer.user.id + '/account-status', { accountStatus: 'FROZEN' }, admin.token)).status).toBe(200);
  expect((await post('/api/auth/refresh', { refreshToken: buyer.refreshToken })).status).toBe(401);
  expect((await post('/api/auth/refresh', { refreshToken: buyer.refreshToken })).status).toBe(401);
  expect((await post('/api/auth/refresh', { refreshToken: admin.refreshToken })).status).toBe(200);

  // #51 password change bumps tokenEpoch and revokes older mobile refresh/access tokens.
  expect((await post('/api/admin/operations/users/' + buyer.user.id + '/account-status', { accountStatus: 'ACTIVE' }, admin.token)).status).toBe(200);
  const buyerSessionA = await (await post('/api/auth/login', { email: 'buyer2@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD })).json();
  const changed = await post('/api/auth/password/change', {
    currentPassword: LOCAL_SEED_PASSWORD, newPassword: 'NewPassword99', confirmPassword: 'NewPassword99',
  }, buyerSessionA.token);
  expect(changed.status).toBe(200);
  expect((await post('/api/auth/refresh', { refreshToken: buyerSessionA.refreshToken })).status).toBe(401);
}, 25000);
