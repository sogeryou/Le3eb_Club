import { getCache } from '../cache/redis.js';

export const DEFAULT_PASSWORD_MAX_ATTEMPTS = 5;
export const DEFAULT_PASSWORD_LOCKOUT_SEC = 15 * 60;

type FailureRecord = {
  count: number;
  firstFailedAt: number;
  lockedUntil?: number;
};

function readPositiveIntEnv(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) return fallback;
  return parsed;
}

export function getPasswordLimitConfig() {
  return {
    maxAttempts: readPositiveIntEnv('PASSWORD_LOGIN_MAX_ATTEMPTS', DEFAULT_PASSWORD_MAX_ATTEMPTS, 1, 50),
    lockoutSec: readPositiveIntEnv('PASSWORD_LOGIN_LOCKOUT_SEC', DEFAULT_PASSWORD_LOCKOUT_SEC, 5, 24 * 3600),
  };
}

function keyFor(scope: 'login' | 'change', identifier: string) {
  return `auth:pwfail:${scope}:${identifier.trim().toLowerCase()}`;
}

async function readRecord(key: string): Promise<FailureRecord | null> {
  const raw = await getCache().get(key);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<FailureRecord>;
    if (typeof parsed.count !== 'number' || typeof parsed.firstFailedAt !== 'number') return null;
    return {
      count: parsed.count,
      firstFailedAt: parsed.firstFailedAt,
      ...(typeof parsed.lockedUntil === 'number' ? { lockedUntil: parsed.lockedUntil } : {}),
    };
  } catch {
    return null;
  }
}

export async function checkPasswordLockout(
  scope: 'login' | 'change',
  identifier: string,
  now = Date.now(),
): Promise<{ locked: false } | { locked: true; retryAfterSec: number }> {
  const key = keyFor(scope, identifier);
  const record = await readRecord(key);
  if (!record?.lockedUntil) return { locked: false };
  if (record.lockedUntil <= now) {
    await getCache().del(key);
    return { locked: false };
  }
  return {
    locked: true,
    retryAfterSec: Math.max(1, Math.ceil((record.lockedUntil - now) / 1000)),
  };
}

export async function recordPasswordFailure(
  scope: 'login' | 'change',
  identifier: string,
  now = Date.now(),
): Promise<{ locked: true; retryAfterSec: number; remainingAttempts: 0 } | { locked: false; remainingAttempts: number }> {
  const { maxAttempts, lockoutSec } = getPasswordLimitConfig();
  const key = keyFor(scope, identifier);
  const existing = await readRecord(key);
  const windowExpired = !existing || now - existing.firstFailedAt >= lockoutSec * 1000 || (existing.lockedUntil !== undefined && existing.lockedUntil <= now);
  const nextCount = windowExpired ? 1 : existing.count + 1;
  const firstFailedAt = windowExpired ? now : existing.firstFailedAt;

  if (nextCount >= maxAttempts) {
    const lockedUntil = now + lockoutSec * 1000;
    await getCache().setex(key, lockoutSec, JSON.stringify({ count: nextCount, firstFailedAt, lockedUntil }));
    return { locked: true, retryAfterSec: lockoutSec, remainingAttempts: 0 };
  }

  await getCache().setex(key, lockoutSec, JSON.stringify({ count: nextCount, firstFailedAt }));
  return { locked: false, remainingAttempts: Math.max(0, maxAttempts - nextCount) };
}

export async function clearPasswordFailures(scope: 'login' | 'change', identifier: string): Promise<void> {
  await getCache().del(keyFor(scope, identifier));
}
