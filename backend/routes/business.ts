import { activeStatus } from '../../shared/directMessages.js';
import { personalPage, personalPageQuery } from '../domain/personalPage.js';
import { randomUUID } from 'node:crypto';
import { chmodSync, closeSync, mkdirSync, mkdtempSync, openSync, readSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import express from 'express';
import formidable, { multipart } from 'formidable';
import { z } from 'zod';
import { CompanionApplySchema, CreateOrderSchema, ExposureBatchSchema, ReportStartIssueSchema } from '../../shared/schemas.js';
import { rankCompanions } from '../algo/m6Exposure.js';
import type { AppContext } from '../app/context.js';
import { zValidate } from '../middleware/validate.js';
import {
  COUPON_FEATURE_UNAVAILABLE,
  COUPON_PARAMETER_UNSUPPORTED,
  inspectCouponOrderParameters,
  isCouponsEnabled,
  type CouponGrant,
} from './ops.js';
import { bookableServices, companionServiceUnit, publicCompanion } from '../domain/publicCompanion.js';
import { authUserOf, companionRegion, viewerRegion } from '../domain/regionScope.js';
import { moneyConfig, moneySnapshot } from '../policy/moneyConfig.js';
import { Decimal } from 'decimal.js';
import { findCatalogGame, resolveStoredGame } from '../../shared/games.js';
import { gameDirectory } from '../domain/gameDirectory.js';
import { startConfirmationDeadline, type createOrderFunding } from '../domain/orderFunding.js';
import type { OrderEntity } from '../domain/types.js';
import {
  buildPlayerCenterEntry,
  buildPlayerGameSummaries,
  canPlayerGoOnline,
  resolveGamePolicy,
  resolveOwnedService,
  syncLegacyCompanionApply,
  validateServicePriceAgainstPolicy,
} from '../domain/companionProfile.js';
import { PLAYER_APPLICATION_ERROR_CODES, PlayerWorkStatusSchema } from '../../shared/playerApplications.js';
import { ensureDirectConversation } from './conversations.js';
import { existingLocalFile, localFolder } from '../storage/localFiles.js';
import { AVATAR_MAX_BYTES, imageMime } from '../storage/avatarUpload.js';
import { disputeAttachmentMime } from '../storage/disputeAttachment.js';
import { disputeAttachmentLimit, disputeAttachmentSizes, maxDisputeVideoMb, maxDisputeVideoSize, type DisputeAttachmentMime } from '../../shared/disputeAttachments.js';

import { reviewFeedbackLimit } from '../../shared/reviews.js';
import { rejectIfWordlistBlocked } from '../domain/contentWordlist.js';
import { normalizeServiceUnit, type ServiceUnit } from '../../shared/serviceUnits.js';
import { orderServiceFields, orderStatuses } from '../domain/orderView.js';

const MODERATION_BLOCKLIST = ['诈骗', 'fraud', 'scam', '色情', 'porn'];
const proofDirectory = localFolder('order-proofs');
const waitingForCompletion = ['IN_SERVICE', 'AWAITING_COMPLETION'] as OrderEntity['status'][];

// Comma-separated order statuses. 待接单 (pending) is CREATED.
const statusList = z.string().transform(value => value.split(',').map(item => item.trim()).filter(Boolean))
  .pipe(z.array(z.enum(orderStatuses)).min(1));
const instant = z.string().regex(/^\d+$/).transform(Number).pipe(z.number().safe().max(8640000000000000));
const OrderListQuery = personalPageQuery.extend({
  from: instant.optional(),
  to: instant.optional(),
  q: z.string().trim().max(128).optional(),
  tab: z.enum(['ALL', 'COMPLETED']).optional(),
  role: z.enum(['buyer', 'companion']).optional(),
  status: statusList.optional(),
  excludeStatus: statusList.optional(),
}).refine(({ from, to }) => from === undefined || to === undefined || from <= to);

export function registerBusinessRoutes(app: express.Application, ctx: AppContext, funding: ReturnType<typeof createOrderFunding>) {
  const {
    authMiddleware,
    companions,
    companionGames,
    companionServices,
    gamePolicies,
    orders,
    reviews,
    users,
    exposureImpressions24h,
    exposureClicks24h,
    exposureLogs,
    couponTemplates,
    couponGrants,
    diamondWallets,
    persistState,
    sendError,
    getWallet,
    getUserById,
    getBanError,
  } = ctx;

  const viewer = (req: express.Request) => (req as express.Request & {authUserId?: string}).authUserId ?? '';
  const optionalAuth: express.RequestHandler = (req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    return req.headers.authorization?.startsWith('Bearer ') ? authMiddleware(req, res, next) : next();
  };
  // Region isolation happens before ranking, search and pagination: other regions' companions and deleted accounts never enter the pool.
  const visibleCompanions = (req: express.Request) => {
    const region = viewerRegion(authUserOf(req), req);
    return companions.filter(row => {
      const owner = getUserById(row.userId);
      return !!region && !owner?.deletion && !ctx.social.blocked(viewer(req), row.userId) &&
        companionRegion(row, owner) === region;
    });
  };

  /** The owner's own record, with the canonical pricing unit and the service list buyers will see. */
  const companionView = (companion: AppContext['companions'][number]) => {
    const owner = getUserById(companion.userId);
    const region = companionRegion(companion, owner) ?? 'en';
    const center = buildPlayerCenterEntry(ctx, companion.userId);
    return {
      ...companion,
      serviceUnit: companionServiceUnit(companion),
      services: bookableServices(
        companion,
        resolveStoredGame(companion.gameName)?.name ?? companion.gameName,
        companionGames,
        companionServices,
        { includeUnapproved: true, includeUnlisted: true },
      ),
      workStatus: companion.availability,
      eligibilityStatus: center.eligibilityStatus,
      games: buildPlayerGameSummaries(ctx, companion.id, region),
    };
  };

  app.post('/api/companions/apply', authMiddleware, zValidate(CompanionApplySchema), (req, res) => {
    const userId = (req as any).authUserId as string;
    const { gameName: requestedGame, intro, hourlyRate, serviceLanguage, serviceUnit: requestedUnit } = (req as express.Request & { validatedBody: { gameName: string; intro: string; hourlyRate: number; serviceLanguage?: import("../../shared/regions.js").Region; serviceUnit?: ServiceUnit } }).validatedBody;
    const userRegion = getUserById(userId)?.region;
    if (!userRegion || (serviceLanguage && serviceLanguage !== userRegion)) return sendError(res, 422, "COMPANION_SERVICE_REGION_INVALID", "Service language must match the approved region");
    const game = findCatalogGame(requestedGame);
    if (!game) return sendError(res, 422, 'COMPANION_GAME_INVALID', 'Select a game from the supported directory');
    const gameName = game.name;
    const existing = companions.find(c => c.userId === userId);
    const effectiveUnit = requestedUnit ?? (existing ? companionServiceUnit(existing) : 'hour');
    if (existing?.status === 'APPROVED') {
      if (resolveStoredGame(existing.gameName)?.id === game.id && existing.intro === intro &&
          existing.hourlyRate === hourlyRate && effectiveUnit === companionServiceUnit(existing)) {
        return res.json(companionView(existing));
      }
      return sendError(res, 409, PLAYER_APPLICATION_ERROR_CODES.APPLICATION_REQUIRED,
        'Open Game Services to apply for a new game or update your approved profile.');
    }
    if (ctx.playerApplications.some(r => r.userId === userId && r.status === 'PENDING_REVIEW')) {
      return sendError(res, 409, PLAYER_APPLICATION_ERROR_CODES.FIRST_APPLICATION_PENDING, 'An application is already pending');
    }
    const policy = resolveGamePolicy(game.id, userRegion, gamePolicies);
    if (policy) {
      const check = validateServicePriceAgainstPolicy(policy, effectiveUnit, hourlyRate);
      if (!check.ok) {
        return sendError(res, 422, PLAYER_APPLICATION_ERROR_CODES.VALIDATION_FAILED, check.message ?? 'Invalid price', {
          field: check.field,
          ...(check.details ?? {}),
        });
      }
    }
    if (rejectIfWordlistBlocked(ctx, res, 'intro', intro, existing?.intro)) return;
    if (existing) {
      // An omitted unit keeps the saved one. A changed unit changes what the price buys, so it is reviewed like a price change.
      const serviceUnit = requestedUnit ?? companionServiceUnit(existing);
      existing.availability = 'OFFLINE';
      const now = Date.now();
      existing.serviceUnit = serviceUnit;
      // When services are configured, an order that names none is still charged hourlyRate, and the first service is treated as that
      // base price: an operator patch that sends a service list copies its first price and unit onto the companion (one that sends
      // only hourlyRate leaves the list as it was). Keep the first service in step with this edit, by position.
      if (existing.services?.length) {
        existing.services = [{ ...existing.services[0], unitPrice: hourlyRate, unit: serviceUnit }, ...existing.services.slice(1)];
      }
      existing.region = userRegion;
      existing.serviceLanguage = serviceLanguage ?? userRegion;
      existing.gameName = gameName;
      existing.intro = intro;
      existing.hourlyRate = hourlyRate;
      existing.status = 'PENDING_REVIEW';
      delete existing.rejectionReason;
      existing.updatedAt = now;
      syncLegacyCompanionApply(ctx, existing, getUserById(userId), game, intro, hourlyRate, serviceUnit, now);
      persistState();
      return res.json(companionView(existing));
    }
    const ownerRegion = getUserById(userId)?.region;
    const now = Date.now();
    const serviceUnit = requestedUnit ?? 'hour';
    const companion = {
      id: `cp_${Math.random().toString(36).slice(2, 9)}`,
      userId,
      // One region per companion: the service language of the owner's region (reviewers can reassign).
      ...(ownerRegion ? { region: ownerRegion, serviceLanguage: ownerRegion } : {}),
      gameName,
      intro,
      hourlyRate,
      serviceUnit,
      status: 'PENDING_REVIEW' as const,
      availability: 'OFFLINE' as const,
      createdAt: now,
      updatedAt: now
    };
    companions.push(companion);
    syncLegacyCompanionApply(ctx, companion, getUserById(userId), game, intro, hourlyRate, serviceUnit, now);
    persistState();
    res.status(201).json(companionView(companion));
  });

  app.get('/api/companions/me', authMiddleware, (req, res) => {
    const companion = companions.find(c => c.userId === (req as any).authUserId);
    if (!companion) return res.json(null);
    res.json({ ...companionView(companion), status: companion.status === 'PENDING' ? 'PENDING_REVIEW' : companion.status });
  });

  app.patch('/api/companions/:id/availability', authMiddleware, (req, res) => {
    const companion = companions.find(c => c.id === req.params.id);
    if (!companion) return sendError(res, 404, 'COMPANION_NOT_FOUND', 'Companion not found');
    if (companion.userId !== (req as any).authUserId) return sendError(res, 403, 'COMPANION_FORBIDDEN', 'Forbidden');
    const parsedAvailability = PlayerWorkStatusSchema.safeParse(req.body?.availability);
    if (!parsedAvailability.success) {
      return sendError(res, 400, 'COMPANION_AVAILABILITY_REQUIRED', 'availability must be ONLINE, BUSY, or OFFLINE');
    }
    const nextAvailability = parsedAvailability.data;
    if (companion.suspended) {
      return sendError(res, 403, PLAYER_APPLICATION_ERROR_CODES.SUSPENDED, companion.suspendedReason || 'Player qualification is suspended');
    }
    if (nextAvailability === 'ONLINE') {
      const check = canPlayerGoOnline(ctx, getUserById(companion.userId), companion);
      if (!check.ok) {
        return sendError(res, 409, PLAYER_APPLICATION_ERROR_CODES.WORK_STATUS_BLOCKED, check.reason ?? 'Cannot go online');
      }
    }
    companion.availability = nextAvailability;
    companion.updatedAt = Date.now();
    persistState();
    res.json(companion);
  });

  app.get('/api/companions', optionalAuth, (req, res) => {
    const onlyAvailable = req.query.available === 'true';
    const gameFilterRaw = typeof req.query.gameId === 'string' && req.query.gameId.trim() ? req.query.gameId.trim() : undefined;
    const gameFilter = gameFilterRaw ? resolveStoredGame(gameFilterRaw)?.id ?? gameFilterRaw : undefined;
    const list = visibleCompanions(req).filter(c => c.status === 'APPROVED' && !c.suspended && (!onlyAvailable || c.availability === 'ONLINE'));
    res.json(list.flatMap(c => {
      const card = publicCompanion(c, getUserById(c.userId), orders, reviews, companionGames, companionServices);
      if (!card) return [];
      if (gameFilter) {
        const matchesGame = card.games
          ? card.games.some(g => g.gameId === gameFilter && g.services.length > 0)
          : card.gameId === gameFilter;
        if (!matchesGame) return [];
      }
      return [{ ...c, ...card, services: bookableServices(c, card.gameName, companionGames, companionServices) }];
    }));
  });

  app.get('/api/games', optionalAuth, (req, res) => res.json(gameDirectory(visibleCompanions(req), users, companionGames, companionServices)));

  app.get('/api/companions/rankings', optionalAuth, (req, res) => {
    const limitRaw = Number(req.query.limit || 20);
    const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(100, Math.floor(limitRaw))) : 20;
    const rankContext = {
      viewerCountry: String(req.query.country || ''),
      weights: { wOrder: 0.4, wRating: 0.35, wActive: 0.25, wBizGlobal: 0.15 },
      nowSeed: Math.floor(Date.now() / 3_600_000),
      levelMultipliers: ctx.companionLevelService?.getExposureMultipliers(),
    };
    const candidates = visibleCompanions(req)
      .filter(c => c.status === 'APPROVED' && Boolean(resolveStoredGame(c.gameName)) && Boolean(getUserById(c.userId)))
      .map(companion => {
        const companionOrders = orders.filter(o => o.companionId === companion.id);
        const completedOrders = companionOrders.filter(o => o.status === 'COMPLETED');
        const companionReviews = reviews.filter(r => r.companionId === companion.id && r.status === 'APPROVED');
        const completedOrderCount = completedOrders.length;
        const avgRating = companionReviews.length > 0
          ? companionReviews.reduce((sum, review) => sum + review.rating, 0) / companionReviews.length
          : 0;
        const lastCompleted = completedOrders.reduce((max, o) => Math.max(max, o.completedAt || 0), 0);
        const orderRecencyHours = lastCompleted ? (Date.now() - lastCompleted) / 3_600_000 : 9999;
        const storedLevelRow = ctx.companionLevels.find(row => row.companionId === companion.id);
        const exposure = ctx.companionLevelService?.getExposureForCompanion(companion.id);
        return {
          companionId: companion.id,
          level: exposure?.level ?? null,
          impressions24h: exposureImpressions24h.get(companion.id) || 0,
          clicks24h: exposureClicks24h.get(companion.id) || 0,
          completedOrders30d: completedOrderCount,
          avgRating,
          activityScore: storedLevelRow?.latestBreakdown
            ? Math.min(150, storedLevelRow.latestBreakdown.activity)
            : Math.min(150, completedOrderCount * 3),
          orderRecencyHours,
          availability: companion.availability,
          _companion: companion,
          _completedOrderCount: completedOrderCount,
          _companionReviews: companionReviews,
          _companionOrders: companionOrders,
        };
      });
    const rankedCore = rankCompanions(
      candidates.map(({ _companion, _completedOrderCount, _companionReviews, _companionOrders, ...c }) => c),
      rankContext,
      limit
    );
    const ranked = rankedCore.map(row => {
      const src = candidates.find(c => c.companionId === row.companionId)!;
      const companion = src._companion;
      const completedOrderCount = src._completedOrderCount;
      const companionReviews = src._companionReviews;
      const totalOrderCount = src._companionOrders.length;
      const completionRate = totalOrderCount > 0 ? completedOrderCount / totalOrderCount : 0;
      const totalRevenue = src._companionOrders
        .filter(o => o.status === 'COMPLETED')
        .reduce((sum, order) => sum + order.totalPrice, 0);
      const disputed = src._companionOrders.filter(o => o.status === 'DISPUTED').length;
      const avgRating = companionReviews.length > 0
        ? companionReviews.reduce((sum, review) => sum + review.rating, 0) / companionReviews.length
        : 0;
      const poolTag = row.pool === 'FEATURED' ? 'HIGH_PERFORMING' as const : row.pool === 'NORMAL' ? 'STABLE' as const : 'NEW' as const;
      return {
        rank: row.rank,
        companionId: companion.id,
        gameName: resolveStoredGame(companion.gameName)!.name,
        hourlyRate: companion.hourlyRate,
        serviceUnit: companionServiceUnit(companion),
        availability: companion.availability,
        avgRating: Number(avgRating.toFixed(2)),
        completedOrderCount,
        reviewCount: companionReviews.length,
        completionRate: Number(completionRate.toFixed(4)),
        totalRevenue,
        rankingScore: row.finalScore,
        poolTag,
        scoreBreakdown: {
          // Do not expose raw level multiplier (`lf`) to buyers on public/ranking endpoints.
          quality: Number((avgRating / 5).toFixed(4)),
          volume: Number((row.breakdown.business || 0).toFixed(4)),
          fulfillment: Number((row.breakdown.personalization || 0).toFixed(4)),
          revenue: Number((row.breakdown.exposureFactor || 0).toFixed(4)),
          riskPenalty: Number((disputed * 0.5).toFixed(4)),
        },
      };
    });
    res.json(ranked);
  });

  app.get('/api/companions/:id', optionalAuth, (req, res) => {
    const companion = visibleCompanions(req).find(c => c.id === req.params.id);
    const card = companion && publicCompanion(companion, getUserById(companion.userId), orders, reviews, companionGames, companionServices);
    if (!companion || !card) return sendError(res, 404, 'COMPANION_NOT_FOUND', 'Companion not found');
    res.json({
      ...card,
      services: bookableServices(companion, card.gameName, companionGames, companionServices),
      reviews: reviews.filter(r => r.companionId === companion.id && r.status === 'APPROVED').map(r => ({
        id: r.id, rating: r.rating, content: r.accountDeletedAt ? '' : r.content,
        ...(r.accountDeletedAt ? { accountDeleted: true } : {}),
        createdAt: r.createdAt,
        displayName: getUserById(r.userId)?.deletion ? null : getUserById(r.userId)?.username ?? null,
        avatarUrl: getUserById(r.userId)?.deletion ? null : getUserById(r.userId)?.avatarUrl ?? null,
      })),
    });
  });

  app.post('/api/exposure/batch', (req, res, next) => {
    const parsed = ExposureBatchSchema.safeParse(req.body);
    if (!parsed.success) return sendError(res, 400, 'INPUT_INVALID', 'Invalid exposure batch');
    res.locals.exposureEvents = parsed.data.events;
    if (parsed.data.events.some(event => event.surface === 'home')) return authMiddleware(req, res, next);
    next();
  }, (req, res) => {
    const events = res.locals.exposureEvents as z.infer<typeof ExposureBatchSchema>['events'];
    const authenticatedViewer = (req as express.Request & { authUserId?: string }).authUserId;
    const viewerId = authenticatedViewer ?? (req.get('x-viewer-id') || undefined);
    const now = Date.now();
    const accepted = events.filter(event => {
      if (event.surface !== 'home') return true;
      const companion = companions.find(row => row.id === event.companionId);
      return !!companion && companion.userId !== authenticatedViewer && companion.status === 'APPROVED' &&
        !!resolveStoredGame(companion.gameName) && !!getUserById(companion.userId);
    });
    if (accepted.length) {
      const before = exposureLogs.length;
      exposureLogs.push(...accepted.map(event => ({
        id: `exp_${randomUUID()}`, companionId: event.companionId, viewerId, eventType: event.type,
        ...(event.surface === 'home' ? { surface: event.surface, position: event.position, action: event.action } : {}),
        createdAt: event.surface === 'home' ? now : event.ts ?? now,
      })));
      try { persistState(); }
      catch (error) { exposureLogs.splice(before); throw error; }
      for (const event of accepted) {
        if (event.surface === 'home') continue;
        const totals = event.type === 'impression' ? exposureImpressions24h : event.type === 'click' ? exposureClicks24h : undefined;
        if (totals) totals.set(event.companionId, (totals.get(event.companionId) ?? 0) + 1);
      }
    }
    res.json({ ok: true, accepted: accepted.length });
  });

  app.post('/api/orders', authMiddleware, zValidate(CreateOrderSchema), (req, res) => {
    const userId = (req as any).authUserId as string;
    const buyer = getUserById(userId);
    const ban = getBanError(buyer, 'ORDER');
    if (ban) return sendError(res, 403, 'ORDER_ACTION_BLOCKED', ban);
    const body = (req as express.Request & { validatedBody: {
      companionId: string; serviceId?: string; serviceName?: string; quantity: number; couponGrantId?: string; requestId?: string;
    } }).validatedBody;
    const couponParams = inspectCouponOrderParameters(req.body);
    const baseSignatureParts = [
      body.companionId,
      body.serviceName ?? null,
      body.quantity,
      body.couponGrantId ?? null,
      ...(body.serviceId ? [body.serviceId] : []),
    ];
    const signature = JSON.stringify(
      couponParams.hasUnsupportedAlias
        ? [...baseSignatureParts, couponParams.unsupportedAliases]
        : baseSignatureParts,
    );
    if (body.requestId) {
      const existing = orders.find(order => order.userId === userId && order.createRequestId === body.requestId);
      if (existing) {
        if (existing.createRequestSignature !== signature) {
          return sendError(res, 409, 'ORDER_REQUEST_MISMATCH', 'This order request was already used with different details');
        }
        funding.expireDue(Date.now(), userId);
        return sendOrder(req, res, existing);
      }
    }
    if (couponParams.hasAnyCouponParam) {
      if (!isCouponsEnabled()) {
        return sendError(
          res,
          COUPON_FEATURE_UNAVAILABLE.status,
          COUPON_FEATURE_UNAVAILABLE.code,
          COUPON_FEATURE_UNAVAILABLE.message,
        );
      }
      if (couponParams.hasUnsupportedAlias) {
        return sendError(
          res,
          COUPON_PARAMETER_UNSUPPORTED.status,
          COUPON_PARAMETER_UNSUPPORTED.code,
          COUPON_PARAMETER_UNSUPPORTED.message,
        );
      }
    }
    funding.expireDue(Date.now(), userId);
    const companion = companions.find(c => c.id === body.companionId);
    if (!companion) return sendError(res, 404, 'ORDER_COMPANION_NOT_FOUND', 'Companion not found');
    if (getUserById(companion.userId)?.deletion) return sendError(res, 409, 'ORDER_COMPANION_UNAVAILABLE', 'Companion unavailable');
    if (ctx.social.blocked(userId, companion.userId)) {
      return sendError(res, 409, 'ORDER_RELATION_UNAVAILABLE', 'This service is unavailable to book');
    }
    if (companion.userId === userId) return sendError(res, 409, 'ORDER_SELF_BOOKING', 'You cannot order your own service');
    if (!buyer?.region || companionRegion(companion, getUserById(companion.userId)) !== buyer.region) {
      return sendError(res, 404, 'ORDER_COMPANION_NOT_FOUND', 'Companion not found');
    }
    if (companion.status !== 'APPROVED') return sendError(res, 409, 'ORDER_COMPANION_NOT_APPROVED', 'Companion is not approved');
    if (companion.suspended) return sendError(res, 409, 'ORDER_COMPANION_UNAVAILABLE', 'Companion unavailable');
    if (companion.availability !== 'ONLINE') return sendError(res, 409, 'ORDER_COMPANION_UNAVAILABLE', 'Companion unavailable');

    const ownSplitGames = companionGames.filter(g => g.companionId === companion.id && g.status !== 'REMOVED');
    const approvedSplitGames = ownSplitGames.filter(g => g.status === 'APPROVED');
    let resolvedSplitService: (typeof companionServices)[number] | undefined;
    let resolvedGame = resolveStoredGame(companion.gameName);

    if (ownSplitGames.length > 0) {
      if (body.serviceId) {
        const candidate = resolveOwnedService(companionServices, companion, body.serviceId);
        const parentGame = candidate ? approvedSplitGames.find(g => g.id === candidate.companionGameId &&
          g.userId === companion.userId && g.gameId === candidate.gameId) : undefined;
        if (candidate && candidate.listed && parentGame) {
          resolvedSplitService = candidate;
          resolvedGame = resolveStoredGame(parentGame.gameId) ?? resolveStoredGame(parentGame.gameName);
        } else if (body.serviceId === companion.id && !companionServices.some(s =>
          s.companionId === companion.id && (s.id === body.serviceId || s.legacyServiceId === body.serviceId))) {
          // Only a legacy placeholder may fall back. A paused or deleted selection is unavailable.
          const fallback = companionServices.find(
            s => s.companionId === companion.id && s.deletedAt === undefined && s.listed &&
              approvedSplitGames.some(g => g.id === s.companionGameId),
          );
          if (!fallback) return sendError(res, 409, 'ORDER_SERVICE_UNAVAILABLE', 'The selected service is unavailable');
          resolvedSplitService = fallback;
          const parent = approvedSplitGames.find(g => g.id === fallback.companionGameId);
          resolvedGame = parent ? (resolveStoredGame(parent.gameId) ?? resolveStoredGame(parent.gameName)) : resolvedGame;
        } else {
          return sendError(res, 409, 'ORDER_SERVICE_UNAVAILABLE', 'The selected service is unavailable');
        }
      } else {
        const primaryGame =
          approvedSplitGames.find(g => g.gameId === resolveStoredGame(companion.gameName)?.id) ?? approvedSplitGames[0];
        const primaryListed = primaryGame
          ? companionServices.find(s => s.companionGameId === primaryGame.id && s.deletedAt === undefined && s.listed)
          : undefined;
        const anyListed =
          primaryListed ??
          companionServices.find(
            s => s.companionId === companion.id && s.deletedAt === undefined && s.listed &&
              approvedSplitGames.some(g => g.id === s.companionGameId),
          );
        if (!anyListed) return sendError(res, 409, 'ORDER_SERVICE_UNAVAILABLE', 'No listed services are available for this companion');
        resolvedSplitService = anyListed;
        const parent = approvedSplitGames.find(g => g.id === anyListed.companionGameId);
        resolvedGame = parent ? (resolveStoredGame(parent.gameId) ?? resolveStoredGame(parent.gameName)) : resolvedGame;
      }
    } else {
      const legacyService = body.serviceId
        ? bookableServices(companion, resolvedGame?.name ?? companion.gameName).find(item => item.id === body.serviceId)
        : undefined;
      if (body.serviceId && !legacyService && body.serviceId !== companion.id) {
        return sendError(res, 409, 'ORDER_SERVICE_UNAVAILABLE', 'The selected service is unavailable');
      }
    }

    const game = resolvedGame;
    if (!game) return sendError(res, 409, 'ORDER_GAME_REQUIRES_REVIEW', 'Companion game requires administrator review');
    const legacyFallbackService =
      !resolvedSplitService && body.serviceId
        ? bookableServices(companion, game.name).find(item => item.id === body.serviceId)
        : undefined;
    const unitPrice = resolvedSplitService?.unitPrice ?? legacyFallbackService?.unitPrice ?? companion.hourlyRate;
    const serviceUnit = resolvedSplitService
      ? normalizeServiceUnit(resolvedSplitService.unit)
      : legacyFallbackService
        ? normalizeServiceUnit(legacyFallbackService.unit)
        : companionServiceUnit(companion);

    // PRD §5.8.2: validate against effective game pricing policy (no legacy level-based price cap).
    const servicePolicy = resolveGamePolicy(game.id, buyer.region, gamePolicies);
    if (servicePolicy) {
      const priceCheck = validateServicePriceAgainstPolicy(servicePolicy, serviceUnit, unitPrice);
      if (!priceCheck.ok) {
        return sendError(res, 409, 'ORDER_SERVICE_UNAVAILABLE', priceCheck.message ?? 'The selected service is unavailable', {
          field: priceCheck.field,
          ...(priceCheck.details ?? {}),
        });
      }
    }

    const qty = body.quantity;
    let totalPrice = unitPrice * qty;
    let couponGrant: CouponGrant | undefined;
    if (couponParams.couponGrantId) {
      couponGrant = couponGrants.find(g => g.id === couponParams.couponGrantId && g.userId === userId);
      if (!couponGrant || couponGrant.status !== 'ACTIVE' || couponGrant.expiresAt < Date.now()) {
        return sendError(res, 400, 'COUPON_INVALID', 'Coupon grant invalid');
      }
      const tpl = couponTemplates.find(t => t.id === couponGrant.templateId);
      if (!tpl) return sendError(res, 400, 'COUPON_TEMPLATE_MISSING', 'Coupon template missing');
      if (totalPrice < tpl.minSpend) return sendError(res, 400, 'COUPON_MIN_SPEND', 'Order below coupon minimum');
      const discount = tpl.type === 'FIXED' ? tpl.value : Math.min(totalPrice, totalPrice * (tpl.value / 100));
      totalPrice = Math.max(0, Math.round((totalPrice - discount) * 100) / 100);
    }
    totalPrice = new Decimal(totalPrice).floor().toNumber();
    const debt = ctx.wallets[userId]?.recoverableDebt ?? 0;
    if (debt > 0) {
      return sendError(res, 409, 'WALLET_DEBT_BLOCKED', 'Spending is blocked until the refund debt is repaid', {
        recoverableDebt: debt, availableCoins: 0,
      });
    }
    // Synchronous through reserve. Replays have already returned above.
    if (orders.some(order => order.userId === userId && order.companionId === companion.id && activeStatus(order.status))) {
      return sendError(res, 409, 'ORDER_ALREADY_IN_PROGRESS', 'You already have an ongoing order with this companion.');
    }
    const availableCoins = ctx.wallets[userId]?.balance ?? 0;
    if (availableCoins < totalPrice) {
      return sendError(res, 409, 'WALLET_INSUFFICIENT_BALANCE', 'Insufficient wallet balance', {
        availableCoins, requiredCoins: totalPrice, shortfallCoins: totalPrice - availableCoins,
      });
    }
    const now = Date.now();
    const order: OrderEntity = {
      id: 'ord_' + randomUUID(),
      userId,
      companionId: body.companionId,
      gameId: game.id,
      ...(resolvedSplitService ? { serviceId: resolvedSplitService.id } : {}),
      serviceName: resolvedSplitService?.name || legacyFallbackService?.name || body.serviceName || game.name,
      gameName: game.name,
      // Snapshot of what one unit of `quantity` is: hours for an hourly service, matches for a per-match one.
      serviceUnit,
      quantity: qty,
      unitPrice,
      totalPrice,
      moneyPolicy: moneySnapshot(moneyConfig),
      settlementDiamonds: new Decimal(totalPrice).times(moneyConfig.orderDiamondsPerCoin).floor().toNumber(),
      status: 'CREATED',
      createdAt: now,
      updatedAt: now,
      ...(body.requestId ? { createRequestId: body.requestId, createRequestSignature: signature } : {}),
    };
    const { created } = ensureDirectConversation(ctx.conversations, userId, companion.userId, now);
    let reserved: OrderEntity;
    try {
      reserved = funding.reserve(order, couponGrant);
    } catch (error) {
      if (created) ctx.conversations.pop();
      throw error;
    }
    sendOrder(req, res, reserved, 201);
  });

  /** One order as its buyer or its companion sees it; undefined for anyone else. */
  function orderView(order: OrderEntity, companion: AppContext['companions'][number] | undefined, userId: string, serverTime: number) {
    const buyer = order.userId === userId;
    if (!buyer && companion?.userId !== userId) return undefined;
    const counterpart = getUserById(buyer ? companion?.userId ?? '' : order.userId);
    return { ...order, gameName: order.gameName || resolveStoredGame(order.serviceName)?.name || companion?.gameName,
      ...orderServiceFields(order),
      viewerRole: buyer ? 'buyer' as const : 'companion' as const,
      peer: { id: buyer ? order.companionId : order.userId, username: counterpart?.deletion ? null : counterpart?.username ?? null,
        avatarUrl: counterpart?.deletion ? null : counterpart?.avatarUrl ?? null },
      ...(order.status === 'ACCEPTED' ? { startBy: startConfirmationDeadline(order), serverTime }
        : order.status === 'IN_SERVICE' || order.status === 'AWAITING_COMPLETION' ? { serverTime } : {}),
    };
  }

  function sendOrder(req: express.Request, res: express.Response, order: OrderEntity, status = 200) {
    const view = orderView(order, companions.find(item => item.id === order.companionId), viewer(req), Date.now());
    if (!view) return sendError(res, 403, 'ORDER_FORBIDDEN', 'Forbidden');
    res.set('Cache-Control', 'private, no-store').status(status).json(view);
  }

  app.get('/api/orders', authMiddleware, (req, res) => {
    const userId = (req as any).authUserId as string;
    const query = OrderListQuery.safeParse(req.query);
    if (!query.success) {
      return sendError(res, 400, 'ORDER_FILTER_INVALID', 'Invalid order filters or pagination');
    }
    const { role, status, excludeStatus, from, to, tab, q, limit, cursor } = query.data;
    const search = q?.toLowerCase();
    const serverTime = Date.now();
    funding.expireDue(serverTime);
    const companionById = new Map(companions.map(companion => [companion.id, companion]));
    const filtered = orders.flatMap(order => {
      if ((from !== undefined && order.createdAt < from) || (to !== undefined && order.createdAt > to)) return [];
      if (search && !`${order.serviceName} ${order.id}`.toLowerCase().includes(search)) return [];
      const view = orderView(order, companionById.get(order.companionId), userId, serverTime);
      if (!view || (role && view.viewerRole !== role)) return [];
      if ((status && !status.includes(order.status)) || excludeStatus?.includes(order.status)) return [];
      if (tab) {
        const resolved = order.status === 'CANCELLED' && order.cancellationReason === 'ADMIN_CANCELLED' &&
          (order.serviceDisputedAt !== undefined || order.startException || order.disputeReason);
        if (order.status === 'CANCELLED' && !resolved) return [];
        if (tab === 'COMPLETED' && order.status !== 'COMPLETED' && !resolved) return [];
      }
      return [view];
    });
    res.set('Cache-Control', 'private, no-store');
    if (limit === undefined && cursor === undefined) return res.json(filtered);
    const page = personalPage(filtered, query.data);
    if (!page) return sendError(res, 400, 'ORDER_FILTER_INVALID', 'Invalid cursor');
    res.json(page);
  });

  app.get('/api/orders/:id', authMiddleware, (req, res) => {
    const userId = viewer(req);
    const serverTime = Date.now();
    if (!orders.some(item => item.id === req.params.id)) return sendError(res, 404, 'ORDER_NOT_FOUND', 'Order not found');
    funding.expireDue(serverTime);
    const order = orders.find(item => item.id === req.params.id)!;
    const view = orderView(order, companions.find(item => item.id === order.companionId), userId, serverTime);
    if (!view) return sendError(res, 403, 'ORDER_FORBIDDEN', 'Forbidden');
    res.set('Cache-Control', 'private, no-store').json(view);
  });

  function actionOrder(
    req: express.Request,
    res: express.Response,
    allowed: OrderEntity['status'][],
    access: 'either' | 'companion' | 'buyer' = 'either',
    now = Date.now(),
  ) {
    const actorId = (req as any).authUserId as string;
    let order = orders.find(item => item.id === req.params.id);
    if (!order) { sendError(res, 404, 'ORDER_NOT_FOUND', 'Order not found'); return; }
    const isCompanion = companions.some(companion => companion.userId === actorId && companion.id === order?.companionId);
    const isBuyer = order.userId === actorId;
    const allowedActor = access === 'companion' ? isCompanion : access === 'buyer' ? isBuyer : isBuyer || isCompanion;
    if (!allowedActor) {
      sendError(res, 403, 'ORDER_FORBIDDEN', 'Forbidden');
      return;
    }
    funding.expireDue(now, order.userId);
    order = orders.find(item => item.id === req.params.id)!;
    if (order.status === 'AWAITING_COMPLETION' && order.autoConfirmAt !== undefined && now >= order.autoConfirmAt) {
      sendError(res, 409, 'ORDER_CONFIRMATION_DUE', 'Order is pending settlement');
      return;
    }
    if (!allowed.includes(order.status)) {
      sendError(res, 409, 'ORDER_INVALID_TRANSITION', `Invalid transition from ${order.status}`, { from: order.status });
      return;
    }
    return order;
  }

  app.post('/api/orders/:id/accept', authMiddleware, (req, res) => {
    const now = Date.now();
    const order = actionOrder(req, res, ['CREATED'], 'companion', now);
    if (!order) return;
    const ban = getBanError(getUserById((req as any).authUserId), 'ACCEPT_ORDER');
    if (ban) return sendError(res, 403, 'ORDER_ACTION_BLOCKED', ban);
    sendOrder(req, res, funding.accept(order, now));
  });

  app.post('/api/orders/:id/start', authMiddleware, (req, res) => {
    const now = Date.now();
    const order = actionOrder(req, res, ['ACCEPTED', 'IN_SERVICE'], 'either', now);
    if (!order) return;
    const party = order.userId === (req as any).authUserId ? 'buyer' : 'companion';
    sendOrder(req, res, funding.confirmStart(order, party, now));
  });

  app.post('/api/orders/:id/report-start-issue', authMiddleware, zValidate(ReportStartIssueSchema), (req, res) => {
    const now = Date.now();
    const order = actionOrder(req, res, ['ACCEPTED', 'DISPUTED'], 'either', now);
    if (!order) return;
    if (order.startException) return sendOrder(req, res, order);
    if (order.status !== 'ACCEPTED') return sendError(res, 409, 'ORDER_INVALID_TRANSITION', 'This order is already under review');
    const party = order.userId === (req as any).authUserId ? 'buyer' : 'companion';
    const { reason } = (req as express.Request & { validatedBody: { reason: string } }).validatedBody;
    sendOrder(req, res, funding.reportStartIssue(order, party, reason, now));
  });

  app.post('/api/orders/:id/submit-completion', authMiddleware,
    express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: AVATAR_MAX_BYTES }), (req, res) => {
    const order = actionOrder(req, res, ['IN_SERVICE'], 'companion');
    if (!order) return;
    const mime = Buffer.isBuffer(req.body) ? imageMime(req.body) : null;
    if (!mime || mime !== req.get('Content-Type')?.split(';')[0]) {
      return sendError(res, 400, 'ORDER_PROOF_INVALID', 'Upload a JPEG, PNG or WebP screenshot');
    }
    const proof = { id: randomUUID(), mime, submittedAt: Date.now() };
    const file = join(proofDirectory, proof.id);
    mkdirSync(proofDirectory, { recursive: true, mode: 0o700 });
    writeFileSync(file, req.body, { flag: 'wx', mode: 0o600 });
    let submitted: OrderEntity;
    try { submitted = funding.submitCompletion(order, proof); }
    catch (error) { rmSync(file, { force: true }); throw error; }
    sendOrder(req, res, submitted);
  });

  function sendOrderProof(proof: { id: string; mime: DisputeAttachmentMime } | undefined, res: express.Response) {
    if (!proof || !/^[\da-f-]{36}$/.test(proof.id)) return sendError(res, 404, 'ORDER_PROOF_NOT_FOUND', 'Order evidence not found');
    res.set({ 'Cache-Control': 'private, no-store', 'Content-Type': proof.mime, 'X-Content-Type-Options': 'nosniff' });
    res.sendFile(existingLocalFile('order-proofs', proof.id), error => {
      if (error && !res.headersSent) {
        res.removeHeader('Content-Type');
        sendError(res, 404, 'ORDER_PROOF_NOT_FOUND', 'Order evidence not found');
      }
    });
  }

  app.get(['/api/orders/:id/completion-proof', '/api/orders/:id/dispute-attachments/:attachmentId'], authMiddleware, (req, res) => {
    const order = orders.find(item => item.id === req.params.id);
    if (!order) return sendError(res, 404, 'ORDER_NOT_FOUND', 'Order not found');
    const requester = (req as any).authUserId;
    if (order.userId !== requester && !companions.some(item => item.id === order.companionId && item.userId === requester)) {
      return sendError(res, 403, 'ORDER_FORBIDDEN', 'Forbidden');
    }
    sendOrderProof(req.params.attachmentId ? order.disputeAttachments?.find(file => file.id === req.params.attachmentId) : order.completionProof, res);
  });

  app.get(['/api/admin/orders/:id/completion-proof', '/api/admin/orders/:id/dispute-attachments/:attachmentId'],
    authMiddleware, ctx.requireAdmin('ORDER_OPERATE'), (req, res) => {
      const order = orders.find(item => item.id === req.params.id);
      sendOrderProof(req.params.attachmentId ? order?.disputeAttachments?.find(file => file.id === req.params.attachmentId) : order?.completionProof, res);
    });

  app.post('/api/orders/:id/complete', authMiddleware, (req, res) => {
    const now = Date.now();
    const order = actionOrder(req, res, waitingForCompletion, 'buyer', now);
    if (!order) return;
    if (order.status === 'AWAITING_COMPLETION' && (!order.completionProof || req.body?.proofId !== order.completionProof.id)) {
      return sendError(res, 409, 'ORDER_PROOF_REVIEW_REQUIRED', 'Review the submitted screenshot before confirming');
    }
    const check = funding.completionCheck(order);
    if (check.code) return sendError(res, 409, check.code, check.message, check.details);
    sendOrder(req, res, funding.complete(order, check.recipient, now));
  });

  app.post('/api/orders/:id/cancel', authMiddleware, (req, res) => {
    const order = actionOrder(req, res, ['CREATED', 'ACCEPTED']);
    if (!order) return;
    if (order.status === 'CREATED' && order.userId !== (req as express.Request & { authUserId: string }).authUserId) {
      return sendError(res, 403, 'ORDER_FORBIDDEN', 'Forbidden');
    }
    sendOrder(req, res, funding.cancel(order, 'CANCELLED'));
  });

  app.post('/api/orders/:id/reject', authMiddleware, (req, res) => {
    const order = actionOrder(req, res, ['CREATED'], 'companion');
    if (order) sendOrder(req, res, funding.cancel(order, 'REJECTED'));
  });

  app.post('/api/orders/:id/abort', authMiddleware, (req, res) => {
    const order = actionOrder(req, res, ['IN_SERVICE'], 'companion');
    if (order) sendOrder(req, res, funding.cancel(order, 'COMPANION_STOPPED'));
  });

  app.post('/api/orders/:id/dispute', authMiddleware, (req, res, next) => {
    if (actionOrder(req, res, ['AWAITING_COMPLETION'], 'buyer')) next();
  }, async (req, res, next) => {
    const invalid = (status = 400) => sendError(res, status, 'ORDER_DISPUTE_ATTACHMENTS_INVALID',
      `Attach 1–3 files. Images up to 5 MB and MP4/MOV videos up to ${maxDisputeVideoMb} MB each`);
    if (!req.is('multipart/form-data')) return invalid();

    const maxTotalFileSize = disputeAttachmentLimit * maxDisputeVideoSize;
    if (Number(req.get('Content-Length')) > maxTotalFileSize + 64 * 1024) return invalid(413);

    let uploadDirectory: string | undefined;
    const saved: string[] = [];
    let disputed: OrderEntity;
    try {
      mkdirSync(proofDirectory, { recursive: true, mode: 0o700 });
      uploadDirectory = mkdtempSync(join(proofDirectory, '.upload-'));
      const form = formidable({
        uploadDir: uploadDirectory,
        enabledPlugins: [multipart],
        maxFiles: disputeAttachmentLimit,
        maxFileSize: maxDisputeVideoSize,
        maxTotalFileSize,
        maxFields: 1,
        maxFieldsSize: 4096,
      });

      type UploadedFile = { filepath: string; originalFilename: string | null; mimetype: string | null; size: number };
      let fields: Record<string, string[]>;
      let files: Record<string, UploadedFile[]>;
      try { [fields, files] = await form.parse(req); }
      catch (error) {
        if (res.destroyed) return;
        return invalid((error as { httpCode?: number }).httpCode === 413 ? 413 : 400);
      }

      const parsed = ReportStartIssueSchema.safeParse({ reason: fields.reason?.[0] });
      if (!parsed.success) return sendError(res, 400, 'VALIDATION_ERROR', 'Enter a dispute reason of up to 500 characters');
      if (!files.attachments?.length || Object.keys(files).length !== 1) return invalid();

      const attachments: { metadata: NonNullable<OrderEntity['disputeAttachments']>[number]; filepath: string }[] = [];
      const header = Buffer.alloc(64 * 1024);
      for (const file of files.attachments) {
        const fd = openSync(file.filepath, 'r');
        let mime: DisputeAttachmentMime | null;
        try { mime = disputeAttachmentMime(header.subarray(0, readSync(fd, header))); }
        finally { closeSync(fd); }
        // Deliberately strips control and bidi-override characters from user filenames.
        // eslint-disable-next-line no-control-regex
        const name = file.originalFilename?.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, 160);
        if (!name || !mime || file.size > disputeAttachmentSizes[mime] ||
            (mime !== file.mimetype && file.mimetype !== 'application/octet-stream')) return invalid();
        attachments.push({ metadata: { id: randomUUID(), name, mime }, filepath: file.filepath });
      }

      // Uploads can run concurrently with completion. Recheck before committing the dispute.
      if (res.destroyed) return;
      const buyer = getUserById(viewer(req));
      if (!buyer || buyer.deletion || buyer.accountStatus === 'FROZEN' || buyer.accountStatus === 'RISK_HOLD') {
        return sendError(res, 403, 'ORDER_FORBIDDEN', 'Forbidden');
      }
      const now = Date.now();
      const order = actionOrder(req, res, ['AWAITING_COMPLETION'], 'buyer', now);
      if (!order) return;
      for (const attachment of attachments) {
        const path = join(proofDirectory, attachment.metadata.id);
        renameSync(attachment.filepath, path);
        saved.push(path);
        chmodSync(path, 0o600);
      }
      disputed = funding.disputeService(order, parsed.data.reason, attachments.map(file => file.metadata), now);
    } catch (error) {
      for (const path of saved) rmSync(path, { force: true });
      return next(error);
    } finally {
      if (uploadDirectory) rmSync(uploadDirectory, { recursive: true, force: true });
    }
    sendOrder(req, res, disputed);
  });

  app.post('/api/reviews', authMiddleware, (req, res) => {
    const userId = (req as any).authUserId as string;
    const { orderId, rating, content } = req.body || {};
    const order = orders.find(o => o.id === orderId);
    if (!order) return sendError(res, 404, 'ORDER_NOT_FOUND', 'Order not found');
    if (order.userId !== userId) return sendError(res, 403, 'REVIEW_BUYER_ONLY', 'Only buyer can review');
    if (order.status !== 'COMPLETED') return sendError(res, 409, 'REVIEW_ORDER_NOT_COMPLETED', 'Order not completed');
    if (reviews.some(r => r.orderId === orderId)) return sendError(res, 409, 'REVIEW_ALREADY_EXISTS', 'Review already exists');
    if (typeof rating !== 'number' || !Number.isInteger(rating) || rating < 1 || rating > 5) {
      return sendError(res, 400, 'REVIEW_RATING_INVALID', 'Rating must be an integer from 1 to 5.');
    }
    if (typeof content !== 'string' || !content.trim() || content.length > reviewFeedbackLimit) {
      return sendError(res, 400, 'REVIEW_FEEDBACK_INVALID', `Enter feedback of up to ${reviewFeedbackLimit} characters`);
    }
    const feedback = content.trim();
    // Refused wording leaves no review behind: the buyer can correct the text and send it again.
    if (rejectIfWordlistBlocked(ctx, res, 'content', feedback)) return;
    const lower = feedback.toLowerCase();
    const blocked = MODERATION_BLOCKLIST.find(keyword => lower.includes(keyword));
    const review = {
      id: `rev_${Math.random().toString(36).slice(2, 9)}`,
      orderId,
      userId,
      companionId: order.companionId,
      rating,
      content: feedback,
      status: blocked ? ('REJECTED' as const) : ('APPROVED' as const),
      moderationReason: blocked ? `Blocked keyword: ${blocked}` : undefined,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
    reviews.unshift(review);
    persistState();
    res.status(201).json(review);
  });

  app.get('/api/reviews', authMiddleware, (req, res) => {
    const userId = (req as any).authUserId as string;
    const companion = companions.find(c => c.userId === userId);
    const list = reviews.filter(r => r.userId === userId || (companion && r.companionId === companion.id))
      .map(r => ({
        ...r,
        content: r.accountDeletedAt ? '' : r.content,
        ...(r.accountDeletedAt ? { accountDeleted: true } : {}),
      }));
    res.json(list);
  });

  app.get('/api/dashboard/business', authMiddleware, (req, res) => {
    const userId = (req as any).authUserId as string;
    const companion = companions.find(c => c.userId === userId);
    const myOrders = orders.filter(
      o => o.userId === userId || (companion && o.companionId === companion.id)
    );
    const myReviews = reviews.filter(
      r => r.userId === userId || (companion && r.companionId === companion.id)
    );
    res.json({
      userId,
      role: users.find(u => u.id === userId)?.role || 'USER',
      wallet: getWallet(userId),
      giftIncomeUsd: ctx.walletTransactions.reduce((sum, tx) =>
        tx.userId === userId && tx.type === 'INCOME' && tx.gift ? sum.plus(tx.gift.giftIncomeUsd) : sum, new Decimal(0)).toNumber(),
      diamondWallet: diamondWallets[userId] || { userId, balance: 0, lastUpdated: Date.now() },
      companion: companion || null,
      orderSummary: {
        total: myOrders.length,
        created: myOrders.filter(o => o.status === 'CREATED').length,
        inService: myOrders.filter(o => o.status === 'IN_SERVICE').length,
        completed: myOrders.filter(o => o.status === 'COMPLETED').length,
        disputed: myOrders.filter(o => o.status === 'DISPUTED').length
      },
      reviewSummary: {
        total: myReviews.length,
        approved: myReviews.filter(r => r.status === 'APPROVED').length,
        rejected: myReviews.filter(r => r.status === 'REJECTED').length
      }
    });
  });
}
