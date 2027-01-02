import { checkSessionLifecycle } from '../helpers/sessionLifecycle.js';
import { describe, expect, it } from 'vitest';

// Runs only against a real Redis (CI starts one and sets REDIS_TEST_URL): the conditional replacement of a
// refresh token must be one step there too, with real network round trips between the callers.
const url = process.env.REDIS_TEST_URL;

describe.skipIf(!url)('refresh token rotation on Redis', () => {
  it('lets exactly one of many simultaneous rotations succeed, over separate connections', async () => {
    process.env.REDIS_URL = url;
    const { issueRefreshToken, rotateRefreshToken } = await import('../../backend/auth/tokens.js');
    const { getCache, createRedisCache } = await import('../../backend/cache/redis.js');
    const { Redis } = await import('ioredis');
    for (let round = 0; round < 20; round++) {
      const { refreshToken, sid } = await issueRefreshToken('redis-test-user', 1, 1);
      const key = 'session:' + sid;
      const raw = (await getCache().get(key))!;
      // Part through the application's own connection, part through caches on connections of their own.
      const clients = Array.from({ length: 4 }, () => new Redis(url!));
      const others = clients.map(client => createRedisCache(client));
      const viaApp = Array.from({ length: 4 }, () => rotateRefreshToken(refreshToken, () => ({ authVersion: 1, epoch: 1 })));
      const viaOthers = others.flatMap(cache => [cache.replaceIfValue(key, raw, 'spent', 60), cache.replaceIfValue(key, raw, 'spent', 60)]);
      const results = [...await Promise.all(viaApp), ...await Promise.all(viaOthers)];
      expect(results.filter(Boolean)).toHaveLength(1);
      expect(await getCache().get(key)).not.toBe(raw);
      const current = (await others[0].get(key))!;
      await getCache().del(key);
      expect(await others[1].replaceIfValue(key, current, 'late', 60)).toBe(false);
      expect(await others[2].get(key)).toBeNull();
      await Promise.all(clients.map(client => client.quit()));
    }
    // Two independent connections only, each taking the same token at the same moment.
    for (let round = 0; round < 50; round++) {
      const refreshToken = 'legacy-fixture-' + round;
      await getCache().setex('rt:' + refreshToken, 60, 'redis-test-user');
      const [first, second] = [new Redis(url!), new Redis(url!)];
      await Promise.all([first.ping(), second.ping()]);
      const taken = await Promise.all([createRedisCache(first).take('rt:' + refreshToken), createRedisCache(second).take('rt:' + refreshToken)]);
      expect(taken.filter(Boolean)).toHaveLength(1);
      await Promise.all([first.quit(), second.quit()]);
    }
    expect(await getCache().take('rt:missing')).toBeNull();
  }, 60000);
});
it.skipIf(!url)('keeps independent sign-ins separate on Redis', () => checkSessionLifecycle(url), 60000);

const baseline = process.env.SESSION_BASELINE_DIR;
it.skipIf(!baseline)('invalidates every device at upgrade and rollback, not restart', async () => {
  const { checkCutover } = await import('../helpers/sessionCutover.js');
  await checkCutover(baseline!);
}, 120000);
it.skipIf(!baseline || !url)('repeats both transitions with the same real Redis', async () => {
  const { checkCutover } = await import('../helpers/sessionCutover.js');
  await checkCutover(baseline!, url);
}, 120000);
