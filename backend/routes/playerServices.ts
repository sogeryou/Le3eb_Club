import { createHash, randomUUID } from 'node:crypto';
import type express from 'express';
import { z } from 'zod';
import {
  PLAYER_APPLICATION_ERROR_CODES,
  PLAYER_IDEMPOTENCY_HEADER,
  PlayerIdempotencyKeySchema,
  PlayerServiceCreateInputSchema,
  PlayerServicePatchInputSchema,
  PlayerWorkStatusUpdateInputSchema,
} from '../../shared/playerApplications.js';
import { findCatalogGame } from '../../shared/games.js';
import type { AppContext } from '../app/context.js';
import { companionRegion } from '../domain/regionScope.js';
import {
  activeServicesForGame,
  activeServicesOnApprovedGames,
  buildPlayerCenterEntry,
  buildPlayerGameSummaries,
  canPlayerGoOnline,
  listedServicesOnApprovedGames,
  resolveGamePolicy,
  syncCompanionLegacySummary,
  toPlayerServiceItem,
  validateServicePriceAgainstPolicy,
} from '../domain/companionProfile.js';

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

function hashPayload(value: unknown): string {
  return createHash('sha256').update(canonicalJson(value)).digest('hex');
}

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
    playerIdempotencyRecords,
    getUserById,
    persistState,
    sendError,
  } = ctx;

  function withIdempotency(
    req: express.Request,
    res: express.Response,
    scope: string,
    payloadForHash: unknown,
    execute: () => { status: number; body: Record<string, unknown> } | undefined,
  ) {
    const userId = (req as express.Request & { authUserId: string }).authUserId;
    const rawKey = req.get(PLAYER_IDEMPOTENCY_HEADER);
    const parsedKey = PlayerIdempotencyKeySchema.safeParse(rawKey);
    if (!parsedKey.success) {
      return sendError(
        res,
        422,
        PLAYER_APPLICATION_ERROR_CODES.IDEMPOTENCY_KEY_REQUIRED,
        `Header ${PLAYER_IDEMPOTENCY_HEADER} (8-128 chars) is required`,
      );
    }
    const requestKey = parsedKey.data;
    const requestHash = hashPayload(payloadForHash);
    const recordId = `${scope}:${userId}:${requestKey}`;
    const existing = playerIdempotencyRecords.find(r => r.id === recordId);
    if (existing) {
      if (existing.requestHash !== requestHash) {
        return sendError(
          res,
          409,
          PLAYER_APPLICATION_ERROR_CODES.IDEMPOTENCY_CONFLICT,
          'Idempotency-Key was already used with a different request payload',
        );
      }
      return res.status(existing.statusCode).json(existing.responseBody);
    }

    const result = execute();
    if (!result) return;
    if (result.status >= 200 && result.status < 300) {
      playerIdempotencyRecords.push({
        id: recordId,
        scope,
        userId,
        requestKey,
        requestHash,
        statusCode: result.status,
        responseBody: result.body,
        createdAt: Date.now(),
      });
      persistState();
    }
    return res.status(result.status).json(result.body);
  }

  app.get('/api/player/me/center', authMiddleware, (req, res) => {
    const userId = (req as express.Request & { authUserId: string }).authUserId;
    res.set('Cache-Control', 'private, no-store').json(buildPlayerCenterEntry(ctx, userId));
  });

  app.get('/api/player/me/games', authMiddleware, (req, res) => {
    const userId = (req as express.Request & { authUserId: string }).authUserId;
    const user = getUserById(userId);
    const companion = companions.find(c => c.userId === userId);
    if (!companion) {
      return res.set('Cache-Control', 'private, no-store').json({ playerId: null, games: [] });
    }
    const region = companionRegion(companion, user) ?? 'en';
    res.set('Cache-Control', 'private, no-store').json({
      playerId: companion.id,
      games: buildPlayerGameSummaries(ctx, companion.id, region),
    });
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
        g => g.companionId === companion.id && g.gameId === catalogGame.id && g.status === 'APPROVED',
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
      const service = companionServices.find(
        s =>
          s.companionId === companion.id &&
          s.deletedAt === undefined &&
          (s.id === req.params.serviceId || s.legacyServiceId === req.params.serviceId),
      );
      if (!service) {
        sendError(res, 404, PLAYER_APPLICATION_ERROR_CODES.SERVICE_NOT_FOUND, 'Service not found');
        return;
      }
      const gameRow = companionGames.find(g => g.id === service.companionGameId && g.status === 'APPROVED');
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
      const service = companionServices.find(
        s =>
          s.companionId === companion.id &&
          s.deletedAt === undefined &&
          (s.id === req.params.serviceId || s.legacyServiceId === req.params.serviceId),
      );
      if (!service) {
        sendError(res, 404, PLAYER_APPLICATION_ERROR_CODES.SERVICE_NOT_FOUND, 'Service not found');
        return;
      }
      const gameRow = companionGames.find(g => g.id === service.companionGameId);
      if (gameRow?.status === 'APPROVED') {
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
        g => g.companionId === companion.id && g.gameId === targetGameId && g.status === 'APPROVED',
      );
      if (!gameRow) {
        sendError(res, 404, PLAYER_APPLICATION_ERROR_CODES.GAME_NOT_FOUND, 'Game not found');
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
      gameRow.status = 'REMOVED';
      gameRow.removedAt = now;
      gameRow.updatedAt = now;
      for (const svc of companionServices) {
        if (svc.companionGameId === gameRow.id && svc.deletedAt === undefined) {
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
  });
}
