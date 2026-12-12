import { afterAll, beforeAll, expect, it } from 'vitest';
import { generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import jwt from 'jsonwebtoken';
import { isolatedApp } from '../helpers/isolatedApp.js';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';

// Apple sign-in follows the Google rules: a linked subject logs in directly, an existing
// email needs an email code before the subject is linked, and a new email creates a profile.
const audience = 'club.le3eb.mobile.test';
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwks = JSON.stringify({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'apple-it', alg: 'RS256', use: 'sig' }] });
const stub = pathToFileURL(path.resolve('tests/helpers/appleKeysStub.mjs')).href;
let app: Awaited<ReturnType<typeof isolatedApp>>;
beforeAll(async () => {
  app = await isolatedApp({ env: { APPLE_AUTH_CLIENT_ID: audience, APPLE_TEST_JWKS: jwks, NODE_OPTIONS: `--import=${stub}` } });
}, 25000);
afterAll(async () => { if (app) await app.stop(); });

const call = async (route: string, body?: unknown, token?: string) => {
  const response = await fetch(app.origin + route, { method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify(body ?? {}) });
  return { status: response.status, body: await response.json() };
};
const appleToken = (nonce: string, sub: string, email?: string) => jwt.sign(
  { sub, nonce, ...(email ? { email, email_verified: 'true' } : {}) }, privateKey,
  { algorithm: 'RS256', keyid: 'apple-it', issuer: 'https://appleid.apple.com', audience, expiresIn: 300 });
const appleLogin = async (sub: string, email?: string, deviceId?: string) => {
  const { body: { nonce } } = await call('/api/auth/welcome/apple/start');
  return call('/api/auth/welcome/apple', { credential: appleToken(nonce, sub, email), nonce, ...(deviceId ? { deviceId } : {}) });
};
const usedMailLines = new Set<string>();
const emailCode = async (email: string, purpose = 'login') => {
  if (purpose === 'login') expect((await call('/api/auth/email-code/send', { email, purpose: 'login' })).status).toBe(200);
  let code: string | undefined;
  await expect.poll(() => {
    try {
      const entry = readFileSync(path.join(app.root, 'logs/dev.log'), 'utf8').split('\n').reverse()
        .find(line => line.includes('auth_email_code') && line.includes(email) && !usedMailLines.has(line) && JSON.parse(line).purpose === purpose);
      if (entry) { usedMailLines.add(entry); code = JSON.parse(entry).code; }
    } catch { /* logger is asynchronous */ }
    return code;
  }, { timeout: 5000 }).toMatch(/^\d{6}$/);
  return code!;
};

it('rejects a replayed nonce, a wrong nonce and a token without email for an unknown subject', async () => {
  const { body: { nonce } } = await call('/api/auth/welcome/apple/start');
  expect((await call('/api/auth/welcome/apple', { credential: appleToken('other-nonce', 'apple-x'), nonce })).body.error.code).toBe('AUTH_APPLE_INVALID');
  const first = await call('/api/auth/welcome/apple', { credential: appleToken(nonce, 'apple-x'), nonce });
  expect(first).toMatchObject({ status: 422, body: { error: { code: 'AUTH_EMAIL_REQUIRED' } } });
  expect((await call('/api/auth/welcome/apple', { credential: appleToken(nonce, 'apple-x'), nonce })).status).toBe(401);
});

it('links an existing email account only after the email code, keeping its user id', async () => {
  const email = 'buyer1@local.le3eb.invalid';
  const pending = await appleLogin('apple-buyer-1', email);
  expect(pending).toMatchObject({ status: 200, body: { kind: 'confirm-apple', email } });
  expect(pending.body.session).toBeUndefined();
  const code = await emailCode(email);
  // A ticket is bound to its email: it cannot link the subject to another account.
  expect((await call('/api/auth/welcome/email', { email: 'buyer2@local.le3eb.invalid', code, appleTicket: pending.body.ticket })).status).toBe(401);
  const linked = await call('/api/auth/welcome/email', { email, code, appleTicket: pending.body.ticket });
  expect(linked).toMatchObject({ status: 200, body: { kind: 'session', session: { user: { id: 'local_buyer_1' } } } });
  expect((await call('/api/auth/welcome/email', { email, code, appleTicket: pending.body.ticket })).status).toBe(401);
  // Apple omits the email on later sign-ins; the stored subject is enough.
  const again = await appleLogin('apple-buyer-1');
  expect(again).toMatchObject({ status: 200, body: { kind: 'session', session: { user: { id: 'local_buyer_1' } } } });
  const refreshed = await call('/api/auth/refresh', { refreshToken: again.body.session.refreshToken });
  expect(refreshed.status).toBe(200);
  expect(refreshed.body.refreshToken).not.toBe(again.body.session.refreshToken);
});

it('creates a new account for a new verified Apple email through the profile step', async () => {
  const email = 'relay-new@privaterelay.appleid.com';
  const pending = await appleLogin('apple-new-1', email);
  expect(pending).toMatchObject({ status: 200, body: { kind: 'profile', email } });
  const created = await call('/api/auth/welcome/complete', { username: 'Apple Player', gender: 'F', country: 'TR',
    birthDate: '1999-05-05', genderConfirmed: true, useDefaultAvatar: true }, pending.body.ticket);
  expect(created).toMatchObject({ status: 201, body: { user: { email } } });
  const again = await appleLogin('apple-new-1');
  expect(again.body.session.user.id).toBe(created.body.user.id);
  await expect.poll(() => app.state().users.find((user: { email: string }) => user.email === email)?.appleSubject).toBe('apple-new-1');
});
it('rejects a different subject for an already Apple-linked email without changing the account', async () => {
  const email = 'apple-conflict@privaterelay.appleid.com';
  const original = await appleLogin('apple-original-binding', email);
  const created = await call('/api/auth/welcome/complete', { username: 'Conflict Fixture', gender: 'M', country: 'SA',
    birthDate: '1999-05-05', genderConfirmed: true, useDefaultAvatar: true }, original.body.ticket);
  expect(created.status).toBe(201);
  const pending = await appleLogin('apple-different-binding', email);
  expect(pending.body.kind).toBe('confirm-apple');
  const code = await emailCode(email);
  const conflict = await call('/api/auth/welcome/email', { email, code, appleTicket: pending.body.ticket });
  expect(conflict).toMatchObject({ status: 409, body: { error: { code: 'AUTH_APPLE_ALREADY_LINKED' } } });
  expect((await appleLogin('apple-original-binding')).body.session.user.id).toBe(created.body.user.id);
  const accounts = app.state().users.filter((user: { email: string }) => user.email === email);
  expect(accounts).toHaveLength(1);
  expect(accounts[0].appleSubject).toBe('apple-original-binding');
  expect(accounts[0]).toMatchObject({ country: 'SA', region: 'ar', regionReviewRequired: false });
});

it('places Apple registrations via #47 ZZ fallback, blocks banned devices first, and recognizes #46 cooling-off with web cancellation recovery', async () => {
  const email = 'apple-cooling@privaterelay.appleid.com';
  const pending = await appleLogin('apple-cooling-sub', email);
  expect(pending).toMatchObject({ status: 200, body: { kind: 'profile', email } });

  // #47 server-side placement with ZZ + neutral iOS signals -> default 'en' + review queue.
  const created = await call('/api/auth/welcome/complete', {
    username: 'Apple Cooling', gender: 'M', country: 'ZZ', birthDate: '1997-08-19', genderConfirmed: true, useDefaultAvatar: true,
    regionSignals: { platform: 'ios', systemLanguage: 'en-US', timezone: 'UTC' },
  }, pending.body.ticket);
  expect(created.status).toBe(201);
  const createdUser = app.state().users.find((u: { email: string }) => u.email === email);
  expect(createdUser).toMatchObject({ country: 'ZZ', region: 'en', regionReviewRequired: true, appleSubject: 'apple-cooling-sub' });
  expect(createdUser.regionDecision?.reason).toBe('default-fallback-review');

  // Request deletion -> enters #46 7-day cooling-off.
  const previewRes = await fetch(app.origin + '/api/account/deletion', { headers: { Authorization: 'Bearer ' + created.body.token } });
  const preview = await previewRes.json();
  expect(preview.blocker).toBeNull();
  expect((await call('/api/account/deletion/code', {}, created.body.token)).status).toBe(200);
  const delCode = await emailCode(email, 'delete:' + created.body.user.id);
  expect((await call('/api/account/deletion', {
    code: delCode, confirmCoins: true, abandonDiamonds: true, diamondBalance: 0, assetRevision: preview.revision,
  }, created.body.token)).status).toBe(202);

  // Banned device is still blocked with 403 even during cooling-off.
  const admin = await call('/api/auth/login', { email: 'admin@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD });
  expect((await call('/api/admin/device-bans', { deviceId: 'apple-banned-dev', reason: 'Risk test' }, admin.body.token)).status).toBe(201);
  const banned = await appleLogin('apple-cooling-sub', undefined, 'apple-banned-dev');
  expect(banned).toMatchObject({ status: 403, body: { error: { code: 'AUTH_ACCOUNT_UNAVAILABLE' } } });

  // Normal Apple sign-in recognizes cooling-off: returns kind 'deletion' with NO normal session.
  const cooling = await appleLogin('apple-cooling-sub');
  expect(cooling.status).toBe(200);
  expect(cooling.body.kind).toBe('deletion');
  expect(cooling.body.executeAfter).toBeTypeOf('number');
  expect(cooling.body.cancellationToken).toBeTypeOf('string');
  expect(cooling.body.token).toBeUndefined();
  expect(cooling.body.session).toBeUndefined();

  // Unlinked Apple subject matching the cooling email requires email proof and returns kind 'deletion' without linking.
  const unlinked = await appleLogin('apple-unlinked-cooling', email);
  expect(unlinked).toMatchObject({ status: 200, body: { kind: 'confirm-apple', email } });
  const confirmCode = await emailCode(email, 'login');
  const confirmed = await call('/api/auth/welcome/email', { email, code: confirmCode, appleTicket: unlinked.body.ticket });
  expect(confirmed).toMatchObject({ status: 200, body: { kind: 'deletion' } });
  expect(confirmed.body.session).toBeUndefined();
  expect(app.state().users.find((u: { email: string }) => u.email === email).appleSubject).toBe('apple-cooling-sub');

  // Web cancels deletion -> Apple sign-in recovers cleanly with original user ID.
  expect((await call('/api/account/deletion/cancel', {}, cooling.body.cancellationToken)).status).toBe(200);
  const recovered = await appleLogin('apple-cooling-sub');
  expect(recovered).toMatchObject({ status: 200, body: { kind: 'session', session: { user: { id: created.body.user.id } } } });
}, 30000);
