import express from 'express';
import { generateKeyPairSync } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import jwt from 'jsonwebtoken';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerWelcomeAuth } from '../../backend/routes/welcomeAuth.js';
import { defaultState } from '../../backend/state/jsonState.js';
import type { AppContext } from '../../backend/app/context.js';

describe('welcome Google registration region placement', () => {
  const originalClientId = process.env.GOOGLE_AUTH_CLIENT_ID;
  afterEach(() => {
    vi.unstubAllGlobals();
    if (originalClientId === undefined) delete process.env.GOOGLE_AUTH_CLIENT_ID;
    else process.env.GOOGLE_AUTH_CLIENT_ID = originalClientId;
  });

  it('places Google sign-ups by country or default fallback + review, preserves proof on 422, and never moves returning users', async () => {
    process.env.GOOGLE_AUTH_CLIENT_ID = 'test-google-client';
    const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'google-region-key' };
    const realFetch = globalThis.fetch;
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes('googleapis.com/oauth2/v3/certs')) return Response.json({ keys: [jwk] });
      return realFetch(input, init);
    }));

    const state = defaultState();
    const app = express();
    app.use(express.json());
    const ctx = {
      ...state,
      persistState: () => {},
      sendError: (res: express.Response, status: number, code: string, message: string) =>
        res.status(status).json({ error: { code, message } }),
    } as unknown as AppContext;
    registerWelcomeAuth(app, ctx, async user => ({ token: 'tok_' + user.id, user }));

    const server = await new Promise<ReturnType<typeof app.listen>>(resolve => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const post = async (route: string, body: unknown, ticket?: string) => {
      const response = await realFetch(base + route, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(ticket ? { Authorization: 'Bearer ' + ticket } : {}) },
        body: JSON.stringify(body),
      });
      return { status: response.status, body: await response.json() };
    };
    const signGoogle = (sub: string, email: string, nonce: string) => jwt.sign(
      { sub, email, email_verified: true, nonce },
      privateKey,
      { algorithm: 'RS256', keyid: jwk.kid, audience: 'test-google-client', issuer: 'https://accounts.google.com', expiresIn: 60 },
    );

    try {
      // 1) Explicit country TR -> placed in tr; invalid attempt first does not burn the ticket.
      const start1 = await post('/api/auth/welcome/google/start', {});
      const g1 = await post('/api/auth/welcome/google', {
        credential: signGoogle('sub-tr', 'g-tr@gmail.com', start1.body.nonce),
        nonce: start1.body.nonce,
      });
      expect(g1.status).toBe(200);
      expect(g1.body.kind).toBe('profile');

      const invalid = await post('/api/auth/welcome/complete', {
        username: 'x', gender: 'M', genderConfirmed: true, useDefaultAvatar: true, country: 'TR', birthDate: '2000-01-01',
      }, g1.body.ticket);
      expect(invalid.status).toBe(422);

      const done1 = await post('/api/auth/welcome/complete', {
        username: 'GoogleTR', gender: 'M', genderConfirmed: true, useDefaultAvatar: true, country: 'TR', birthDate: '2000-01-01',
        regionSignals: { platform: 'web', systemLanguage: 'en-US', timezone: 'UTC' },
      }, g1.body.ticket);
      expect(done1.status).toBe(201);
      const user1 = state.users.find(u => u.googleSubject === 'sub-tr');
      expect(user1).toMatchObject({ country: 'TR', region: 'tr', regionReviewRequired: false });

      // 2) Returning Google login does not change locked region.
      const startReturn = await post('/api/auth/welcome/google/start', {});
      const ret = await post('/api/auth/welcome/google', {
        credential: signGoogle('sub-tr', 'g-tr@gmail.com', startReturn.body.nonce),
        nonce: startReturn.body.nonce,
        regionSignals: { platform: 'web', systemLanguage: 'ar-SA', timezone: 'Asia/Riyadh' },
      });
      expect(ret.status).toBe(200);
      expect(ret.body.kind).toBe('session');
      expect(state.users.find(u => u.googleSubject === 'sub-tr')?.region).toBe('tr');

      // 3) New Google user with country='ZZ' + neutral signals -> default 'en' + review queue (never blocked).
      const start2 = await post('/api/auth/welcome/google/start', {});
      const g2 = await post('/api/auth/welcome/google', {
        credential: signGoogle('sub-zz', 'g-zz@gmail.com', start2.body.nonce),
        nonce: start2.body.nonce,
      });
      expect(g2.status).toBe(200);
      expect(g2.body.kind).toBe('profile');
      const done2 = await post('/api/auth/welcome/complete', {
        username: 'GoogleFallback', gender: 'F', genderConfirmed: true, useDefaultAvatar: true, country: 'ZZ', birthDate: '2000-01-01',
        regionSignals: { platform: 'web', systemLanguage: 'en-US', timezone: 'UTC' },
      }, g2.body.ticket);
      expect(done2.status).toBe(201);
      const user2 = state.users.find(u => u.googleSubject === 'sub-zz');
      expect(user2).toMatchObject({ country: 'ZZ', region: 'en', regionReviewRequired: true });
      expect(user2?.regionDecision?.reason).toBe('default-fallback-review');
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  });
});
