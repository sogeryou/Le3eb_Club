import cron from 'node-cron';
import { loadEnv } from '../config/env.js';
import { getCache } from '../cache/redis.js';
import { logger } from '../logging/logger.js';
import { computeWeekly, type PlayerRankingSnapshot, type WeeklyStatsInput } from '../algo/m5LevelEngine.js';
import { SETTLEMENT_SCHEDULE } from '../../shared/companionLevelRules.js';
import type { CompanionLevelService, WeeklySettlementSummary } from '../domain/companionLevelService.js';

export type SettlementTriggerSource = 'startup' | 'cron' | 'manual' | 'retry';
/** Held by a running catch-up. `renew` extends the lock and throws when the lock is no longer ours. */
export interface SettlementLease { renew(): Promise<void> }
export type SettlementCatchUpRunner = (nowMs: number, source: SettlementTriggerSource, lease: SettlementLease) => Promise<WeeklySettlementSummary[]> | WeeklySettlementSummary[];

export interface SettlementLock {
  /** `owner` identifies this holder, so that only it can renew or release what it took. */
  acquire(key: string, ttlSec: number, owner: string): Promise<boolean>;
  release(key: string, owner: string): Promise<void>;
  /** False when the lock is no longer held by `owner`. A lock without `renew` is never extended. */
  renew?(key: string, ttlSec: number, owner: string): Promise<boolean>;
}

type TimerHandle = unknown;
export interface SettlementCoordinatorOptions {
  lockKey?: string;
  lockTtlSec?: number;
  lock?: SettlementLock;
  clock?: () => number;
  onError?: (err: unknown, source: SettlementTriggerSource) => void;
  onCompleted?: (results: WeeklySettlementSummary[], source: SettlementTriggerSource) => void;
  /** Wait before trying again when the lock is held elsewhere or the cache cannot be reached. */
  retryBusyMs?: number;
  /** Wait before trying again after a failed catch-up, or while single companions are still owed a week. */
  retryFailedMs?: number;
  /** How long one lock request may take before it counts as the cache being unreachable. */
  lockTimeoutMs?: number;
  /** After this many lock requests in a row that could not reach the cache, settle without the lock. */
  cacheFailuresBeforeLocal?: number;
  /** True while something is left to settle after a catch-up that did not fail. */
  hasPendingWork?: () => boolean;
  /** False keeps the coordinator from scheduling its own retries (cron switched off, tests). */
  autoRetry?: boolean;
  timers?: { set(run: () => void, ms: number): TimerHandle; clear(handle: TimerHandle): void };
}

const DEFAULT_CATCHUP_LOCK_KEY = 'settlement_catchup_lock';
/** Short enough that a lock left by a killed process is gone soon; a running catch-up keeps renewing it. */
const DEFAULT_LOCK_TTL_SEC = 600;
const DEFAULT_RETRY_BUSY_MS = 5 * 60_000;
const DEFAULT_RETRY_FAILED_MS = 60 * 60_000;

function defaultCacheLock(): SettlementLock {
  return {
    async acquire(key, ttlSec, owner) {
      return getCache().setnx(key, ttlSec, owner);
    },
    async release(key, owner) {
      await getCache().delIfValue(key, owner);
    },
    async renew(key, ttlSec, owner) {
      return getCache().expireIfValue(key, ttlSec, owner);
    },
  };
}

const defaultTimers: NonNullable<SettlementCoordinatorOptions['timers']> = {
  set(run, ms) {
    const handle = setTimeout(run, ms);
    // A pending retry never keeps the process alive.
    handle.unref();
    return handle;
  },
  clear(handle) { clearTimeout(handle as ReturnType<typeof setTimeout>); },
};

/** The kind of error only: a cache error can carry a connection string. */
const errorKind = (err: unknown) => (err instanceof Error ? err.name : 'Error');

/**
 * Runs catch-up one at a time: an in-process queue, and across processes a cache lock that only its
 * holder renews or releases. A held lock or an unreachable cache is retried every few minutes until the
 * catch-up has run; a failed catch-up, or one that leaves work behind, is retried every hour.
 *
 * The first release runs one server process that alone writes the data. So when the cache stays
 * unreachable the catch-up runs behind the in-process queue only: one settlement record per companion
 * and week, under a fixed id, is what rules out settling anything twice.
 */
export function createSettlementCoordinator(
  runCatchUp: SettlementCatchUpRunner,
  options: SettlementCoordinatorOptions = {},
) {
  const lockKey = options.lockKey ?? DEFAULT_CATCHUP_LOCK_KEY;
  const lockTtlSec = options.lockTtlSec ?? DEFAULT_LOCK_TTL_SEC;
  const lock = options.lock ?? defaultCacheLock();
  const clock = options.clock ?? Date.now;
  const retryBusyMs = options.retryBusyMs ?? DEFAULT_RETRY_BUSY_MS;
  const retryFailedMs = options.retryFailedMs ?? DEFAULT_RETRY_FAILED_MS;
  const lockTimeoutMs = options.lockTimeoutMs ?? 10_000;
  const cacheFailuresBeforeLocal = options.cacheFailuresBeforeLocal ?? 2;
  const autoRetry = options.autoRetry ?? true;
  const timers = options.timers ?? defaultTimers;
  const owner = `${process.pid}:${Math.random().toString(36).slice(2)}:${Date.now().toString(36)}`;

  let tail: Promise<void> = Promise.resolve();
  let retryTimer: TimerHandle | null = null;
  let nextRetryAt: number | null = null;
  let cacheFailures = 0;
  let withoutLock = false;

  type Outcome = { skippedLock: boolean; results: WeeklySettlementSummary[] };

  const cancelRetry = () => {
    if (retryTimer !== null) timers.clear(retryTimer);
    retryTimer = null;
    nextRetryAt = null;
  };
  const scheduleRetry = (ms: number) => {
    if (!autoRetry) return;
    cancelRetry();
    nextRetryAt = clock() + ms;
    retryTimer = timers.set(() => {
      retryTimer = null;
      nextRetryAt = null;
      // Failures are logged where they happen.
      run('retry').catch(() => undefined);
    }, ms);
  };
  /** A cache that neither answers nor refuses must not hold the queue for ever. */
  const withinTime = <T>(work: Promise<T>): Promise<T> => new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(Object.assign(new Error('Lock request timed out'), { name: 'LockTimeoutError' })), lockTimeoutMs);
    work.then(value => { clearTimeout(timer); resolve(value); }, err => { clearTimeout(timer); reject(err); });
  });

  const enqueue = <T>(task: () => Promise<T>): Promise<T> => {
    const resultPromise = tail.then(task, task);
    // Keep the serialization chain alive even if one execution rejects.
    tail = resultPromise.then(() => undefined, () => undefined);
    return resultPromise;
  };

  /**
   * Takes the lock, runs `work` while keeping the lock alive, and releases it. `retries` is false for a
   * one-off request: it neither cancels nor schedules the coordinator's own retries.
   */
  const guarded = async <T>(source: SettlementTriggerSource, retries: boolean, work: (lease: SettlementLease) => Promise<T> | T,
    onFailed: (err: unknown, lost: boolean) => void): Promise<{ skippedLock: true; reason: 'busy' | 'unavailable' } | { skippedLock: false; value: T }> => {
    const retryLater = (ms: number) => { if (retries) scheduleRetry(ms); };
    let locked = false;
    try {
      locked = await withinTime(lock.acquire(lockKey, lockTtlSec, owner));
      cacheFailures = 0;
      withoutLock = false;
      if (!locked) {
        logger.warn({ source, lockKey, retryInMs: autoRetry && retries ? retryBusyMs : null }, 'settlement_lock_busy');
        retryLater(retryBusyMs);
        return { skippedLock: true, reason: 'busy' };
      }
    } catch (err) {
      cacheFailures += 1;
      withoutLock = cacheFailures >= cacheFailuresBeforeLocal;
      logger.error({ error: errorKind(err), source, lockKey, consecutiveFailures: cacheFailures, settlingWithoutLock: withoutLock,
        retryInMs: withoutLock || !autoRetry || !retries ? null : retryBusyMs }, 'settlement_lock_unavailable');
      if (!withoutLock) {
        retryLater(retryBusyMs);
        return { skippedLock: true, reason: 'unavailable' };
      }
    }

    let lost = false;
    const renewOnce = async () => {
      if (!locked || !lock.renew || lost) return;
      try {
        if (!(await withinTime(lock.renew(lockKey, lockTtlSec, owner)))) lost = true;
      } catch (err) {
        // The lock keeps the time it has; the next renewal tries again.
        logger.warn({ error: errorKind(err), source, lockKey }, 'settlement_lock_renew_failed');
      }
    };
    const lease: SettlementLease = {
      async renew() {
        await renewOnce();
        if (lost) throw Object.assign(new Error('The settlement lock is held elsewhere'), { name: 'SettlementLockLost' });
      },
    };
    // Between the runner's own renewals, keep the lock alive whenever the process is waiting on something.
    const keepAlive = locked && lock.renew ? setInterval(() => { void renewOnce(); }, Math.max(1000, Math.floor(lockTtlSec * 1000 / 3))) : null;
    keepAlive?.unref();
    try {
      return { skippedLock: false, value: await work(lease) };
    } catch (err) {
      onFailed(err, lost);
      throw err;
    } finally {
      if (keepAlive) clearInterval(keepAlive);
      if (locked && !lost) {
        try {
          await withinTime(lock.release(lockKey, owner));
        } catch (releaseErr) {
          logger.warn({ error: errorKind(releaseErr), source, lockKey }, 'settlement_lock_release_failed');
        }
      }
    }
  };

  const run = (source: SettlementTriggerSource, nowMs?: number): Promise<Outcome> => enqueue(async (): Promise<Outcome> => {
    cancelRetry();
    const outcome = await guarded(source, true, async lease => {
      const results = await runCatchUp(nowMs ?? clock(), source, lease);
      if (options.onCompleted) {
        options.onCompleted(results, source);
      } else if (results.length > 0) {
        logger.info({ source, settledWeeks: results.map(r => r.weekKey), results }, 'settlement_catchup_completed');
      }
      let pending: boolean;
      try { pending = options.hasPendingWork?.() ?? false; } catch { pending = true; }
      if (pending) scheduleRetry(retryFailedMs);
      return results;
    }, (err, lost) => {
      if (options.onError) {
        options.onError(err, source);
      } else {
        logger.error({ err, source, retryInMs: autoRetry ? (lost ? retryBusyMs : retryFailedMs) : null }, 'settlement_catchup_failed');
      }
      scheduleRetry(lost ? retryBusyMs : retryFailedMs);
    });
    return 'value' in outcome ? { skippedLock: false, results: outcome.value } : { skippedLock: true, results: [] };
  });

  /**
   * One piece of settlement work asked for by a person (settling a named week), behind the same queue
   * and the same lock as the catch-up, so the two never run at once. Its errors go to the caller.
   */
  const exclusive = <T>(work: () => Promise<T> | T) => enqueue(() => guarded('manual', false, work, () => undefined));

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

  /** When the coordinator will try again by itself, and whether it is settling without the cache lock. */
  const status = () => ({ nextRetryAt, withoutLock });

  return { run, exclusive, runStartupSafe, status, stop: cancelRetry };
}

export type SettlementCoordinator = ReturnType<typeof createSettlementCoordinator>;

/**
 * Catch-up as the server runs it: the weeks not settled yet, oldest first, then the single companions
 * that settled weeks still owe. The lock is renewed before every step.
 */
export function catchUpInSteps(service: Pick<CompanionLevelService, 'listPendingSettlementWeeks' | 'runWeeklySettlement' | 'retryPendingCompanions'>): SettlementCatchUpRunner {
  return async (nowMs, _source, lease) => {
    const results: WeeklySettlementSummary[] = [];
    for (const week of service.listPendingSettlementWeeks(nowMs)) {
      await lease.renew();
      results.push(service.runWeeklySettlement({ weekKey: week.weekKey, nowMs }));
    }
    await lease.renew();
    service.retryPendingCompanions(nowMs);
    return results;
  };
}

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
