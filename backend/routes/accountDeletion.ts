import type { Application, Request, RequestHandler, Response } from 'express';
import { z } from 'zod';
import type { AppContext } from '../app/context.js';
import type { createAccountDeletion } from '../domain/accountDeletion.js';
import { verifyCancellationToken, verifyDeletionRequestToken } from '../auth/tokens.js';
import { deliverEmailCode, EMAIL_CODE_COOLDOWN_SEC, EMAIL_CODE_TTL_SEC, generateEmailCode,
  hashEmailCode, localAuthRateLimiter, localVerificationCodeStore } from '../auth/emailCode.js';

export function registerAccountDeletion(app: Application, ctx: AppContext, service: ReturnType<typeof createAccountDeletion>) {
  const actor = (req: Request) => (req as Request & { authUserId: string }).authUserId;
  const fail = (res: Response, error: unknown) => {
    const code = error instanceof Error && error.message.startsWith('DELETION_') ? error.message : 'DELETION_SAVE_FAILED';
    return ctx.sendError(res, code === 'DELETION_SAVE_FAILED' ? 503 : 409, code, code);
  };
  const deletionRequestAuth: RequestHandler = (req, res, next) => {
    const raw = req.headers.authorization || '';
    const token = raw.startsWith('Bearer ') ? raw.slice(7) : '';
    const proof = token ? verifyDeletionRequestToken(token) : null;
    if (proof) {
      const user = ctx.getUserById(proof.sub);
      if (!user || user.deletion || user.role === 'ADMIN' || (user.authVersion ?? 0) !== proof.authVersion) {
        return ctx.sendError(res, 401, 'AUTH_UNAUTHORIZED', 'Unauthorized');
      }
      (req as Request & { authUserId: string; authUser: unknown }).authUserId = user.id;
      (req as Request & { authUserId: string; authUser: unknown }).authUser = user;
      return next();
    }
    return ctx.authMiddleware(req, res, next);
  };
  app.use('/api/account/deletion', (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  app.get('/api/account/deletion', deletionRequestAuth, (req, res) => {
    const userId = actor(req);
    const user = ctx.getUserById(userId)!;
    if (user.role === 'ADMIN') return fail(res, Error('DELETION_ACCOUNT_RESTRICTED'));
    const balances = service.preview(userId);
    let blocker: string | null = service.hasDebt(userId, balances) ? 'DELETION_BLOCKED_BY_DEBT'
      : user.deletionReview ? 'DELETION_MANUAL_REVIEW_REQUIRED' : null;
    if (!blocker) {
      try { service.check(userId); } catch (error) { blocker = (error as Error).message; }
    }
    res.json({ ...balances, blocker, reviewRequired: Boolean(user.deletionReview), coolingDays: 7 });
  });
  app.post('/api/account/deletion/code', deletionRequestAuth, async (req, res) => {
    const user = ctx.getUserById(actor(req))!;
    if (user.role === 'ADMIN') return fail(res, Error('DELETION_ACCOUNT_RESTRICTED'));
    if (service.isAgencyOwner(user.id)) return fail(res, Error('DELETION_AGENCY_OWNER'));
    if (service.hasDebt(user.id)) return fail(res, Error('DELETION_BLOCKED_BY_DEBT'));
    if (user.deletionReview) return fail(res, Error('DELETION_MANUAL_REVIEW_REQUIRED'));
    const email = user.email;
    const purpose = `delete:${user.id}` as const;
    const limited = await localAuthRateLimiter.checkEmailCodeSend({ email, purpose, meta: { ip: req.ip } });
    if ('retryAfterSec' in limited) return ctx.sendError(res, 429, 'AUTH_EMAIL_CODE_COOLDOWN', 'Please wait', { retryAfterSec: limited.retryAfterSec });
    // A concurrent request may have changed lifecycle while awaiting the limiter.
    if (user.deletion || user.email !== email) return fail(res, Error('DELETION_ACCOUNT_CHANGED'));
    const code = generateEmailCode();
    const record = await localVerificationCodeStore.create({ email, purpose, codeHash: hashEmailCode(code), ttlSec: EMAIL_CODE_TTL_SEC });
    try { await deliverEmailCode({ to: email, purpose, code, expiresInSec: EMAIL_CODE_TTL_SEC }); }
    catch {
      await localVerificationCodeStore.consume(record.id, Date.now());
      return ctx.sendError(res, 503, 'AUTH_MAIL_UNAVAILABLE', 'Verification email is unavailable');
    }
    return res.json({ ok: true, cooldownSec: EMAIL_CODE_COOLDOWN_SEC });
  });
  app.post('/api/account/deletion', deletionRequestAuth, (req, res) => {
    if (service.isAgencyOwner(actor(req))) return fail(res, Error('DELETION_AGENCY_OWNER'));
    if (service.hasDebt(actor(req))) return fail(res, Error('DELETION_BLOCKED_BY_DEBT'));
    const body = z.object({
      code: z.string().regex(/^\d{6}$/),
      confirmCoins: z.literal(true),
      abandonDiamonds: z.boolean(),
      diamondBalance: z.number().finite().nonnegative(),
      assetRevision: z.string().regex(/^[0-9a-f]{64}$/).optional(),
    }).strict().safeParse(req.body);
    if (!body.success) return ctx.sendError(res, 422, 'DELETION_CONFIRMATION_REQUIRED', 'Confirm the consequences and enter your email code');
    const user = ctx.getUserById(actor(req))!;
    if (user.role === 'ADMIN') return fail(res, Error('DELETION_ACCOUNT_RESTRICTED'));
    if (!localVerificationCodeStore.redeem(user.email, `delete:${user.id}`, body.data.code)) {
      return ctx.sendError(res, 401, 'AUTH_EMAIL_CODE_INVALID', 'Invalid or expired verification code');
    }
    try {
      return res.status(202).json(service.request(
        user.id, body.data.abandonDiamonds, Date.now(), body.data.diamondBalance, body.data.assetRevision,
      ));
    }
    catch (error) { return fail(res, error); }
  });
  app.post('/api/account/deletion/cancel', (req, res) => {
    const proof = verifyCancellationToken(req.get('Authorization')?.replace(/^Bearer /, '') ?? '');
    if (!proof) return ctx.sendError(res, 401, 'AUTH_UNAUTHORIZED', 'Verify login again');
    try { service.cancel(proof.sub, proof.requestId); return res.json({ ok: true }); }
    catch (error) { return fail(res, error); }
  });

  app.get('/api/admin/account-deletion/conflicts', ctx.authMiddleware, ctx.requireAdmin('RISK_REVIEW'), (_req, res) => {
    const items = ctx.users.filter(u => Boolean(u.deletionReview)).map(u => {
      const review = u.deletionReview!;
      let blocker: string | null = null;
      try { service.check(u.id); } catch (error) { blocker = (error as Error).message; }
      const currentSnapshot = service.snapshotFor(u.id);
      const confirmedSnapshot = u.deletion?.assetSnapshot ?? null;
      const reconciliationRequired = review.phase === 'EXECUTION' &&
        (blocker !== null || !confirmedSnapshot || currentSnapshot.revision !== confirmedSnapshot.revision);
      return {
        userId: u.id,
        accountStatus: u.accountStatus ?? 'ACTIVE',
        phase: review.phase,
        reason: review.reason,
        riskEventId: review.riskEventId,
        requestId: review.requestId ?? null,
        createdAt: review.createdAt,
        expectedRevision: review.expectedRevision,
        observedRevision: currentSnapshot.revision,
        confirmedSnapshot,
        currentSnapshot,
        blocker,
        reconciliationRequired,
      };
    }).sort((a, b) => b.createdAt - a.createdAt);
    res.set('Cache-Control', 'private, no-store').json({ items });
  });

  app.post('/api/admin/account-deletion/conflicts/:userId/retry', ctx.authMiddleware, ctx.requireAdmin('RISK_REVIEW'), (req, res) => {
    const parsed = z.object({ observedRevision: z.string().regex(/^[0-9a-f]{64}$/) }).strict().safeParse(req.body);
    if (!parsed.success) return ctx.sendError(res, 422, 'DELETION_REVIEW_INVALID', 'observedRevision is required');
    const targetUser = ctx.getUserById(req.params.userId);
    const phase = targetUser?.deletionReview?.phase;
    try {
      service.review(req.params.userId, actor(req), parsed.data.observedRevision);
      const executed = phase === 'EXECUTION' ? service.executeDue() > 0 : false;
      return res.json({ ok: true, userId: req.params.userId, executed });
    } catch (error) {
      return fail(res, error);
    }
  });
}
