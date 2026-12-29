// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';

type Module = typeof import('../../client/services/sessionRefresh');
const jwt = (secondsLeft: number, id = Math.random().toString(36).slice(2)) =>
  'h.' + btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + secondsLeft, jti: id })).replace(/\+/g, '-').replace(/\//g, '_') + '.s';
const json = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const rejected = () => json(401, { error: { code: 'AUTH_UNAUTHORIZED', message: 'Unauthorized' } });
const isRefresh = (call: unknown[]) => String(call[0]).endsWith('/api/auth/refresh');

describe('web session refresh', () => {
  let mod: Module;
  let network: ReturnType<typeof vi.fn>;
  const refreshCalls = () => network.mock.calls.filter(isRefresh).length;
  const load = async (locks: boolean) => {
    vi.resetModules();
    Object.defineProperty(navigator, 'locks', { configurable: true, value: locks
      ? { request: (_name: string, run: () => Promise<unknown>) => run() } : undefined });
    mod = await import('../../client/services/sessionRefresh');
  };
  beforeEach(async () => {
    localStorage.clear();
    network = vi.fn();
    vi.stubGlobal('fetch', network);
    window.fetch = network as unknown as typeof fetch;
    await load(true);
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('schedules the refresh a minute early, or at three quarters of a short lifetime', () => {
    const now = Date.now();
    expect(mod.refreshDueAt(jwt(900), now)! - now).toBeGreaterThan(835_000);
    expect(mod.refreshDueAt(jwt(900), now)! - now).toBeLessThanOrEqual(840_000);
    const short = mod.refreshDueAt(jwt(8), now)! - now;
    expect(short).toBeGreaterThan(4_500);
    expect(short).toBeLessThan(6_500);
    expect(mod.refreshDueAt('not-a-token')).toBeNull();
    expect(mod.tokenExpiry(null)).toBeNull();
  });

  for (const locks of [true, false]) {
    it(`refreshes once for many simultaneous callers (${locks ? 'Web Locks' : 'no Web Locks'})`, async () => {
      await load(locks);
      const stale = jwt(-1);
      const fresh = jwt(900);
      localStorage.setItem(BUSINESS_TOKEN_KEY, stale);
      network.mockImplementation(async () => { await new Promise(r => setTimeout(r, 30)); return json(200, { token: fresh }); });
      const seen: string[] = [];
      mod.onSessionToken(token => seen.push(token));
      const results = await Promise.all(Array.from({ length: 6 }, () => mod.refreshSession(stale)));
      expect(refreshCalls()).toBe(1);
      expect(results.every(r => r.status === 'refreshed' && r.token === fresh)).toBe(true);
      expect(localStorage.getItem(BUSINESS_TOKEN_KEY)).toBe(fresh);
      expect(seen).toEqual([fresh]);
      expect(network.mock.calls[0][1]).toMatchObject({ method: 'POST', credentials: 'include' });
    });
  }

  it('uses the token another tab already stored instead of spending the refresh token again', async () => {
    const stale = jwt(-1);
    const fromOtherTab = jwt(900);
    localStorage.setItem(BUSINESS_TOKEN_KEY, fromOtherTab);
    expect(await mod.refreshSession(stale)).toEqual({ status: 'refreshed', token: fromOtherTab });
    expect(refreshCalls()).toBe(0);
  });

  it('treats a lost race as success once the winning tab stores its token', async () => {
    const stale = jwt(-1);
    const winner = jwt(900);
    localStorage.setItem(BUSINESS_TOKEN_KEY, stale);
    network.mockImplementation(async () => { setTimeout(() => localStorage.setItem(BUSINESS_TOKEN_KEY, winner), 300); return json(401); });
    expect(await mod.refreshSession(stale)).toEqual({ status: 'refreshed', token: winner });
  });

  it('ends the session only on 401: a network error or a 5xx keeps the stored token', async () => {
    const stale = jwt(-1);
    localStorage.setItem(BUSINESS_TOKEN_KEY, stale);
    network.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    expect((await mod.refreshSessionNow(stale)).status).toBe('unavailable');
    for (const status of [500, 502, 503]) {
      network.mockResolvedValueOnce(json(status));
      expect((await mod.refreshSessionNow(stale)).status).toBe('unavailable');
    }
    network.mockResolvedValueOnce(json(200, { nothing: true }));
    expect((await mod.refreshSessionNow(stale)).status).toBe('unavailable');
    expect(mod.sessionEnded()).toBe(false);
    expect(localStorage.getItem(BUSINESS_TOKEN_KEY)).toBe(stale);
    network.mockResolvedValue(json(401));
    expect((await mod.refreshSessionNow(stale)).status).toBe('invalid');
    expect(mod.sessionEnded()).toBe(true);
    mod.sessionStarted();
    expect(mod.sessionEnded()).toBe(false);
  }, 15000);

  it('does not sign back in when the user signed out while the refresh was waiting', async () => {
    const stale = jwt(-1);
    network.mockResolvedValue(json(200, { token: jwt(900) }));
    expect((await mod.refreshSession(stale)).status).toBe('invalid');
    expect(refreshCalls()).toBe(0);
    expect(localStorage.getItem(BUSINESS_TOKEN_KEY)).toBeNull();
  });

  describe('fetch wrapper', () => {
    const auth = (call: unknown[]) => new Headers((call[1] as RequestInit).headers).get('Authorization');

    it('refreshes once and retries every request that met a 401 with the session token', async () => {
      const stale = jwt(-1);
      const fresh = jwt(900);
      localStorage.setItem(BUSINESS_TOKEN_KEY, stale);
      network.mockImplementation(async (url: string, init: RequestInit) => {
        if (isRefresh([url])) return json(200, { token: fresh });
        return new Headers(init.headers).get('Authorization') === 'Bearer ' + fresh ? json(200, { url }) : rejected();
      });
      mod.installSessionFetch();
      const responses = await Promise.all(['/api/wallet/summary', '/api/orders', '/api/auth/session'].map(url =>
        window.fetch(url, { method: 'GET', headers: { Authorization: 'Bearer ' + stale } })));
      expect(responses.map(r => r.status)).toEqual([200, 200, 200]);
      expect(refreshCalls()).toBe(1);
      // A later call that still holds the replaced token goes out with the current one straight away.
      network.mockClear();
      expect((await window.fetch('/api/orders', { headers: { Authorization: 'Bearer ' + stale } })).status).toBe(200);
      expect(network.mock.calls.map(auth)).toEqual(['Bearer ' + fresh]);
    });

    it('returns the 401 when the refresh is refused, and leaves the token alone when it cannot be reached', async () => {
      const stale = jwt(-1);
      localStorage.setItem(BUSINESS_TOKEN_KEY, stale);
      network.mockImplementation(async (url: string) => isRefresh([url]) ? json(503) : rejected());
      mod.installSessionFetch();
      expect((await window.fetch('/api/orders', { headers: { Authorization: 'Bearer ' + stale } })).status).toBe(401);
      expect(mod.sessionEnded()).toBe(false);
      expect(localStorage.getItem(BUSINESS_TOKEN_KEY)).toBe(stale);
      network.mockImplementation(async (url: string) => isRefresh([url]) ? json(401) : rejected());
      expect((await window.fetch('/api/orders', { headers: { Authorization: 'Bearer ' + stale } })).status).toBe(401);
      expect(mod.sessionEnded()).toBe(true);
    }, 15000);

    it('does not refresh on a 401 that is about something else, such as a wrong current password', async () => {
      const session = jwt(900);
      localStorage.setItem(BUSINESS_TOKEN_KEY, session);
      network.mockImplementation(async () => json(401, { error: { code: 'AUTH_CURRENT_PASSWORD_INVALID', message: 'The current password is incorrect' } }));
      mod.installSessionFetch();
      const response = await window.fetch('/api/auth/password/change', { method: 'POST', headers: { Authorization: 'Bearer ' + session }, body: '{}' });
      expect(response.status).toBe(401);
      expect((await response.json()).error.code).toBe('AUTH_CURRENT_PASSWORD_INVALID');
      network.mockImplementation(async () => new Response('Private test site', { status: 401 }));
      expect((await window.fetch('/api/orders', { headers: { Authorization: 'Bearer ' + session } })).status).toBe(401);
      expect(network).toHaveBeenCalledTimes(2);
      expect(refreshCalls()).toBe(0);
    });

    it('leaves other bearer values, other hosts and the refresh and sign-out calls untouched', async () => {
      const session = jwt(900);
      localStorage.setItem(BUSINESS_TOKEN_KEY, session);
      network.mockImplementation(async () => rejected());
      mod.installSessionFetch();
      await window.fetch('/api/auth/welcome/avatar', { method: 'POST', headers: { Authorization: 'Bearer registration-ticket' } });
      await window.fetch('https://bucket.example/upload', { method: 'PUT', headers: { Authorization: 'Bearer ' + session } });
      await window.fetch('/api/auth/logout', { method: 'POST', headers: { Authorization: 'Bearer ' + session } });
      await window.fetch('/api/companions');
      expect(network).toHaveBeenCalledTimes(4);
      expect(refreshCalls()).toBe(0);
      expect((network.mock.calls[0][1] as RequestInit).credentials).toBe('include');
      expect((network.mock.calls[1][1] as RequestInit | undefined)?.credentials).toBeUndefined();
    });
  });
});
