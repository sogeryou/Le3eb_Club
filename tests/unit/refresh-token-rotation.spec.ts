import { beforeEach, describe, expect, it, vi } from 'vitest';

// A cache whose every command takes a network round trip, as Redis does. Reading a refresh token
// and deleting it as two commands lets simultaneous requests all read it before any deletes it.
const store = new Map<string, string>();
const commands: string[] = [];
const roundTrip = () => new Promise(resolve => setTimeout(resolve, 5));
vi.mock('../../backend/cache/redis.js', () => ({
  getCache: () => ({
    async get(key: string) { commands.push('get'); await roundTrip(); return store.get(key) ?? null; },
    async setex(key: string, _ttl: number, value: string) { await roundTrip(); store.set(key, value); },
    async del(key: string) { commands.push('del'); await roundTrip(); return store.delete(key) ? 1 : 0; },
    // One command on the server: nothing else runs between the read and the delete.
    async take(key: string) { commands.push('take'); await roundTrip(); const value = store.get(key) ?? null; store.delete(key); return value; },
    async setnx() { return true; },
    async ping() { return 'PONG' as const; },
  }),
}));

describe('refresh token rotation', () => {
  beforeEach(() => { store.clear(); commands.length = 0; });

  it('lets exactly one of many simultaneous rotations of the same token succeed', async () => {
    const { issueRefreshToken, rotateRefreshToken } = await import('../../backend/auth/tokens.js');
    const { refreshToken } = await issueRefreshToken('user_1', 2, 3);
    const results = await Promise.all(Array.from({ length: 10 }, () => rotateRefreshToken(refreshToken, () => ({ authVersion: 2, epoch: 3 }))));
    const winners = results.filter(Boolean);
    expect(winners).toHaveLength(1);
    expect(winners[0]).toMatchObject({ userId: 'user_1', authVersion: 2, epoch: 3 });
    // Only the winner's replacement exists; the spent token is gone.
    expect([...store.keys()]).toEqual(['rt:' + winners[0]!.refreshToken]);
    expect(commands).not.toContain('get');
    expect(await rotateRefreshToken(refreshToken)).toBeNull();
  });

  it('still refuses a token whose account state has moved on, and spends it', async () => {
    const { issueRefreshToken, rotateRefreshToken } = await import('../../backend/auth/tokens.js');
    const { refreshToken } = await issueRefreshToken('user_1', 0, 0);
    expect(await rotateRefreshToken(refreshToken, () => ({ authVersion: 0, epoch: 1 }))).toBeNull();
    expect(await rotateRefreshToken(refreshToken, () => null)).toBeNull();
    expect(store.size).toBe(0);
  });
});
