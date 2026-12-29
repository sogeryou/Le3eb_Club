import { describe, expect, it } from 'vitest';

// Runs only against a real Redis (CI starts one and sets REDIS_TEST_URL): the read-and-delete of a
// refresh token must be one step there too, with real network round trips between the callers.
const url = process.env.REDIS_TEST_URL;

describe.skipIf(!url)('refresh token rotation on Redis', () => {
  it('lets exactly one of many simultaneous rotations succeed, over separate connections', async () => {
    process.env.REDIS_URL = url;
    const { issueRefreshToken, rotateRefreshToken } = await import('../../backend/auth/tokens.js');
    const { getCache } = await import('../../backend/cache/redis.js');
    const { Redis } = await import('ioredis');
    for (let round = 0; round < 20; round++) {
      const { refreshToken } = await issueRefreshToken('redis-test-user', 1, 1);
      // Half through the application's own cache, half as raw scripts on other connections.
      const others = Array.from({ length: 4 }, () => new Redis(url!));
      const viaApp = Array.from({ length: 6 }, () => rotateRefreshToken(refreshToken, () => ({ authVersion: 1, epoch: 1 })));
      const viaCache = others.map(() => getCache().take('rt:' + refreshToken));
      const results = [...await Promise.all(viaApp), ...await Promise.all(viaCache)];
      await Promise.all(others.map(client => client.quit()));
      expect(results.filter(Boolean)).toHaveLength(1);
      expect(await getCache().get('rt:' + refreshToken)).toBeNull();
    }
    expect(await getCache().take('rt:missing')).toBeNull();
  }, 30000);
});
