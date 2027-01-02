// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';

type Module = typeof import('../../client/services/sessionRefresh');
const jwt = (secondsLeft: number, sub = 'user_a') =>
  'h.' + btoa(JSON.stringify({ sub, exp: Math.floor(Date.now() / 1000) + secondsLeft, jti: Math.random().toString(36).slice(2) })).replace(/\+/g, '-').replace(/\//g, '_') + '.s';
const json = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const rejected = () => json(401, { error: { code: 'AUTH_UNAUTHORIZED', message: 'Unauthorized' } });
const isRefresh = (call: unknown[]) => String(call[0]).endsWith('/api/auth/refresh');

describe('web session refresh', () => {
  let mod: Module;
  let network: ReturnType<typeof vi.fn>;
  const refreshCalls = () => network.mock.calls.filter(isRefresh).length;
  const load = async (locks: boolean) => {
    vi.resetModules();
    // A fresh module wraps the bare network again, not the previous module's wrapper.
    if (network) window.fetch = network as unknown as typeof fetch;
    // One holder at a time, in order of asking, like the browser's own locks.
    let queue: Promise<unknown> = Promise.resolve();
    const request = (_name: string, ...rest: unknown[]) => {
      const run = rest[rest.length - 1] as () => Promise<unknown>;
      const result = queue.then(run);
      queue = result.catch(() => undefined);
      return result;
    };
    Object.defineProperty(navigator, 'locks', { configurable: true, value: locks ? { request } : undefined });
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
      const seen: unknown[] = [];
      mod.onSessionEvent(event => seen.push(event));
      const results = await Promise.all(Array.from({ length: 6 }, () => mod.refreshSession(stale)));
      expect(refreshCalls()).toBe(1);
      expect(results.every(r => r.status === 'refreshed' && r.token === fresh)).toBe(true);
      expect(localStorage.getItem(BUSINESS_TOKEN_KEY)).toBe(fresh);
      expect(seen).toEqual([{ type: 'token', token: fresh }]);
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
    // Only without Web Locks can two tabs race for the single-use token.
    await load(false);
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
    mod.sessionClosed();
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

  it('never adopts or accepts a token for another account', async () => {
    const stale = jwt(-1, 'user_a');
    const events: string[] = [];
    mod.onSessionEvent(event => events.push(event.type));
    // Another tab signed in as someone else: their token is in storage, the cookie is theirs.
    localStorage.setItem(BUSINESS_TOKEN_KEY, jwt(900, 'user_b'));
    expect(await mod.refreshSession(stale)).toEqual({ status: 'replaced' });
    expect(refreshCalls()).toBe(0);
    expect(mod.sessionReplaced()).toBe(true);
    // The cookie answers for another account although storage still shows this one.
    await load(true);
    mod.onSessionEvent(event => events.push(event.type));
    localStorage.setItem(BUSINESS_TOKEN_KEY, stale);
    const theirs = jwt(900, 'user_b');
    network.mockResolvedValue(json(200, { token: theirs }));
    expect(await mod.refreshSession(stale)).toEqual({ status: 'replaced' });
    // The browser's real session is kept for the reload that follows.
    expect(localStorage.getItem(BUSINESS_TOKEN_KEY)).toBe(theirs);
    expect(events).toEqual(['replaced', 'replaced']);
  });

  it('does not let a late refresh answer overwrite another account that signed in meanwhile', async () => {
    const stale = jwt(-1, 'user_a');
    const other = jwt(900, 'user_b');
    localStorage.setItem(BUSINESS_TOKEN_KEY, stale);
    network.mockImplementation(async () => {
      // While the answer is on its way, another tab signs in as someone else.
      localStorage.setItem(BUSINESS_TOKEN_KEY, other);
      return json(200, { token: jwt(900, 'user_a') });
    });
    expect((await mod.refreshSession(stale)).status).toBe('replaced');
    expect(localStorage.getItem(BUSINESS_TOKEN_KEY)).toBe(other);
  });

  it('drops a refresh answer that arrives after this tab signed out and in again', async () => {
    const stale = jwt(-1, 'user_a');
    const again = jwt(900, 'user_a');
    localStorage.setItem(BUSINESS_TOKEN_KEY, stale);
    let release!: () => void;
    network.mockImplementation(async () => { await new Promise<void>(r => { release = r; }); return json(200, { token: jwt(900, 'user_a') }); });
    const events: unknown[] = [];
    mod.onSessionEvent(event => events.push(event));
    const pending = mod.refreshSession(stale);
    await vi.waitFor(() => expect(refreshCalls()).toBe(1));
    mod.sessionClosed();
    localStorage.removeItem(BUSINESS_TOKEN_KEY);
    mod.sessionStarted();
    localStorage.setItem(BUSINESS_TOKEN_KEY, again);
    release();
    expect((await pending).status).toBe('unavailable');
    expect(localStorage.getItem(BUSINESS_TOKEN_KEY)).toBe(again);
    expect(events).toEqual([]);
  });

  it('says whether a result fetched for a session may still be shown', async () => {
    const mine = jwt(900, 'user_a');
    localStorage.setItem(BUSINESS_TOKEN_KEY, mine);
    const refreshedOk = mod.sessionGuard(mine);
    localStorage.setItem(BUSINESS_TOKEN_KEY, jwt(900, 'user_a'));
    expect(refreshedOk()).toBe(true);
    const signedOut = mod.sessionGuard(mine);
    localStorage.removeItem(BUSINESS_TOKEN_KEY);
    expect(signedOut()).toBe(false);
    localStorage.setItem(BUSINESS_TOKEN_KEY, mine);
    const switched = mod.sessionGuard(mine);
    localStorage.setItem(BUSINESS_TOKEN_KEY, jwt(900, 'user_b'));
    expect(switched()).toBe(false);
    localStorage.setItem(BUSINESS_TOKEN_KEY, mine);
    const closed = mod.sessionGuard(mine);
    mod.sessionClosed();
    expect(closed()).toBe(false);
  });

  it('treats a stored value that is not a token as no session, not as another account', async () => {
    localStorage.setItem(BUSINESS_TOKEN_KEY, 'undefined');
    const events: unknown[] = [];
    mod.onSessionEvent(event => events.push(event));
    expect((await mod.refreshSession('undefined')).status).toBe('invalid');
    expect(mod.sessionReplaced()).toBe(false);
    // A valid token of this tab's account against a broken stored value: ended, not replaced.
    await load(true);
    mod.onSessionEvent(event => events.push(event));
    expect((await mod.refreshSession(jwt(-1, 'user_a'))).status).toBe('invalid');
    expect(events).toEqual([{ type: 'ended' }, { type: 'ended' }]);
    expect(refreshCalls()).toBe(0);
  });

  it('sends a sign-in only after a renewal that is under way has been answered', async () => {
    mod.installSessionFetch();
    const stale = jwt(-1);
    localStorage.setItem(BUSINESS_TOKEN_KEY, stale);
    const order: string[] = [];
    let answerRefresh!: () => void;
    network.mockImplementation(async (url: string) => {
      const path = new URL(String(url), window.location.href).pathname;
      order.push('sent ' + path);
      if (path === '/api/auth/refresh') await new Promise<void>(resolve => { answerRefresh = resolve; });
      order.push('answered ' + path);
      return json(200, { token: jwt(900) });
    });
    const renewal = mod.refreshSession(stale);
    await vi.waitFor(() => expect(order).toEqual(['sent /api/auth/refresh']));
    const signIn = window.fetch('/api/auth/login', { method: 'POST', body: '{}' });
    const other = window.fetch('/api/gifts/catalog');
    await new Promise(resolve => setTimeout(resolve, 30));
    // Ordinary requests are not held up; the sign-in waits.
    expect(order).toEqual(['sent /api/auth/refresh', 'sent /api/gifts/catalog', 'answered /api/gifts/catalog']);
    answerRefresh();
    await Promise.all([renewal, signIn, other]);
    expect(order.slice(3)).toEqual(['answered /api/auth/refresh', 'sent /api/auth/login', 'answered /api/auth/login']);
    // And a renewal asked for while a sign-in is under way waits for it in the same way.
    order.length = 0;
    let answerSignIn!: () => void;
    network.mockImplementation(async (url: string) => {
      const path = new URL(String(url), window.location.href).pathname;
      order.push('sent ' + path);
      if (path === '/api/auth/login') await new Promise<void>(resolve => { answerSignIn = resolve; });
      order.push('answered ' + path);
      return json(200, { token: jwt(900) });
    });
    const second = window.fetch('/api/auth/login', { method: 'POST', body: '{}' });
    await vi.waitFor(() => expect(order).toEqual(['sent /api/auth/login']));
    localStorage.setItem(BUSINESS_TOKEN_KEY, stale);
    const late = mod.refreshSession(stale);
    await new Promise(resolve => setTimeout(resolve, 30));
    expect(order).toEqual(['sent /api/auth/login']);
    answerSignIn();
    await Promise.all([second, late]);
    expect(order).toEqual(['sent /api/auth/login', 'answered /api/auth/login', 'sent /api/auth/refresh', 'answered /api/auth/refresh']);
  });

  it('tells the tab when another tab signs out, switches account or refreshes', async () => {
    const events: unknown[] = [];
    const stop = mod.onSessionEvent(event => events.push(event));
    const mine = jwt(900, 'user_a');
    const newer = jwt(900, 'user_a');
    const fire = (oldValue: string | null, newValue: string | null, key: string | null = BUSINESS_TOKEN_KEY) =>
      window.dispatchEvent(new StorageEvent('storage', { key, oldValue, newValue }));
    fire(mine, newer);
    fire(newer, null);
    fire(mine, jwt(900, 'user_b'));
    fire(null, null, null);
    fire('x', 'y', 'some_other_key');
    // A stored value that is not a session token is no session.
    fire(mine, 'undefined');
    expect(events.map(e => (e as { type: string }).type)).toEqual(['token', 'ended', 'replaced', 'ended', 'ended']);
    expect(events[0]).toEqual({ type: 'token', token: newer });
    stop();
    fire(mine, null);
    expect(events).toHaveLength(5);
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

    it('never resends under another account or after the tab signed in or out again', async () => {
      const stale = jwt(-1, 'user_a');
      localStorage.setItem(BUSINESS_TOKEN_KEY, stale);
      const sent: (string | null)[] = [];
      let onReject = () => {};
      network.mockImplementation(async (url: string, init: RequestInit) => {
        if (isRefresh([url])) return json(200, { token: jwt(900, 'user_b') });
        sent.push(auth([url, init]));
        onReject();
        return rejected();
      });
      mod.installSessionFetch();
      const write = () => window.fetch('/api/wallet/exchange', { method: 'POST', headers: { Authorization: 'Bearer ' + stale, 'Idempotency-Key': 'k1' }, body: '{"diamondAmount":100}' });
      // The cookie now belongs to another account: the 401 is returned and nothing is resent.
      expect((await write()).status).toBe(401);
      expect(sent).toEqual(['Bearer ' + stale]);

      // Another tab signed in as someone else while the request was out.
      await load(true);
      mod.installSessionFetch();
      localStorage.setItem(BUSINESS_TOKEN_KEY, stale);
      sent.length = 0;
      onReject = () => { localStorage.setItem(BUSINESS_TOKEN_KEY, jwt(900, 'user_b')); };
      expect((await write()).status).toBe(401);
      expect(sent).toEqual(['Bearer ' + stale]);
      expect(refreshCalls()).toBe(1);

      // The tab itself signed out and in again (same account) while the request was out.
      await load(true);
      mod.installSessionFetch();
      localStorage.setItem(BUSINESS_TOKEN_KEY, stale);
      sent.length = 0;
      network.mockClear();
      const again = jwt(900, 'user_a');
      onReject = () => { mod.sessionStarted(); localStorage.setItem(BUSINESS_TOKEN_KEY, again); };
      expect((await write()).status).toBe(401);
      expect(sent).toEqual(['Bearer ' + stale]);
      // A request holding an earlier account's token is not swapped onto the current account's
      // token: it goes out as it is, once, and its 401 is returned.
      await load(true);
      mod.installSessionFetch();
      localStorage.setItem(BUSINESS_TOKEN_KEY, jwt(900, 'user_b'));
      sent.length = 0;
      network.mockClear();
      onReject = () => {};
      expect((await write()).status).toBe(401);
      expect(sent).toEqual(['Bearer ' + stale]);
      expect(refreshCalls()).toBe(0);
    });

    it('resends an order, a gift, an exchange and a withdrawal once, unchanged, as the same account', async () => {
      vi.stubGlobal('crypto', globalThis.crypto);
      const { businessApi } = await import('../../client/services/businessApi');
      const stale = jwt(-1, 'user_a');
      const fresh = jwt(900, 'user_a');
      localStorage.setItem(BUSINESS_TOKEN_KEY, stale);
      const seen: { path: string; token: string | null; key: string | null; body: string }[] = [];
      network.mockImplementation(async (url: string, init: RequestInit) => {
        if (isRefresh([url])) return json(200, { token: fresh });
        const headers = new Headers(init.headers);
        seen.push({ path: url, token: headers.get('Authorization'), key: headers.get('Idempotency-Key'), body: String(init.body) });
        return headers.get('Authorization') === 'Bearer ' + fresh ? json(200, { id: 'ok' }) : rejected();
      });
      mod.installSessionFetch();
      const writes: [string, () => Promise<unknown>][] = [
        ['/api/orders', () => businessApi.createOrder(stale, 'cp_1', 'PUBG Mobile', 2, 'order-request-1', 'svc_1')],
        ['/api/gifts/send', () => businessApi.sendGift(stale, { requestId: 'gift-request-1', companionId: 'cp_1', giftId: 'rose', quantity: 3, unitPrice: 5 })],
        ['/api/wallet/exchange', () => businessApi.exchangeDiamonds(stale, 500, 'policy-1', 'exchange-key-1')],
        ['/api/wallet/withdraw-requests', () => businessApi.requestWithdrawal(stale, 3000, 'policy-1', 'withdraw-key-1')],
      ];
      // All four at once: they share one refresh.
      await Promise.all(writes.map(([, run]) => run()));
      expect(refreshCalls()).toBe(1);
      for (const [path] of writes) {
        const [first, second, ...more] = seen.filter(row => row.path === path);
        expect(more).toEqual([]);
        expect(first.token).toBe('Bearer ' + stale);
        expect(second).toEqual({ ...first, token: 'Bearer ' + fresh });
      }
      // The request id travels in the body for orders and gifts, in the header for the other two.
      expect(seen.find(row => row.path === '/api/orders')!.body).toContain('"requestId":"order-request-1"');
      expect(seen.find(row => row.path === '/api/gifts/send')!.body).toContain('"requestId":"gift-request-1"');
      expect(seen.find(row => row.path === '/api/wallet/exchange')!.key).toBe('exchange-key-1');
      expect(seen.find(row => row.path === '/api/wallet/withdraw-requests')!.key).toBe('withdraw-key-1');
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
