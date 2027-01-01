import { describe, expect, it, vi } from 'vitest';
import { getCache } from '../../backend/cache/redis.js';
import { endSession, issueRefreshToken, rotateRefreshToken } from '../../backend/auth/tokens.js';

describe('refresh token rotation', () => {
  it('lets exactly one of many simultaneous rotations of the same token succeed', async () => {
    const { refreshToken, sid } = await issueRefreshToken('user_1', 2, 3);
    const results = await Promise.all(Array.from({ length: 10 }, () => rotateRefreshToken(refreshToken, () => ({ authVersion: 2, epoch: 3 }))));
    const winners = results.filter(Boolean);
    expect(winners).toHaveLength(1);
    expect(winners[0]).toMatchObject({ userId: 'user_1', authVersion: 2, epoch: 3, sid });
    expect(await rotateRefreshToken(refreshToken)).toBeNull();
    expect(await rotateRefreshToken(winners[0]!.refreshToken)).toMatchObject({ sid });
  });

  it('still refuses a token whose account state has moved on, and spends it', async () => {
    const { refreshToken } = await issueRefreshToken('user_1', 0, 0);
    expect(await rotateRefreshToken(refreshToken, () => ({ authVersion: 0, epoch: 1 }))).toBeNull();
    expect(await rotateRefreshToken(refreshToken)).toBeNull();
  });

  it('cannot commit a pending renewal after logout, or revive a completed one', async () => {
    const first = await issueRefreshToken('user_1');
    const second = await rotateRefreshToken(first.refreshToken);
    const third = await rotateRefreshToken(second!.refreshToken);
    await endSession(first.sid);
    expect(await rotateRefreshToken(third!.refreshToken)).toBeNull();

    const login = await issueRefreshToken('user_1');
    const cache = getCache();
    const replace = cache.replaceIfValue.bind(cache);
    const pending = vi.spyOn(cache, 'replaceIfValue').mockImplementationOnce(async (...args) => {
      await endSession(login.sid);
      return replace(...args);
    });
    try {
      expect(await rotateRefreshToken(login.refreshToken)).toBeNull();
      expect(pending).toHaveBeenCalledOnce();
      expect(await rotateRefreshToken(login.refreshToken)).toBeNull();
    } finally { pending.mockRestore(); }
  });
});
