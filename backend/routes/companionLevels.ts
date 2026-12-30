import type express from 'express';
import { z } from 'zod';
import { riyadhWeekBoundsFromKey } from '../../shared/companionLevelRules.js';
import type { AppContext } from '../app/context.js';
import type { CompanionLevelService } from '../domain/companionLevelService.js';
import type { CompanionEntity } from '../domain/types.js';
import type { SettlementCoordinator } from '../jobs/settlementCron.js';

type AuthReq = express.Request & { authUserId?: string; authUser?: { role?: string; id?: string } | null };

const BreakdownQuerySchema = z.object({
  weekKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  limit: z.coerce.number().int().min(1).max(52).optional(),
}).strict();

const AdminSettleBodySchema = z.object({
  weekKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
}).strict();

export function registerCompanionLevelRoutes(
  app: express.Application,
  ctx: AppContext,
  levelService: CompanionLevelService,
  coordinator?: SettlementCoordinator,
) {
  const { authMiddleware, requireAdmin, sendError, companions, getUserById, appendAuditLog } = ctx;

  /**
   * Resolves the authenticated approved companion.
   * Strictly owner-companion-only: buyers, unapproved applicants, admins without an
   * approved companion profile, and requests targeting another companionId all get 403.
   */
  const resolveOwnedApprovedCompanion = (
    req: express.Request,
    res: express.Response,
    targetCompanionId?: string,
  ): CompanionEntity | null => {
    const authUserId = (req as AuthReq).authUserId;
    if (!authUserId) {
      sendError(res, 401, 'AUTH_UNAUTHORIZED', 'Unauthorized');
      return null;
    }
    const user = getUserById(authUserId);
    if (!user || user.deletion || (user.accountStatus && user.accountStatus !== 'ACTIVE')) {
      sendError(res, 403, 'COMPANION_LEVEL_FORBIDDEN', 'Only approved companions can view their own level');
      return null;
    }
    const owned = companions.find(c => c.userId === authUserId && c.status === 'APPROVED');
    if (!owned) {
      sendError(res, 403, 'COMPANION_LEVEL_FORBIDDEN', 'Only approved companions can view their own level');
      return null;
    }
    if (targetCompanionId !== undefined && targetCompanionId !== 'me' && owned.id !== targetCompanionId) {
      sendError(res, 403, 'COMPANION_LEVEL_FORBIDDEN', 'You can only view your own companion level');
      return null;
    }
    // Count today's active visit toward Daily Login (deduplicated per Asia/Riyadh day).
    try {
      levelService.recordCompanionLoginDay(authUserId);
    } catch {
      // Do not fail read endpoints if recording an optional login day fails.
    }
    return owned;
  };

  const setPrivateNoStore = (res: express.Response) => {
    res.set('Cache-Control', 'private, no-store');
  };

  const handleGetLevel = (req: express.Request, res: express.Response) => {
    setPrivateNoStore(res);
    const companion = resolveOwnedApprovedCompanion(req, res, req.params.companionId);
    if (!companion) return;
    res.json(levelService.getMyLevelSummary(companion));
  };

  const handleGetBreakdown = (req: express.Request, res: express.Response) => {
    setPrivateNoStore(res);
    const companion = resolveOwnedApprovedCompanion(req, res, req.params.companionId);
    if (!companion) return;
    const parsed = BreakdownQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      return sendError(res, 400, 'COMPANION_LEVEL_QUERY_INVALID', 'Invalid breakdown query parameters');
    }
    if (parsed.data.weekKey) {
      try {
        riyadhWeekBoundsFromKey(parsed.data.weekKey);
      } catch {
        return sendError(res, 400, 'COMPANION_LEVEL_WEEK_INVALID', 'weekKey must be a Monday YYYY-MM-DD in Asia/Riyadh');
      }
    }
    res.json(levelService.getMyBreakdown(companion, {
      weekKey: parsed.data.weekKey,
      limit: parsed.data.limit,
    }));
  };

  const handleGetEstimate = (req: express.Request, res: express.Response) => {
    setPrivateNoStore(res);
    const companion = resolveOwnedApprovedCompanion(req, res, req.params.companionId);
    if (!companion) return;
    res.json(levelService.getCurrentWeekEstimate(companion));
  };

  const handleGetTasks = (req: express.Request, res: express.Response) => {
    setPrivateNoStore(res);
    const companion = resolveOwnedApprovedCompanion(req, res, req.params.companionId);
    if (!companion) return;
    res.json(levelService.getMyTaskProgress(companion));
  };

  // Canonical owner-companion-only routes (/api/companions/me/*)
  app.get('/api/companions/me/level', authMiddleware, handleGetLevel);
  app.get('/api/companions/me/level/breakdown', authMiddleware, handleGetBreakdown);
  app.get('/api/companions/me/level/estimate', authMiddleware, handleGetEstimate);
  app.get('/api/companions/me/tasks', authMiddleware, handleGetTasks);

  // Explicit guard for /:companionId/* paths so another companion or buyer always gets 403.
  app.get('/api/companions/:companionId/level', authMiddleware, handleGetLevel);
  app.get('/api/companions/:companionId/level/breakdown', authMiddleware, handleGetBreakdown);
  app.get('/api/companions/:companionId/level/estimate', authMiddleware, handleGetEstimate);
  app.get('/api/companions/:companionId/tasks', authMiddleware, handleGetTasks);

  // Settlement at a glance for the admin dashboard: the last settled week, what failed or is waiting, and what runs next.
  const settlementStatus = () => {
    const status = levelService.getSettlementStatus();
    const retry = coordinator?.status();
    return { ...status, nextRetryAt: retry?.nextRetryAt ?? null, withoutLock: retry?.withoutLock ?? false };
  };
  app.get('/api/admin/companion-levels/status', authMiddleware, requireAdmin('COMPANION_REVIEW'), (_req, res) => {
    setPrivateNoStore(res);
    res.json(settlementStatus());
  });

  // Runs the catch-up now: unsettled weeks oldest first, then the single companions a settled week still owes.
  app.post('/api/admin/companion-levels/retry', authMiddleware, requireAdmin('COMPANION_REVIEW'), async (req, res) => {
    setPrivateNoStore(res);
    if (!coordinator) return sendError(res, 503, 'SETTLEMENT_UNAVAILABLE', 'Settlement is not running on this server');
    const adminId = (req as AuthReq).authUserId!;
    try {
      const outcome = await coordinator.run('manual');
      appendAuditLog(adminId, 'COMPANION_LEVEL_SETTLE_RETRY', 'companion', 'catch-up', {
        skippedLock: outcome.skippedLock, settledWeeks: outcome.results.map(result => result.weekKey) });
      ctx.persistState();
      res.json({ skippedLock: outcome.skippedLock, settledWeeks: outcome.results.map(result => result.weekKey), status: settlementStatus() });
    } catch {
      // The reason is on the week's record; the status carries it without anything personal.
      res.status(409).json({ error: { code: 'SETTLEMENT_FAILED', message: 'Settlement did not finish' }, status: settlementStatus() });
    }
  });

  // Admin-only settlement trigger / recovery endpoint (idempotent, re-runnable, audited).
  app.post('/api/admin/companion-levels/settle', authMiddleware, requireAdmin('COMPANION_REVIEW'), async (req, res, next) => {
    setPrivateNoStore(res);
    const parsed = AdminSettleBodySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return sendError(res, 400, 'SETTLEMENT_INPUT_INVALID', 'Invalid settlement request');
    }
    if (parsed.data.weekKey) {
      try {
        riyadhWeekBoundsFromKey(parsed.data.weekKey);
      } catch {
        return sendError(res, 400, 'SETTLEMENT_WEEK_INVALID', 'weekKey must be a Monday YYYY-MM-DD in Asia/Riyadh');
      }
    }
    try {
      // Behind the same lock as the automatic catch-up, so the two never settle at the same time.
      const settle = () => levelService.runWeeklySettlement({ weekKey: parsed.data.weekKey });
      const guardedRun = coordinator ? await coordinator.exclusive(settle) : { skippedLock: false as const, value: settle() };
      if (!('value' in guardedRun)) {
        return guardedRun.reason === 'busy'
          ? sendError(res, 409, 'SETTLEMENT_IN_PROGRESS', 'Another settlement run is currently in progress')
          : sendError(res, 503, 'SETTLEMENT_LOCK_UNAVAILABLE', 'Settlement cannot start right now, try again shortly');
      }
      const summary = guardedRun.value;
      const adminId = (req as AuthReq).authUserId!;
      appendAuditLog(adminId, 'COMPANION_LEVEL_SETTLE', 'companion', summary.weekKey, {
        status: summary.status,
        alreadyCompleted: summary.alreadyCompleted,
        processedCount: summary.processedCount,
        skippedCount: summary.skippedCount,
        totalCompanions: summary.totalCompanions,
      });
      ctx.persistState();
      res.json(summary);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Settlement failed';
      if (message.startsWith('SETTLEMENT_WEEK_NOT_ENDED')) {
        return sendError(res, 409, 'SETTLEMENT_WEEK_NOT_ENDED', 'Cannot settle a week that has not ended yet');
      }
      if (
        message.startsWith('SETTLEMENT_OUT_OF_ORDER_EARLIER_UNSETTLED')
        || message.startsWith('SETTLEMENT_OUT_OF_ORDER_LATER_SETTLED')
      ) {
        const detail = message.replace(/^SETTLEMENT_OUT_OF_ORDER_[A-Z_]+:\s*/, '');
        return sendError(res, 409, 'SETTLEMENT_OUT_OF_ORDER', detail);
      }
      if (message.startsWith('SETTLEMENT_IN_PROGRESS')) {
        return sendError(res, 409, 'SETTLEMENT_IN_PROGRESS', 'Another settlement run is currently in progress');
      }
      next(error);
    }
  });
}
