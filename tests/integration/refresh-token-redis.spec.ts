import { describe, expect, it } from 'vitest';

// Runs only against a real Redis (CI starts one and sets REDIS_TEST_URL): the read-and-delete of a
// refresh token must be one step there too, with real network round trips between the callers.
const url = process.env.REDIS_TEST_URL;

describe.skipIf(!url)('refresh token rotation on Redis', () => {
  it('lets exactly one of many simultaneous rotations succeed, over separate connections', async () => {
    process.env.REDIS_URL = url;
    const { issueRefreshToken, rotateRefreshToken } = await import('../../backend/auth/tokens.js');
    const { getCache, createRedisCache } = await import('../../backend/cache/redis.js');
    const { Redis } = await import('ioredis');
    for (let round = 0; round < 20; round++) {
      const { refreshToken } = await issueRefreshToken('redis-test-user', 1, 1);
      // Part through the application's own connection, part through caches on connections of their own.
      const clients = Array.from({ length: 4 }, () => new Redis(url!));
      const others = clients.map(client => createRedisCache(client));
      const viaApp = Array.from({ length: 4 }, () => rotateRefreshToken(refreshToken, () => ({ authVersion: 1, epoch: 1 })));
      const viaOthers = others.flatMap(cache => [cache.take('rt:' + refreshToken), cache.take('rt:' + refreshToken)]);
      const results = [...await Promise.all(viaApp), ...await Promise.all(viaOthers)];
      expect(results.filter(Boolean)).toHaveLength(1);
      expect(await getCache().get('rt:' + refreshToken)).toBeNull();
      await Promise.all(clients.map(client => client.quit()));
    }
    // Two independent connections only, each taking the same token at the same moment.
    for (let round = 0; round < 50; round++) {
      const { refreshToken } = await issueRefreshToken('redis-test-user', 1, 1);
      const [first, second] = [new Redis(url!), new Redis(url!)];
      await Promise.all([first.ping(), second.ping()]);
      const taken = await Promise.all([createRedisCache(first).take('rt:' + refreshToken), createRedisCache(second).take('rt:' + refreshToken)]);
      expect(taken.filter(Boolean)).toHaveLength(1);
      await Promise.all([first.quit(), second.quit()]);
    }
    expect(await getCache().take('rt:missing')).toBeNull();
  }, 60000);
});
