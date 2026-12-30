import cron from 'node-cron';
import { loadEnv } from '../config/env.js';
import { getCache } from '../cache/redis.js';
import { logger } from '../logging/logger.js';
import { computeWeekly, type PlayerRankingSnapshot, type WeeklyStatsInput } from '../algo/m5LevelEngine.js';
import { previousRiyadhWeekBounds, SETTLEMENT_SCHEDULE } from '../../shared/companionLevelRules.js';

export type SettlementRunner = (weekKey: string, nowMs: number) => Promise<void>;

export function startSettlementCron(run: SettlementRunner) {
  const env = loadEnv();
  if (env.SETTLEMENT_CRON_DISABLED === 'true') {
    logger.info('settlement_cron_disabled');
    return null;
  }
  const tz = env.SETTLEMENT_TZ || SETTLEMENT_SCHEDULE.timezone;
  return cron.schedule(SETTLEMENT_SCHEDULE.cronExpression, async () => {
    const nowMs = Date.now();
    const { weekKey } = previousRiyadhWeekBounds(nowMs);
    const lockKey = `settlement_lock:${weekKey}`;
    const acquired = await getCache().setnx(lockKey, 3600, '1');
    if (!acquired) {
      logger.warn({ weekKey }, 'settlement_lock_busy');
      return;
    }
    try {
      await run(weekKey, nowMs);
      logger.info({ weekKey }, 'settlement_done');
    } catch (err) {
      logger.error({ err, weekKey }, 'settlement_failed');
    }
  }, { timezone: tz });
}

export { computeWeekly, type PlayerRankingSnapshot, type WeeklyStatsInput };
