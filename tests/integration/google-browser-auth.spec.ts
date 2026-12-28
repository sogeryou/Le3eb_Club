import { afterAll, beforeAll, expect, it } from 'vitest';
import { createHash, generateKeyPairSync, randomBytes } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import jwt from 'jsonwebtoken';
import { isolatedApp } from '../helpers/isolatedApp.js';
import { MOBILE_AUTH_REDIRECT } from '../../shared/browserAuth.js';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';

const clientId = 'google-browser-it.apps.googleusercontent.com';
const clientSecret = 'google-browser-it-secret';
const redirectUri = 'https://fixture.invalid/api/auth/welcome/browser/callback';
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwks = JSON.stringify({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'google-it', alg: 'RS256', use: 'sig' }] });
const stubPreload = pathToFileURL(path.resolve('tests/helpers/googleOAuthStub.mjs')).href;

type TokenScenario = {
  expectedChallenge: string;
  idToken: string;
};
const scenarios = new Map<string, TokenScenario>();
let stubServer: Server;
let stubOrigin = '';
let app: Awaited<ReturnType<typeof isolatedApp>>;
let peerApp: Awaited<ReturnType<typeof isolatedApp>>;

const base64UrlSha256 = (value: string) => createHash('sha256').update(value).digest('base64url');
const hexSha256 = (value: string) => createHash('sha256').update(value).digest('hex');

const signGoogleToken = (nonce: string, claims: Record<string, unknown>) => jwt.sign(
  { nonce, email_verified: true, ...claims },
  privateKey,
  { algorithm: 'RS256', keyid: 'google-it', issuer: 'https://accounts.google.com', audience: clientId, expiresIn: 300 },
);

beforeAll(async () => {
  stubServer = createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/certs') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300' });
      res.end(jwks);
      return;
    }
    if (req.method === 'POST' && req.url === '/token') {
      const chunks: Buffer[] = [];
      req.on('data', chunk => chunks.push(chunk));
      req.on('end', () => {
        const params = new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
        const code = params.get('code') ?? '';
        const scenario = scenarios.get(code);
        const verifier = params.get('code_verifier') ?? '';
        if (!scenario || params.get('grant_type') !== 'authorization_code' || params.get('client_id') !== clientId ||
            params.get('client_secret') !== clientSecret || params.get('redirect_uri') !== redirectUri ||
            base64UrlSha256(verifier) !== scenario.expectedChallenge) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'invalid_grant' }));
          return;
        }
        scenarios.delete(code);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ id_token: scenario.idToken }));
      });
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise<void>(resolve => stubServer.listen(0, '127.0.0.1', resolve));
  const address = stubServer.address();
  if (!address || typeof address === 'string') throw new Error('Stub server failed to bind');
  stubOrigin = `http://127.0.0.1:${address.port}`;

  const sharedEnv = {
    GOOGLE_AUTH_CLIENT_ID: clientId,
    GOOGLE_AUTH_CLIENT_SECRET: clientSecret,
    GOOGLE_AUTH_REDIRECT_URI: redirectUri,
    GOOGLE_TEST_STUB_ORIGIN: stubOrigin,
    NODE_OPTIONS: `--import=${stubPreload}`,
  };
  app = await isolatedApp({ env: sharedEnv });
  peerApp = await isolatedApp({ seeded: false, env: sharedEnv });
}, 30000);

afterAll(async () => {
  await Promise.all([app?.stop(), peerApp?.stop()]);
  if (stubServer) await new Promise<void>(resolve => stubServer.close(() => resolve()));
});

const postJson = async (origin: string, route: string, body?: unknown, token?: string) => {
  const response = await fetch(origin + route, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify(body ?? {}),
  });
  return { status: response.status, body: await response.json() };
};

const runGoogleBrowserCallback = async (origin: string, claims: Record<string, unknown>) => {
  const verifier = randomBytes(32).toString('hex');
  const started = await postJson(origin, '/api/auth/welcome/browser/start', {
    provider: 'google',
    challenge: hexSha256(verifier),
    redirectUri: MOBILE_AUTH_REDIRECT,
  });
  expect(started.status).toBe(200);
  const authUrl = new URL(started.body.url);
  const nonce = authUrl.searchParams.get('nonce')!;
  const codeChallenge = authUrl.searchParams.get('code_challenge')!;
  const providerCode = 'google-code-' + randomBytes(8).toString('hex');
  scenarios.set(providerCode, { expectedChallenge: codeChallenge, idToken: signGoogleToken(nonce, claims) });
  const callback = await fetch(
    `${origin}/api/auth/welcome/browser/callback?${new URLSearchParams({ state: started.body.state, code: providerCode })}`,
    { redirect: 'manual' },
  );
  const location = callback.headers.get('location') ?? '';
  const callbackUrl = new URL(location);
  return {
    started,
    callback,
    location,
    proof: {
      state: started.body.state as string,
      code: callbackUrl.searchParams.get('code') ?? '',
      verifier,
      redirectUri: MOBILE_AUTH_REDIRECT,
    },
  };
};

const readEmailCode = async (email: string, purpose = 'login', token?: string) => {
  expect((await postJson(app.origin, '/api/auth/email-code/send', { email, purpose }, token)).status).toBe(200);
  let code: string | undefined;
  await expect.poll(() => {
    try {
      const entry = readFileSync(path.join(app.root, 'logs/dev.log'), 'utf8').split('\n')
        .findLast(line => line.includes('auth_email_code') && line.includes(email) && JSON.parse(line).purpose === purpose);
      code = entry && JSON.parse(entry).code;
    } catch { /* logger is asynchronous */ }
    return code;
  }, { timeout: 5000 }).toMatch(/^\d{6}$/);
  return code!;
};

it('returns no session in callback redirects and rejects wrong, replayed, wrong-verifier and cross-instance codes', async () => {
  const flow = await runGoogleBrowserCallback(app.origin, { sub: 'google-proof-user', email: 'proof-user@gmail.com' });
  expect(flow.callback.status).toBe(303);
  expect(flow.callback.headers.get('cache-control')).toBe('no-store');
  expect(flow.callback.headers.get('referrer-policy')).toBe('no-referrer');
  const redirectUrl = new URL(flow.location);
  expect(redirectUrl.protocol + '//' + redirectUrl.host + redirectUrl.pathname).toBe(MOBILE_AUTH_REDIRECT);
  expect([...redirectUrl.searchParams.keys()].sort()).toEqual(['code', 'state']);
  expect(flow.location).not.toMatch(/token|session|refresh/i);

  // Result polling via GET is never allowed.
  expect((await fetch(`${app.origin}/api/auth/welcome/browser/result?state=${flow.proof.state}`)).status).toBe(404);

  // Wrong code rejected.
  const wrongCode = await postJson(app.origin, '/api/auth/welcome/browser/result', { ...flow.proof, code: 'x'.repeat(43) });
  expect(wrongCode).toMatchObject({ status: 401, body: { error: { code: 'AUTH_PROOF_EXPIRED' } } });

  // Different app instance verifier rejected.
  const wrongVerifier = await postJson(app.origin, '/api/auth/welcome/browser/result', { ...flow.proof, verifier: 'f'.repeat(64) });
  expect(wrongVerifier).toMatchObject({ status: 401, body: { error: { code: 'AUTH_PROOF_EXPIRED' } } });

  // Different backend instance cannot redeem the callback code.
  const otherInstance = await postJson(peerApp.origin, '/api/auth/welcome/browser/result', flow.proof);
  expect(otherInstance).toMatchObject({ status: 401, body: { error: { code: 'AUTH_PROOF_EXPIRED' } } });

  // Valid one-time exchange succeeds once; immediate replay is rejected.
  const redeemed = await postJson(app.origin, '/api/auth/welcome/browser/result', flow.proof);
  expect(redeemed).toMatchObject({ status: 200, body: { kind: 'profile', email: 'proof-user@gmail.com' } });
  const replayed = await postJson(app.origin, '/api/auth/welcome/browser/result', flow.proof);
  expect(replayed).toMatchObject({ status: 401, body: { error: { code: 'AUTH_PROOF_EXPIRED' } } });
}, 20000);

it('enforces PR #40 Google email_verified, normalization, same-email linking and linked-email mismatch rules end-to-end', async () => {
  // 1. Unverified Google email is rejected before issuing any ticket or session.
  const unverified = await runGoogleBrowserCallback(app.origin, { sub: 'google-unverified', email: 'unverified@gmail.com', email_verified: false });
  const unverifiedResult = await postJson(app.origin, '/api/auth/welcome/browser/result', unverified.proof);
  expect(unverifiedResult).toMatchObject({ status: 401, body: { error: { code: 'AUTH_PROVIDER_FAILED' } } });

  // 2. Verified non-authoritative custom domain email requires email-code confirmation before profile creation.
  const nonAuthoritative = await runGoogleBrowserCallback(app.origin, { sub: 'google-custom-domain', email: 'Player@Custom.Invalid', email_verified: true });
  const nonAuthResult = await postJson(app.origin, '/api/auth/welcome/browser/result', nonAuthoritative.proof);
  expect(nonAuthResult).toMatchObject({ status: 200, body: { kind: 'confirm-google', email: 'player@custom.invalid' } });

  // 3. Existing email requires email-code proof before linking googleSubject, preserving original userId and wallet.
  const existingEmail = 'buyer1@local.le3eb.invalid';
  const walletBefore = app.state().wallets.local_buyer_1.balance;
  const linkFlow = await runGoogleBrowserCallback(app.origin, { sub: 'google-buyer-1', email: 'Buyer1@Local.Le3eb.Invalid', email_verified: true });
  const pendingLink = await postJson(app.origin, '/api/auth/welcome/browser/result', linkFlow.proof);
  expect(pendingLink).toMatchObject({ status: 200, body: { kind: 'confirm-google', email: existingEmail } });
  expect(app.state().users.find((u: { id: string }) => u.id === 'local_buyer_1').googleSubject).toBeUndefined();

  // Wrong email code does not link.
  expect((await postJson(app.origin, '/api/auth/welcome/email', { email: existingEmail, code: '000000', googleTicket: pendingLink.body.ticket })).status).toBe(401);
  expect(app.state().users.find((u: { id: string }) => u.id === 'local_buyer_1').googleSubject).toBeUndefined();

  // Valid email code links googleSubject and keeps userId/wallet intact.
  const code = await readEmailCode(existingEmail);
  const linked = await postJson(app.origin, '/api/auth/welcome/email', { email: existingEmail, code, googleTicket: pendingLink.body.ticket });
  expect(linked).toMatchObject({ status: 200, body: { kind: 'session', session: { user: { id: 'local_buyer_1' } } } });
  expect(app.state().wallets.local_buyer_1.balance).toBe(walletBefore);

  // 4. Returning linked Google subject with normalized matching email logs in directly.
  const returning = await runGoogleBrowserCallback(app.origin, { sub: 'google-buyer-1', email: 'BUYER1@LOCAL.LE3EB.INVALID', email_verified: true });
  const returningResult = await postJson(app.origin, '/api/auth/welcome/browser/result', returning.proof);
  expect(returningResult).toMatchObject({ status: 200, body: { kind: 'session', session: { user: { id: 'local_buyer_1' } } } });

  // 5. Returning linked Google subject with a DIFFERENT email is rejected with 409 AUTH_GOOGLE_ALREADY_LINKED.
  const mismatched = await runGoogleBrowserCallback(app.origin, { sub: 'google-buyer-1', email: 'different@gmail.com', email_verified: true });
  const mismatchResult = await postJson(app.origin, '/api/auth/welcome/browser/result', mismatched.proof);
  expect(mismatchResult).toMatchObject({ status: 409, body: { error: { code: 'AUTH_GOOGLE_ALREADY_LINKED' } } });
  expect(app.state().users.find((u: { id: string }) => u.id === 'local_buyer_1').email).toBe(existingEmail);
  expect(app.state().wallets.local_buyer_1.balance).toBe(walletBefore);

  // 6. New authoritative @gmail.com creates an account via profile completion, and a different subject claiming that email is rejected with 409.
  const freshEmail = 'google-fresh@gmail.com';
  const freshFlow = await runGoogleBrowserCallback(app.origin, { sub: 'google-fresh-original', email: freshEmail, email_verified: true });
  const freshProfile = await postJson(app.origin, '/api/auth/welcome/browser/result', freshFlow.proof);
  expect(freshProfile).toMatchObject({ status: 200, body: { kind: 'profile', email: freshEmail } });
  const created = await postJson(app.origin, '/api/auth/welcome/complete', {
    username: 'Google Player', gender: 'M', country: 'SA', birthDate: '1999-05-05', genderConfirmed: true, useDefaultAvatar: true,
  }, freshProfile.body.ticket);
  expect(created).toMatchObject({ status: 201, body: { user: { email: freshEmail } } });

  const conflictFlow = await runGoogleBrowserCallback(app.origin, { sub: 'google-other-subject', email: freshEmail, email_verified: true });
  const conflictTicket = await postJson(app.origin, '/api/auth/welcome/browser/result', conflictFlow.proof);
  expect(conflictTicket).toMatchObject({ status: 200, body: { kind: 'confirm-google', email: freshEmail } });
  const conflictCode = await readEmailCode(freshEmail);
  const conflictConfirm = await postJson(app.origin, '/api/auth/welcome/email', { email: freshEmail, code: conflictCode, googleTicket: conflictTicket.body.ticket });
  expect(conflictConfirm).toMatchObject({ status: 409, body: { error: { code: 'AUTH_GOOGLE_ALREADY_LINKED' } } });
  expect(app.state().users.find((u: { email: string }) => u.email === freshEmail).googleSubject).toBe('google-fresh-original');
  // #47 placement verified on the Google-registered account.
  expect(app.state().users.find((u: { email: string }) => u.email === freshEmail)).toMatchObject({
    country: 'SA', region: 'ar', regionReviewRequired: false,
  });
}, 25000);

it('places Google browser registrations via #47 signals, blocks banned devices first, and recognizes #46 cooling-off with web cancellation recovery', async () => {
  const getJson = async (route: string, token: string) => {
    const response = await fetch(app.origin + route, { headers: { Authorization: 'Bearer ' + token } });
    return { status: response.status, body: await response.json() };
  };
  const usedLines = new Set<string>();
  const readPurposeCode = async (email: string, purpose: string) => {
    let code: string | undefined;
    await expect.poll(() => {
      try {
        const entry = readFileSync(path.join(app.root, 'logs/dev.log'), 'utf8').split('\n').reverse()
          .find(line => line.includes('auth_email_code') && line.includes(email) && !usedLines.has(line) && JSON.parse(line).purpose === purpose);
        if (entry) { usedLines.add(entry); code = JSON.parse(entry).code; }
      } catch { /* logger flush */ }
      return code;
    }, { timeout: 5000 }).toMatch(/^\d{6}$/);
    return code!;
  };

  // 1. Register via Google browser OAuth with country='ZZ' + Android TR signals -> placed into 'tr' by #47 weighted evidence.
  const zzEmail = 'google-zz-cooling@gmail.com';
  const zzFlow = await runGoogleBrowserCallback(app.origin, { sub: 'google-zz-sub', email: zzEmail, email_verified: true });
  const zzProfile = await postJson(app.origin, '/api/auth/welcome/browser/result', zzFlow.proof);
  expect(zzProfile).toMatchObject({ status: 200, body: { kind: 'profile', email: zzEmail } });
  const created = await postJson(app.origin, '/api/auth/welcome/complete', {
    username: 'Google Cooling', gender: 'F', country: 'ZZ', birthDate: '1999-03-03', genderConfirmed: true, useDefaultAvatar: true,
    regionSignals: { platform: 'android', systemLanguage: 'tr-TR', timezone: 'Europe/Istanbul' },
  }, zzProfile.body.ticket);
  expect(created.status).toBe(201);
  const createdUser = app.state().users.find((u: { email: string }) => u.email === zzEmail);
  expect(createdUser).toMatchObject({ country: 'ZZ', region: 'tr', googleSubject: 'google-zz-sub' });
  expect(createdUser.regionDecision?.source).toBe('registration');

  // 2. Request account deletion -> enters #46 7-day cooling-off period.
  const preview = await getJson('/api/account/deletion', created.body.token);
  expect(preview.body.blocker).toBeNull();
  expect((await postJson(app.origin, '/api/account/deletion/code', {}, created.body.token)).status).toBe(200);
  const delCode = await readPurposeCode(zzEmail, 'delete:' + created.body.user.id);
  expect((await postJson(app.origin, '/api/account/deletion', {
    code: delCode, confirmCoins: true, abandonDiamonds: true, diamondBalance: 0, assetRevision: preview.body.revision,
  }, created.body.token)).status).toBe(202);

  // 3. Banned device is still blocked with 403 even during cooling-off.
  const admin = await postJson(app.origin, '/api/auth/login', { email: 'admin@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD });
  expect((await postJson(app.origin, '/api/admin/device-bans', { deviceId: 'google-banned-dev', reason: 'Risk test' }, admin.body.token)).status).toBe(201);
  const bannedFlow = await runGoogleBrowserCallback(app.origin, { sub: 'google-zz-sub', email: zzEmail, email_verified: true });
  const bannedRes = await postJson(app.origin, '/api/auth/welcome/browser/result', { ...bannedFlow.proof, deviceId: 'google-banned-dev' });
  expect(bannedRes).toMatchObject({ status: 403, body: { error: { code: 'AUTH_ACCOUNT_UNAVAILABLE' } } });

  // 4. Normal device Google browser login recognizes cooling-off: returns kind 'deletion' with NO normal session.
  const coolingFlow = await runGoogleBrowserCallback(app.origin, { sub: 'google-zz-sub', email: zzEmail, email_verified: true });
  const coolingRes = await postJson(app.origin, '/api/auth/welcome/browser/result', coolingFlow.proof);
  expect(coolingRes.status).toBe(200);
  expect(coolingRes.body.kind).toBe('deletion');
  expect(coolingRes.body.executeAfter).toBeTypeOf('number');
  expect(coolingRes.body.cancellationToken).toBeTypeOf('string');
  expect(coolingRes.body.token).toBeUndefined();
  expect(coolingRes.body.session).toBeUndefined();

  // 5. Unlinked Google subject matching cooling email must confirm email and returns kind 'deletion' without linking.
  const unlinkedFlow = await runGoogleBrowserCallback(app.origin, { sub: 'google-unlinked-cooling', email: zzEmail, email_verified: true });
  const unlinkedPending = await postJson(app.origin, '/api/auth/welcome/browser/result', unlinkedFlow.proof);
  expect(unlinkedPending).toMatchObject({ status: 200, body: { kind: 'confirm-google', email: zzEmail } });
  expect((await postJson(app.origin, '/api/auth/email-code/send', { email: zzEmail, purpose: 'login' })).status).toBe(200);
  const confirmCode = await readPurposeCode(zzEmail, 'login');
  const unlinkedConfirmed = await postJson(app.origin, '/api/auth/welcome/email', {
    email: zzEmail, code: confirmCode, googleTicket: unlinkedPending.body.ticket,
  });
  expect(unlinkedConfirmed).toMatchObject({ status: 200, body: { kind: 'deletion' } });
  expect(unlinkedConfirmed.body.session).toBeUndefined();
  expect(app.state().users.find((u: { email: string }) => u.email === zzEmail).googleSubject).toBe('google-zz-sub');

  // 6. Web cancels deletion using cancellationToken -> App Google browser login recovers cleanly.
  expect((await postJson(app.origin, '/api/account/deletion/cancel', {}, coolingRes.body.cancellationToken)).status).toBe(200);
  const recoveredFlow = await runGoogleBrowserCallback(app.origin, { sub: 'google-zz-sub', email: zzEmail, email_verified: true });
  const recovered = await postJson(app.origin, '/api/auth/welcome/browser/result', recoveredFlow.proof);
  expect(recovered).toMatchObject({ status: 200, body: { kind: 'session', session: { user: { id: created.body.user.id } } } });
}, 30000);

const settings = '/api/auth/login-methods';
const getMethods = async (token?: string) => {
  const response = await fetch(app.origin + settings, { headers: token ? { Authorization: 'Bearer ' + token } : {} });
  expect(response.headers.get('cache-control')).toContain('no-store');
  return { status: response.status, body: await response.json() };
};
const googleProof = async (sub: string, email: string) => {
  const flow = await runGoogleBrowserCallback(app.origin, { sub, email });
  return (await postJson(app.origin, '/api/auth/welcome/browser/result', flow.proof)).body;
};

it('binds only the signed-in mailbox with Google and OTP, serializes competing links and invalidates old proofs on unlink', async () => {
  const email = 'buyer2@local.le3eb.invalid';
  const login = async (address: string) => (await postJson(app.origin, '/api/auth/login', { email: address, password: LOCAL_SEED_PASSWORD })).body;
  const { token, legacyToken, refreshToken } = await login(email);
  const admin = await login('admin@local.le3eb.invalid');
  const other = await login('buyer1@local.le3eb.invalid');
  expect((await getMethods()).status).toBe(401);
  expect((await getMethods(admin.token)).status).toBe(403);
  expect(await getMethods(token)).toEqual({ status: 200, body: { email, googleLinked: false, emailLinked: true, canUnlinkGoogle: false } });
  const send = '/api/auth/email-code/send';
  expect((await postJson(app.origin, send, { email, purpose: 'link_google' })).status).toBe(401);
  expect((await postJson(app.origin, send, { email, purpose: 'link_google' }, other.token)).status).toBe(403);
  const link = settings + '/google';
  const getTicket = async (suffix: string) => (await googleProof('settings-' + suffix, email.toUpperCase())).ticket;
  const [first, second, stale, wrong] = await Promise.all(['first', 'second', 'stale', 'wrong'].map(getTicket));
  const code = await readEmailCode(email, 'link_google', token);
  const args = { email, code, googleTicket: first };
  expect((await postJson(app.origin, link, args)).status).toBe(401);
  expect((await postJson(app.origin, link, args, admin.token)).status).toBe(403);
  expect((await postJson(app.origin, link, args, other.token)).status).toBe(409);
  expect((await postJson(app.origin, link, { ...args, email: other.user.email }, other.token)).status).toBe(401);
  expect((await postJson(app.origin, link, { ...args, userId: other.user.id }, token)).status).toBe(422);
  expect((await postJson(app.origin, link, { ...args, googleTicket: wrong, code: code === '000000' ? '111111' : '000000' }, token)).status).toBe(401);
  const results = await Promise.all([first, second].map(googleTicket => postJson(app.origin, link, { ...args, googleTicket }, token)));
  expect(results.map(r => r.status).sort()).toEqual([200, 409]);
  expect((await getMethods(token)).body).toEqual({ email, googleLinked: true, emailLinked: true, canUnlinkGoogle: true });
  expect((await postJson(app.origin, link, args, token)).status).toBe(401);
  const subject = results[0].status === 200 ? 'settings-first' : 'settings-second';
  expect(await googleProof(subject, email)).toMatchObject({ kind: 'session', session: { user: { id: 'local_buyer_2' } } });
  const unlink = link + '/unlink';
  expect((await postJson(app.origin, unlink, { email, code }, token)).status).toBe(401);
  const unlinkCode = await readEmailCode(email, 'unlink_google', token);
  const removed = await postJson(app.origin, unlink, { email, code: unlinkCode }, token);
  expect(removed).toMatchObject({ status: 200, body: { googleLinked: false, emailLinked: true } });
  expect((await getMethods(token)).status).toBe(401);
  expect((await getMethods(legacyToken)).status).toBe(401);
  expect((await postJson(app.origin, '/api/auth/refresh', { refreshToken })).status).toBe(401);
  const fresh = await login(email);
  expect(fresh.user.id).toBe('local_buyer_2');
  expect((await postJson(app.origin, link, { ...args, googleTicket: stale }, fresh.token)).status).toBe(401);
  expect(await postJson(app.origin, '/api/auth/welcome/email', { email, code: await readEmailCode(email), googleTicket: stale }))
    .toMatchObject({ status: 409, body: { error: { code: 'AUTH_ACCOUNT_CHANGED' } } });
  expect(await googleProof(subject, email)).toMatchObject({ kind: 'confirm-google' });
  const state = app.state();
  expect(state.users.find((u: { email: string }) => u.email === email).googleSubject).toBeUndefined();
  expect(state.auditLogs.filter((a: { action: string }) => a.action === 'AUTH_LINK_GOOGLE')).toHaveLength(1);
}, 30000);

it('requires independent mailbox proof before removing the only Google login', async () => {
  const email = 'methods-only@gmail.com';
  const profile = await googleProof('methods-only', email);
  const created = await postJson(app.origin, '/api/auth/welcome/complete', {
    username: 'Mailbox Player', gender: 'M', country: 'SA', birthDate: '1999-05-05', genderConfirmed: true, useDefaultAvatar: true,
  }, profile.ticket);
  const { token, user } = created.body;
  expect((await getMethods(token)).body).toEqual({ email, googleLinked: true, emailLinked: false, canUnlinkGoogle: false });
  const unlink = settings + '/google/unlink';
  const code = await readEmailCode(email, 'unlink_google', token);
  expect(await postJson(app.origin, unlink, { email, code }, token)).toMatchObject({ status: 409, body: { error: { code: 'AUTH_LAST_LOGIN_METHOD' } } });
  const add = settings + '/email';
  expect((await postJson(app.origin, add, { email, code }, token)).status).toBe(401);
  const emailCode = await readEmailCode(email, 'link_email', token);
  expect((await postJson(app.origin, add, { email: 'other@gmail.com', code: emailCode }, token)).status).toBe(409);
  const attempts = await Promise.all([1, 2].map(() => postJson(app.origin, add, { email: email.toUpperCase(), code: emailCode }, token)));
  expect(attempts.map(r => r.status).sort()).toEqual([200, 409]);
  expect((await getMethods(token)).body.canUnlinkGoogle).toBe(true);
  expect((await postJson(app.origin, unlink, { email, code }, token)).status).toBe(200);
  const login = await postJson(app.origin, '/api/auth/welcome/email', { email, code: await readEmailCode(email) });
  expect(login.body.session.user.id).toBe(user.id);
}, 20000);
