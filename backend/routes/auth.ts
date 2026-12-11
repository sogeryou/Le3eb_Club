import { RegionSignalsSchema } from "../../shared/regions.js";
import { ipSignal, observeAtLogin, parseClientSignals, placeAtRegistration, placementSignals, registrationOriginCountry } from '../domain/regions.js';
import type express from 'express';
import { randomUUID } from 'node:crypto';
import { EmailCodeLoginBodySchema, EmailCodeSendBodySchema, LoginBodySchema, RegisterBodySchema } from '../../shared/schemas.js';
import { hashPassword as hashPasswordArgon, verifyPassword as verifyPasswordArgon } from '../auth/password.js';
import { issueRefreshToken, revokeAccessToken, revokeRefreshToken, rotateRefreshToken, signAccessToken, verifyAccessToken, signCancellationToken, signDeletionRequestToken } from '../auth/tokens.js';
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
import { zValidate } from '../middleware/validate.js';
import { normalizeUserPassword } from '../state/jsonState.js';
import type { AppContext } from '../app/context.js';
import { isDeviceBanned } from './ops.js';
import { registerWelcomeAuth } from './welcomeAuth.js';

export function registerAuthRoutes(app: express.Application, ctx: AppContext) {
  app.use("/api/auth", (req, res, next) => {
    if (req.body?.regionSignals !== undefined && !RegionSignalsSchema.safeParse(req.body.regionSignals).success) return ctx.sendError(res, 422, "REGION_SIGNALS_INVALID", "Invalid signal contract");
    next();
  });
  const getAuthMeta = (req: express.Request, deviceId?: string) => ({
    deviceId,
    ip: req.ip,
    userAgent: req.headers['user-agent'],
  });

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
    const access = signAccessToken(user.id, user.role as 'USER' | 'PLAYER' | 'ADMIN', authVersion);
    const refresh = await issueRefreshToken(user.id, authVersion);
    if (user.deletion || isRestrictedStatus(user) || authVersion !== (user.authVersion ?? 0)) {
      await revokeRefreshToken(refresh.refreshToken);
      return restricted();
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

  registerWelcomeAuth(app, ctx, issueSessionForUser);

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
    const now = Date.now();
    const client = parseClientSignals(req.body?.regionSignals);
    const originCountry = registrationOriginCountry(body);
    const baseUser: AppContext['users'][number] = {
      id: 'user_' + randomUUID(),
      username: body.username,
      email,
      passwordHash: await hashPasswordArgon(body.password),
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
    const body = (req as express.Request & { validatedBody: { email: string; password: string; deviceId?: string } }).validatedBody;
    const email = normalizeAuthEmail(body.email);
    if (isDeviceBanned(ctx.deviceBans, body.deviceId)) {
      return ctx.sendError(res, 403, 'DEVICE_BANNED', 'Device is banned');
    }
    const user = ctx.users.find(u => normalizeAuthEmail(u.email) === email);
    if (user && !user.passwordHash && user.password) {
      normalizeUserPassword(user);
      ctx.persistState();
    }
    if (!user || !user.passwordHash) {
      return ctx.sendError(res, 401, 'AUTH_INVALID_CREDENTIALS', 'Invalid credentials');
    }
    const verified = await verifyPasswordArgon(body.password, user.passwordHash);
    if (!verified.valid) {
      return ctx.sendError(res, 401, 'AUTH_INVALID_CREDENTIALS', 'Invalid credentials');
    }
    if (user.role === 'ADMIN' && (user.accountStatus === 'FROZEN' || user.accountStatus === 'RISK_HOLD')) {
      return ctx.sendError(res, 403, 'AUTH_ACCOUNT_UNAVAILABLE', 'Account unavailable');
    }
    if (user.deletion || user.accountStatus === 'FROZEN' || user.accountStatus === 'RISK_HOLD') {
      return res.json(await issueSessionForUser(user));
    }
    if (verified.needsRehash) {
      user.passwordHash = await hashPasswordArgon(body.password);
    }
    if (body.deviceId) user.deviceId = body.deviceId;
    user.lastLoginAt = Date.now();
    observeAtLogin(user, placementSignals({ phone: user.phone, client: parseClientSignals(req.body?.regionSignals), ip: ipSignal(h => req.get(h), req.socket.remoteAddress) }), Date.now());
    ctx.persistState();
    res.json(await issueSessionForUser(user));
  });

  app.post('/api/auth/email-code/send', zValidate(EmailCodeSendBodySchema), async (req, res) => {
    const body = (req as express.Request & { validatedBody: { email: string; purpose: 'login' | 'register'; deviceId?: string; locale?: string } }).validatedBody;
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
      return ctx.sendError(res, 429, 'AUTH_EMAIL_CODE_COOLDOWN', 'Please wait before requesting another code', {
        retryAfterSec: limited.retryAfterSec,
      });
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
    if (user?.role === 'ADMIN') {
      return ctx.sendError(res, 403, 'AUTH_ACCOUNT_UNAVAILABLE', 'Account unavailable');
    }
    if (!user && process.env.NODE_ENV === 'production') {
      return ctx.sendError(res, 410, 'AUTH_USE_WELCOME', 'Register from the welcome screen');
    }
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
      observeAtLogin(user, placementSignals({ phone: user.phone, client, ip }), now);
    }
    ctx.persistState();
    res.json(await issueSessionForUser(user));
  });

  app.post('/api/auth/refresh', async (req, res) => {
    const refreshToken = String(req.body?.refreshToken || '');
    const rotated = await rotateRefreshToken(refreshToken);
    if (!rotated) return ctx.sendError(res, 401, 'AUTH_REFRESH_INVALID', 'Invalid refresh token');
    const user = ctx.getUserById(rotated.userId);
    if (!user) return ctx.sendError(res, 401, 'AUTH_USER_NOT_FOUND', 'User not found');
    if (user.deletion || user.accountStatus === 'FROZEN' || user.accountStatus === 'RISK_HOLD' || (user.authVersion ?? 0) !== rotated.authVersion) {
      await revokeRefreshToken(rotated.refreshToken);
      return ctx.sendError(res, 401, 'AUTH_REFRESH_INVALID', 'Invalid refresh token');
    }
    const access = signAccessToken(user.id, user.role as 'USER' | 'PLAYER' | 'ADMIN', user.authVersion ?? 0);
    res.json({ token: access.token, refreshToken: rotated.refreshToken });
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
    res.json({ ok: true });
  });

  app.get('/api/auth/session', ctx.authMiddleware, (req, res) => {
    const user = ctx.users.find(u => u.id === (req as any).authUserId);
    if (!user) {
      return ctx.sendError(res, 404, 'AUTH_USER_NOT_FOUND', 'User not found');
    }
    res.json(ctx.toPublicUser(user));
  });
}
