import { expect, it, vi } from 'vitest';
import { MobileClient } from '../../mobile/src/lib/client.js';
import { resolveApiOrigin } from '../../mobile/src/lib/config.js';
const pair = { token: 'old', refreshToken: 'refresh' };
const user = { id: 'u1', username: 'Player', email: 'fixture@local.le3eb.invalid', role: 'USER' as const };
function setup(fetcher: typeof fetch, raw: string | null = JSON.stringify(pair)) {
  let value = raw;
  const storage = { get: vi.fn(async () => value), set: vi.fn(async (next: string) => { value = next; }), remove: vi.fn(async () => { value = null; }) };
  const client = new MobileClient('http://localhost:3000', storage, fetcher);
  return { client, storage, value: () => value };
}
it('hydrates, deduplicates parallel refresh and retries late 401 with the current pair', async () => {
  let refreshes = 0;
  const f = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url).endsWith('/refresh')) { refreshes++; return Response.json({ token: 'new', refreshToken: 'rotated' }); }
    if (new Headers(init?.headers).get('Authorization') === 'Bearer old') return Response.json({}, { status: 401 });
    return Response.json(user);
  }) as typeof fetch;
  const { client, value } = setup(f);
  await client.hydrate();
  expect(client.user?.id).toBe('u1');
  await Promise.all(Array.from({ length: 5 }, () => client.request('/api/auth/session')));
  expect(refreshes).toBe(1);
  expect(JSON.parse(value()!)).toEqual({ token: 'new', refreshToken: 'rotated' });
});
it('clears expired refresh credentials and the user', async () => {
  const { client, value } = setup(async () => Response.json({}, { status: 401 }));
  await expect(client.hydrate()).rejects.toThrow();
  expect(client.user).toBeNull();
  expect(value()).toBeNull();
});
it('keeps credentials on a transient offline failure', async () => {
  const { client, value } = setup(async () => { throw new TypeError('offline'); });
  await expect(client.hydrate()).rejects.toThrow();
  expect(value()).toBe(JSON.stringify(pair));
});
it('does not resurrect a session when logout races with refresh', async () => {
  let release!: (response: Response) => void;
  const waiting = new Promise<Response>(resolve => { release = resolve; });
  const f = vi.fn(async (url: string | URL | Request) => String(url).endsWith('/refresh') ? waiting : Response.json({}, { status: 401 })) as typeof fetch;
  const { client, value } = setup(f);
  const hydration = client.hydrate().catch(() => undefined);
  await vi.waitFor(() => expect(f).toHaveBeenCalledTimes(2));
  await client.logout();
  release(Response.json({ token: 'new', refreshToken: 'rotated' }));
  await hydration;
  expect(value()).toBeNull();
  expect(client.user).toBeNull();
});
it('discards corrupt storage and rejects non-JSON API responses', async () => {
  const { client, value } = setup(async () => new Response('<html>wrong server</html>', { headers: { 'Content-Type': 'text/html' } }), '{bad');
  await client.hydrate();
  expect(value()).toBeNull();
  await expect(client.request('/api/games', { public: true })).rejects.toThrow('API_INVALID_RESPONSE');
});
it('does not restore the user when sign-out happens while sign-in storage is pending', async () => {
  let release!: () => void;
  const write = new Promise<void>(resolve => { release = resolve; });
  const storage = { get: async () => null, set: vi.fn(async () => write), remove: vi.fn(async () => undefined) };
  const client = new MobileClient('http://localhost:3000', storage, async () => Response.json({ ok: true }));
  const signIn = client.accept({ ...pair, user });
  await vi.waitFor(() => expect(storage.set).toHaveBeenCalled());
  const signOut = client.logout();
  release();
  await Promise.all([signIn, signOut]);
  expect(client.user).toBeNull();
  expect(storage.remove).toHaveBeenCalledTimes(1);
});
it('deduplicates concurrent foreground hydration reads and session checks', async () => {
  const fetcher = vi.fn(async () => Response.json(user)) as typeof fetch;
  const { client, storage } = setup(fetcher);
  await Promise.all([client.hydrate(), client.hydrate(), client.hydrate()]);
  expect(storage.get).toHaveBeenCalledTimes(1);
  expect(fetcher).toHaveBeenCalledTimes(1);
});
it('does not clear a newer login when an older retried request returns 401', async () => {
  let release!: (response: Response) => void;
  const pending = new Promise<Response>(resolve => { release = resolve; });
  const retryStarted = vi.fn();
  const fetcher = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url).endsWith('/session')) return Response.json(user);
    if (String(url).endsWith('/refresh')) return Response.json({ token: 'rotated-access', refreshToken: 'rotated-refresh' });
    if (new Headers(init?.headers).get('Authorization') === 'Bearer rotated-access') { retryStarted(); return pending; }
    return Response.json({}, { status: 401 });
  }) as typeof fetch;
  const { client, value } = setup(fetcher);
  await client.hydrate();
  const oldRequest = client.request('/api/private').catch(error => error);
  await vi.waitFor(() => expect(retryStarted).toHaveBeenCalled());
  await client.accept({ token: 'new-login', refreshToken: 'new-login-refresh', user: { ...user, id: 'u2' } });
  release(Response.json({}, { status: 401 }));
  await oldRequest;
  expect(client.user?.id).toBe('u2');
  expect(JSON.parse(value()!).token).toBe('new-login');
});
it('refreshes a new login independently of a previous session refresh still in flight', async () => {
  let release!: (response: Response) => void;
  const oldRefresh = new Promise<Response>(resolve => { release = resolve; });
  const seen = vi.fn();
  const fetcher = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url).endsWith('/session')) return Response.json(user);
    if (String(url).endsWith('/refresh')) {
      const refreshToken = JSON.parse(String(init?.body)).refreshToken;
      seen(refreshToken);
      return refreshToken === 'refresh' ? oldRefresh : Response.json({ token: 'new-valid', refreshToken: 'new-valid-refresh' });
    }
    return new Headers(init?.headers).get('Authorization') === 'Bearer new-valid' ? Response.json({ ok: true }) : Response.json({}, { status: 401 });
  }) as typeof fetch;
  const { client } = setup(fetcher);
  await client.hydrate();
  const previousRequest = client.request('/api/private').catch(() => undefined);
  await vi.waitFor(() => expect(seen).toHaveBeenCalledWith('refresh'));
  await client.accept({ token: 'new-login', refreshToken: 'new-login-refresh', user: { ...user, id: 'u2' } });
  const nextRequest = client.request('/api/private');
  try {
    await vi.waitFor(() => expect(seen).toHaveBeenCalledWith('new-login-refresh'));
    expect(await nextRequest).toEqual({ ok: true });
  } finally {
    release(Response.json({ token: 'old-rotated', refreshToken: 'old-rotated-refresh' }));
    await previousRequest;
    await nextRequest.catch(() => undefined);
  }
  expect(client.user?.id).toBe('u2');
});
it('fails closed for release URLs and supplies simulator development defaults', () => {
  expect(resolveApiOrigin(undefined, true, 'android')).toBe('http://10.0.2.2:3000');
  expect(resolveApiOrigin(undefined, true, 'ios')).toBe('http://localhost:3000');
  expect(resolveApiOrigin('http://192.168.1.2:3000/', true, 'ios')).toBe('http://192.168.1.2:3000');
  for (const origin of [undefined, 'http://localhost:3000', 'https://localhost', 'https://192.168.1.2', 'https://api.invalid/path']) expect(() => resolveApiOrigin(origin, false, 'ios')).toThrow();
  expect(resolveApiOrigin('https://api.le3eb.example', false, 'ios')).toBe('https://api.le3eb.example');
});
it('never persists #46 deletion cancellation or deletion-request tokens as a mobile session', async () => {
  const { client, storage, value } = setup(async () => Response.json({ ok: true }), null);
  await expect(client.accept({ kind: 'deletion', cancellationToken: 'cancel-jwt', executeAfter: Date.now() + 86_400_000 } as never))
    .rejects.toThrow('AUTH_INVALID_SESSION');
  await expect(client.accept({ kind: 'deletion-request', deletionToken: 'del-req-jwt', accountStatus: 'FROZEN' } as never))
    .rejects.toThrow('AUTH_INVALID_SESSION');
  expect(storage.set).not.toHaveBeenCalled();
  expect(value()).toBeNull();
  expect(client.user).toBeNull();
});
it('keeps the session when a 401 answers a wrong password or email code', async () => {
  let refreshes = 0;
  const f = vi.fn(async (url: string | URL | Request) => {
    if (String(url).endsWith('/refresh')) { refreshes++; return Response.json({ token: 'new', refreshToken: 'rotated' }); }
    if (String(url).endsWith('/password/change')) return Response.json({ error: { code: 'AUTH_CURRENT_PASSWORD_INVALID' } }, { status: 401 });
    if (String(url).endsWith('/account/deletion')) return Response.json({ error: { code: 'AUTH_EMAIL_CODE_INVALID' } }, { status: 401 });
    return Response.json(user);
  }) as typeof fetch;
  const { client, value } = setup(f);
  await client.hydrate();
  await expect(client.request('/api/auth/password/change', { method: 'POST', body: {} })).rejects.toThrow('AUTH_CURRENT_PASSWORD_INVALID');
  await expect(client.request('/api/account/deletion', { method: 'POST', body: {} })).rejects.toThrow('AUTH_EMAIL_CODE_INVALID');
  expect(refreshes).toBe(0);
  expect(client.user?.id).toBe('u1');
  expect(JSON.parse(value()!)).toEqual(pair);
});
