import crypto from 'crypto';
import jwt, { type Secret } from 'jsonwebtoken';
import { loadEnv, resolveJwtSecret } from '../config/env.js';
import { getCache } from '../cache/redis.js';

const env = loadEnv();
const SECRET: Secret = resolveJwtSecret(env);

export type Role = 'USER' | 'PLAYER' | 'ADMIN';

export interface AccessPayload {
  sub: string;
  role: Role;
  jti: string;
  authVersion?: number;
  epoch?: number;
}

export function signAccessToken(userId: string, role: Role, authVersion = 0, epoch = authVersion) {
  const jti = crypto.randomBytes(12).toString('hex');
  const token = jwt.sign({ sub: userId, role, jti, authVersion, epoch } satisfies AccessPayload, SECRET, { expiresIn: env.JWT_ACCESS_TTL_SEC });
  return { token, jti, expiresAt: Date.now() + env.JWT_ACCESS_TTL_SEC * 1000 };
}

export async function verifyAccessToken(token: string): Promise<AccessPayload | null> {
  try {
    const payload = jwt.verify(token, SECRET) as AccessPayload;
    if (!payload.sub || !payload.jti || !['USER', 'PLAYER', 'ADMIN'].includes(payload.role) || 'scope' in payload) return null;
    if (await getCache().get(`revoked:${payload.jti}`)) return null;
    return payload;
  } catch {
    return null;
  }
}

/** Whose access token this is, even after it expired. The signature must still be ours. */
export function accessTokenSubject(token: string): string | null {
  try {
    const payload = jwt.verify(token, SECRET, { ignoreExpiration: true }) as Partial<AccessPayload> & { scope?: unknown };
    return typeof payload.sub === 'string' && payload.sub && payload.jti && !('scope' in payload) ? payload.sub : null;
  } catch {
    return null;
  }
}

/** Whose refresh token this is, without spending it. */
export async function refreshTokenUser(token: string): Promise<string | null> {
  if (!token) return null;
  return parseStoredRefresh(await getCache().get(`rt:${token}`) ?? '')?.userId ?? null;
}

export async function revokeAccessToken(jti: string) {
  await getCache().setex(`revoked:${jti}`, env.JWT_ACCESS_TTL_SEC, '1');
}

function parseStoredRefresh(raw: string): { userId: string; authVersion: number; epoch: number } | null {
  if (!raw) return null;
  if (raw.startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as { userId?: unknown; authVersion?: unknown; epoch?: unknown };
      if (typeof parsed.userId !== 'string' || !parsed.userId) return null;
      const authVersion = typeof parsed.authVersion === 'number' && Number.isInteger(parsed.authVersion) ? parsed.authVersion : 0;
      const epoch = typeof parsed.epoch === 'number' && Number.isInteger(parsed.epoch) ? parsed.epoch : 0;
      return { userId: parsed.userId, authVersion, epoch };
    } catch {
      return null;
    }
  }
  return { userId: raw, authVersion: 0, epoch: 0 };
}

export async function issueRefreshToken(userId: string, authVersion = 0, epoch = authVersion) {
  const refreshToken = crypto.randomBytes(32).toString('base64url');
  await getCache().setex(`rt:${refreshToken}`, env.JWT_REFRESH_TTL_SEC, JSON.stringify({ userId, authVersion, epoch }));
  return { refreshToken, expiresAt: Date.now() + env.JWT_REFRESH_TTL_SEC * 1000 };
}

export async function rotateRefreshToken(
  token: string,
  expectedStateForUser?: (userId: string) => number | { authVersion?: number; epoch: number } | null,
) {
  if (!token) return null;
  // Read and delete in one step, so simultaneous requests cannot all spend the same token.
  const raw = await getCache().take(`rt:${token}`);
  if (!raw) return null;
  const stored = parseStoredRefresh(raw);
  if (!stored) return null;
  let nextAuthVersion = stored.authVersion;
  let nextEpoch = stored.epoch;
  if (expectedStateForUser) {
    const expected = expectedStateForUser(stored.userId);
    if (expected === null) return null;
    if (typeof expected === 'number') {
      if (expected !== stored.epoch) return null;
      nextEpoch = expected;
    } else {
      if (expected.authVersion !== undefined && expected.authVersion !== stored.authVersion) return null;
      if (expected.epoch !== stored.epoch) return null;
      nextAuthVersion = expected.authVersion ?? stored.authVersion;
      nextEpoch = expected.epoch;
    }
  }
  const issued = await issueRefreshToken(stored.userId, nextAuthVersion, nextEpoch);
  // Remember what replaced the spent token for a while, so a sign-out that still carries the spent
  // one (it left the client just before the renewal was answered) ends its replacement too.
  await getCache().setex(`rtnext:${token}`, SUCCESSOR_TTL_SEC, JSON.stringify({ userId: stored.userId, next: issued.refreshToken }));
  // The sign-out may have been handled between the two steps above: it left a mark on the spent token.
  if (await getCache().get(`rtended:${token}`)) {
    await endRefreshSession(issued.refreshToken);
    return null;
  }
  return { userId: stored.userId, authVersion: nextAuthVersion, epoch: nextEpoch, ...issued };
}

export function signCancellationToken(userId: string, requestId: string) {
  return jwt.sign({ sub: userId, requestId, scope: 'cancel-deletion' }, SECRET, { expiresIn: 600 });
}

export function verifyCancellationToken(token: string): { sub: string; requestId: string } | null {
  try {
    const payload = jwt.verify(token, SECRET) as { sub: string; requestId: string; scope: string };
    return payload.scope === 'cancel-deletion' && typeof payload.sub === 'string' && typeof payload.requestId === 'string' ? payload : null;
  } catch { return null; }
}

export function signDeletionRequestToken(userId: string, authVersion = 0) {
  return jwt.sign({ sub: userId, authVersion, scope: 'request-deletion' }, SECRET, { expiresIn: 600 });
}

export function verifyDeletionRequestToken(token: string): { sub: string; authVersion: number } | null {
  try {
    const payload = jwt.verify(token, SECRET) as { sub: string; authVersion?: number; scope: string };
    return payload.scope === 'request-deletion' && typeof payload.sub === 'string'
      ? { sub: payload.sub, authVersion: payload.authVersion ?? 0 } : null;
  } catch { return null; }
}

export async function revokeRefreshToken(token: string) {
  await getCache().del(`rt:${token}`);
}

const SUCCESSOR_TTL_SEC = 3600;
const parseSuccessor = (raw: string | null): { userId: string; next: string } | null => {
  try {
    const value = JSON.parse(raw ?? '') as { userId?: unknown; next?: unknown };
    return typeof value.userId === 'string' && typeof value.next === 'string' ? { userId: value.userId, next: value.next } : null;
  } catch { return null; }
};

/** Whose session a refresh token belongs to, also when it has just been renewed into another one. */
export async function refreshSessionUser(token: string): Promise<string | null> {
  if (!token) return null;
  return await refreshTokenUser(token) ?? parseSuccessor(await getCache().get(`rtnext:${token}`))?.userId ?? null;
}

/** Ends a refresh token and everything it was renewed into since. */
export async function endRefreshSession(token: string) {
  let current = token;
  for (let hops = 0; current && hops < 50; hops++) {
    // Marked first, so a renewal of this token that is under way right now ends its own result.
    await getCache().setex(`rtended:${current}`, SUCCESSOR_TTL_SEC, '1');
    await getCache().del(`rt:${current}`);
    current = parseSuccessor(await getCache().get(`rtnext:${current}`))?.next ?? '';
  }
}
