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
}

export function signAccessToken(userId: string, role: Role, authVersion = 0) {
  const jti = crypto.randomBytes(12).toString('hex');
  const token = jwt.sign({ sub: userId, role, jti, authVersion } satisfies AccessPayload, SECRET, { expiresIn: env.JWT_ACCESS_TTL_SEC });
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

export async function revokeAccessToken(jti: string) {
  await getCache().setex(`revoked:${jti}`, env.JWT_ACCESS_TTL_SEC, '1');
}

export async function issueRefreshToken(userId: string, authVersion = 0) {
  const refreshToken = crypto.randomBytes(32).toString('base64url');
  await getCache().setex(`rt:${refreshToken}`, env.JWT_REFRESH_TTL_SEC, JSON.stringify({ userId, authVersion }));
  return { refreshToken, expiresAt: Date.now() + env.JWT_REFRESH_TTL_SEC * 1000 };
}

export async function rotateRefreshToken(token: string) {
  const stored = await getCache().get(`rt:${token}`);
  if (!stored) return null;
  const { userId, authVersion } = stored.startsWith('{') ? JSON.parse(stored) as { userId: string; authVersion: number }
    : { userId: stored, authVersion: 0 };
  await getCache().del(`rt:${token}`);
  const issued = await issueRefreshToken(userId, authVersion);
  return { userId, authVersion, ...issued };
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
