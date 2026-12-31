import { adminRegionMatches, authUserOf, companionRegion } from "../domain/regionScope.js";
import type express from 'express';
import type { AppContext } from '../app/context.js';
import { GAME_CATALOG, findCatalogGame, resolveStoredGame } from '../../shared/games.js';
import { cursorPaginate, parseSortDir, sortByKey } from './listQuery.js';
import { zValidate } from '../middleware/validate.js';
import { AdminOperatorPatchSchema } from '../../shared/schemas.js';
import { adminBodies, parseAdminBody } from './adminSchemas.js';
import { stageOrderNotifications, type createOrderFunding } from '../domain/orderFunding.js';
import { z } from 'zod';
import { RegionSchema } from '../../shared/regions.js';
import { normalizeServiceUnit, type ServiceUnit } from '../../shared/serviceUnits.js';
import {
  PLAYER_APPLICATION_ERROR_CODES,
  PLAYER_REJECTION_REASON_MAX,
  PLAYER_REJECTION_REASON_MIN,
  PlayerUnitPriceRangeSchema,
} from '../../shared/playerApplications.js';
import {
  resolveGamePolicy,
  syncLegacyCompanionGameResolve,
  syncLegacyCompanionOperatorPatch,
  syncLegacyCompanionReview,
  validateServicePriceAgainstPolicy,
} from '../domain/companionProfile.js';

/** Admin review queues: companion applications, orders, reviews and risk events. */
export function registerAdminReviewRoutes(app: express.Application, ctx: AppContext, orderFunding: ReturnType<typeof createOrderFunding>) {
  const {
    companions,
    orders,
    reviews,
    riskEvents,
    persistState,
    authMiddleware,
    requireAdmin,
    sendError,
    getUserById,
    appendAuditLog,
  } = ctx;

  const companionView = (row: (typeof companions)[number]) => {
    const { id, userId, region, serviceLanguage, gameName, intro, hourlyRate, serviceUnit, status,
      rejectionReason, availability, firstApprovedAt, suspended, suspendedReason, createdAt, updatedAt } = row;
    return { id, userId, region, serviceLanguage, gameName, intro, hourlyRate, serviceUnit, status,
      rejectionReason, availability, firstApprovedAt, suspended, suspendedReason, createdAt, updatedAt,
      services: row.services?.map(({ id, name, unitPrice, unit }) => ({ id, name, unitPrice, unit })) };
  };

  app.post('/api/admin/companions/:id/service-region', authMiddleware, requireAdmin('COMPANION_REVIEW'), (req, res) => {
    const parsed = z.object({ serviceLanguage: RegionSchema, reason: z.string().trim().min(1).max(500), expectedUpdatedAt: z.number() }).strict().safeParse(req.body);
    if (!parsed.success) return sendError(res, 422, 'COMPANION_SERVICE_REGION_INVALID', 'Choose the service language and a review reason');
    const index = companions.findIndex(c => c.id === req.params.id); const row = companions[index];
    if (!row) return sendError(res, 404, 'COMPANION_NOT_FOUND', 'Companion not found');
    // Changing discovery regions cannot bypass the owner's asset-clearing approval flow.
    if (getUserById(row.userId)?.region !== parsed.data.serviceLanguage) return sendError(res, 409, 'COMPANION_OWNER_REGION_REQUIRED', 'Approve the account region before changing the service region');
    if (row.updatedAt !== parsed.data.expectedUpdatedAt || orders.some(o => o.companionId === row.id && !['COMPLETED', 'CANCELLED'].includes(o.status))) return sendError(res, 409, 'COMPANION_SERVICE_REGION_BUSY', 'Reload the application and finish active orders first');
    const audits = ctx.auditLogs.length;
    companions[index] = { ...row, serviceLanguage: parsed.data.serviceLanguage, region: parsed.data.serviceLanguage, updatedAt: Date.now() };
    try {
      appendAuditLog((req as express.Request & { authUserId: string }).authUserId, 'COMPANION_SERVICE_REGION', 'companion', row.id, { region: parsed.data.serviceLanguage, reason: parsed.data.reason });
      persistState();
    } catch (error) { companions[index] = row; ctx.auditLogs.splice(0, ctx.auditLogs.length - audits); throw error; }
    res.json(companionView(companions[index]));
  });

  app.get('/api/admin/companions', authMiddleware, requireAdmin('COMPANION_REVIEW'), (req, res) => {
    const q = String(req.query.q || '').toLowerCase();
    const status = String(req.query.status || '');
    const sortBy = String(req.query.sortBy || 'updatedAt') as 'updatedAt' | 'createdAt' | 'hourlyRate' | 'status' | 'id';
    const sortDir = parseSortDir(req.query.sortDir);
    const filtered = companions.filter(item => {
      const matchQ = !q || item.id.toLowerCase().includes(q) || item.gameName.toLowerCase().includes(q);
      const matchStatus = !status || item.status === status || (status === 'PENDING_REVIEW' && (item.status === 'PENDING' || !resolveStoredGame(item.gameName)));
      return matchQ && matchStatus && adminRegionMatches(req, companionRegion(item, getUserById(item.userId)));
    });
    const sorted = sortByKey(filtered, sortBy, sortDir);
    res.json(cursorPaginate(sorted.map(companion => ({
      ...companionView(companion),
      status: companion.status === 'PENDING' ? 'PENDING_REVIEW' : companion.status,
      displayName: getUserById(companion.userId)?.username ?? null,
      ...(authUserOf(req)?.adminRoleTemplate === 'CONTENT_ADMIN' ? {} : { avatarUrl: getUserById(companion.userId)?.avatarUrl ?? null }),
      canonicalGameName: resolveStoredGame(companion.gameName)?.name ?? null,
      gameResolutionRequired: !resolveStoredGame(companion.gameName),
    })), req.query.page, req.query.pageSize, req.query.cursor));
  });
  app.post('/api/admin/companions/:id/review', authMiddleware, requireAdmin('COMPANION_REVIEW'), (req, res) => {
    const companion = companions.find(item => item.id === req.params.id);
    if (!companion) return sendError(res, 404, 'COMPANION_NOT_FOUND', 'Companion not found');
    const body = parseAdminBody(adminBodies.companionReview, req, res, sendError, 'ADMIN_ACTION_REQUIRED', 'Use APPROVE or REJECT');
    if (!body) return;
    const action = body.action;
    const reason = body.reason?.trim() ?? '';
    if (action === 'APPROVE' && !resolveStoredGame(companion.gameName)) return sendError(res, 422, 'COMPANION_GAME_REQUIRES_RESOLUTION', 'Select a supported game before approving');
    if (action === 'REJECT' && (!reason || reason.length > 1000)) return sendError(res, 400, 'COMPANION_REJECTION_REASON_REQUIRED', 'Enter a rejection reason (1–1000 characters)');
    if (companion.userId === (req as any).authUserId) return sendError(res, 403, 'COMPANION_SELF_REVIEW', 'You cannot review your own application');
    if (companion.status !== 'PENDING' && companion.status !== 'PENDING_REVIEW') return sendError(res, 409, 'COMPANION_REVIEW_NOT_PENDING', 'Only pending applications can be reviewed');
    if (body.expectedUpdatedAt !== undefined && body.expectedUpdatedAt !== companion.updatedAt) return sendError(res, 409, 'COMPANION_REVIEW_STALE', 'Application changed; reload before reviewing');
    companion.availability = 'OFFLINE';
    companion.status = action === 'APPROVE' ? 'APPROVED' : 'REJECTED';
    if (action === 'REJECT') companion.rejectionReason = reason;
    else delete companion.rejectionReason;
    const applicant = getUserById(companion.userId);
    if (action === 'APPROVE' && applicant?.role === 'USER') applicant.role = 'PLAYER';
    const now = Date.now();
    companion.updatedAt = now;
    syncLegacyCompanionReview(ctx, companion, action, action === 'REJECT' ? reason : undefined, now);
    appendAuditLog((req as any).authUserId, `COMPANION_${action}`, 'companion', companion.id, { status: companion.status, ...(action === 'REJECT' ? { reason } : {}) });
    persistState();
    res.json(companionView(companion));
  });
  app.patch('/api/admin/companions/:id/game', authMiddleware, requireAdmin('COMPANION_REVIEW'), (req, res) => {
    const companion = companions.find(item => item.id === req.params.id);
    if (!companion) return sendError(res, 404, 'COMPANION_NOT_FOUND', 'Companion not found');
    const game = typeof req.body?.gameId === 'string' ? findCatalogGame(req.body.gameId) : undefined;
    if (!game) return sendError(res, 400, 'COMPANION_GAME_INVALID', 'Select a supported game');
    if (companion.status === 'APPROVED' || ctx.playerApplications.some(r => r.userId === companion.userId && r.status === 'PENDING_REVIEW')) {
      return sendError(res, 409, PLAYER_APPLICATION_ERROR_CODES.APPLICATION_REQUIRED, 'Use a separate game application');
    }
    const previous = companion.gameName;
    const now = Date.now();
    companion.gameName = game.name;
    companion.status = 'PENDING_REVIEW';
    delete companion.rejectionReason;
    companion.updatedAt = now;
    syncLegacyCompanionGameResolve(ctx, companion, game, now);
    appendAuditLog((req as any).authUserId, 'COMPANION_GAME_RESOLVE', 'companion', companion.id, { previous, gameId: game.id, gameName: game.name });
    persistState();
    res.json(companionView(companion));
  });
  app.patch('/api/admin/companions/:id/operator', authMiddleware, requireAdmin('COMPANION_REVIEW'), zValidate(AdminOperatorPatchSchema), (req, res) => {
    const companion = companions.find(item => item.id === req.params.id);
    if (!companion) return sendError(res, 404, 'COMPANION_NOT_FOUND', 'Companion not found');
    const body = (req as express.Request & { validatedBody: { hourlyRate?: number; services?: Array<{ id: string; name: string; unitPrice: number; unit: ServiceUnit }> } }).validatedBody;
    const hourlyRate = body.hourlyRate;
    const services = body.services;
    const game = resolveStoredGame(companion.gameName);
    const region = companionRegion(companion, getUserById(companion.userId)) ?? 'en';
    const policy = game ? resolveGamePolicy(game.id, region, ctx.gamePolicies) : null;
    if (policy) {
      const checks: Array<{ unit: ServiceUnit; unitPrice: number }> = [];
      if (typeof hourlyRate === 'number' && hourlyRate > 0) {
        checks.push({ unit: normalizeServiceUnit(companion.serviceUnit), unitPrice: hourlyRate });
      }
      if (Array.isArray(services) && services.length > 0) {
        for (const svc of services) {
          checks.push({ unit: svc.unit, unitPrice: svc.unitPrice });
        }
      }
      for (const item of checks) {
        const result = validateServicePriceAgainstPolicy(policy, item.unit, item.unitPrice);
        if (!result.ok) {
          return sendError(res, 422, PLAYER_APPLICATION_ERROR_CODES.VALIDATION_FAILED, result.message ?? 'Invalid price', {
            field: result.field,
            ...(result.details ?? {}),
          });
        }
      }
    }
    if (typeof hourlyRate === 'number' && hourlyRate > 0) {
      companion.hourlyRate = hourlyRate;
    }
    if (Array.isArray(services) && services.length > 0) {
      companion.services = services;
      companion.hourlyRate = services[0].unitPrice;
      companion.serviceUnit = services[0].unit;
    }
    const now = Date.now();
    companion.updatedAt = now;
    syncLegacyCompanionOperatorPatch(ctx, companion, hourlyRate, services, now);
    appendAuditLog((req as any).authUserId, 'COMPANION_OPERATOR_UPDATE', 'companion', companion.id, {
      hourlyRate: companion.hourlyRate,
      services: companion.services
    });
    persistState();
    res.json(companionView(companion));
  });

  app.get('/api/admin/game-policies', authMiddleware, requireAdmin('COMPANION_REVIEW'), (_req, res) => {
    const items = GAME_CATALOG.map(game => {
      const policy = resolveGamePolicy(game.id, 'en', ctx.gamePolicies)!;
      const stored = ctx.gamePolicies.find(row => row.gameId === game.id);
      return {
        gameId: game.id,
        gameName: game.name,
        policyVersion: policy.policyVersion,
        enabled: policy.enabled,
        screenshotRequired: policy.screenshotRequired,
        voiceGreetingRequired: false,
        maxServicesPerGame: policy.maxServicesPerGame,
        priceRanges: policy.priceRanges,
        updatedAt: stored?.updatedAt ?? null,
        updatedBy: stored?.updatedBy ?? null,
      };
    });
    res.json({ items });
  });

  const AdminGamePolicyPatchSchema = z.object({
    enabled: z.boolean().optional(),
    screenshotRequired: z.boolean().optional(),
    maxServicesPerGame: z.number().int().min(1).max(20).optional(),
    priceRanges: z.array(PlayerUnitPriceRangeSchema).min(1).max(2).optional(),
    reason: z.string().trim().min(PLAYER_REJECTION_REASON_MIN).max(PLAYER_REJECTION_REASON_MAX),
  }).refine(
    value =>
      value.enabled !== undefined ||
      value.screenshotRequired !== undefined ||
      value.maxServicesPerGame !== undefined ||
      value.priceRanges !== undefined,
    { message: 'At least one game policy field must be updated' },
  ).superRefine((value, ctxCheck) => {
    if (value.priceRanges) {
      const units = value.priceRanges.map(r => r.unit);
      if (new Set(units).size !== units.length) {
        ctxCheck.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['priceRanges'],
          message: 'Duplicate pricing unit in priceRanges',
        });
      }
    }
  });

  app.patch('/api/admin/game-policies/:gameId', authMiddleware, requireAdmin('COMPANION_REVIEW'), (req, res) => {
    const game = findCatalogGame(req.params.gameId);
    if (!game) return sendError(res, 404, PLAYER_APPLICATION_ERROR_CODES.GAME_NOT_FOUND, 'Game not found');
    const parsed = AdminGamePolicyPatchSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(
        res,
        422,
        PLAYER_APPLICATION_ERROR_CODES.VALIDATION_FAILED,
        parsed.error.issues[0]?.message ?? 'Invalid game policy update',
      );
    }
    const existingIndex = ctx.gamePolicies.findIndex(item => item.gameId === game.id);
    const current = resolveGamePolicy(game.id, 'en', ctx.gamePolicies)!;
    const prevVersionNum = Number(/^pol_v(\d+)$/.exec(current.policyVersion)?.[1] ?? '1');
    const nextVersion = `pol_v${prevVersionNum + 1}`;
    const now = Date.now();
    const actorId = (req as express.Request & { authUserId: string }).authUserId;
    const nextPriceRanges = parsed.data.priceRanges
      ? parsed.data.priceRanges.map(range => ({
          unit: range.unit as ServiceUnit,
          minCoins: Number(range.minCoins),
          maxCoins: Number(range.maxCoins),
          enabled: Boolean(range.enabled),
        }))
      : current.priceRanges.map(range => ({
          unit: range.unit as ServiceUnit,
          minCoins: range.minCoins,
          maxCoins: range.maxCoins,
          enabled: range.enabled,
        }));
    const nextRow = {
      id: game.id,
      gameId: game.id,
      policyVersion: nextVersion,
      enabled: parsed.data.enabled ?? current.enabled,
      screenshotRequired: parsed.data.screenshotRequired ?? current.screenshotRequired,
      maxServicesPerGame: parsed.data.maxServicesPerGame ?? current.maxServicesPerGame,
      priceRanges: nextPriceRanges,
      updatedAt: now,
      updatedBy: actorId,
    };
    const previousSnapshot = {
      policyVersion: current.policyVersion,
      enabled: current.enabled,
      screenshotRequired: current.screenshotRequired,
      maxServicesPerGame: current.maxServicesPerGame,
      priceRanges: current.priceRanges,
    };
    if (existingIndex >= 0) {
      ctx.gamePolicies[existingIndex] = nextRow;
    } else {
      ctx.gamePolicies.push(nextRow);
    }
    appendAuditLog(actorId, 'GAME_POLICY_UPDATE', 'companion', game.id, {
      reason: parsed.data.reason,
      previous: previousSnapshot,
      next: nextRow,
    });
    persistState();
    res.json({
      ...nextRow,
      gameName: game.name,
      voiceGreetingRequired: false,
    });
  });
  app.get('/api/admin/orders/:id', authMiddleware, requireAdmin('ORDER_OPERATE'), (req, res) => {
    const serverTime = Date.now();
    const order = orderFunding.currentOrder(req.params.id, serverTime);
    if (!order || !adminRegionMatches(req, getUserById(order.userId)?.region)) {
      return sendError(res, 404, 'ORDER_NOT_FOUND', 'Order not found');
    }
    res.set('Cache-Control', 'private, no-store').json({ ...order, serverTime });
  });
  app.get('/api/admin/orders', authMiddleware, requireAdmin('ORDER_OPERATE'), (req, res) => {
    orderFunding.expireDue(Date.now());
    const q = String(req.query.q || '').toLowerCase();
    const status = String(req.query.status || '');
    const sortBy = String(req.query.sortBy || 'updatedAt') as 'updatedAt' | 'createdAt' | 'totalPrice' | 'status' | 'id';
    const sortDir = parseSortDir(req.query.sortDir);
    const filtered = orders.filter(item => {
      if (!adminRegionMatches(req, getUserById(item.userId)?.region)) return false;
      const matchQ = !q || item.id.toLowerCase().includes(q) || item.serviceName.toLowerCase().includes(q);
      const matchStatus = !status || item.status === status;
      return matchQ && matchStatus && adminRegionMatches(req, getUserById(item.userId)?.region);
    });
    const sorted = sortByKey(filtered, sortBy, sortDir);
    res.json(cursorPaginate(sorted, req.query.page, req.query.pageSize, req.query.cursor));
  });
  app.post('/api/admin/orders/:id/action', authMiddleware, requireAdmin('ORDER_OPERATE'), (req, res) => {
    const now = Date.now();
    const order = orderFunding.currentOrder(req.params.id, now);
    if (!order) return sendError(res, 404, 'ORDER_NOT_FOUND', 'Order not found');
    if (order.status === 'AWAITING_COMPLETION' && order.autoConfirmAt !== undefined && now >= order.autoConfirmAt) {
      return sendError(res, 409, 'ORDER_CONFIRMATION_DUE', 'Order is pending settlement');
    }
    const action = req.body?.action;
    if (action !== 'FORCE_CANCEL' && action !== 'RESOLVE_DISPUTE' && action !== 'SETTLE_DISPUTE') {
      return sendError(res, 400, 'ADMIN_ACTION_REQUIRED', 'Use FORCE_CANCEL, RESOLVE_DISPUTE or SETTLE_DISPUTE');
    }
    if (action === 'SETTLE_DISPUTE') {
      if (order.status !== 'DISPUTED' || order.serviceDisputedAt === undefined || !order.completionProof ||
        order.fundingStatus !== 'HELD' || order.settlementDone) {
        return sendError(res, 409, 'ORDER_DISPUTE_NOT_SETTLEABLE', 'Only held service disputes with completion proof can be settled');
      }
      const companion = companions.find(item => item.id === order.companionId);
      if (!companion) return sendError(res, 409, 'ORDER_RECIPIENT_UNAVAILABLE', 'The order recipient is unavailable');
      return res.json(orderFunding.complete(order, companion.userId, now, (req as any).authUserId));
    }
    if (action === 'FORCE_CANCEL') {
      if (order.fundingStatus === 'SPENT' || order.settlementDone) {
        return sendError(res, 409, 'ORDER_ALREADY_SETTLED', 'Settled orders require a reviewed refund');
      }
      if (order.status === 'CANCELLED') return res.json(order);
      return res.json(orderFunding.cancel(order, 'ADMIN_CANCELLED', now, (req as any).authUserId));
    } else {
      if (order.status !== 'DISPUTED' || order.startException || order.serviceDisputedAt || order.fundingStatus === 'HELD' || order.fundingStatus === 'RELEASED') {
        return sendError(res, 409, 'ORDER_FUNDING_REQUIRES_RESOLUTION', 'This order requires an explicit financial resolution');
      }
      order.status = 'COMPLETED';
      order.updatedAt = Date.now();
      const relatedOpenRisk = riskEvents.find(event => event.relatedEntityId === order.id && event.status === 'OPEN');
      if (relatedOpenRisk) {
        relatedOpenRisk.status = 'RESOLVED';
        relatedOpenRisk.resolvedAt = Date.now();
        relatedOpenRisk.resolvedBy = (req as any).authUserId;
      }
    }
    appendAuditLog((req as any).authUserId, `ORDER_${action}`, 'order', order.id, { status: order.status });
    const undo = stageOrderNotifications(ctx, order);
    try { persistState(); } catch (error) { undo?.(); throw error; }
    res.json(order);
  });
  const reviewView = (req: express.Request, review: (typeof reviews)[number]) => {
    if (authUserOf(req)?.adminRoleTemplate !== 'CONTENT_ADMIN') return review;
    const { id, userId, companionId, rating, content, status, moderationReason, createdAt, updatedAt } = review;
    return { id, userId, companionId, rating, content, status, moderationReason, createdAt, updatedAt };
  };
  app.get('/api/admin/reviews', authMiddleware, requireAdmin('REVIEW_MODERATE'), (req, res) => {
    const q = String(req.query.q || '').toLowerCase();
    const status = String(req.query.status || '');
    const sortBy = String(req.query.sortBy || 'updatedAt') as 'updatedAt' | 'createdAt' | 'rating' | 'status' | 'id';
    const sortDir = parseSortDir(req.query.sortDir);
    const filtered = reviews.filter(item => {
      if (!adminRegionMatches(req, companionRegion(companions.find(c => c.id === item.companionId) ?? { userId: item.userId }, getUserById(item.userId)))) return false;
      const matchQ = !q || item.id.toLowerCase().includes(q) || item.content.toLowerCase().includes(q);
      const matchStatus = !status || item.status === status;
      return matchQ && matchStatus && adminRegionMatches(req, ctx.companions.find(c => c.id === item.companionId)?.region ?? getUserById(item.userId)?.region);
    });
    const sorted = sortByKey(filtered, sortBy, sortDir);
    res.json(cursorPaginate(sorted.map(row => reviewView(req, row)), req.query.page, req.query.pageSize, req.query.cursor));
  });
  app.post('/api/admin/reviews/:id/moderate', authMiddleware, requireAdmin('REVIEW_MODERATE'), (req, res) => {
    const review = reviews.find(item => item.id === req.params.id);
    if (!review) return sendError(res, 404, 'REVIEW_NOT_FOUND', 'Review not found');
    const body = parseAdminBody(adminBodies.reviewModerate, req, res, sendError, 'ADMIN_ACTION_REQUIRED', 'Use APPROVE or REJECT');
    if (!body) return;
    const action = body.action;
    review.status = action === 'APPROVE' ? 'APPROVED' : 'REJECTED';
    review.updatedAt = Date.now();
    review.moderationReason = body.reason || review.moderationReason;
    appendAuditLog((req as any).authUserId, `REVIEW_${action}`, 'review', review.id, { reason: review.moderationReason });
    persistState();
    res.json(reviewView(req, review));
  });
  app.get('/api/admin/risk-events', authMiddleware, requireAdmin('RISK_REVIEW'), (req, res) => {
    const status = String(req.query.status || '');
    const severity = String(req.query.severity || '');
    const sortBy = String(req.query.sortBy || 'createdAt') as 'createdAt' | 'resolvedAt' | 'severity' | 'status' | 'id';
    const sortDir = parseSortDir(req.query.sortDir);
    const filtered = riskEvents.filter(item => {
      const matchStatus = !status || item.status === status;
      const matchSeverity = !severity || item.severity === severity;
      return matchStatus && matchSeverity;
    });
    const sorted = sortByKey(filtered, sortBy, sortDir);
    res.json(cursorPaginate(sorted, req.query.page, req.query.pageSize, req.query.cursor));
  });
  app.post('/api/admin/risk-events/:id/resolve', authMiddleware, requireAdmin('RISK_REVIEW'), (req, res) => {
    const event = riskEvents.find(item => item.id === req.params.id);
    if (!event) return sendError(res, 404, 'RISK_EVENT_NOT_FOUND', 'Risk event not found');
    if (event.type === 'ACCOUNT_DELETION_CONFLICT') {
      return sendError(res, 409, 'DELETION_CONFLICT_USE_REVIEW_QUEUE', 'Account deletion conflicts must be retried through the deletion review queue');
    }
    event.status = 'RESOLVED';
    event.resolvedAt = Date.now();
    event.resolvedBy = (req as any).authUserId;
    appendAuditLog((req as any).authUserId, 'RISK_RESOLVE', 'risk', event.id, { type: event.type });
    persistState();
    res.json(event);
  });
}
