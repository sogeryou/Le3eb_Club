import { notifyPlayer } from '../domain/agencyNotifications.js';
import { createHash } from 'node:crypto';
import type express from 'express';
import { PLAYER_APPLICATION_ERROR_CODES, PLAYER_IDEMPOTENCY_HEADER, PlayerIdempotencyKeySchema } from '../../shared/playerApplications.js';
import type { AppContext } from '../app/context.js';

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

export function hashPayload(value: unknown): string {
  return createHash('sha256').update(canonicalJson(value)).digest('hex');
}

// JSON persistence uses one atomic rename. Restore the same in-memory rows if that
// write fails, so a failed decision cannot be replayed or flushed by a later request.
function checkpoint(ctx: AppContext, userId: string) {
  const collections: Array<Array<{ userId: string }>> = [ctx.playerApplications, ctx.playerDrafts, ctx.companions, ctx.companionGames, ctx.companionServices];
  const backups = collections.map(collection => {
    const rows = collection.slice();
    const changed = rows.filter(row => row.userId === userId).map(row => ({ row, before: structuredClone(row) }));
    return () => {
      collection.length = 0;
      for (const item of rows) collection.push(item);
      for (const { row, before } of changed) {
        for (const key of Object.keys(row)) Reflect.deleteProperty(row, key);
        Object.assign(row, before);
      }
    };
  });
  const user = ctx.getUserById(userId);
  const role = user?.role;
  const audits = ctx.auditLogs.length;
  const keys = ctx.playerIdempotencyRecords.length;
  return () => {
    for (const rollback of backups) rollback();
    if (user) user.role = role!;
    ctx.auditLogs.splice(0, ctx.auditLogs.length - audits);
    ctx.playerIdempotencyRecords.length = keys;
  };
}

export function playerWrites(ctx: AppContext) {
  const { playerIdempotencyRecords, persistState, sendError } = ctx;
  return function withIdempotency(
    req: express.Request,
    res: express.Response,
    scope: string,
    payloadForHash: unknown,
    execute: () => { status: number; body: Record<string, unknown> } | undefined,
    targetId?: string,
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

    const restore = checkpoint(ctx, targetId ?? userId);
    let result: ReturnType<typeof execute>;
    try {
      result = execute();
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
    } catch (error) {
      restore();
      throw error;
    }
    if (result.status < 300 && (scope === 'player.submit' || scope === 'player.decision')) {
      notifyPlayer(ctx, String(result.body.applicationId));
    }
    return res.status(result.status).json(result.body);
  };
}
