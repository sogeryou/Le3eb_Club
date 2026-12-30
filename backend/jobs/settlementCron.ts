import cron from 'node-cron';
import { loadEnv } from '../config/env.js';
import { getCache } from '../cache/redis.js';
import { logger } from '../logging/logger.js';
import { computeWeekly, type PlayerRankingSnapshot, type WeeklyStatsInput } from '../algo/m5LevelEngine.js';
import { SETTLEMENT_SCHEDULE } from '../../shared/companionLevelRules.js';
import type { WeeklySettlementSummary } from '../domain/companionLevelService.js';

export type SettlementTriggerSource = 'startup' | 'cron' | 'manual';
export type SettlementCatchUpRunner = (nowMs: number, source: SettlementTriggerSource) => Promise<WeeklySettlementSummary[]> | WeeklySettlementSummary[];

export interface SettlementLock {
  acquire(key: string, ttlSec: number): Promise<boolean>;
  release(key: string): Promise<void>;
}

export interface SettlementCoordinatorOptions {
  lockKey?: string;
  lockTtlSec?: number;
  lock?: SettlementLock;
  clock?: () => number;
  onError?: (err: unknown, source: SettlementTriggerSource) => void;
  onCompleted?: (results: WeeklySettlementSummary[], source: SettlementTriggerSource) => void;
}

const DEFAULT_CATCHUP_LOCK_KEY = 'settlement_catchup_lock';
const DEFAULT_LOCK_TTL_SEC = 3600;

function defaultCacheLock(): SettlementLock {
  return {
    async acquire(key, ttlSec) {
      return getCache().setnx(key, ttlSec, '1');
    },
    async release(key) {
      await getCache().del(key);
    },
  };
}

/**
 * Serializes startup catch-up and scheduled cron ticks behind both an in-process queue
 * and a distributed cache lock so concurrent triggers never overlap or double-settle.
 */
export function createSettlementCoordinator(
  runCatchUp: SettlementCatchUpRunner,
  options: SettlementCoordinatorOptions = {},
) {
  const lockKey = options.lockKey ?? DEFAULT_CATCHUP_LOCK_KEY;
  const lockTtlSec = options.lockTtlSec ?? DEFAULT_LOCK_TTL_SEC;
  const lock = options.lock ?? defaultCacheLock();
  const clock = options.clock ?? Date.now;

  let tail: Promise<void> = Promise.resolve();

  const run = (source: SettlementTriggerSource, nowMs?: number): Promise<{ skippedLock: boolean; results: WeeklySettlementSummary[] }> => {
    const task = async (): Promise<{ skippedLock: boolean; results: WeeklySettlementSummary[] }> => {
      const acquired = await lock.acquire(lockKey, lockTtlSec);
      if (!acquired) {
        logger.warn({ source, lockKey }, 'settlement_lock_busy');
        return { skippedLock: true, results: [] };
      }
      try {
        const results = await runCatchUp(nowMs ?? clock(), source);
        if (options.onCompleted) {
          options.onCompleted(results, source);
        } else if (results.length > 0) {
          logger.info({ source, settledWeeks: results.map(r => r.weekKey), results }, 'settlement_catchup_completed');
        }
        return { skippedLock: false, results };
      } catch (err) {
        if (options.onError) {
          options.onError(err, source);
        } else {
          logger.error({ err, source }, 'settlement_catchup_failed');
        }
        throw err;
      } finally {
        try {
          await lock.release(lockKey);
        } catch (releaseErr) {
          logger.warn({ err: releaseErr, source, lockKey }, 'settlement_lock_release_failed');
        }
      }
    };

    const resultPromise = tail.then(task, task);
    // Keep the serialization chain alive even if one execution rejects.
    tail = resultPromise.then(() => undefined, () => undefined);
    return resultPromise;
  };

  /**
   * Startup catch-up helper: logs failures clearly and NEVER rejects, so settlement
   * errors cannot prevent the server from starting up.
   */
  const runStartupSafe = async (nowMs?: number): Promise<{ ok: boolean; skippedLock: boolean; results: WeeklySettlementSummary[] }> => {
    try {
      const outcome = await run('startup', nowMs);
      return { ok: true, ...outcome };
    } catch {
      return { ok: false, skippedLock: false, results: [] };
    }
  };

  return { run, runStartupSafe };
}

export type SettlementCoordinator = ReturnType<typeof createSettlementCoordinator>;

export function startSettlementCron(coordinator: SettlementCoordinator) {
  const env = loadEnv();
  if (env.SETTLEMENT_CRON_DISABLED === 'true') {
    logger.info('settlement_cron_disabled');
    return null;
  }
  const tz = env.SETTLEMENT_TZ || SETTLEMENT_SCHEDULE.timezone;
  return cron.schedule(SETTLEMENT_SCHEDULE.cronExpression, async () => {
    try {
      await coordinator.run('cron');
    } catch {
      // Already logged by coordinator; prevent unhandled rejection in cron callback.
    }
  }, { timezone: tz });
}

export { computeWeekly, type PlayerRankingSnapshot, type WeeklyStatsInput };
