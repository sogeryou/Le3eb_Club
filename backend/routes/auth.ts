import { RegionSignalsSchema } from "../../shared/regions.js";
import { ipSignal, observeAtLogin, parseClientSignals, placeAtRegistration, placementSignals, registrationOriginCountry } from '../domain/regions.js';
import type express from 'express';
import { randomUUID } from 'node:crypto';
import {
  ChangePasswordBodySchema,
  EmailCodeLoginBodySchema,
  EmailCodeSendBodySchema,
  LoginBodySchema,
  PasswordResetBodySchema,
  RegisterBodySchema,
  SetPasswordBodySchema,
} from '../../shared/schemas.js';
import { isStrongPassword } from '../../shared/passwordPolicy.js';
import { hashPassword as hashPasswordArgon, verifyPassword as verifyPasswordArgon } from '../auth/password.js';
import { checkPasswordLockout, clearPasswordFailures, recordPasswordFailure } from '../auth/passwordLoginLimit.js';
import {
  issueRefreshToken,
  revokeAccessToken,
  revokeRefreshToken,
  rotateRefreshToken,
  accessTokenSubject,
  refreshTokenUser,
  signAccessToken,
  signCancellationToken,
  signDeletionRequestToken,
  verifyAccessToken,
} from '../auth/tokens.js';
import {
  EMAIL_CODE_COOLDOWN_SEC,
  EMAIL_CODE_TTL_SEC,
  generateEmailCode,
  hashEmailCode,
  localAuthRateLimiter,
  deliverEmailCode,
  localVerificationCodeStore,
  normalizeAuthEmail,
} from '../auth/emailCode.js';
import type { EmailCodePurpose } from '../auth/contracts.js';
import { zValidate } from '../middleware/validate.js';
import { normalizeUserPassword } from '../state/jsonState.js';
import type { AppContext } from '../app/context.js';
import { isDeviceBanned } from './ops.js';
import { installationId, registration, removal, type createDevicePush } from '../domain/devicePush.js';
import { registerLoginMethods } from './loginMethods.js';
import { registerWelcomeAuth } from './welcomeAuth.js';
import { clearRefreshCookie, isBrowserRequest, originAllowed, readRefreshCookie, webRefreshCookie } from '../auth/refreshCookie.js';
import { rejectIfWordlistBlocked } from '../domain/contentWordlist.js';

type AuthReq = express.Request & { authUserId?: string; authJti?: string };

export function registerAuthRoutes(app: express.Application, ctx: AppContext, push: ReturnType<typeof createDevicePush>) {
  // Browsers get the refresh token as an httpOnly cookie; see auth/refreshCookie.ts.
  const corsAllowlist = (process.env.CORS_ALLOWLIST || 'http://localhost:3000,http://localhost:5173').split(',').map(s => s.trim());
  app.use('/api/auth', webRefreshCookie(revokeRefreshToken));
  const devicePath = '/api/notifications/devices';
  app.use(devicePath, (_req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); }, ctx.authMiddleware);
  app.put(devicePath, async (req, res) => {
    const userId = (req as AuthReq).authUserId!;
    if (ctx.getUserById(userId)?.role === 'ADMIN') return ctx.sendError(res, 403, 'DEVICE_FORBIDDEN', 'User account required');
    const input = registration.safeParse(req.body);
    if (!input.success) return ctx.sendError(res, 422, 'DEVICE_INVALID', 'Invalid registration');
    try {
      const result = await push.register(userId, input.data, ctx.persistState);
      if (!result) return ctx.sendError(res, 409, 'DEVICE_CONFLICT', 'Registration superseded or device limit reached');
      res.json(result);
    } catch { ctx.sendError(res, 503, 'DEVICE_UNAVAILABLE', 'Cannot register device'); }
  });
  app.delete(devicePath, (req, res) => {
    const input = removal.safeParse(req.body);
    if (!input.success) return ctx.sendError(res, 422, 'DEVICE_INVALID', 'Invalid registration');
    push.remove((req as AuthReq).authUserId!, ctx.persistState, { installationId: input.data.installationId, registrationId: input.data.registrationId });
    res.json({ ok: true });
  });
  app.use("/api/auth", (req, res, next) => {
    if (req.body?.regionSignals !== undefined && !RegionSignalsSchema.safeParse(req.body.regionSignals).success) return ctx.sendError(res, 422, "REGION_SIGNALS_INVALID", "Invalid signal contract");
    next();
  });
  const getAuthMeta = (req: express.Request, deviceId?: string) => ({
    deviceId,
    ip: req.ip,
    userAgent: req.headers['user-agent'],
  });
  const hasUserPassword = (user: (typeof ctx.users)[number]) => Boolean(user.passwordHash && user.passwordHash.trim());

  const issueSessionForUser = async (user: (typeof ctx.users)[number]) => {
    const restricted = () => user.deletion
      ? { kind: 'deletion' as const,
          cancellationToken: !user.deletion.anonymizedAt && Date.now() < user.deletion.executeAfter
            ? signCancellationToken(user.id, user.deletion.requestId) : null,
          executeAfter: user.deletion.executeAfter }
      : { kind: 'deletion-request' as const,
          deletionToken: signDeletionRequestToken(user.id, user.authVersion ?? 0),
          accountStatus: user.accountStatus };
    const isRestrictedStatus = (u: (typeof ctx.users)[number]) =>
      u.accountStatus === 'FROZEN' || u.accountStatus === 'RISK_HOLD';
    if (user.deletion || isRestrictedStatus(user)) return restricted();
    const authVersion = user.authVersion ?? 0;
    const epoch = user.tokenEpoch ?? 0;
    const access = signAccessToken(user.id, user.role as 'USER' | 'PLAYER' | 'ADMIN', authVersion, epoch);
    const refresh = await issueRefreshToken(user.id, authVersion, epoch);
    if (user.deletion || isRestrictedStatus(user)) {
      await revokeRefreshToken(refresh.refreshToken);
      return restricted();
    }
    if (authVersion !== (user.authVersion ?? 0) || epoch !== (user.tokenEpoch ?? 0)) {
      await revokeRefreshToken(refresh.refreshToken);
      throw new Error('AUTH_SESSION_SUPERSEDED');
    }
    const legacyToken = ctx.createToken();
    ctx.sessions[legacyToken] = { token: legacyToken, userId: user.id, authVersion, expiresAt: Date.now() + 24 * 60 * 60 * 1000 };
    ctx.persistState();
    return {
      token: access.token,
      refreshToken: refresh.refreshToken,
      legacyToken,
      user: ctx.toPublicUser(user),
    };
  };

  /**
   * Invalidates all existing access tokens, refresh tokens, and legacy sessions
   * for the user by incrementing tokenEpoch and clearing stored legacy sessions.
   */
  const revokeAllUserSessions = async (user: (typeof ctx.users)[number], currentAccessJti?: string) => {
    user.tokenEpoch = (user.tokenEpoch ?? 0) + 1;
    for (const [sessToken, sess] of Object.entries(ctx.sessions)) {
      if (sess.userId === user.id) delete ctx.sessions[sessToken];
    }
    if (currentAccessJti) {
      await revokeAccessToken(currentAccessJti);
    }
    await clearPasswordFailures('login', normalizeAuthEmail(user.email));
    await clearPasswordFailures('change', user.id);
  };

  registerWelcomeAuth(app, ctx, issueSessionForUser);
  registerLoginMethods(app, ctx);

  app.post('/api/auth/register', zValidate(RegisterBodySchema), async (req, res) => {
    if (process.env.NODE_ENV === 'production') {
      return ctx.sendError(res, 410, 'AUTH_USE_WELCOME', 'Register from the welcome screen');
    }
    const body = (req as express.Request & { validatedBody: { username: string; email: string; password: string; country?: string; nationality?: string; deviceId?: string } }).validatedBody;
    const email = normalizeAuthEmail(body.email);
    if (isDeviceBanned(ctx.deviceBans, body.deviceId)) {
      return ctx.sendError(res, 403, 'DEVICE_BANNED', 'Device is banned');
    }
    if (ctx.users.some(u => normalizeAuthEmail(u.email) === email)) {
      return ctx.sendError(res, 409, 'AUTH_EMAIL_EXISTS', 'Email already exists');
    }
    if (rejectIfWordlistBlocked(ctx, res, 'username', body.username)) return;
    const now = Date.now();
    const client = parseClientSignals(req.body?.regionSignals);
    const originCountry = registrationOriginCountry(body);
    const baseUser: AppContext['users'][number] = {
      id: 'user_' + randomUUID(),
      username: body.username,
      email,
      passwordHash: await hashPasswordArgon(body.password),
      passwordUpdatedAt: now,
      tokenEpoch: 0,
      role: 'USER' as const,
      createdAt: now,
      gender: 'U' as const,
      accountStatus: 'ACTIVE' as const,
      followCount: 0,
      lastLoginAt: now,
      deviceId: body.deviceId,
      ...(body.country ? { country: body.country } : {}),
      ...(body.nationality ? { nationality: body.nationality } : {}),
    };
    const user = placeAtRegistration(
      baseUser,
      placementSignals({ nationality: originCountry, client, ip: ipSignal(h => req.get(h), req.socket.remoteAddress) }),
      client?.platform,
      now,
    );
    ctx.users.push(user);
    ctx.wallets[user.id] = { userId: user.id, balance: 0, lastUpdated: now };
    ctx.persistState();
    res.status(201).json({ id: user.id, username: user.username, email: user.email, role: user.role, region: user.region });
  });

  app.post('/api/auth/login', zValidate(LoginBodySchema), async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const body = (req as express.Request & { validatedBody: { email: string; password: string; deviceId?: string } }).validatedBody;
    const email = normalizeAuthEmail(body.email);
    if (isDeviceBanned(ctx.deviceBans, body.deviceId)) {
      return ctx.sendError(res, 403, 'DEVICE_BANNED', 'Device is banned');
    }
    const lockout = await checkPasswordLockout('login', email);
    if (lockout.locked) {
      res.set('Retry-After', String(lockout.retryAfterSec));
      return ctx.sendError(res, 429, 'AUTH_LOGIN_RATE_LIMITED', 'Too many failed login attempts', {
        retryAfterSec: lockout.retryAfterSec,
      });
    }
    const user = ctx.users.find(u => normalizeAuthEmail(u.email) === email);
    if (user && !user.passwordHash && user.password) {
      normalizeUserPassword(user);
      ctx.persistState();
    }
    const failLogin = async () => {
      const outcome = await recordPasswordFailure('login', email);
      if (outcome.locked) {
        res.set('Retry-After', String(outcome.retryAfterSec));
        return ctx.sendError(res, 429, 'AUTH_LOGIN_RATE_LIMITED', 'Too many failed login attempts', {
          retryAfterSec: outcome.retryAfterSec,
        });
      }
      return ctx.sendError(res, 401, 'AUTH_INVALID_CREDENTIALS', 'Invalid credentials', {
        remainingAttempts: outcome.remainingAttempts,
      });
    };
    if (!user || user.deletion?.anonymizedAt || !hasUserPassword(user)) {
      return failLogin();
    }
    const version = user.authVersion;
    const verified = await verifyPasswordArgon(body.password, user.passwordHash);
    if (!verified.valid) {
      return failLogin();
    }
    if (user.role === 'ADMIN' && (user.accountStatus === 'FROZEN' || user.accountStatus === 'RISK_HOLD')) {
      return ctx.sendError(res, 403, 'AUTH_ACCOUNT_UNAVAILABLE', 'Account unavailable');
    }
    await clearPasswordFailures('login', email);
    if (version !== user.authVersion) return ctx.sendError(res, 409, 'AUTH_ACCOUNT_CHANGED', 'Sign in again');
    if (user.deletion || user.accountStatus === 'FROZEN' || user.accountStatus === 'RISK_HOLD') {
      return res.json(await issueSessionForUser(user));
    }
    if (verified.needsRehash) {
      const upgraded = await hashPasswordArgon(body.password);
      if (version !== user.authVersion) return ctx.sendError(res, 409, 'AUTH_ACCOUNT_CHANGED', 'Sign in again');
      user.passwordHash = upgraded;
    }
    if (body.deviceId) user.deviceId = body.deviceId;
    const loginAt = Date.now();
    user.lastLoginAt = loginAt;
    observeAtLogin(user, placementSignals({ phone: user.phone, client: parseClientSignals(req.body?.regionSignals), ip: ipSignal(h => req.get(h), req.socket.remoteAddress) }), loginAt);
    ctx.persistState();
    try { ctx.companionLevelService?.recordCompanionLoginDay(user.id, loginAt); } catch { /* non-fatal */ }
    res.json(await issueSessionForUser(user));
  });

  app.post('/api/auth/email-code/send', zValidate(EmailCodeSendBodySchema), (req, res, next) => {
    const { purpose, email } = (req as express.Request & { validatedBody: { purpose: EmailCodePurpose; email: string } }).validatedBody;
    if (!['link_google', 'unlink_google', 'link_email'].includes(purpose)) return next();
    res.set('Cache-Control', 'no-store');
    return ctx.authMiddleware(req, res, () => {
      const user = ctx.getUserById((req as AuthReq).authUserId ?? '');
      if (!user || user.role === 'ADMIN' || user.deletion || user.deletionReview || normalizeAuthEmail(user.email) !== normalizeAuthEmail(email)) {
        return ctx.sendError(res, 403, 'AUTH_ACCOUNT_UNAVAILABLE', 'Account unavailable');
      }
      next();
    });
  }, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const body = (req as express.Request & { validatedBody: { email: string; purpose: EmailCodePurpose; deviceId?: string; locale?: string } }).validatedBody;
    const email = normalizeAuthEmail(body.email);
    if (isDeviceBanned(ctx.deviceBans, body.deviceId)) {
      return ctx.sendError(res, 403, 'DEVICE_BANNED', 'Device is banned');
    }
    const limited = await localAuthRateLimiter.checkEmailCodeSend({
      email,
      purpose: body.purpose,
      meta: getAuthMeta(req, body.deviceId),
    });
    if ('retryAfterSec' in limited) {
      res.set('Retry-After', String(limited.retryAfterSec));
      return ctx.sendError(res, 429, 'AUTH_EMAIL_CODE_COOLDOWN', 'Please wait before requesting another code', {
        retryAfterSec: limited.retryAfterSec,
      });
    }
    if (body.purpose === 'reset_password') {
      const target = ctx.users.find(u => normalizeAuthEmail(u.email) === email);
      // Anti-enumeration: always return 200 with identical shape even if the email does not belong to an eligible account.
      if (!target || target.deletion || target.accountStatus === 'FROZEN' || target.accountStatus === 'RISK_HOLD' || target.role === 'ADMIN') {
        return res.json({
          ok: true,
          purpose: body.purpose,
          expiresInSec: EMAIL_CODE_TTL_SEC,
          cooldownSec: EMAIL_CODE_COOLDOWN_SEC,
        });
      }
    }
    const code = generateEmailCode();
    const record = await localVerificationCodeStore.create({
      email,
      purpose: body.purpose,
      codeHash: hashEmailCode(code),
      ttlSec: EMAIL_CODE_TTL_SEC,
      meta: getAuthMeta(req, body.deviceId),
    });
    try {
      await deliverEmailCode({ to: email, code, purpose: body.purpose, expiresInSec: EMAIL_CODE_TTL_SEC, locale: body.locale });
    } catch {
      await localVerificationCodeStore.consume(record.id, Date.now());
      return ctx.sendError(res, 503, 'AUTH_MAIL_UNAVAILABLE', 'Verification email is unavailable');
    }
    res.json({
      ok: true,
      purpose: body.purpose,
      expiresInSec: EMAIL_CODE_TTL_SEC,
      cooldownSec: EMAIL_CODE_COOLDOWN_SEC,
    });
  });

  app.post('/api/auth/email-code/login', zValidate(EmailCodeLoginBodySchema), async (req, res) => {
    const body = (req as express.Request & { validatedBody: { email: string; code: string; username?: string; country?: string; nationality?: string; deviceId?: string } }).validatedBody;
    const email = normalizeAuthEmail(body.email);
    if (isDeviceBanned(ctx.deviceBans, body.deviceId)) {
      return ctx.sendError(res, 403, 'DEVICE_BANNED', 'Device is banned');
    }
    const limited = await localAuthRateLimiter.checkLoginAttempt({
      email,
      provider: 'email_code',
      meta: getAuthMeta(req, body.deviceId),
    });
    if ('retryAfterSec' in limited) {
      return ctx.sendError(res, 429, 'AUTH_LOGIN_RATE_LIMITED', 'Too many login attempts', {
        retryAfterSec: limited.retryAfterSec,
      });
    }

    let user = ctx.users.find(u => normalizeAuthEmail(u.email) === email);
    if (user?.role === 'ADMIN' || user?.deletion?.anonymizedAt) {
      return ctx.sendError(res, 403, 'AUTH_ACCOUNT_UNAVAILABLE', 'Account unavailable');
    }
    if (!user && process.env.NODE_ENV === 'production') {
      return ctx.sendError(res, 410, 'AUTH_USE_WELCOME', 'Register from the welcome screen');
    }
    if (!user && rejectIfWordlistBlocked(ctx, res, 'username', body.username?.trim())) return;
    if (!localVerificationCodeStore.redeem(email, 'login', body.code)) {
      return ctx.sendError(res, 401, 'AUTH_EMAIL_CODE_INVALID', 'Invalid or expired verification code');
    }
    if (user && (user.deletion || user.accountStatus === 'FROZEN' || user.accountStatus === 'RISK_HOLD')) {
      return res.json(await issueSessionForUser(user));
    }

    const now = Date.now();
    const client = parseClientSignals(req.body?.regionSignals);
    const ip = ipSignal(h => req.get(h), req.socket.remoteAddress);
    if (!user) {
      const username = body.username?.trim() || `user_${Math.random().toString(36).slice(2, 8)}`;
      const originCountry = registrationOriginCountry(body);
      const newUser: AppContext['users'][number] = {
        id: 'user_' + randomUUID(),
        username,
        email,
        passwordHash: '',
        tokenEpoch: 0,
        role: 'USER' as const,
        createdAt: now,
        gender: 'U' as const,
        accountStatus: 'ACTIVE' as const,
        followCount: 0,
        lastLoginAt: now,
        emailVerifiedAt: now,
        deviceId: body.deviceId,
        ...(body.country ? { country: body.country } : {}),
        ...(body.nationality ? { nationality: body.nationality } : {}),
      };
      user = placeAtRegistration(newUser, placementSignals({ nationality: originCountry, client, ip }), client?.platform, now);
      ctx.users.push(user);
      ctx.wallets[user.id] = { userId: user.id, balance: 0, lastUpdated: now };
    } else {
      if (body.deviceId) user.deviceId = body.deviceId;
      user.lastLoginAt = now;
      user.emailVerifiedAt = user.emailVerifiedAt || now;
      if (user.googleSubject) user.emailLoginVerifiedAt = now;
      observeAtLogin(user, placementSignals({ phone: user.phone, client, ip }), now);
    }
    ctx.persistState();
    try { ctx.companionLevelService?.recordCompanionLoginDay(user.id, now); } catch { /* non-fatal */ }
    res.json(await issueSessionForUser(user));
  });

  app.post('/api/auth/password/set', ctx.authMiddleware, zValidate(SetPasswordBodySchema), async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const authReq = req as AuthReq & { validatedBody: { newPassword: string; confirmPassword?: string } };
    const body = authReq.validatedBody;
    const user = authReq.authUserId ? ctx.getUserById(authReq.authUserId) : undefined;
    if (!user) {
      return ctx.sendError(res, 404, 'AUTH_USER_NOT_FOUND', 'User not found');
    }
    if (user.deletion || user.accountStatus === 'FROZEN' || user.accountStatus === 'RISK_HOLD') {
      return ctx.sendError(res, 403, 'AUTH_ACCOUNT_UNAVAILABLE', 'Account unavailable');
    }
    if (!user.passwordHash && user.password) {
      normalizeUserPassword(user);
    }
    if (hasUserPassword(user)) {
      return ctx.sendError(res, 409, 'AUTH_PASSWORD_ALREADY_SET', 'Password is already set; change it instead');
    }
    if (body.confirmPassword !== undefined && body.newPassword !== body.confirmPassword) {
      return ctx.sendError(res, 422, 'AUTH_PASSWORD_MISMATCH', 'Passwords do not match');
    }
    if (!isStrongPassword(body.newPassword)) {
      return ctx.sendError(res, 422, 'AUTH_PASSWORD_WEAK', 'Password must be 8-20 characters and include at least one letter and one number');
    }
    const now = Date.now();
    const version = user.authVersion;
    const passwordHash = await hashPasswordArgon(body.newPassword);
    if (version !== user.authVersion) return ctx.sendError(res, 409, 'AUTH_ACCOUNT_CHANGED', 'Sign in again');
    user.passwordHash = passwordHash;
    delete user.password;
    user.passwordUpdatedAt = now;
    await revokeAllUserSessions(user, authReq.authJti);
    if (version !== user.authVersion) return ctx.sendError(res, 409, 'AUTH_ACCOUNT_CHANGED', 'Sign in again');
    ctx.appendAuditLog(user.id, 'AUTH_PASSWORD_SET', 'user', user.id, { tokenEpoch: user.tokenEpoch });
    const session = await issueSessionForUser(user);
    if ('kind' in session) {
      return ctx.sendError(res, 403, 'AUTH_ACCOUNT_UNAVAILABLE', 'Account unavailable');
    }
    res.json({ ok: true, session });
  });

  app.post('/api/auth/password/change', ctx.authMiddleware, zValidate(ChangePasswordBodySchema), async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const authReq = req as AuthReq & { validatedBody: { currentPassword: string; newPassword: string; confirmPassword?: string } };
    const body = authReq.validatedBody;
    const user = authReq.authUserId ? ctx.getUserById(authReq.authUserId) : undefined;
    if (!user) {
      return ctx.sendError(res, 404, 'AUTH_USER_NOT_FOUND', 'User not found');
    }
    if (user.deletion || user.accountStatus === 'FROZEN' || user.accountStatus === 'RISK_HOLD') {
      return ctx.sendError(res, 403, 'AUTH_ACCOUNT_UNAVAILABLE', 'Account unavailable');
    }
    if (!user.passwordHash && user.password) {
      normalizeUserPassword(user);
      ctx.persistState();
    }
    if (!hasUserPassword(user)) {
      return ctx.sendError(res, 409, 'AUTH_PASSWORD_NOT_SET', 'No password is set for this account');
    }
    const version = user.authVersion;
    const lockout = await checkPasswordLockout('change', user.id);
    if (lockout.locked) {
      res.set('Retry-After', String(lockout.retryAfterSec));
      return ctx.sendError(res, 429, 'AUTH_LOGIN_RATE_LIMITED', 'Too many failed password attempts', {
        retryAfterSec: lockout.retryAfterSec,
      });
    }
    if (body.confirmPassword !== undefined && body.newPassword !== body.confirmPassword) {
      return ctx.sendError(res, 422, 'AUTH_PASSWORD_MISMATCH', 'Passwords do not match');
    }
    if (!isStrongPassword(body.newPassword)) {
      return ctx.sendError(res, 422, 'AUTH_PASSWORD_WEAK', 'Password must be 8-20 characters and include at least one letter and one number');
    }
    const verified = await verifyPasswordArgon(body.currentPassword, user.passwordHash);
    if (!verified.valid) {
      const outcome = await recordPasswordFailure('change', user.id);
      if (outcome.locked) {
        res.set('Retry-After', String(outcome.retryAfterSec));
        return ctx.sendError(res, 429, 'AUTH_LOGIN_RATE_LIMITED', 'Too many failed password attempts', {
          retryAfterSec: outcome.retryAfterSec,
        });
      }
      return ctx.sendError(res, 401, 'AUTH_CURRENT_PASSWORD_INVALID', 'Current password is incorrect', {
        remainingAttempts: outcome.remainingAttempts,
      });
    }
    if (body.newPassword === body.currentPassword) {
      return ctx.sendError(res, 422, 'AUTH_PASSWORD_UNCHANGED', 'New password must be different from the current password');
    }
    const now = Date.now();
    const passwordHash = await hashPasswordArgon(body.newPassword);
    if (version !== user.authVersion) return ctx.sendError(res, 409, 'AUTH_ACCOUNT_CHANGED', 'Sign in again');
    user.passwordHash = passwordHash;
    delete user.password;
    user.passwordUpdatedAt = now;
    await revokeAllUserSessions(user, authReq.authJti);
    if (version !== user.authVersion) return ctx.sendError(res, 409, 'AUTH_ACCOUNT_CHANGED', 'Sign in again');
    ctx.appendAuditLog(user.id, 'AUTH_PASSWORD_CHANGED', 'user', user.id, { tokenEpoch: user.tokenEpoch });
    const session = await issueSessionForUser(user);
    if ('kind' in session) {
      return ctx.sendError(res, 403, 'AUTH_ACCOUNT_UNAVAILABLE', 'Account unavailable');
    }
    res.json({ ok: true, session });
  });

  app.post('/api/auth/password/reset', zValidate(PasswordResetBodySchema), async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const body = (req as express.Request & { validatedBody: { email: string; code: string; newPassword: string; confirmPassword?: string; deviceId?: string } }).validatedBody;
    const email = normalizeAuthEmail(body.email);
    if (isDeviceBanned(ctx.deviceBans, body.deviceId)) {
      return ctx.sendError(res, 403, 'DEVICE_BANNED', 'Device is banned');
    }
    if (body.confirmPassword !== undefined && body.newPassword !== body.confirmPassword) {
      return ctx.sendError(res, 422, 'AUTH_PASSWORD_MISMATCH', 'Passwords do not match');
    }
    if (!isStrongPassword(body.newPassword)) {
      return ctx.sendError(res, 422, 'AUTH_PASSWORD_WEAK', 'Password must be 8-20 characters and include at least one letter and one number');
    }
    if (!localVerificationCodeStore.redeem(email, 'reset_password', body.code)) {
      return ctx.sendError(res, 401, 'AUTH_EMAIL_CODE_INVALID', 'Invalid or expired verification code');
    }
    const user = ctx.users.find(u => normalizeAuthEmail(u.email) === email);
    if (!user || user.deletion || user.accountStatus === 'FROZEN' || user.accountStatus === 'RISK_HOLD' || user.role === 'ADMIN') {
      return ctx.sendError(res, 401, 'AUTH_EMAIL_CODE_INVALID', 'Invalid or expired verification code');
    }
    const now = Date.now();
    const version = user.authVersion;
    const passwordHash = await hashPasswordArgon(body.newPassword);
    if (version !== user.authVersion) return ctx.sendError(res, 409, 'AUTH_ACCOUNT_CHANGED', 'Sign in again');
    user.passwordHash = passwordHash;
    delete user.password;
    user.passwordUpdatedAt = now;
    user.emailVerifiedAt = user.emailVerifiedAt || now;
    await revokeAllUserSessions(user);
    ctx.appendAuditLog(user.id, 'AUTH_PASSWORD_RESET', 'user', user.id, { tokenEpoch: user.tokenEpoch });
    ctx.persistState();
    res.json({ ok: true });
  });

  app.post('/api/auth/refresh', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const bodyToken = String(req.body?.refreshToken || '');
    // The cookie is only honoured for a browser request from an origin the API already serves.
    const cookieToken = bodyToken ? '' : readRefreshCookie(req);
    if (cookieToken && !originAllowed(req, corsAllowlist)) {
      return ctx.sendError(res, 403, 'AUTH_REFRESH_ORIGIN_REJECTED', 'Refresh is not allowed from this origin');
    }
    const refreshToken = bodyToken || cookieToken;
    // Any 401 below ends this browser's session, so its cookie goes too.
    const fromBrowser = isBrowserRequest(req);
    const rotated = await rotateRefreshToken(refreshToken, userId => {
      const candidate = ctx.getUserById(userId);
      if (!candidate || candidate.deletion || candidate.accountStatus === 'FROZEN' || candidate.accountStatus === 'RISK_HOLD') return null;
      return { authVersion: candidate.authVersion ?? 0, epoch: candidate.tokenEpoch ?? 0 };
    });
    if (!rotated) {
      if (fromBrowser) clearRefreshCookie(res);
      return ctx.sendError(res, 401, 'AUTH_REFRESH_INVALID', 'Invalid refresh token');
    }
    const user = ctx.getUserById(rotated.userId);
    if (!user) {
      await revokeRefreshToken(rotated.refreshToken);
      if (fromBrowser) clearRefreshCookie(res);
      return ctx.sendError(res, 401, 'AUTH_USER_NOT_FOUND', 'User not found');
    }
    if (
      user.deletion
      || user.accountStatus === 'FROZEN'
      || user.accountStatus === 'RISK_HOLD'
      || (user.authVersion ?? 0) !== rotated.authVersion
      || (user.tokenEpoch ?? 0) !== rotated.epoch
    ) {
      await revokeRefreshToken(rotated.refreshToken);
      if (fromBrowser) clearRefreshCookie(res);
      return ctx.sendError(res, 401, 'AUTH_REFRESH_INVALID', 'Invalid refresh token');
    }
    const access = signAccessToken(user.id, user.role as 'USER' | 'PLAYER' | 'ADMIN', user.authVersion ?? 0, user.tokenEpoch ?? 0);
    try { ctx.companionLevelService?.recordCompanionLoginDay(user.id, Date.now()); } catch { /* non-fatal */ }
    res.json({ token: access.token, refreshToken: rotated.refreshToken });
  });

  // Runs before the access-token check: signing out must end the browser's refresh token even when
  // the access token has already expired. The cookie is only ended for the account that is signing
  // out: a tab still showing an earlier account must not end the session another tab started since.
  app.post('/api/auth/logout', async (req, res, next) => {
    const cookieToken = readRefreshCookie(req);
    if (cookieToken) {
      const raw = req.headers.authorization || '';
      const subject = raw.startsWith('Bearer ') ? accessTokenSubject(raw.slice(7)) : null;
      const owner = await refreshTokenUser(cookieToken);
      if (subject && owner === subject) {
        await revokeRefreshToken(cookieToken);
        clearRefreshCookie(res);
      } else if (owner === null) {
        // Already spent or expired: nothing to protect, drop the dead cookie.
        clearRefreshCookie(res);
      }
    }
    next();
  });

  app.post('/api/auth/logout', ctx.authMiddleware, async (req, res) => {
    const raw = req.headers.authorization || '';
    const token = raw.startsWith('Bearer ') ? raw.slice(7) : '';
    const access = token.includes('.') ? await verifyAccessToken(token) : null;
    if (access) await revokeAccessToken(access.jti);
    if (token && ctx.sessions[token]) {
      delete ctx.sessions[token];
      ctx.persistState();
    }
    const refreshToken = String(req.body?.refreshToken || '');
    if (refreshToken) await revokeRefreshToken(refreshToken);
    // Older clients cannot identify the installation. Fail closed for that account.
    const installation = installationId.safeParse(req.body?.installationId);
    push.remove((req as AuthReq).authUserId!, ctx.persistState, installation.success ? { installationId: installation.data } : undefined);
    res.json({ ok: true });
  });

  app.get('/api/auth/session', ctx.authMiddleware, (req, res) => {
    const authUserId = (req as AuthReq).authUserId;
    const user = ctx.users.find(u => u.id === authUserId);
    if (!user) {
      return ctx.sendError(res, 404, 'AUTH_USER_NOT_FOUND', 'User not found');
    }
    try { ctx.companionLevelService?.recordCompanionLoginDay(user.id, Date.now()); } catch { /* non-fatal */ }
    res.json(ctx.toPublicUser(user));
  });
}
