import { afterEach, describe, expect, it, vi } from 'vitest';
import { isStrongPassword, PASSWORD_LEGACY_MAX_LENGTH, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '../../shared/passwordPolicy';
import { ChangePasswordBodySchema, LoginBodySchema } from '../../shared/schemas';
import { hashPassword, verifyPassword } from '../../backend/auth/password';
import { legacyHashPassword } from '../../backend/state/jsonState';
import { verificationEmail } from '../../backend/auth/emailCopy';
import { checkPasswordLockout, clearPasswordFailures, recordPasswordFailure } from '../../backend/auth/passwordLoginLimit';
import { issueRefreshToken, rotateRefreshToken, signAccessToken, verifyAccessToken } from '../../backend/auth/tokens';
import { welcomeCopy } from '../../client/components/auth/welcomeCopy';
import { passwordCopy, formatRetryWait } from '../../client/components/auth/passwordCopy';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('password policy and argon2 hashing', () => {
  it('enforces minimum length, maximum length, and letter + digit requirements', () => {
    expect(isStrongPassword('short1a')).toBe(false);
    expect(isStrongPassword('onlyletters')).toBe(false);
    expect(isStrongPassword('1234567890')).toBe(false);
    expect(isStrongPassword('        ')).toBe(false);
    expect(isStrongPassword('a'.repeat(128) + '1')).toBe(false);
    expect(isStrongPassword('Player2026')).toBe(true);
    expect(isStrongPassword('كلمة1234')).toBe(true);
  });

  it('accepts 8-20 characters for new passwords (owner rule, 2026-12-12)', () => {
    expect([PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH]).toEqual([8, 20]);
    expect(isStrongPassword('abcdef1')).toBe(false);
    expect(isStrongPassword('abcdefg1')).toBe(true);
    expect(isStrongPassword('a'.repeat(19) + '1')).toBe(true);
    expect(isStrongPassword('a'.repeat(20) + '1')).toBe(false);
    // The local seed password predates the rule: 22 characters, still valid for login only.
    expect(LOCAL_SEED_PASSWORD.length).toBeGreaterThan(PASSWORD_MAX_LENGTH);
    expect(isStrongPassword(LOCAL_SEED_PASSWORD)).toBe(false);
  });

  it('keeps accepting longer existing passwords at sign-in and as the current password', () => {
    const legacy = 'a'.repeat(PASSWORD_LEGACY_MAX_LENGTH - 1) + '1';
    expect(LoginBodySchema.safeParse({ email: 'player@example.com', password: legacy }).success).toBe(true);
    expect(ChangePasswordBodySchema.safeParse({ currentPassword: legacy, newPassword: 'Player2026' }).success).toBe(true);
    expect(LoginBodySchema.safeParse({ email: 'player@example.com', password: legacy + 'x' }).success).toBe(false);
  });

  it('states the 8-20 rule in every language', () => {
    for (const locale of ['en', 'ar', 'tr'] as const) {
      expect(welcomeCopy[locale].passwordRule).toMatch(/8.{1,6}20/);
      expect(passwordCopy[locale].ruleHint).toMatch(/8.{1,6}20/);
      expect(passwordCopy[locale].errWeak).not.toContain('128');
    }
  });

  it('hashes with argon2id and flags legacy scrypt hashes for rehash', async () => {
    const hashed = await hashPassword('StrongPass99!');
    expect(hashed.startsWith('$argon2id$')).toBe(true);
    expect(hashed).not.toContain('StrongPass99!');
    expect(await verifyPassword('StrongPass99!', hashed)).toEqual({ valid: true, needsRehash: false });
    expect(await verifyPassword('WrongPass99!', hashed)).toEqual({ valid: false, needsRehash: false });

    const legacy = legacyHashPassword('LegacyPass99!');
    expect(await verifyPassword('LegacyPass99!', legacy)).toEqual({ valid: true, needsRehash: true });
  });
});

describe('password reset email copy', () => {
  it('localizes reset_password subject and body in en, ar, and tr', () => {
    const en = verificationEmail({ code: '654321', expiresInSec: 300, locale: 'en', purpose: 'reset_password' });
    expect(en.subject).toBe('Le3eb password reset code');
    expect(en.text).toContain('654321');
    expect(en.text).toContain('5 minutes');

    const ar = verificationEmail({ code: '654321', expiresInSec: 300, locale: 'ar', purpose: 'reset_password' });
    expect(ar.subject).toContain('إعادة تعيين كلمة المرور');
    expect(ar.text).toContain('654321');

    const tr = verificationEmail({ code: '654321', expiresInSec: 180, locale: 'tr', purpose: 'reset_password' });
    expect(tr.subject).toBe('Le3eb şifre sıfırlama kodunuz');
    expect(tr.text).toContain('654321');
    expect(tr.text).toContain('3 dakika');
  });
});

describe('password login failure limiter', () => {
  it('locks after consecutive failures, expires after cooldown, and clears on reset', async () => {
    vi.stubEnv('PASSWORD_LOGIN_MAX_ATTEMPTS', '3');
    vi.stubEnv('PASSWORD_LOGIN_LOCKOUT_SEC', '60');
    const id = 'unit-limit-' + Math.random().toString(36).slice(2) + '@example.test';
    const t0 = 1_700_000_000_000;

    expect(await checkPasswordLockout('login', id, t0)).toEqual({ locked: false });
    expect(await recordPasswordFailure('login', id, t0)).toEqual({ locked: false, remainingAttempts: 2 });
    expect(await recordPasswordFailure('login', id, t0 + 1000)).toEqual({ locked: false, remainingAttempts: 1 });
    expect(await recordPasswordFailure('login', id, t0 + 2000)).toEqual({ locked: true, retryAfterSec: 60, remainingAttempts: 0 });

    const duringLock = await checkPasswordLockout('login', id, t0 + 12_000);
    expect(duringLock).toEqual({ locked: true, retryAfterSec: 50 });

    expect(await checkPasswordLockout('login', id, t0 + 63_000)).toEqual({ locked: false });

    await recordPasswordFailure('login', id, t0 + 70_000);
    await clearPasswordFailures('login', id);
    expect(await recordPasswordFailure('login', id, t0 + 71_000)).toEqual({ locked: false, remainingAttempts: 2 });
  });
});

describe('session token epoch validation', () => {
  it('embeds epoch in access tokens and rejects stale-epoch refresh tokens', async () => {
    const access = signAccessToken('user_epoch_test', 'USER', 3);
    const verified = await verifyAccessToken(access.token);
    expect(verified).toMatchObject({ sub: 'user_epoch_test', role: 'USER', epoch: 3 });

    const issued = await issueRefreshToken('user_epoch_test', 3);
    const rotated = await rotateRefreshToken(issued.refreshToken, () => 3);
    expect(rotated).not.toBeNull();
    expect(rotated?.epoch).toBe(3);

    // Reusing the already-rotated refresh token must fail.
    expect(await rotateRefreshToken(issued.refreshToken, () => 3)).toBeNull();

    // Once user's epoch advances to 4, the epoch-3 refresh token must be rejected and consumed.
    expect(await rotateRefreshToken(rotated!.refreshToken, () => 4)).toBeNull();
    expect(await rotateRefreshToken(rotated!.refreshToken, () => 3)).toBeNull();
  });
});

describe('trilingual password UI copy completeness', () => {
  it('covers identical keys and placeholders across en, ar, and tr', () => {
    const placeholders = (value: string) => [...value.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort();
    for (const bundle of [welcomeCopy, passwordCopy]) {
      const enKeys = Object.keys(bundle.en).sort();
      for (const locale of ['ar', 'tr'] as const) {
        expect(Object.keys(bundle[locale]).sort()).toEqual(enKeys);
        for (const key of enKeys) {
          const enVal = (bundle.en as Record<string, string>)[key];
          const val = (bundle[locale] as Record<string, string>)[key];
          expect(val.trim(), `${locale}.${key}`).not.toBe('');
          expect(placeholders(val), `${locale}.${key}`).toEqual(placeholders(enVal));
        }
      }
    }
    expect(formatRetryWait(passwordCopy.en, 125)).toBe('Too many failed attempts. Try again in 3 min.');
    expect(formatRetryWait(passwordCopy.tr, 45)).toBe('Çok fazla hatalı deneme. 45 saniye sonra tekrar deneyin.');
    expect(formatRetryWait(passwordCopy.ar, 90)).toContain('2');
  });
});
