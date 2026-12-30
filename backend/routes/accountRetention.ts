import type { Application, Request, Response } from 'express';
import { z } from 'zod';
import type { AppContext } from '../app/context.js';
import type { createAccountRetention, RetentionRunSummary } from '../domain/accountRetention.js';

const HoldSchema = z.discriminatedUnion('retain', [
  z.object({ retain: z.literal(true), reasonCode: z.enum(['LEGAL', 'DISPUTE', 'INVESTIGATION', 'OTHER']),
    note: z.string().trim().max(200).optional() }).strict(),
  z.object({ retain: z.literal(false) }).strict(),
]);

/**
 * Admin view of the retention purge for closed accounts. There is deliberately no endpoint that deletes:
 * removal only happens in the scheduled run, and only while ACCOUNT_RETENTION_PURGE_ENABLED is on.
 */
export function registerAccountRetention(app: Application, ctx: AppContext, service: ReturnType<typeof createAccountRetention>,
  readRuns: () => Promise<RetentionRunSummary[]>) {
  const actor = (req: Request) => (req as Request & { authUserId: string }).authUserId;
  const guard = [ctx.authMiddleware, ctx.requireAdmin('RISK_REVIEW')];
  const fail = (res: Response, error: unknown) => {
    const code = error instanceof Error ? error.message : '';
    if (code === 'RETENTION_ACCOUNT_NOT_FOUND') return ctx.sendError(res, 404, code, 'No deletion request for this account');
    if (code === 'RETENTION_RUN_IN_PROGRESS') return ctx.sendError(res, 409, code, 'A retention run is in progress');
    return ctx.sendError(res, 503, 'RETENTION_SAVE_FAILED', 'Could not save');
  };

  app.get('/api/admin/account-deletion/retention', ...guard, async (_req, res) => {
    res.set('Cache-Control', 'private, no-store').json({
      enabled: service.enabled(),
      categories: service.categories(),
      holds: service.holds(),
      runs: (await readRuns()).slice(0, 20),
    });
  });

  app.post('/api/admin/account-deletion/retention/preview', ...guard, async (_req, res) => {
    try { res.set('Cache-Control', 'private, no-store').json(await service.preview()); }
    catch (error) { fail(res, error); }
  });

  app.put('/api/admin/account-deletion/retention/holds/:userId', ...guard, (req, res) => {
    const parsed = HoldSchema.safeParse(req.body);
    if (!parsed.success) return ctx.sendError(res, 422, 'RETENTION_HOLD_INVALID', 'retain and reasonCode are required');
    try {
      if (parsed.data.retain) service.setRetain(req.params.userId, { reasonCode: parsed.data.reasonCode!, note: parsed.data.note }, actor(req));
      else service.clearRetain(req.params.userId, actor(req));
      const retain = service.holds().find(row => row.userId === req.params.userId)?.retain ?? null;
      return res.json({ ok: true, userId: req.params.userId, retain });
    } catch (error) { return fail(res, error); }
  });
}
