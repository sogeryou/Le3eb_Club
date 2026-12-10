import { afterAll, beforeAll, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { isolatedApp } from '../helpers/isolatedApp';
import { MobileClient } from '../../mobile/src/lib/client';
import type { AuthSession, DirectoryGame, PublicCompanion, WelcomeResult } from '../../shared/contracts';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';

let app: Awaited<ReturnType<typeof isolatedApp>>;
beforeAll(async () => { app = await isolatedApp({ client: true }); }, 25000);
afterAll(async () => { if (app) await app.stop(); });
it('uses real discovery APIs, registers through email proof, rotates a rejected access token and revokes on logout', async () => {
  let stored: string | null = null;
  const client = new MobileClient(app.origin, { get: async () => stored, set: async value => { stored = value; }, remove: async () => { stored = null; } });
  const games = await client.request<DirectoryGame[]>('/api/games', { public: true });
  const companions = await client.request<PublicCompanion[]>('/api/companions', { public: true });
  expect(games.some(game => game.id === 'pubg')).toBe(true);
  expect(companions.length).toBeGreaterThan(0);
  const detail = await client.request<PublicCompanion>('/api/companions/' + companions[0].id, { public: true });
  expect(detail.id).toBe(companions[0].id);
  expect(Array.isArray(detail.services)).toBe(true);
  expect(Array.isArray(detail.reviews)).toBe(true);
  expect((await fetch(app.origin + games[0].imageUrl)).status).toBe(200);
  const email = 'mobile-fixture@local.le3eb.invalid';
  await client.request('/api/auth/email-code/send', { method: 'POST', public: true, body: { email, purpose: 'login' } });
  let code: string | undefined;
  await expect.poll(() => {
    try { const line = readFileSync(path.join(app.root, 'logs/dev.log'), 'utf8').split('\n').find(value => value.includes('auth_email_code') && value.includes(email)); code = line && JSON.parse(line).code; } catch { /* logger is asynchronous */ }
    return code;
  }, { timeout: 5000 }).toMatch(/^\d{6}$/);
  const pending = await client.request<WelcomeResult>('/api/auth/welcome/email', { method: 'POST', public: true, body: { email, code } });
  expect(pending.kind).toBe('profile');
  if (pending.kind !== 'profile') throw new Error('Expected profile proof');
  const session = await client.request<AuthSession>('/api/auth/welcome/complete', { method: 'POST', public: true, proof: pending.ticket,
    body: { username: 'Mobile Fixture', country: 'TR', birthDate: '2000-01-01', gender: 'F', genderConfirmed: true, useDefaultAvatar: true } });
  await client.accept(session);
  const original = JSON.parse(stored!);
  const revoke = await fetch(app.origin + '/api/auth/logout', { method: 'POST', headers: { Authorization: 'Bearer ' + original.token, 'Content-Type': 'application/json' }, body: '{}' });
  expect(revoke.status).toBe(200);
  const users = await Promise.all(Array.from({ length: 4 }, () => client.request<AuthSession['user']>('/api/auth/session')));
  expect(users.every(user => user.id === session.user.id)).toBe(true);
  const rotated = JSON.parse(stored!);
  expect(rotated.refreshToken).not.toBe(original.refreshToken);
  await client.logout();
  expect(stored).toBeNull();
  expect(client.user).toBeNull();
  const refreshed = await fetch(app.origin + '/api/auth/refresh', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken: rotated.refreshToken }) });
  expect(refreshed.status).toBe(401);
}, 20000);
it('refuses refresh for a newly frozen account while keeping administrator refresh available', async () => {
  const post = async (url: string, body: unknown, token?: string) => fetch(app.origin + url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(body) });
  const buyer = await (await post('/api/auth/login', { email: 'buyer2@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD })).json();
  const admin = await (await post('/api/auth/login', { email: 'admin@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD })).json();
  expect((await post('/api/admin/operations/users/' + buyer.user.id + '/account-status', { accountStatus: 'FROZEN' }, admin.token)).status).toBe(200);
  expect((await post('/api/auth/refresh', { refreshToken: buyer.refreshToken })).status).toBe(401);
  expect((await post('/api/auth/refresh', { refreshToken: buyer.refreshToken })).status).toBe(401);
  expect((await post('/api/auth/refresh', { refreshToken: admin.refreshToken })).status).toBe(200);
}, 15000);
