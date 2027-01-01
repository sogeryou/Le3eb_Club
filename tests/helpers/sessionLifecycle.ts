import { expect } from 'vitest';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';
import { isolatedApp } from './isolatedApp.js';

/** Same public HTTP contract against the in-process cache and CI's disposable Redis. */
export async function checkSessionLifecycle(redisUrl?: string) {
  const app = await isolatedApp({ env: { JWT_ACCESS_TTL_SEC: '5' } });
  try {
    // Seed offline first. Only the disposable application talks to CI's local Redis.
    if (redisUrl) {
      if (new URL(redisUrl).hostname !== '127.0.0.1') throw new Error('Expected loopback Redis');
      await app.restart({ REDIS_URL: redisUrl });
    }
    const post = async (route: string, web: boolean, token?: string, refresh?: string) => {
      const response = await fetch(app.origin + '/api/auth/' + route, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token && { Authorization: 'Bearer ' + token }),
          ...(web && { Origin: app.origin, ...(refresh && { Cookie: refresh }) }),
        },
        body: JSON.stringify(route === 'login' ? { email: 'buyer1@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD }
          : web ? {} : { refreshToken: refresh }),
      });
      const data = await response.json();
      return { status: response.status, token: data.token, legacy: data.legacyToken,
        refresh: web ? response.headers.get('set-cookie')?.split(';')[0] : data.refreshToken };
    };
    const session = async (token: string) => (await fetch(app.origin + '/api/auth/session', {
      headers: { Authorization: 'Bearer ' + token },
    })).status;
    const expiring = [];
    for (const web of [true, false]) {
      const login = () => post('login', web);
      const renew = (value: string) => post('refresh', web, undefined, value);
      const earlier = await login();
      const later = await login();
      expect(earlier.status).toBe(200);
      expect(later.status).toBe(200);
      // An earlier tab signs out after the same account has signed in elsewhere.
      expect((await post('logout', web, earlier.token, later.refresh)).status).toBe(200);
      expect((await renew(earlier.refresh)).status).toBe(401);
      expect(await session(earlier.legacy)).toBe(401);
      const current = await renew(later.refresh);
      expect(current.status).toBe(200);
      // Both server orderings must converge, including a request sent with the previous pair.
      const [out, renewal] = await Promise.all([post('logout', web, later.token, later.refresh), renew(current.refresh)]);
      expect(out.status).toBe(200);
      expect([200, 401]).toContain(renewal.status);
      expect(await session(current.token)).toBe(401);
      expect((await renew(current.refresh)).status).toBe(401);
      if (renewal.status === 200) {
        expect((await renew(renewal.refresh)).status).toBe(401);
        expect(await session(renewal.token)).toBe(401);
      }
      expiring.push({ web, ...await login() });
    }
    for (const pair of expiring) {
      expect(pair.status).toBe(200);
      await expect.poll(() => session(pair.token), { timeout: 9000, interval: 250 }).toBe(401);
      expect((await post('logout', pair.web, pair.token, pair.refresh)).status).toBe(401);
      expect((await post('refresh', pair.web, undefined, pair.refresh)).status).toBe(401);
    }
  } finally { await app.stop(); }
}
