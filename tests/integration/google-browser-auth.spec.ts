import { afterAll, beforeAll, expect, it } from 'vitest';
import { createHash, generateKeyPairSync, randomBytes } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import jwt from 'jsonwebtoken';
import { isolatedApp } from '../helpers/isolatedApp.js';
import { MOBILE_AUTH_REDIRECT } from '../../shared/browserAuth.js';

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

const readEmailCode = async (email: string) => {
  expect((await postJson(app.origin, '/api/auth/email-code/send', { email, purpose: 'login' })).status).toBe(200);
  let code: string | undefined;
  await expect.poll(() => {
    try {
      const entry = readFileSync(path.join(app.root, 'logs/dev.log'), 'utf8').split('\n')
        .findLast(line => line.includes('auth_email_code') && line.includes(email));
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
}, 25000);
