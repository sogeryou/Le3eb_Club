import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Request, Response } from 'express';

const cookieCall = async (env: Record<string, string>) => {
  vi.resetModules();
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
  const mod = await import('../../backend/auth/refreshCookie.js');
  const cookie = vi.fn();
  const clearCookie = vi.fn();
  mod.setRefreshCookie({ cookie } as unknown as Response, 'r'.repeat(43));
  mod.clearRefreshCookie({ clearCookie } as unknown as Response);
  return { mod, set: cookie.mock.calls[0], cleared: clearCookie.mock.calls[0] };
};

describe('refresh cookie', () => {
  afterEach(() => { vi.unstubAllEnvs(); });

  it('is Secure in production and always httpOnly, same-site and limited to the auth routes', async () => {
    const production = await cookieCall({ NODE_ENV: 'production', JWT_SECRET: 'x'.repeat(64), ADMIN_EMAIL: 'admin@example.invalid',
      ADMIN_PASSWORD: 'not-a-real-password', ALLOW_DEMO_SEED: 'false', JWT_REFRESH_TTL_SEC: '2592000' });
    expect(production.set).toEqual(['le3eb_rt', 'r'.repeat(43),
      { httpOnly: true, sameSite: 'strict', secure: true, path: '/api/auth', maxAge: 2592000 * 1000 }]);
    expect(production.cleared).toEqual(['le3eb_rt', { httpOnly: true, sameSite: 'strict', secure: true, path: '/api/auth' }]);
    // Plain http on a developer's machine: a Secure cookie would never be sent back.
    const local = await cookieCall({ NODE_ENV: 'development' });
    expect(local.set[2]).toMatchObject({ httpOnly: true, sameSite: 'strict', secure: false, path: '/api/auth' });
  });

  it('treats a request as a browser by headers scripts cannot set, and checks the origin exactly', async () => {
    const { mod } = await cookieCall({ NODE_ENV: 'test' });
    const req = (headers: Record<string, string>, host = 'app.example') =>
      ({ headers, protocol: 'https', get: (name: string) => name === 'host' ? host : undefined }) as unknown as Request;
    expect(mod.isBrowserRequest(req({ origin: 'https://app.example' }))).toBe(true);
    expect(mod.isBrowserRequest(req({ 'sec-fetch-site': 'same-origin' }))).toBe(true);
    expect(mod.isBrowserRequest(req({ 'sec-fetch-mode': 'cors', 'x-client': 'web', 'user-agent': 'Mozilla/5.0' }))).toBe(false);
    const allow = ['https://admin.example'];
    for (const origin of ['https://app.example', 'https://admin.example']) expect(mod.originAllowed(req({ origin }), allow)).toBe(true);
    for (const origin of ['http://app.example', 'https://app.example.evil.test', 'https://evil.test', 'null', ''])
      expect(mod.originAllowed(req({ origin }), allow)).toBe(false);
    expect(mod.originAllowed(req({}), allow)).toBe(false);
    expect(mod.readRefreshCookie(req({ cookie: 'a=1; le3eb_rt=' + 'A'.repeat(43) + '; b=2' }))).toBe('A'.repeat(43));
    expect(mod.readRefreshCookie(req({ cookie: 'le3eb_rt=short; xle3eb_rt=' + 'A'.repeat(43) }))).toBe('');
  });
});
