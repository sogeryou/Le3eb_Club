import type express from 'express';
import { z } from 'zod';
import type { AppContext } from '../app/context.js';
import { localVerificationCodeStore, normalizeAuthEmail } from '../auth/emailCode.js';
import { getCache } from '../cache/redis.js';
import { proofKey, type Proof } from './welcomeAuth.js';

type User = AppContext['users'][number];
const base = '/api/auth/login-methods';
const confirmation = z.object({
  email: z.string().trim().email().max(254).transform(normalizeAuthEmail),
  code: z.string().regex(/^\d{6}$/),
}).strict();
const googleLink = confirmation.extend({ googleTicket: z.string().regex(/^[\w-]{43}$/) });

function methods(user: User) {
  const googleLinked = Boolean(user.googleSubject);
  // Google registration also sets emailVerifiedAt. Only independent mailbox proof counts here.
  const emailLinked = !googleLinked || Boolean(user.emailLoginVerifiedAt || user.passwordHash?.trim());
  return { email: user.email, googleLinked, emailLinked, canUnlinkGoogle: googleLinked && emailLinked };
}

export function registerLoginMethods(app: express.Application, ctx: AppContext) {
  const fail = (res: express.Response, status: number, code: string) => ctx.sendError(res, status, code, code);
  app.use(base, (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); }, ctx.authMiddleware,
    (req, res, next) => {
      const user = ctx.getUserById((req as express.Request & { authUserId: string }).authUserId);
      if (!user || user.role === 'ADMIN' || user.deletion || user.deletionReview) return fail(res, 403, 'AUTH_ACCOUNT_UNAVAILABLE');
      res.locals.account = user;
      next();
    });
  app.get(base, (_req, res) => res.json(methods(res.locals.account)));

  const change = (purpose: 'link_google' | 'unlink_google' | 'link_email'): express.RequestHandler => async (req, res) => {
    const user: User = res.locals.account;
    const parsed = (purpose === 'link_google' ? googleLink : confirmation).safeParse(req.body);
    if (!parsed.success) return fail(res, 422, 'AUTH_FIELDS_INVALID');
    const { email, code } = parsed.data;
    if (email !== normalizeAuthEmail(user.email)) return fail(res, 409, 'AUTH_ACCOUNT_CHANGED');
    const version = user.authVersion ?? 0;
    const epoch = user.tokenEpoch ?? 0;
    let subject: string | undefined;
    if ('googleTicket' in parsed.data) {
      const key = proofKey(parsed.data.googleTicket as string);
      try {
        const cache = getCache();
        const raw = await cache.get(key);
        const proof: Proof | null = raw && JSON.parse(raw);
        if (!proof?.subject || proof.kind !== 'confirm-google' || proof.userId !== user.id ||
            proof.email !== email || (proof.authVersion ?? 0) !== version || !(await cache.del(key))) {
          return fail(res, 401, 'AUTH_PROOF_EXPIRED');
        }
        subject = proof.subject;
      } catch {
        return fail(res, 503, 'AUTH_UNAVAILABLE');
      }
    }

    // No await between rechecking current ownership, redeeming the code and persisting.
    if (ctx.getUserById(user.id) !== user || (user.authVersion ?? 0) !== version || (user.tokenEpoch ?? 0) !== epoch ||
        user.deletion || user.deletionReview ||
        user.role === 'ADMIN' || user.accountStatus === 'FROZEN' || user.accountStatus === 'RISK_HOLD' ||
        normalizeAuthEmail(user.email) !== email || ctx.users.some(u => u !== user && normalizeAuthEmail(u.email) === email)) {
      return fail(res, 409, 'AUTH_ACCOUNT_CHANGED');
    }
    if (purpose === 'link_google') {
      if (!subject || user.googleSubject || ctx.users.some(u => u.googleSubject === subject)) return fail(res, 409, 'AUTH_GOOGLE_ALREADY_LINKED');
    } else {
      if (!user.googleSubject) return fail(res, 409, 'AUTH_GOOGLE_NOT_LINKED');
      if (purpose === 'unlink_google' && !methods(user).canUnlinkGoogle) return fail(res, 409, 'AUTH_LAST_LOGIN_METHOD');
      if (purpose === 'link_email' && methods(user).emailLinked) return fail(res, 409, 'AUTH_EMAIL_ALREADY_LINKED');
    }
    if (!localVerificationCodeStore.redeem(email, purpose, code)) return fail(res, 401, 'AUTH_EMAIL_CODE_INVALID');
    const before = { ...user };
    const auditCount = ctx.auditLogs.length;
    try {
      if (purpose === 'unlink_google') {
        delete user.googleSubject;
        user.authVersion = version + 1;
      } else if (subject) user.googleSubject = subject;
      user.emailLoginVerifiedAt = Date.now();
      user.emailVerifiedAt ||= user.emailLoginVerifiedAt;
      ctx.appendAuditLog(user.id, 'AUTH_' + purpose.toUpperCase(), 'user', user.id, {});
      ctx.persistState();
    } catch {
      delete user.googleSubject;
      delete user.authVersion;
      delete user.emailLoginVerifiedAt;
      delete user.emailVerifiedAt;
      Object.assign(user, before);
      ctx.auditLogs.splice(0, ctx.auditLogs.length - auditCount);
      return fail(res, 503, 'AUTH_UNAVAILABLE');
    }
    return res.json(methods(user));
  };
  app.post(base + '/email', change('link_email'));
  app.post(base + '/google', change('link_google'));
  app.post(base + '/google/unlink', change('unlink_google'));
}
