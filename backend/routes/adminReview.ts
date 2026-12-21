import { adminRegionMatches, companionRegion } from "../domain/regionScope.js";
import type express from 'express';
import type { AppContext } from '../app/context.js';
import { findCatalogGame, resolveStoredGame } from '../../shared/games.js';
import { cursorPaginate, parseSortDir, sortByKey } from './listQuery.js';
import { zValidate } from '../middleware/validate.js';
import { AdminOperatorPatchSchema } from '../../shared/schemas.js';
import { levelFromHourlyRate } from '../policy/leveling.js';
import { assertRateInLevelBand } from '../policy/index.js';
import { adminBodies, parseAdminBody } from './adminSchemas.js';
import { stageOrderNotifications, type createOrderFunding } from '../domain/orderFunding.js';
import { z } from 'zod';
import { RegionSchema } from '../../shared/regions.js';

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
    res.json(companions[index]);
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
      ...companion,
      status: companion.status === 'PENDING' ? 'PENDING_REVIEW' : companion.status,
      displayName: getUserById(companion.userId)?.username ?? null,
      avatarUrl: getUserById(companion.userId)?.avatarUrl ?? null,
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
    companion.status = action === 'APPROVE' ? 'APPROVED' : 'REJECTED';
    if (action === 'REJECT') companion.rejectionReason = reason;
    else delete companion.rejectionReason;
    const applicant = getUserById(companion.userId);
    if (action === 'APPROVE' && applicant?.role === 'USER') applicant.role = 'PLAYER';
    companion.updatedAt = Date.now();
    appendAuditLog((req as any).authUserId, `COMPANION_${action}`, 'companion', companion.id, { status: companion.status, ...(action === 'REJECT' ? { reason } : {}) });
    persistState();
    res.json(companion);
  });
  app.patch('/api/admin/companions/:id/game', authMiddleware, requireAdmin('COMPANION_REVIEW'), (req, res) => {
    const companion = companions.find(item => item.id === req.params.id);
    if (!companion) return sendError(res, 404, 'COMPANION_NOT_FOUND', 'Companion not found');
    const game = typeof req.body?.gameId === 'string' ? findCatalogGame(req.body.gameId) : undefined;
    if (!game) return sendError(res, 400, 'COMPANION_GAME_INVALID', 'Select a supported game');
    const previous = companion.gameName;
    companion.gameName = game.name;
    companion.status = 'PENDING_REVIEW';
    delete companion.rejectionReason;
    companion.updatedAt = Date.now();
    appendAuditLog((req as any).authUserId, 'COMPANION_GAME_RESOLVE', 'companion', companion.id, { previous, gameId: game.id, gameName: game.name });
    persistState();
    res.json(companion);
  });
  app.patch('/api/admin/companions/:id/operator', authMiddleware, requireAdmin('COMPANION_REVIEW'), zValidate(AdminOperatorPatchSchema), (req, res) => {
    const companion = companions.find(item => item.id === req.params.id);
    if (!companion) return sendError(res, 404, 'COMPANION_NOT_FOUND', 'Companion not found');
    const body = (req as express.Request & { validatedBody: { hourlyRate?: number; services?: Array<{ id: string; name: string; unitPrice: number; unit: string }> } }).validatedBody;
    const hourlyRate = body.hourlyRate;
    const services = body.services;
    const nextRate = typeof hourlyRate === 'number' && hourlyRate > 0
      ? hourlyRate
      : Array.isArray(services) && services.length > 0
        ? services[0].unitPrice
        : companion.hourlyRate;
    const level = levelFromHourlyRate(nextRate);
    const band = assertRateInLevelBand(level, nextRate);
    if (!band.ok) {
      return sendError(res, 422, 'PRICE_OUT_OF_LEVEL_BAND', 'hourlyRate out of level band', { band: band.band, level });
    }
    if (typeof hourlyRate === 'number' && hourlyRate > 0) {
      companion.hourlyRate = hourlyRate;
    }
    if (Array.isArray(services) && services.length > 0) {
      companion.services = services;
      companion.hourlyRate = services[0].unitPrice;
      companion.serviceUnit = services[0].unit;
    }
    companion.updatedAt = Date.now();
    appendAuditLog((req as any).authUserId, 'COMPANION_OPERATOR_UPDATE', 'companion', companion.id, {
      hourlyRate: companion.hourlyRate,
      services: companion.services
    });
    persistState();
    res.json(companion);
  });
  app.get('/api/admin/orders', authMiddleware, requireAdmin('ORDER_OPERATE'), (req, res) => {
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
    const order = orders.find(item => item.id === req.params.id);
    if (!order) return sendError(res, 404, 'ORDER_NOT_FOUND', 'Order not found');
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
      return res.json(orderFunding.complete(order, companion.userId, Date.now(), (req as any).authUserId));
    }
    if (action === 'FORCE_CANCEL') {
      if (order.fundingStatus === 'SPENT' || order.settlementDone) {
        return sendError(res, 409, 'ORDER_ALREADY_SETTLED', 'Settled orders require a reviewed refund');
      }
      if (order.status === 'CANCELLED') return res.json(order);
      return res.json(orderFunding.cancel(order, 'ADMIN_CANCELLED', Date.now(), (req as any).authUserId));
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
    res.json(cursorPaginate(sorted, req.query.page, req.query.pageSize, req.query.cursor));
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
    res.json(review);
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
