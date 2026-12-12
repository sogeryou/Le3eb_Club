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
  epoch?: number;
}

export function signAccessToken(userId: string, role: Role, epoch = 0) {
  const jti = crypto.randomBytes(12).toString('hex');
  const token = jwt.sign({ sub: userId, role, jti, epoch } satisfies AccessPayload, SECRET, { expiresIn: env.JWT_ACCESS_TTL_SEC });
  return { token, jti, expiresAt: Date.now() + env.JWT_ACCESS_TTL_SEC * 1000 };
}

export async function verifyAccessToken(token: string): Promise<AccessPayload | null> {
  try {
    const payload = jwt.verify(token, SECRET) as AccessPayload;
    if (await getCache().get(`revoked:${payload.jti}`)) return null;
    return payload;
  } catch {
    return null;
  }
}

export async function revokeAccessToken(jti: string) {
  await getCache().setex(`revoked:${jti}`, env.JWT_ACCESS_TTL_SEC, '1');
}

function parseStoredRefresh(raw: string): { userId: string; epoch: number } | null {
  if (!raw) return null;
  if (raw.startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as { userId?: unknown; epoch?: unknown };
      if (typeof parsed.userId !== 'string' || !parsed.userId) return null;
      return {
        userId: parsed.userId,
        epoch: typeof parsed.epoch === 'number' && Number.isInteger(parsed.epoch) ? parsed.epoch : 0,
      };
    } catch {
      return null;
    }
  }
  return { userId: raw, epoch: 0 };
}

export async function issueRefreshToken(userId: string, epoch = 0) {
  const refreshToken = crypto.randomBytes(32).toString('base64url');
  await getCache().setex(`rt:${refreshToken}`, env.JWT_REFRESH_TTL_SEC, JSON.stringify({ userId, epoch }));
  return { refreshToken, expiresAt: Date.now() + env.JWT_REFRESH_TTL_SEC * 1000 };
}

export async function rotateRefreshToken(
  token: string,
  expectedEpochForUser?: (userId: string) => number | null,
) {
  if (!token) return null;
  const raw = await getCache().get(`rt:${token}`);
  if (!raw) return null;
  await getCache().del(`rt:${token}`);
  const stored = parseStoredRefresh(raw);
  if (!stored) return null;
  let nextEpoch = stored.epoch;
  if (expectedEpochForUser) {
    const expected = expectedEpochForUser(stored.userId);
    if (expected === null || expected !== stored.epoch) return null;
    nextEpoch = expected;
  }
  const issued = await issueRefreshToken(stored.userId, nextEpoch);
  return { userId: stored.userId, epoch: nextEpoch, ...issued };
}

export async function revokeRefreshToken(token: string) {
  await getCache().del(`rt:${token}`);
}
