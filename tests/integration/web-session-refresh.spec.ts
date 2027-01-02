import { checkSessionLifecycle } from '../helpers/sessionLifecycle.js';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import jwt from 'jsonwebtoken';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';
import { isolatedApp, type IsolatedApp } from '../helpers/isolatedApp.js';

// Web sessions: the refresh token travels as an httpOnly cookie, the native app keeps the body form.
describe.sequential('web session refresh cookie', () => {
  let app: IsolatedApp;
  const NEW_PASSWORD = 'Changed-Le3eb-2026!x';
  type Options = { token?: string; origin?: string | null; cookie?: string; body?: unknown; headers?: Record<string, string> };
  /** `origin: null` is the native app (no Origin header); the default is the page's own origin. */
  const call = async (url: string, { token, origin, cookie, body = {}, headers }: Options = {}) => {
    const res = await fetch(app.origin + url, { method: 'POST', headers: {
      'Content-Type': 'application/json',
      ...(origin === null ? {} : { Origin: origin ?? app.origin }),
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
      ...headers,
    }, body: JSON.stringify(body) });
    const setCookie = res.headers.getSetCookie().find(value => value.startsWith('le3eb_rt=')) ?? '';
    return { status: res.status, body: await res.json().catch(() => null), setCookie, cookie: setCookie.split(';')[0] };
  };
  const signIn = (name: string, options: Options = {}, password = LOCAL_SEED_PASSWORD) =>
    call('/api/auth/login', { ...options, body: { email: name + '@local.le3eb.invalid', password, ...(options.body as object) } });
  const refresh = (cookie: string, options: Options = {}) => call('/api/auth/refresh', { cookie, ...options });
  const session = (token: string) => fetch(app.origin + '/api/auth/session', { headers: { Authorization: 'Bearer ' + token } }).then(r => r.status);

  beforeAll(async () => { app = await isolatedApp({ seeded: true }); }, 60000);
  afterAll(async () => { await app?.stop(); });

  it('gives a browser the refresh token only as an httpOnly, same-site cookie scoped to the auth routes', async () => {
    const web = await signIn('buyer1');
    expect(web.status).toBe(200);
    expect(web.body.token).toEqual(expect.any(String));
    expect(JSON.stringify(web.body)).not.toContain('refreshToken');
    expect(web.setCookie).toMatch(/^le3eb_rt=[A-Za-z0-9_-]{40,}; Max-Age=\d+; Path=\/api\/auth; Expires=[^;]+; HttpOnly; SameSite=Strict$/);
    // Nothing a page script can send changes that: extra fields, query strings and custom headers.
    for (const attempt of [
      await signIn('buyer1', { body: { client: 'app', platform: 'ios', refreshInBody: true } }),
      await signIn('buyer1', { headers: { 'X-Client': 'mobile', 'User-Agent': 'Le3eb/1 CFNetwork' } }),
      await call('/api/auth/login?client=app&refreshToken=1', { body: { email: 'buyer1@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD } }),
      // A request that carries only the browser's fetch metadata is still a browser.
      await signIn('buyer1', { origin: null, headers: { 'Sec-Fetch-Site': 'same-origin' } }),
    ]) {
      expect(attempt.status).toBe(200);
      expect(JSON.stringify(attempt.body)).not.toContain('refreshToken');
      expect(attempt.setCookie).toContain('HttpOnly');
    }
  }, 30000);

  it('keeps the body form for the native app, which sends no Origin', async () => {
    const native = await signIn('buyer2', { origin: null });
    expect(native.body.refreshToken).toEqual(expect.any(String));
    expect(native.setCookie).toBe('');
    const rotated = await call('/api/auth/refresh', { origin: null, body: { refreshToken: native.body.refreshToken } });
    expect(rotated.status).toBe(200);
    expect(rotated.body).toEqual({ token: expect.any(String), refreshToken: expect.any(String) });
    expect(rotated.setCookie).toBe('');
    expect((await call('/api/auth/refresh', { origin: null, body: { refreshToken: native.body.refreshToken } })).status).toBe(401);
    expect((await call('/api/auth/logout', { origin: null, token: rotated.body.token, body: { refreshToken: rotated.body.refreshToken } })).status).toBe(200);
    expect((await call('/api/auth/refresh', { origin: null, body: { refreshToken: rotated.body.refreshToken } })).status).toBe(401);
  }, 30000);

  it('ends the signed login even when logout carries no refresh credentials', async () => {
    const native = await signIn('buyer1', { origin: null });
    expect((await call('/api/auth/logout', { origin: null, token: native.body.token })).status).toBe(200);
    expect(await session(native.body.token)).toBe(401);
    expect((await call('/api/auth/refresh', { origin: null, body: { refreshToken: native.body.refreshToken } })).status).toBe(401);
  }, 30000);

  it('rotates the cookie once per use and refuses the cookie without an allowed Origin', async () => {
    const web = await signIn('buyer1');
    for (const origin of [null, 'https://evil.example', 'null', app.origin.replace('127.0.0.1', 'localhost') + '.evil.example']) {
      const refused = await refresh(web.cookie, { origin });
      expect(refused.status).toBe(403);
      expect(refused.body.error.code).toBe('AUTH_REFRESH_ORIGIN_REJECTED');
      expect(refused.setCookie).toBe('');
    }
    // A refused attempt does not consume the token.
    const first = await refresh(web.cookie);
    expect(first.status).toBe(200);
    expect(first.body).toEqual({ token: expect.any(String) });
    expect(first.cookie).not.toBe(web.cookie);
    expect(first.setCookie).toContain('HttpOnly');
    expect(await session(first.body.token)).toBe(200);
    const replay = await refresh(web.cookie);
    expect(replay.status).toBe(401);
    expect(replay.setCookie).toBe('');
    expect((await refresh(first.cookie, { origin: 'http://localhost:5173' })).status).toBe(200);
    expect((await refresh('', {})).status).toBe(401);
  }, 30000);

  it('spends a refresh token once however many requests present it at the same moment', async () => {
    for (const viaCookie of [false, true]) {
      const session = await signIn('buyer1', { origin: viaCookie ? undefined : null });
      const attempt = () => viaCookie ? refresh(session.cookie) : call('/api/auth/refresh', { origin: null, body: { refreshToken: session.body.refreshToken } });
      const results = await Promise.all(Array.from({ length: 12 }, attempt));
      expect(results.map(r => r.status).sort()).toEqual([200, ...Array(11).fill(401)]);
    }
  }, 30000);

  it('revokes the previous cookie when the same browser signs in again', async () => {
    const first = await signIn('buyer1');
    const second = await signIn('buyer1', { cookie: first.cookie });
    await expect.poll(async () => (await refresh(first.cookie)).status).toBe(401);
    expect((await refresh(second.cookie)).status).toBe(200);
  }, 30000);

  it('ends the session without writing a cookie on sign-out', async () => {
    const web = await signIn('buyer1');
    const out = await call('/api/auth/logout', { token: web.body.token, cookie: web.cookie });
    expect(out.status).toBe(200);
    // The answer never touches the cookie: it may reach the browser after a later sign-in.
    expect(out.setCookie).toBe('');
    expect((await refresh(web.cookie)).status).toBe(401);
    expect(await session(web.body.token)).toBe(401);
  }, 30000);

  it('never changes the cookie in an answer that issues no session', async () => {
    // A refused refresh, for a dead cookie and for a frozen account alike.
    const dead = await refresh('le3eb_rt=' + 'x'.repeat(43));
    expect(dead.status).toBe(401);
    expect(dead.setCookie).toBe('');
    const web = await signIn('buyer1');
    await call('/api/auth/logout', { token: web.body.token, cookie: web.cookie });
    const afterSignOut = await refresh(web.cookie);
    expect(afterSignOut.status).toBe(401);
    expect(afterSignOut.setCookie).toBe('');
  }, 30000);

  it('ends the session on sign-out even when the cookie it carries was renewed a moment earlier', async () => {
    // A renewal and the sign-out leave the browser together, both with the same cookie. The
    // renewal is handled first, so the sign-out arrives with a cookie that has just been replaced.
    const web = await signIn('buyer1');
    const renewed = await refresh(web.cookie);
    expect(renewed.status).toBe(200);
    const again = await refresh(renewed.cookie);
    expect(again.status).toBe(200);
    const out = await call('/api/auth/logout', { token: web.body.token, cookie: web.cookie });
    expect(out.status).toBe(200);
    expect((await refresh(again.cookie)).status).toBe(401);
    expect((await refresh(renewed.cookie)).status).toBe(401);
    // Another account's sign-out does not reach it through an old cookie of this one.
    const mine = await signIn('buyer1');
    const next = await refresh(mine.cookie);
    const other = await signIn('buyer2');
    expect((await call('/api/auth/logout', { token: other.body.token, cookie: mine.cookie })).status).toBe(200);
    expect((await refresh(next.cookie)).status).toBe(200);
    // The native app's sign-out ends a just-renewed token the same way.
    const native = await signIn('buyer2', { origin: null });
    const rotated = await call('/api/auth/refresh', { origin: null, body: { refreshToken: native.body.refreshToken } });
    await call('/api/auth/logout', { origin: null, token: native.body.token, body: { refreshToken: native.body.refreshToken } });
    expect((await call('/api/auth/refresh', { origin: null, body: { refreshToken: rotated.body.refreshToken } })).status).toBe(401);
  }, 30000);

  it('does not end the cookie for a sign-out that is not from its own account', async () => {
    // A tab still showing buyer 2 signs out after another tab signed in as buyer 1 in the same browser.
    const replaced = await signIn('buyer2');
    const replacement = await signIn('buyer1', { cookie: replaced.cookie });
    const stale = await call('/api/auth/logout', { token: replaced.body.token, cookie: replacement.cookie });
    expect(stale.status).toBe(401);
    expect(stale.setCookie).toBe('');
    expect((await refresh(replacement.cookie)).status).toBe(200);
    const earlier = await signIn('buyer2');
    const current = await signIn('buyer1');
    const out = await call('/api/auth/logout', { token: earlier.body.token, cookie: current.cookie });
    expect(out.status).toBe(200);
    expect(out.setCookie).toBe('');
    for (const token of ['not-a-token', jwt.sign({ sub: 'local_buyer_1', role: 'USER', jti: 'forged' }, 'some-other-secret')]) {
      const forged = await call('/api/auth/logout', { token, cookie: current.cookie });
      expect(forged.status).toBe(401);
      expect(forged.setCookie).toBe('');
    }
    expect((await refresh(current.cookie)).status).toBe(200);
  }, 30000);

  it('preserves active access across a memory restart without restoring ended or spent credentials', async () => {
    const ended = await signIn('buyer1');
    const replaced = await signIn('buyer1');
    const active = await signIn('buyer1', { cookie: replaced.cookie });
    expect((await call('/api/auth/logout', { token: ended.body.token, cookie: ended.cookie })).status).toBe(200);
    await app.restart();
    expect(await session(active.body.token)).toBe(200);
    for (const login of [ended, replaced]) {
      expect(await session(login.body.token)).toBe(401);
      expect(await session(login.body.legacyToken)).toBe(401);
    }
    const renewed = await refresh(active.cookie);
    expect(renewed.status).toBe(200);
    await app.restart();
    expect((await refresh(active.cookie)).status).toBe(401);
    expect((await refresh(renewed.cookie)).status).toBe(200);
  }, 30000);

  it('ends every earlier cookie on a password change and issues a new one to the browser that changed it', async () => {
    const other = await signIn('buyer1');
    const web = await signIn('buyer1');
    const changed = await call('/api/auth/password/change', { token: web.body.token, cookie: web.cookie,
      body: { currentPassword: LOCAL_SEED_PASSWORD, newPassword: NEW_PASSWORD, confirmPassword: NEW_PASSWORD } });
    expect(changed.status).toBe(200);
    expect(JSON.stringify(changed.body)).not.toContain('refreshToken');
    expect(changed.body.session.token).toEqual(expect.any(String));
    for (const stale of [web.cookie, other.cookie]) expect((await refresh(stale)).status).toBe(401);
    expect(await session(web.body.token)).toBe(401);
    expect((await refresh(changed.cookie)).status).toBe(200);
  }, 30000);

  it('refuses the cookie once the account is frozen, and after it is restored', async () => {
    const admin = await signIn('admin', { origin: null });
    const web = await signIn('buyer1', {}, NEW_PASSWORD);
    const status = (accountStatus: string) => call('/api/admin/operations/users/local_buyer_1/account-status',
      { origin: null, token: admin.body.token, body: { accountStatus, reason: 'Session refresh test' } });
    expect((await status('FROZEN')).status).toBe(200);
    const frozen = await refresh(web.cookie);
    expect(frozen.status).toBe(401);
    expect(frozen.setCookie).toBe('');
    expect(await session(web.body.token)).toBe(401);
    expect((await status('ACTIVE')).status).toBe(200);
    expect((await refresh(web.cookie)).status).toBe(401);
  }, 30000);

  it('refuses the cookie once account deletion has been requested', async () => {
    const web = await signIn('buyer2');
    const get = (url: string) => fetch(app.origin + url, { headers: { Authorization: 'Bearer ' + web.body.token } }).then(r => r.json());
    expect((await call('/api/account/deletion/code', { token: web.body.token })).status).toBe(200);
    let code = '';
    // The code is read from the log file, which is flushed a moment after the request is answered.
    await expect.poll(() => {
      try {
        const row = readFileSync(path.join(app.root, 'logs/dev.log'), 'utf8').split('\n').reverse()
          .find(line => line.includes('auth_email_code') && line.includes('buyer2@') && JSON.parse(line).purpose === 'delete:local_buyer_2');
        code = row ? JSON.parse(row).code : '';
      } catch { /* log flush */ }
      return code;
    }, { timeout: 10_000 }).toMatch(/^\d{6}$/);
    const preview = await get('/api/account/deletion');
    const requested = await call('/api/account/deletion', { token: web.body.token, body: {
      code, confirmCoins: true, abandonDiamonds: true, diamondBalance: preview.diamonds, assetRevision: preview.revision } });
    expect([200, 202]).toContain(requested.status);
    expect((await refresh(web.cookie)).status).toBe(401);
    // The access token issued before the request stops working at once, not at its expiry.
    expect(await session(web.body.token)).toBe(401);
    expect((await call('/api/orders', { token: web.body.token, body: { companionId: 'local_cp_pubg', quantity: 1, requestId: 'after-deletion' } })).status).toBe(401);
  }, 30000);
});
it('keeps independent sign-ins separate through logout and renewal', () => checkSessionLifecycle(), 60000);
