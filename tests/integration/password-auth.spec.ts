import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { isolatedApp } from '../helpers/isolatedApp.js';
import { LOCAL_SEED_ACCOUNTS, LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';

type SessionResponse = {
  token: string;
  refreshToken: string;
  legacyToken: string;
  user: { id: string; email: string; username: string; role: string; hasPassword: boolean };
};

let app: Awaited<ReturnType<typeof isolatedApp>>;

beforeAll(async () => {
  app = await isolatedApp({ seeded: true, client: false });
}, 25_000);

afterAll(async () => {
  if (app) await app.stop();
});

async function call(route: string, method: string, body?: unknown, token?: string) {
  const res = await fetch(app.origin + route, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  return { status: res.status, headers: res.headers, body: text ? JSON.parse(text) : null };
}

async function readLatestEmailCode(email: string, purpose: 'login' | 'reset_password', afterLineCount = 0) {
  let matched: { code: string; subject: string; locale?: string } | null = null;
  await expect.poll(() => {
    try {
      const lines = readFileSync(path.join(app.root, 'logs/dev.log'), 'utf8').split('\n').filter(Boolean).slice(afterLineCount);
      for (let i = lines.length - 1; i >= 0; i -= 1) {
        const line = lines[i];
        if (!line.includes('auth_email_code') || !line.includes(email)) continue;
        const parsed = JSON.parse(line);
        if (parsed.purpose === purpose) {
          matched = { code: parsed.code, subject: parsed.subject, locale: parsed.locale };
          break;
        }
      }
    } catch {
      // Wait for async pino log flush.
    }
    return matched?.code ?? '';
  }, { timeout: 5000 }).toMatch(/^\d{6}$/);
  return matched!;
}

function logLineCount() {
  try {
    return readFileSync(path.join(app.root, 'logs/dev.log'), 'utf8').split('\n').filter(Boolean).length;
  } catch {
    return 0;
  }
}

async function registerPasswordlessUser(email: string, username: string): Promise<SessionResponse> {
  const before = logLineCount();
  expect((await call('/api/auth/email-code/send', 'POST', { email, purpose: 'login' })).status).toBe(200);
  const { code } = await readLatestEmailCode(email, 'login', before);
  const proof = await call('/api/auth/welcome/email', 'POST', { email, code });
  expect(proof.status).toBe(200);
  const completed = await call('/api/auth/welcome/complete', 'POST', {
    username,
    gender: 'M',
    genderConfirmed: true,
    useDefaultAvatar: true,
    country: 'SA',
    birthDate: '1999-05-10',
  }, proof.body.ticket);
  expect(completed.status).toBe(201);
  return completed.body as SessionResponse;
}

describe('password auth lifecycle and session revocation', () => {
  it('lets a passwordless account set a password, stores argon2 hash, and revokes all other device sessions', async () => {
    const email = 'set-pw-user@local.le3eb.invalid';
    const deviceA = await registerPasswordlessUser(email, 'SetPwUser');
    expect(deviceA.user.hasPassword).toBe(false);

    // Session endpoint reflects hasPassword: false.
    const sessionCheck = await call('/api/auth/session', 'GET', undefined, deviceA.token);
    expect(sessionCheck.status).toBe(200);
    expect(sessionCheck.body.hasPassword).toBe(false);

    // Password login fails before setting password; change-password returns 409.
    expect((await call('/api/auth/login', 'POST', { email, password: 'NewPassword123!' })).status).toBe(401);
    const prematureChange = await call('/api/auth/password/change', 'POST', {
      currentPassword: 'OldPassword123!',
      newPassword: 'NewPassword123!',
      confirmPassword: 'NewPassword123!',
    }, deviceA.token);
    expect(prematureChange.status).toBe(409);
    expect(prematureChange.body.error.code).toBe('AUTH_PASSWORD_NOT_SET');

    // Create a second device session (Device B) via refresh of Device A before password is set.
    const deviceBRefresh = await call('/api/auth/refresh', 'POST', { refreshToken: deviceA.refreshToken });
    expect(deviceBRefresh.status).toBe(200);
    const deviceBToken = deviceBRefresh.body.token as string;
    const deviceBRefreshToken = deviceBRefresh.body.refreshToken as string;
    expect((await call('/api/auth/session', 'GET', undefined, deviceBToken)).status).toBe(200);

    // Weak password and mismatched confirmation are rejected.
    expect((await call('/api/auth/password/set', 'POST', { newPassword: 'weak', confirmPassword: 'weak' }, deviceA.token)).status).toBe(422);
    expect((await call('/api/auth/password/set', 'POST', { newPassword: 'ValidPass123!', confirmPassword: 'OtherPass123!' }, deviceA.token)).status).toBe(422);

    // Device A sets password.
    const setRes = await call('/api/auth/password/set', 'POST', {
      newPassword: 'FirstPassword2026!',
      confirmPassword: 'FirstPassword2026!',
    }, deviceA.token);
    expect(setRes.status).toBe(200);
    expect(setRes.body.ok).toBe(true);
    expect(setRes.body.session.user.hasPassword).toBe(true);

    // Stored hash is argon2id and plaintext is never persisted.
    const storedUser = app.state().users.find((u: { email: string }) => u.email === email);
    expect(storedUser.passwordHash).toMatch(/^\$argon2id\$/);
    expect(storedUser.password).toBeUndefined();
    expect(storedUser.tokenEpoch).toBe(1);

    // Device B's old access token, Device B's old refresh token, and Device A's old tokens are ALL immediately rejected.
    expect((await call('/api/auth/session', 'GET', undefined, deviceBToken)).status).toBe(401);
    expect((await call('/api/auth/refresh', 'POST', { refreshToken: deviceBRefreshToken })).status).toBe(401);
    expect((await call('/api/auth/session', 'GET', undefined, deviceA.token)).status).toBe(401);
    expect((await call('/api/auth/session', 'GET', undefined, deviceA.legacyToken)).status).toBe(401);

    // Device A's refreshed session works and cannot call /password/set again.
    const freshToken = setRes.body.session.token as string;
    const freshSession = await call('/api/auth/session', 'GET', undefined, freshToken);
    expect(freshSession.status).toBe(200);
    expect(freshSession.body.hasPassword).toBe(true);
    const repeatSet = await call('/api/auth/password/set', 'POST', {
      newPassword: 'AnotherPassword2026!',
      confirmPassword: 'AnotherPassword2026!',
    }, freshToken);
    expect(repeatSet.status).toBe(409);
    expect(repeatSet.body.error.code).toBe('AUTH_PASSWORD_ALREADY_SET');

    // Password login now succeeds with the newly set password.
    const pwLogin = await call('/api/auth/login', 'POST', { email, password: 'FirstPassword2026!' });
    expect(pwLogin.status).toBe(200);
    expect(pwLogin.body.user.hasPassword).toBe(true);
  });

  it('changes password, enforces current password validation, and invalidates other devices immediately', async () => {
    const email = 'change-pw-user@local.le3eb.invalid';
    expect((await call('/api/auth/register', 'POST', {
      username: 'ChangePwUser',
      email,
      password: 'OldPassword2026!',
      country: 'SA',
    })).status).toBe(201);

    const deviceA = (await call('/api/auth/login', 'POST', { email, password: 'OldPassword2026!' })).body as SessionResponse;
    const deviceB = (await call('/api/auth/login', 'POST', { email, password: 'OldPassword2026!' })).body as SessionResponse;
    expect((await call('/api/auth/session', 'GET', undefined, deviceB.token)).status).toBe(200);

    // Wrong current password rejected.
    const wrongCurrent = await call('/api/auth/password/change', 'POST', {
      currentPassword: 'NotThePassword1!',
      newPassword: 'UpdatedPassword2026!',
      confirmPassword: 'UpdatedPassword2026!',
    }, deviceA.token);
    expect(wrongCurrent.status).toBe(401);
    expect(wrongCurrent.body.error.code).toBe('AUTH_CURRENT_PASSWORD_INVALID');

    // Same password rejected.
    const unchanged = await call('/api/auth/password/change', 'POST', {
      currentPassword: 'OldPassword2026!',
      newPassword: 'OldPassword2026!',
      confirmPassword: 'OldPassword2026!',
    }, deviceA.token);
    expect(unchanged.status).toBe(422);
    expect(unchanged.body.error.code).toBe('AUTH_PASSWORD_UNCHANGED');

    // Valid password change.
    const changed = await call('/api/auth/password/change', 'POST', {
      currentPassword: 'OldPassword2026!',
      newPassword: 'UpdatedPassword2026!',
      confirmPassword: 'UpdatedPassword2026!',
    }, deviceA.token);
    expect(changed.status).toBe(200);
    expect(changed.body.ok).toBe(true);

    // Other device's access token, refresh token, and legacy token are ALL immediately rejected.
    expect((await call('/api/auth/session', 'GET', undefined, deviceB.token)).status).toBe(401);
    expect((await call('/api/auth/refresh', 'POST', { refreshToken: deviceB.refreshToken })).status).toBe(401);
    expect((await call('/api/auth/session', 'GET', undefined, deviceB.legacyToken)).status).toBe(401);

    // Initiating device's old tokens are also invalidated while its returned fresh session stays valid.
    expect((await call('/api/auth/session', 'GET', undefined, deviceA.token)).status).toBe(401);
    expect((await call('/api/auth/refresh', 'POST', { refreshToken: deviceA.refreshToken })).status).toBe(401);
    expect((await call('/api/auth/session', 'GET', undefined, changed.body.session.token)).status).toBe(200);
    expect((await call('/api/auth/refresh', 'POST', { refreshToken: changed.body.session.refreshToken })).status).toBe(200);

    // Old password no longer works; new password works.
    expect((await call('/api/auth/login', 'POST', { email, password: 'OldPassword2026!' })).status).toBe(401);
    expect((await call('/api/auth/login', 'POST', { email, password: 'UpdatedPassword2026!' })).status).toBe(200);
  });

  it('resets password via email code with anti-enumeration, brute-force protection, and full session revocation', async () => {
    // Anti-enumeration for unknown email: returns 200 without sending any email code.
    const unknownEmail = 'does-not-exist@local.le3eb.invalid';
    const beforeUnknown = logLineCount();
    const unknownSend = await call('/api/auth/email-code/send', 'POST', { email: unknownEmail, purpose: 'reset_password', locale: 'en' });
    expect(unknownSend.status).toBe(200);
    expect(unknownSend.body).toMatchObject({ ok: true, purpose: 'reset_password', cooldownSec: 60 });
    const logsAfterUnknown = readFileSync(path.join(app.root, 'logs/dev.log'), 'utf8').split('\n').filter(Boolean).slice(beforeUnknown).join('\n');
    expect(logsAfterUnknown).not.toContain(unknownEmail);
    expect((await call('/api/auth/password/reset', 'POST', {
      email: unknownEmail,
      code: '123456',
      newPassword: 'ResetPassword2026!',
      confirmPassword: 'ResetPassword2026!',
    })).status).toBe(401);

    // Brute-force attempt exhaustion on a real account invalidates the code after 5 wrong tries.
    const bruteEmail = 'reset-brute@local.le3eb.invalid';
    expect((await call('/api/auth/register', 'POST', {
      username: 'ResetBrute',
      email: bruteEmail,
      password: 'BeforeReset2026!',
      country: 'TR',
    })).status).toBe(201);
    const beforeBrute = logLineCount();
    const sendBrute = await call('/api/auth/email-code/send', 'POST', { email: bruteEmail, purpose: 'reset_password', locale: 'tr' });
    expect(sendBrute.status).toBe(200);
    const bruteMail = await readLatestEmailCode(bruteEmail, 'reset_password', beforeBrute);
    expect(bruteMail.subject).toBe('Le3eb şifre sıfırlama kodunuz');

    // Immediate resend hits cooldown.
    const cooldownRes = await call('/api/auth/email-code/send', 'POST', { email: bruteEmail, purpose: 'reset_password', locale: 'tr' });
    expect(cooldownRes.status).toBe(429);
    expect(cooldownRes.body.error.code).toBe('AUTH_EMAIL_CODE_COOLDOWN');

    const wrongCode = bruteMail.code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i += 1) {
      const attempt = await call('/api/auth/password/reset', 'POST', {
        email: bruteEmail,
        code: wrongCode,
        newPassword: 'ResetPassword2026!',
        confirmPassword: 'ResetPassword2026!',
      });
      expect(attempt.status).toBe(401);
      expect(attempt.body.error.code).toBe('AUTH_EMAIL_CODE_INVALID');
    }
    // Even the real code is now rejected because max attempts (5) were exhausted.
    const exhausted = await call('/api/auth/password/reset', 'POST', {
      email: bruteEmail,
      code: bruteMail.code,
      newPassword: 'ResetPassword2026!',
      confirmPassword: 'ResetPassword2026!',
    });
    expect(exhausted.status).toBe(401);

    // Full happy path: active sessions on Device A and Device B are all revoked after reset.
    const resetEmail = 'reset-happy@local.le3eb.invalid';
    expect((await call('/api/auth/register', 'POST', {
      username: 'ResetHappy',
      email: resetEmail,
      password: 'InitialPassword2026!',
      country: 'SA',
    })).status).toBe(201);
    const devA = (await call('/api/auth/login', 'POST', { email: resetEmail, password: 'InitialPassword2026!' })).body as SessionResponse;
    const devB = (await call('/api/auth/login', 'POST', { email: resetEmail, password: 'InitialPassword2026!' })).body as SessionResponse;

    const beforeReset = logLineCount();
    expect((await call('/api/auth/email-code/send', 'POST', { email: resetEmail, purpose: 'reset_password', locale: 'ar' })).status).toBe(200);
    const resetMail = await readLatestEmailCode(resetEmail, 'reset_password', beforeReset);
    expect(resetMail.subject).toContain('إعادة تعيين كلمة المرور');

    const resetRes = await call('/api/auth/password/reset', 'POST', {
      email: resetEmail,
      code: resetMail.code,
      newPassword: 'Recovered2026!',
      confirmPassword: 'Recovered2026!',
    });
    expect(resetRes.status).toBe(200);
    expect(resetRes.body).toEqual({ ok: true });

    // Code cannot be reused.
    expect((await call('/api/auth/password/reset', 'POST', {
      email: resetEmail,
      code: resetMail.code,
      newPassword: 'Recovered2027!',
      confirmPassword: 'Recovered2027!',
    })).status).toBe(401);

    // All prior sessions (access, refresh, legacy) on BOTH devices are immediately invalid.
    for (const dev of [devA, devB]) {
      expect((await call('/api/auth/session', 'GET', undefined, dev.token)).status).toBe(401);
      expect((await call('/api/auth/session', 'GET', undefined, dev.legacyToken)).status).toBe(401);
      expect((await call('/api/auth/refresh', 'POST', { refreshToken: dev.refreshToken })).status).toBe(401);
    }

    // Old password rejected, new password accepted, hash is argon2id.
    expect((await call('/api/auth/login', 'POST', { email: resetEmail, password: 'InitialPassword2026!' })).status).toBe(401);
    expect((await call('/api/auth/login', 'POST', { email: resetEmail, password: 'Recovered2026!' })).status).toBe(200);
    const persisted = app.state().users.find((u: { email: string }) => u.email === resetEmail);
    expect(persisted.passwordHash).toMatch(/^\$argon2id\$/);
  });

  it('keeps existing passwords longer than 20 characters working and applies 8-20 on the next change', async () => {
    // The seed accounts were created with a 22-character password before the 8-20 rule.
    const buyer = LOCAL_SEED_ACCOUNTS.find(a => a.id === 'local_buyer_2')!;
    expect(LOCAL_SEED_PASSWORD.length).toBeGreaterThan(20);
    const session = await call('/api/auth/login', 'POST', { email: buyer.email, password: LOCAL_SEED_PASSWORD });
    expect(session.status).toBe(200);
    const token = (session.body as SessionResponse).token;

    const tooLong = 'Abcdefghij1234567890x';
    expect(tooLong.length).toBe(21);
    const rejected = await call('/api/auth/password/change', 'POST', {
      currentPassword: LOCAL_SEED_PASSWORD, newPassword: tooLong, confirmPassword: tooLong,
    }, token);
    expect(rejected.status).toBe(422);
    expect(rejected.body.error.code).toBe('AUTH_PASSWORD_WEAK');
    expect((await call('/api/auth/login', 'POST', { email: buyer.email, password: LOCAL_SEED_PASSWORD })).status).toBe(200);

    const exact = 'Abcdefghij123456789x';
    expect(exact.length).toBe(20);
    const changed = await call('/api/auth/password/change', 'POST', {
      currentPassword: LOCAL_SEED_PASSWORD, newPassword: exact, confirmPassword: exact,
    }, token);
    expect(changed.status).toBe(200);
    expect((await call('/api/auth/login', 'POST', { email: buyer.email, password: exact })).status).toBe(200);
    expect((await call('/api/auth/login', 'POST', { email: buyer.email, password: LOCAL_SEED_PASSWORD })).status).toBe(401);
  });

  it('locks password login after 5 consecutive failures and clears lockout upon password reset', async () => {
    const email = 'lockout-user@local.le3eb.invalid';
    expect((await call('/api/auth/register', 'POST', {
      username: 'LockoutUser',
      email,
      password: 'CorrectPassword2026!',
      country: 'SA',
    })).status).toBe(201);

    for (let i = 1; i <= 4; i += 1) {
      const res = await call('/api/auth/login', 'POST', { email, password: `WrongPassword${i}!` });
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('AUTH_INVALID_CREDENTIALS');
      expect(res.body.error.details.remainingAttempts).toBe(5 - i);
    }

    // 5th consecutive failure triggers lockout (429).
    const fifth = await call('/api/auth/login', 'POST', { email, password: 'WrongPassword5!' });
    expect(fifth.status).toBe(429);
    expect(fifth.body.error.code).toBe('AUTH_LOGIN_RATE_LIMITED');
    expect(fifth.body.error.details.retryAfterSec).toBeGreaterThan(0);
    expect(Number(fifth.headers.get('retry-after'))).toBeGreaterThan(0);

    // Even the correct password is blocked while locked out.
    const blockedValid = await call('/api/auth/login', 'POST', { email, password: 'CorrectPassword2026!' });
    expect(blockedValid.status).toBe(429);
    expect(blockedValid.body.error.code).toBe('AUTH_LOGIN_RATE_LIMITED');

    // Resetting password via verified email code clears lockout so the user can sign in.
    const before = logLineCount();
    expect((await call('/api/auth/email-code/send', 'POST', { email, purpose: 'reset_password' })).status).toBe(200);
    const { code } = await readLatestEmailCode(email, 'reset_password', before);
    expect((await call('/api/auth/password/reset', 'POST', {
      email,
      code,
      newPassword: 'Unlocked2026!',
      confirmPassword: 'Unlocked2026!',
    })).status).toBe(200);
    expect((await call('/api/auth/login', 'POST', { email, password: 'Unlocked2026!' })).status).toBe(200);
  });

  it('restricts frozen accounts to deletion-request only and blocks refresh, password change, and password reset', async () => {
    const email = 'frozen-pw-user@local.le3eb.invalid';
    const created = await call('/api/auth/register', 'POST', {
      username: 'FrozenUser',
      email,
      password: 'ActivePassword2026!',
      country: 'SA',
    });
    expect(created.status).toBe(201);
    const userId = created.body.id as string;

    // Issue a session while active.
    const activeSession = (await call('/api/auth/login', 'POST', { email, password: 'ActivePassword2026!' })).body as SessionResponse;
    expect(activeSession.token).toBeTruthy();

    // Admin freezes the account.
    const adminEmail = LOCAL_SEED_ACCOUNTS.find(a => a.role === 'ADMIN')!.email;
    const admin = (await call('/api/auth/login', 'POST', { email: adminEmail, password: LOCAL_SEED_PASSWORD })).body as SessionResponse;
    const freezeRes = await call(`/api/admin/operations/users/${userId}/account-status`, 'POST', { accountStatus: 'FROZEN' }, admin.token);
    expect(freezeRes.status).toBe(200);

    // Password login grants only restricted deletion-request capability (never a business session).
    const loginRes = await call('/api/auth/login', 'POST', { email, password: 'ActivePassword2026!' });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body).toMatchObject({ kind: 'deletion-request', accountStatus: 'FROZEN' });
    expect(loginRes.body.token).toBeUndefined();
    expect(loginRes.body.refreshToken).toBeUndefined();
    expect(loginRes.body.deletionToken).toBeTypeOf('string');
    expect((await call('/api/auth/session', 'GET', undefined, loginRes.body.deletionToken)).status).toBe(401);
    expect((await call('/api/auth/password/change', 'POST', {
      currentPassword: 'ActivePassword2026!',
      newPassword: 'AnotherPassword2026!',
      confirmPassword: 'AnotherPassword2026!',
    }, loginRes.body.deletionToken)).status).toBe(401);

    // Refresh token is rejected for frozen user.
    const refreshRes = await call('/api/auth/refresh', 'POST', { refreshToken: activeSession.refreshToken });
    expect(refreshRes.status).toBe(401);
    expect(refreshRes.body.error.code).toBe('AUTH_REFRESH_INVALID');

    // Reset code request returns 200 (anti-enumeration) without sending a code.
    const beforeFrozen = logLineCount();
    const resetSend = await call('/api/auth/email-code/send', 'POST', { email, purpose: 'reset_password' });
    expect(resetSend.status).toBe(200);
    const logsAfterFrozen = readFileSync(path.join(app.root, 'logs/dev.log'), 'utf8').split('\n').filter(Boolean).slice(beforeFrozen).join('\n');
    expect(logsAfterFrozen).not.toContain(email);
  });

  it('respects account-deletion cooling and finalized states across password login, change, reset, and tokenEpoch', async () => {
    const email = 'deletion-pw-user@local.le3eb.invalid';
    const created = await call('/api/auth/register', 'POST', {
      username: 'DeletionPwUser',
      email,
      password: 'DeleteFlow2026!',
      country: 'SA',
    });
    expect(created.status).toBe(201);
    const userId = created.body.id as string;

    // Advance tokenEpoch via a normal password change before requesting deletion.
    const initial = (await call('/api/auth/login', 'POST', { email, password: 'DeleteFlow2026!' })).body as SessionResponse;
    const changed = await call('/api/auth/password/change', 'POST', {
      currentPassword: 'DeleteFlow2026!',
      newPassword: 'DeleteFlow2027!',
      confirmPassword: 'DeleteFlow2027!',
    }, initial.token);
    expect(changed.status).toBe(200);
    const activeToken = changed.body.session.token as string;
    expect(app.state().users.find((u: { id: string }) => u.id === userId).tokenEpoch).toBe(1);

    // Request account deletion (enters 7-day cooling period).
    const beforeDelCode = logLineCount();
    expect((await call('/api/account/deletion/code', 'POST', {}, activeToken)).status).toBe(200);
    let delCode = '';
    await expect.poll(() => {
      const lines = readFileSync(path.join(app.root, 'logs/dev.log'), 'utf8').split('\n').filter(Boolean).slice(beforeDelCode);
      const row = [...lines].reverse().find(line => line.includes('auth_email_code') && line.includes(`delete:${userId}`));
      delCode = row ? JSON.parse(row).code : '';
      return delCode;
    }, { timeout: 5000 }).toMatch(/^\d{6}$/);
    const preview = (await call('/api/account/deletion', 'GET', undefined, activeToken)).body;
    expect((await call('/api/account/deletion', 'POST', {
      code: delCode,
      confirmCoins: true,
      abandonDiamonds: true,
      diamondBalance: preview.diamonds,
      assetRevision: preview.revision,
    }, activeToken)).status).toBe(202);

    // During cooling: password login does NOT issue a normal session; it enters the restricted cancellation path.
    const coolingLogin = await call('/api/auth/login', 'POST', { email, password: 'DeleteFlow2027!' });
    expect(coolingLogin.status).toBe(200);
    expect(coolingLogin.body.kind).toBe('deletion');
    expect(coolingLogin.body.token).toBeUndefined();
    expect(coolingLogin.body.refreshToken).toBeUndefined();
    expect(coolingLogin.body.cancellationToken).toBeTypeOf('string');

    // During cooling: old business token & cancellation token cannot change password, and reset sends no code.
    expect((await call('/api/auth/password/change', 'POST', {
      currentPassword: 'DeleteFlow2027!',
      newPassword: 'BlockedDuringCool1!',
      confirmPassword: 'BlockedDuringCool1!',
    }, activeToken)).status).toBe(401);
    expect((await call('/api/auth/password/change', 'POST', {
      currentPassword: 'DeleteFlow2027!',
      newPassword: 'BlockedDuringCool1!',
      confirmPassword: 'BlockedDuringCool1!',
    }, coolingLogin.body.cancellationToken)).status).toBe(401);
    const beforeCoolingReset = logLineCount();
    expect((await call('/api/auth/email-code/send', 'POST', { email, purpose: 'reset_password' })).status).toBe(200);
    const logsAfterCoolingReset = readFileSync(path.join(app.root, 'logs/dev.log'), 'utf8').split('\n').filter(Boolean).slice(beforeCoolingReset).join('\n');
    expect(logsAfterCoolingReset).not.toContain(email);

    // Cancellation token remains compatible with non-zero tokenEpoch and restores normal password login.
    expect((await call('/api/account/deletion/cancel', 'POST', {}, coolingLogin.body.cancellationToken)).status).toBe(200);
    const restoredLogin = await call('/api/auth/login', 'POST', { email, password: 'DeleteFlow2027!' });
    expect(restoredLogin.status).toBe(200);
    expect(restoredLogin.body.token).toBeTypeOf('string');
    expect(restoredLogin.body.user.email).toBe(email);

    // Finalized/anonymized account: password login and password reset are completely rejected.
    await app.restart({}, () => {
      const fixture = app.state();
      const target = fixture.users.find((u: { id: string }) => u.id === userId);
      const now = Date.now();
      target.deletion = {
        requestId: 'req_finalize_pw_test',
        requestedAt: now - 8 * 24 * 60 * 60 * 1000,
        executeAfter: now - 1000,
        confirmedDiamonds: 0,
        assetSnapshot: { purchasedCoins: 0, giftedCoins: 0, diamonds: 0, revision: '0'.repeat(64) },
      };
      target.deletion.anonymizedAt = now - 500;
      target.accountStatus = 'FROZEN';
      target.passwordHash = '';
      target.email = `deleted-${userId}@deleted.invalid`;
      writeFileSync(path.join(app.root, 'backend/data/storage.json'), JSON.stringify(fixture));
    });
    const tombstoneEmail = `deleted-${userId}@deleted.invalid`;
    const deletedLoginOldEmail = await call('/api/auth/login', 'POST', { email, password: 'DeleteFlow2027!' });
    expect(deletedLoginOldEmail.status).toBe(401);
    expect(deletedLoginOldEmail.body.token).toBeUndefined();
    const deletedLoginTombstone = await call('/api/auth/login', 'POST', { email: tombstoneEmail, password: 'DeleteFlow2027!' });
    expect(deletedLoginTombstone.status).toBe(401);
    expect(deletedLoginTombstone.body.token).toBeUndefined();
    const beforeDeletedReset = logLineCount();
    expect((await call('/api/auth/email-code/send', 'POST', { email: tombstoneEmail, purpose: 'reset_password' })).status).toBe(200);
    const logsAfterDeletedReset = readFileSync(path.join(app.root, 'logs/dev.log'), 'utf8').split('\n').filter(Boolean).slice(beforeDeletedReset).join('\n');
    expect(logsAfterDeletedReset).not.toContain(tombstoneEmail);
  }, 30000); // Includes password hashing and a full disposable server restart.
});
