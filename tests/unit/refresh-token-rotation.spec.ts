import { beforeEach, describe, expect, it, vi } from 'vitest';

// A cache whose every command takes a network round trip, as Redis does. Reading a refresh token
// and deleting it as two commands lets simultaneous requests all read it before any deletes it.
const store = new Map<string, string>();
const commands: string[] = [];
const roundTrip = () => new Promise(resolve => setTimeout(resolve, 5));
vi.mock('../../backend/cache/redis.js', () => ({
  getCache: () => ({
    async get(key: string) { commands.push('get ' + key.split(':')[0]); await roundTrip(); return store.get(key) ?? null; },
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
    expect([...store.keys()].filter(key => key.startsWith('rt:'))).toEqual(['rt:' + winners[0]!.refreshToken]);
    expect(commands).not.toContain('get rt');
    expect(await rotateRefreshToken(refreshToken)).toBeNull();
  });

  it('still refuses a token whose account state has moved on, and spends it', async () => {
    const { issueRefreshToken, rotateRefreshToken } = await import('../../backend/auth/tokens.js');
    const { refreshToken } = await issueRefreshToken('user_1', 0, 0);
    expect(await rotateRefreshToken(refreshToken, () => ({ authVersion: 0, epoch: 1 }))).toBeNull();
    expect(await rotateRefreshToken(refreshToken, () => null)).toBeNull();
    expect([...store.keys()].filter(key => key.startsWith('rt:'))).toEqual([]);
  });

  it('ends a renewed session from the token it was renewed from, whenever the sign-out is handled', async () => {
    const { issueRefreshToken, rotateRefreshToken, endRefreshSession, refreshSessionUser } = await import('../../backend/auth/tokens.js');
    const live = () => [...store.keys()].filter(key => key.startsWith('rt:'));
    // After two renewals.
    const first = await issueRefreshToken('user_1', 0, 0);
    const second = await rotateRefreshToken(first.refreshToken);
    await rotateRefreshToken(second!.refreshToken);
    expect(await refreshSessionUser(first.refreshToken)).toBe('user_1');
    await endRefreshSession(first.refreshToken);
    expect(live()).toEqual([]);
    // At every moment while a renewal is under way.
    for (const delay of [0, 3, 7, 12, 17, 22, 30]) {
      const { refreshToken } = await issueRefreshToken('user_1', 0, 0);
      const renewal = rotateRefreshToken(refreshToken);
      await new Promise(resolve => setTimeout(resolve, delay));
      await endRefreshSession(refreshToken);
      await renewal;
      expect(live(), `sign-out ${delay} ms into the renewal`).toEqual([]);
    }
    expect(await refreshSessionUser('unknown')).toBeNull();
  });
});
