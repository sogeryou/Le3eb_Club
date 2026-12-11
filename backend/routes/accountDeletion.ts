import type { Application, Request, Response } from 'express';
import { z } from 'zod';
import type { AppContext } from '../app/context.js';
import type { createAccountDeletion } from '../domain/accountDeletion.js';
import { verifyCancellationToken } from '../auth/tokens.js';
import { deliverEmailCode, EMAIL_CODE_COOLDOWN_SEC, EMAIL_CODE_TTL_SEC, generateEmailCode,
  hashEmailCode, localAuthRateLimiter, localVerificationCodeStore } from '../auth/emailCode.js';

export function registerAccountDeletion(app: Application, ctx: AppContext, service: ReturnType<typeof createAccountDeletion>) {
  const actor = (req: Request) => (req as Request & { authUserId: string }).authUserId;
  const fail = (res: Response, error: unknown) => {
    const code = error instanceof Error && error.message.startsWith('DELETION_') ? error.message : 'DELETION_SAVE_FAILED';
    return ctx.sendError(res, code === 'DELETION_SAVE_FAILED' ? 503 : 409, code, code);
  };
  app.use('/api/account/deletion', (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  app.get('/api/account/deletion', ctx.authMiddleware, (req, res) => {
    const userId = actor(req);
    let blocker: string | null = null;
    try { service.check(userId); } catch (error) { blocker = (error as Error).message; }
    res.json({ ...service.preview(userId), blocker, coolingDays: 7 });
  });
  app.post('/api/account/deletion/code', ctx.authMiddleware, async (req, res) => {
    const user = ctx.getUserById(actor(req))!;
    if (user.role === 'ADMIN' || (user.accountStatus && user.accountStatus !== 'ACTIVE')) return fail(res, Error('DELETION_ACCOUNT_RESTRICTED'));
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
  app.post('/api/account/deletion', ctx.authMiddleware, (req, res) => {
    const body = z.object({ code: z.string().regex(/^\d{6}$/), confirmCoins: z.literal(true), abandonDiamonds: z.boolean(),
      diamondBalance: z.number().finite().nonnegative() }).strict().safeParse(req.body);
    if (!body.success) return ctx.sendError(res, 422, 'DELETION_CONFIRMATION_REQUIRED', 'Confirm the consequences and enter your email code');
    const user = ctx.getUserById(actor(req))!;
    if (!localVerificationCodeStore.redeem(user.email, `delete:${user.id}`, body.data.code)) {
      return ctx.sendError(res, 401, 'AUTH_EMAIL_CODE_INVALID', 'Invalid or expired verification code');
    }
    try { return res.status(202).json(service.request(user.id, body.data.abandonDiamonds, Date.now(), body.data.diamondBalance)); }
    catch (error) { return fail(res, error); }
  });
  app.post('/api/account/deletion/cancel', (req, res) => {
    const proof = verifyCancellationToken(req.get('Authorization')?.replace(/^Bearer /, '') ?? '');
    if (!proof) return ctx.sendError(res, 401, 'AUTH_UNAUTHORIZED', 'Verify login again');
    try { service.cancel(proof.sub, proof.requestId); return res.json({ ok: true }); }
    catch (error) { return fail(res, error); }
  });
}
