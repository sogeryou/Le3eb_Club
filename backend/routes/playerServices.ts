import { buildPlayerWork } from '../domain/playerWork.js';
import { playerWrites } from './playerWrites.js';
import { randomUUID } from 'node:crypto';
import type express from 'express';
import { z } from 'zod';
import {
  PLAYER_APPLICATION_ERROR_CODES,
  PlayerServiceCreateInputSchema,
  PlayerServicePatchInputSchema,
  PlayerWorkStatusUpdateInputSchema,
} from '../../shared/playerApplications.js';
import { findCatalogGame } from '../../shared/games.js';
import type { AppContext } from '../app/context.js';
import { rejectIfWordlistBlocked } from '../domain/contentWordlist.js';
import { companionRegion } from '../domain/regionScope.js';
import { releaseVoices } from '../domain/voiceGreeting.js';
import {
  activeServicesForGame,
  activeServicesOnApprovedGames,
  buildPlayerCenterEntry,
  buildPlayerGameSummaries,
  canPlayerGoOnline,
  listedServicesOnApprovedGames,
  resolveGamePolicy,
  resolveOwnedService,
  syncCompanionLegacySummary,
  toPlayerServiceItem,
  validateServicePriceAgainstPolicy,
} from '../domain/companionProfile.js';

function formatZodField(error: z.ZodError): { field?: string; message: string } {
  const first = error.issues[0];
  const field = first?.path?.[0] !== undefined ? String(first.path[0]) : undefined;
  return { field, message: first?.message ?? 'Validation failed' };
}

/**
 * Card 1 Player Center & Per-Game Service Management Routes:
 * - GET    /api/player/me/center
 * - GET    /api/player/me/games
 * - PATCH  /api/player/me/work-status
 * - GET    /api/player/games/:gameId/policy
 * - POST   /api/player/games/:gameId/services
 * - PATCH  /api/player/services/:serviceId
 * - DELETE /api/player/services/:serviceId
 * - DELETE /api/player/games/:gameId
 */
export function registerPlayerServiceRoutes(app: express.Application, ctx: AppContext) {
  const {
    authMiddleware,
    companions,
    companionGames,
    companionServices,
    gamePolicies,
    getUserById,
    sendError,
  } = ctx;

  const withIdempotency = playerWrites(ctx);

  app.get('/api/player/me/center', authMiddleware, (req, res) => {
    const userId = (req as express.Request & { authUserId: string }).authUserId;
    res.set('Cache-Control', 'private, no-store').json(buildPlayerCenterEntry(ctx, userId));
  });

  app.get('/api/player/me/work-stats', authMiddleware, (req, res) => {
    const userId = (req as express.Request & { authUserId: string }).authUserId;
    const player = companions.find(c => c.userId === userId);
    res.set('Cache-Control', 'private, no-store');
    if (!player || player.status !== 'APPROVED' || player.suspended) {
      return sendError(res, 403, 'PLAYER_NOT_APPROVED', 'Approved player required');
    }
    return res.json(buildPlayerWork(ctx, player));
  });

  app.get('/api/player/me/games', authMiddleware, (req, res) => {
    const userId = (req as express.Request & { authUserId: string }).authUserId;
    const user = getUserById(userId);
    const companion = companions.find(c => c.userId === userId);
    if (!companion) {
      return res.set('Cache-Control', 'private, no-store').json({ playerId: null, games: [] });
    }
    const region = companionRegion(companion, user) ?? 'en';
    const games = buildPlayerGameSummaries(ctx, companion.id, region);
    // Include unapproved additions only in the applicant's private list. They are
    // never inserted into the directory, profile or bookable services.
    const seen = new Set(games.map(g => g.gameId));
    for (const row of ctx.playerApplications) {
      const { gameId, type } = row.form;
      if (row.userId !== userId || type !== 'ADD_GAME' || seen.has(gameId)) continue;
      seen.add(gameId);
      if (row.status !== 'PENDING_REVIEW' && row.status !== 'REJECTED') continue;
      const policy = resolveGamePolicy(gameId, region, gamePolicies);
      if (!policy) continue;
      games.push({
        playerGameId: row.id, playerId: companion.id, gameId, gameName: row.gameName, status: row.status,
        approvedProfileVersion: 0, pendingApplicationId: row.status === 'PENDING_REVIEW' ? row.id : null,
        pendingApplicationVersion: row.status === 'PENDING_REVIEW' ? row.version : null,
        latestRejectionReason: row.decision?.reason ?? null, coverUrl: null, coverIntro: row.form.presentation.coverIntro,
        services: [], maxServicesPerGame: policy.maxServicesPerGame,
      });
    }
    res.set('Cache-Control', 'private, no-store').json({ playerId: companion.id, games });
  });

  app.patch('/api/player/me/work-status', authMiddleware, (req, res) => {
    const userId = (req as express.Request & { authUserId: string }).authUserId;
    const parsed = PlayerWorkStatusUpdateInputSchema.safeParse(req.body);
    if (!parsed.success) {
      const issue = formatZodField(parsed.error);
      return sendError(res, 422, PLAYER_APPLICATION_ERROR_CODES.VALIDATION_FAILED, issue.message, {
        field: issue.field ?? 'workStatus',
      });
    }
    withIdempotency(req, res, 'player.work_status', parsed.data, () => {
      const user = getUserById(userId);
      const companion = companions.find(c => c.userId === userId);
      if (!companion || companion.status !== 'APPROVED') {
        sendError(
          res,
          409,
          PLAYER_APPLICATION_ERROR_CODES.WORK_STATUS_BLOCKED,
          'Player qualification must be approved before changing work status',
        );
        return;
      }
      if (companion.suspended) {
        sendError(
          res,
          403,
          PLAYER_APPLICATION_ERROR_CODES.SUSPENDED,
          companion.suspendedReason || 'Player qualification is suspended',
        );
        return;
      }
      if (parsed.data.workStatus === 'ONLINE') {
        const check = canPlayerGoOnline(ctx, user, companion);
        if (!check.ok) {
          sendError(res, 409, PLAYER_APPLICATION_ERROR_CODES.WORK_STATUS_BLOCKED, check.reason ?? 'Cannot go online');
          return;
        }
      }
      companion.availability = parsed.data.workStatus;
      companion.updatedAt = Date.now();
      return { status: 200, body: buildPlayerCenterEntry(ctx, userId) as unknown as Record<string, unknown> };
    });
  });

  app.get('/api/player/games/:gameId/policy', authMiddleware, (req, res) => {
    const userId = (req as express.Request & { authUserId: string }).authUserId;
    const game = findCatalogGame(req.params.gameId);
    if (!game) {
      return sendError(res, 404, PLAYER_APPLICATION_ERROR_CODES.GAME_NOT_FOUND, 'Game not found');
    }
    const user = getUserById(userId);
    const companion = companions.find(c => c.userId === userId);
    const region = (companion ? companionRegion(companion, user) : user?.region) ?? 'en';
    const usedCount = companion ? activeServicesForGame(companionServices, companion.id, game.id).length : 0;
    const policy = resolveGamePolicy(game.id, region, gamePolicies, usedCount);
    if (!policy) {
      return sendError(res, 404, PLAYER_APPLICATION_ERROR_CODES.GAME_NOT_FOUND, 'Game not found');
    }
    res.set('Cache-Control', 'private, no-store').json(policy);
  });

  app.post('/api/player/games/:gameId/services', authMiddleware, (req, res) => {
    const userId = (req as express.Request & { authUserId: string }).authUserId;
    const catalogGame = findCatalogGame(req.params.gameId);
    if (!catalogGame) {
      return sendError(res, 404, PLAYER_APPLICATION_ERROR_CODES.GAME_NOT_FOUND, 'Game not found');
    }
    const parsed = PlayerServiceCreateInputSchema.safeParse(req.body);
    if (!parsed.success) {
      const issue = formatZodField(parsed.error);
      return sendError(res, 422, PLAYER_APPLICATION_ERROR_CODES.VALIDATION_FAILED, issue.message, {
        ...(issue.field ? { field: issue.field } : {}),
      });
    }

    withIdempotency(req, res, `player.service.create:${catalogGame.id}`, parsed.data, () => {
      const user = getUserById(userId);
      const companion = companions.find(c => c.userId === userId);
      if (!companion || companion.status !== 'APPROVED') {
        sendError(res, 404, PLAYER_APPLICATION_ERROR_CODES.GAME_NOT_FOUND, 'Approved game qualification not found');
        return;
      }
      if (companion.suspended) {
        sendError(
          res,
          403,
          PLAYER_APPLICATION_ERROR_CODES.SUSPENDED,
          companion.suspendedReason || 'Player qualification is suspended',
        );
        return;
      }
      const companionGame = companionGames.find(
        g => g.companionId === companion.id && g.userId === userId && g.gameId === catalogGame.id && g.status === 'APPROVED',
      );
      if (!companionGame) {
        sendError(res, 404, PLAYER_APPLICATION_ERROR_CODES.GAME_NOT_FOUND, 'Approved game qualification not found');
        return;
      }
      const region = companionRegion(companion, user) ?? 'en';
      const usedBefore = activeServicesForGame(companionServices, companion.id, catalogGame.id).length;
      const policy = resolveGamePolicy(catalogGame.id, region, gamePolicies, usedBefore)!;
      if (parsed.data.policyVersion !== policy.policyVersion) {
        sendError(
          res,
          409,
          PLAYER_APPLICATION_ERROR_CODES.POLICY_VERSION_STALE,
          'Game pricing and slot policy changed; refresh policy and try again',
          { currentPolicyVersion: policy.policyVersion },
        );
        return;
      }
      const priceCheck = validateServicePriceAgainstPolicy(policy, parsed.data.unit, parsed.data.unitPrice);
      if (!priceCheck.ok) {
        sendError(res, 422, PLAYER_APPLICATION_ERROR_CODES.VALIDATION_FAILED, priceCheck.message ?? 'Invalid price', {
          field: priceCheck.field,
          ...(priceCheck.details ?? {}),
        });
        return;
      }
      if (rejectIfWordlistBlocked(ctx, res, 'name', parsed.data.name)) return;
      if (rejectIfWordlistBlocked(ctx, res, 'description', parsed.data.description)) return;
      if (usedBefore >= policy.maxServicesPerGame) {
        sendError(
          res,
          409,
          PLAYER_APPLICATION_ERROR_CODES.SERVICE_LIMIT_REACHED,
          `Service limit reached (${usedBefore}/${policy.maxServicesPerGame}) for ${catalogGame.name}`,
          {
            usedServiceCount: usedBefore,
            maxServicesPerGame: policy.maxServicesPerGame,
            remainingServiceSlots: 0,
          },
        );
        return;
      }
      const now = Date.now();
      const created = {
        id: `svc_${randomUUID()}`,
        companionId: companion.id,
        companionGameId: companionGame.id,
        userId,
        gameId: catalogGame.id,
        name: parsed.data.name,
        description: parsed.data.description,
        unit: parsed.data.unit,
        unitPrice: parsed.data.unitPrice,
        listed: true,
        createdAt: now,
        updatedAt: now,
      };
      companionServices.push(created);
      syncCompanionLegacySummary(ctx, companion, now);
      const usedAfter = usedBefore + 1;
      return {
        status: 201,
        body: {
          service: toPlayerServiceItem(created),
          usedServiceCount: usedAfter,
          maxServicesPerGame: policy.maxServicesPerGame,
          remainingServiceSlots: Math.max(0, policy.maxServicesPerGame - usedAfter),
        },
      };
    });
  });

  app.patch('/api/player/services/:serviceId', authMiddleware, (req, res) => {
    const userId = (req as express.Request & { authUserId: string }).authUserId;
    const parsed = PlayerServicePatchInputSchema.safeParse(req.body);
    if (!parsed.success) {
      const issue = formatZodField(parsed.error);
      return sendError(res, 422, PLAYER_APPLICATION_ERROR_CODES.VALIDATION_FAILED, issue.message, {
        ...(issue.field ? { field: issue.field } : {}),
      });
    }

    withIdempotency(req, res, `player.service.patch:${req.params.serviceId}`, parsed.data, () => {
      const user = getUserById(userId);
      const companion = companions.find(c => c.userId === userId);
      if (!companion || companion.status !== 'APPROVED') {
        sendError(res, 404, PLAYER_APPLICATION_ERROR_CODES.SERVICE_NOT_FOUND, 'Service not found');
        return;
      }
      if (companion.suspended) {
        sendError(
          res,
          403,
          PLAYER_APPLICATION_ERROR_CODES.SUSPENDED,
          companion.suspendedReason || 'Player qualification is suspended',
        );
        return;
      }
      const service = resolveOwnedService(companionServices, companion, req.params.serviceId);
      if (!service) {
        sendError(res, 404, PLAYER_APPLICATION_ERROR_CODES.SERVICE_NOT_FOUND, 'Service not found');
        return;
      }
      const gameRow = companionGames.find(g => g.id === service.companionGameId && g.status === 'APPROVED' &&
        g.companionId === companion.id && g.userId === userId && g.gameId === service.gameId);
      if (!gameRow) {
        sendError(res, 404, PLAYER_APPLICATION_ERROR_CODES.GAME_NOT_FOUND, 'Approved game qualification not found');
        return;
      }
      const region = companionRegion(companion, user) ?? 'en';
      const usedCount = activeServicesForGame(companionServices, companion.id, gameRow.gameId).length;
      const policy = resolveGamePolicy(gameRow.gameId, region, gamePolicies, usedCount);
      if (policy && parsed.data.policyVersion && parsed.data.policyVersion !== policy.policyVersion) {
        sendError(
          res,
          409,
          PLAYER_APPLICATION_ERROR_CODES.POLICY_VERSION_STALE,
          'Game pricing policy changed; refresh policy and try again',
          { currentPolicyVersion: policy.policyVersion },
        );
        return;
      }
      const nextUnit = parsed.data.unit ?? service.unit;
      const nextPrice = parsed.data.unitPrice ?? service.unitPrice;
      const requiresPriceValidation =
        parsed.data.unit !== undefined || parsed.data.unitPrice !== undefined || parsed.data.listed === true;
      if (policy && requiresPriceValidation) {
        const priceCheck = validateServicePriceAgainstPolicy(policy, nextUnit, nextPrice);
        if (!priceCheck.ok) {
          sendError(res, 422, PLAYER_APPLICATION_ERROR_CODES.VALIDATION_FAILED, priceCheck.message ?? 'Invalid price', {
            field: priceCheck.field,
            ...(priceCheck.details ?? {}),
          });
          return;
        }
      }

      if (rejectIfWordlistBlocked(ctx, res, 'name', parsed.data.name, service.name)) return;
      if (rejectIfWordlistBlocked(ctx, res, 'description', parsed.data.description, service.description)) return;

      const now = Date.now();
      if (parsed.data.name !== undefined) service.name = parsed.data.name;
      if (parsed.data.description !== undefined) service.description = parsed.data.description;
      service.unit = nextUnit;
      service.unitPrice = nextPrice;
      if (parsed.data.listed !== undefined) service.listed = parsed.data.listed;
      service.updatedAt = now;

      // Player PRD §5.7.1: unlisting all services switches the player OFFLINE; relisting never auto-enables ONLINE.
      if (
        service.listed === false &&
        listedServicesOnApprovedGames(companionGames, companionServices, companion.id).length === 0
      ) {
        companion.availability = 'OFFLINE';
      }
      syncCompanionLegacySummary(ctx, companion, now);

      return {
        status: 200,
        body: {
          service: toPlayerServiceItem(service),
          workStatus: companion.availability,
        },
      };
    });
  });

  app.delete('/api/player/services/:serviceId', authMiddleware, (req, res) => {
    const userId = (req as express.Request & { authUserId: string }).authUserId;
    withIdempotency(req, res, `player.service.delete:${req.params.serviceId}`, { serviceId: req.params.serviceId }, () => {
      const companion = companions.find(c => c.userId === userId);
      if (!companion || companion.status !== 'APPROVED') {
        sendError(res, 404, PLAYER_APPLICATION_ERROR_CODES.SERVICE_NOT_FOUND, 'Service not found');
        return;
      }
      if (companion.suspended) {
        sendError(
          res,
          403,
          PLAYER_APPLICATION_ERROR_CODES.SUSPENDED,
          companion.suspendedReason || 'Player qualification is suspended',
        );
        return;
      }
      const service = resolveOwnedService(companionServices, companion, req.params.serviceId);
      if (!service) {
        sendError(res, 404, PLAYER_APPLICATION_ERROR_CODES.SERVICE_NOT_FOUND, 'Service not found');
        return;
      }
      const gameRow = companionGames.find(g => g.id === service.companionGameId && g.status === 'APPROVED' &&
        g.companionId === companion.id && g.userId === userId && g.gameId === service.gameId);
      if (!gameRow) {
        sendError(res, 404, PLAYER_APPLICATION_ERROR_CODES.GAME_NOT_FOUND, 'Approved game qualification not found');
        return;
      }
      const totalActive = activeServicesOnApprovedGames(companionGames, companionServices, companion.id).length;
      if (totalActive <= 1) {
        sendError(
          res,
          409,
          PLAYER_APPLICATION_ERROR_CODES.LAST_SERVICE_REQUIRED,
          'At least one service is required. You can edit or unlist this service instead.',
        );
        return;
      }

      const now = Date.now();
      service.deletedAt = now;
      service.listed = false;
      service.updatedAt = now;

      if (listedServicesOnApprovedGames(companionGames, companionServices, companion.id).length === 0) {
        companion.availability = 'OFFLINE';
      }
      syncCompanionLegacySummary(ctx, companion, now);

      return {
        status: 200,
        body: {
          deleted: true,
          serviceId: service.id,
          deletedAt: now,
          workStatus: companion.availability,
        },
      };
    });
  });

  app.delete('/api/player/games/:gameId', authMiddleware, (req, res) => {
    const userId = (req as express.Request & { authUserId: string }).authUserId;
    const catalogGame = findCatalogGame(req.params.gameId);
    const targetGameId = catalogGame?.id ?? req.params.gameId;
    let removedVoice: string | undefined;
    withIdempotency(req, res, `player.game.delete:${targetGameId}`, { gameId: targetGameId }, () => {
      const companion = companions.find(c => c.userId === userId);
      if (!companion || companion.status !== 'APPROVED') {
        sendError(res, 404, PLAYER_APPLICATION_ERROR_CODES.GAME_NOT_FOUND, 'Game not found');
        return;
      }
      if (companion.suspended) {
        sendError(
          res,
          403,
          PLAYER_APPLICATION_ERROR_CODES.SUSPENDED,
          companion.suspendedReason || 'Player qualification is suspended',
        );
        return;
      }
      const gameRow = companionGames.find(
        g => g.companionId === companion.id && g.userId === userId && g.gameId === targetGameId && g.status === 'APPROVED',
      );
      if (!gameRow) {
        sendError(res, 404, PLAYER_APPLICATION_ERROR_CODES.GAME_NOT_FOUND, 'Game not found');
        return;
      }
      if (gameRow.pendingApplicationId) {
        sendError(res, 409, PLAYER_APPLICATION_ERROR_CODES.GAME_APPLICATION_PENDING, 'Withdraw the pending edit first');
        return;
      }
      const remainingOnOtherApprovedGames = activeServicesOnApprovedGames(
        companionGames,
        companionServices,
        companion.id,
      ).filter(s => s.companionGameId !== gameRow.id).length;
      if (remainingOnOtherApprovedGames < 1) {
        sendError(
          res,
          409,
          PLAYER_APPLICATION_ERROR_CODES.LAST_SERVICE_REQUIRED,
          'At least one service is required. You can edit or unlist this service instead.',
        );
        return;
      }

      const now = Date.now();
      removedVoice = gameRow.voiceGreeting?.audioKey;
      delete gameRow.voiceGreeting;
      gameRow.status = 'REMOVED';
      gameRow.removedAt = now;
      gameRow.updatedAt = now;
      for (const svc of companionServices) {
        if (svc.companionGameId === gameRow.id && svc.companionId === companion.id && svc.userId === userId && svc.gameId === gameRow.gameId && svc.deletedAt === undefined) {
          svc.deletedAt = now;
          svc.listed = false;
          svc.updatedAt = now;
        }
      }
      if (listedServicesOnApprovedGames(companionGames, companionServices, companion.id).length === 0) {
        companion.availability = 'OFFLINE';
      }
      syncCompanionLegacySummary(ctx, companion, now);

      return {
        status: 200,
        body: {
          removed: true,
          gameId: gameRow.gameId,
          removedAt: now,
          workStatus: companion.availability,
        },
      };
    });
    // A removed game is no longer public; its greeting is deleted, not kept for a later return.
    void releaseVoices(ctx, userId, [removedVoice]);
  });
}
