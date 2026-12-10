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
it('fails closed for release URLs and supplies simulator development defaults', () => {
  expect(resolveApiOrigin(undefined, true, 'android')).toBe('http://10.0.2.2:3000');
  expect(resolveApiOrigin(undefined, true, 'ios')).toBe('http://localhost:3000');
  expect(resolveApiOrigin('http://192.168.1.2:3000/', true, 'ios')).toBe('http://192.168.1.2:3000');
  for (const origin of [undefined, 'http://localhost:3000', 'https://localhost', 'https://192.168.1.2', 'https://api.invalid/path']) expect(() => resolveApiOrigin(origin, false, 'ios')).toThrow();
  expect(resolveApiOrigin('https://api.le3eb.example', false, 'ios')).toBe('https://api.le3eb.example');
});
