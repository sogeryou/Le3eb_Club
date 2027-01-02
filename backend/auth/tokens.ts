import crypto from 'crypto';
import type { PersistedState } from '../domain/types.js';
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
  sid?: string;
  authVersion?: number;
  epoch?: number;
}

export function signAccessToken(userId: string, role: Role, authVersion = 0, epoch = authVersion, sid?: string) {
  const jti = crypto.randomBytes(12).toString('hex');
  const token = jwt.sign({ sub: userId, role, jti, sid, authVersion, epoch } satisfies AccessPayload, SECRET, { expiresIn: env.JWT_ACCESS_TTL_SEC });
  return { token, jti, expiresAt: Date.now() + env.JWT_ACCESS_TTL_SEC * 1000 };
}

export function verifyAccessToken(token: string) {
  return readAccess(token, false);
}

// Only the logout route may use an expired signature, and only for cleanup.
export async function expiredLogoutSession(token: string) {
  const access = await readAccess(token, true);
  return access?.sid && access.exp && access.exp <= Math.floor(Date.now() / 1000) ? access : null;
}

async function readAccess(token: string, ignoreExpiration: boolean) {
  try {
    const payload = jwt.verify(token, SECRET, { ignoreExpiration }) as AccessPayload & jwt.JwtPayload;
    if (!payload.sub || !payload.jti || !['USER', 'PLAYER', 'ADMIN'].includes(payload.role) || 'scope' in payload) return null;
    if (await getCache().get(`revoked:${payload.jti}`)) return null;
    if (payload.sid) {
      const session = parseStoredRefresh(await getCache().get(sessionKey(payload.sid)) ?? '');
      if (!session || session.userId !== payload.sub || session.authVersion !== payload.authVersion || session.epoch !== payload.epoch) return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export async function revokeAccessToken(jti: string) {
  await getCache().setex(`revoked:${jti}`, env.JWT_ACCESS_TTL_SEC, '1');
}

function parseStoredRefresh(raw: string) {
  if (!raw) return null;
  if (raw.startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as { userId?: unknown; authVersion?: unknown; epoch?: unknown; digest?: unknown };
      if (typeof parsed.userId !== 'string' || !parsed.userId) return null;
      const authVersion = typeof parsed.authVersion === 'number' && Number.isInteger(parsed.authVersion) ? parsed.authVersion : 0;
      const epoch = typeof parsed.epoch === 'number' && Number.isInteger(parsed.epoch) ? parsed.epoch : 0;
      return { userId: parsed.userId, authVersion, epoch, digest: parsed.digest };
    } catch {
      return null;
    }
  }
  return { userId: raw, authVersion: 0, epoch: 0, digest: undefined };
}

// One immutable session id per login. The second half is a fresh, single-use secret.
// Only the digest is stored. A signed access token identifies its own session even
// when the browser now carries the cookie from a different login.
export const sessionId = (legacy: string) => crypto.createHash('sha256').update(legacy).digest('base64url');
const sessionKey = (sid: string) => `session:${sid}`;
const randomPart = () => crypto.randomBytes(32).toString('base64url');
const sidOf = (token: string) => /^[A-Za-z0-9_-]{86}$/.test(token) ? token.slice(0, 43) : null;

// Only memory mode needs a durable copy of the current digest. No secret is
// persisted and startup does not extend the original deadline.
export type LocalBindings = NonNullable<PersistedState['localRefreshBindings']>;
export function localRefresh(pair: { refreshToken: string; expiresAt: number }, userId: string, authVersion: number, epoch: number) {
  if (env.REDIS_URL) return undefined;
  return { userId, authVersion, epoch, digest: sessionId(pair.refreshToken), expiresAt: pair.expiresAt };
}

export function restoreAccessBindings(bindings: LocalBindings,
  userById: (id: string) => { tokenEpoch?: number; authVersion?: number } | undefined) {
  if (env.REDIS_URL) return;
  for (const [sid, saved] of Object.entries(bindings)) {
    const user = userById(saved.userId);
    const ttl = Math.floor((saved.expiresAt - Date.now()) / 1000);
    if (!user || !Number.isSafeInteger(ttl) || ttl <= 0 || saved.epoch !== (user.tokenEpoch ?? 0)
      || saved.authVersion !== (user.authVersion ?? 0)) {
      delete bindings[sid];
      continue;
    }
    void getCache().setnx(sessionKey(sid), ttl, JSON.stringify(saved));
  }
}

export async function issueRefreshToken(userId: string, authVersion = 0, epoch = authVersion, sid = randomPart()) {
  const refreshToken = sid + randomPart();
  await getCache().setex(sessionKey(sid), env.JWT_REFRESH_TTL_SEC, JSON.stringify({ userId, authVersion, epoch, digest: sessionId(refreshToken) }));
  return { sid, refreshToken, expiresAt: Date.now() + env.JWT_REFRESH_TTL_SEC * 1000 };
}

export async function rotateRefreshToken(
  token: string,
  expectedStateForUser?: (userId: string) => number | { authVersion?: number; epoch: number } | null,
) {
  const sid = sidOf(token);
  if (!sid) return null;
  const cache = getCache();
  const raw = await cache.get(sessionKey(sid));
  if (!raw) return null;
  const stored = parseStoredRefresh(raw);
  if (!stored || stored.digest !== sessionId(token)) return null;
  const { userId, authVersion, epoch } = stored;
  const state = expectedStateForUser?.(userId);
  if (state === null || (typeof state === 'number' ? state !== epoch :
    state && (state.epoch !== epoch || (state.authVersion !== undefined && state.authVersion !== authVersion)))) {
    await cache.delIfValue(sessionKey(sid), raw);
    return null;
  }
  const refreshToken = sid + randomPart();
  const value = JSON.stringify({ userId, authVersion, epoch, digest: sessionId(refreshToken) });
  // Logout deletes this same key. Rotation either commits first and is deleted,
  // or finds a changed/missing value and cannot recreate the session.
  if (!await cache.replaceIfValue(sessionKey(sid), raw, value, env.JWT_REFRESH_TTL_SEC)) return null;
  return { userId, authVersion, epoch, sid, refreshToken, expiresAt: Date.now() + env.JWT_REFRESH_TTL_SEC * 1000 };
}

export async function endSession(sid: string) {
  await getCache().del(sessionKey(sid));
}

// Used for a superseded cookie, never to select a logout target.
export async function revokeRefreshToken(token: string) {
  const sid = sidOf(token);
  const cache = getCache();
  if (!sid) {
    if (/^[A-Za-z0-9_-]{43}$/.test(token)) await cache.del(`rt:${token}`);
    return;
  }
  const raw = await cache.get(sessionKey(sid));
  if (raw && parseStoredRefresh(raw)?.digest === sessionId(token) && await cache.delIfValue(sessionKey(sid), raw)) return sid;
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
