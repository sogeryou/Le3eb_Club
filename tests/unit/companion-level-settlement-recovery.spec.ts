import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultState } from '../../backend/state/jsonState.js';
import { createCompanionLevelService, type GreetingRecordLike } from '../../backend/domain/companionLevelService.js';
import { catchUpInSteps, createSettlementCoordinator, type SettlementLock } from '../../backend/jobs/settlementCron.js';
import { getCache } from '../../backend/cache/redis.js';
import { logger } from '../../backend/logging/logger.js';
import type { PersistedState } from '../../backend/domain/types.js';
import { riyadhWeekBoundsFromKey } from '../../shared/companionLevelRules.js';

const w1 = riyadhWeekBoundsFromKey('2026-12-14');
const w2 = riyadhWeekBoundsFromKey('2026-12-21');
// Wednesday after both weeks ended, with neither settled.
const now = Date.parse('2026-12-30T10:00:00.000Z');
const companions = ['cp_1', 'cp_2', 'cp_3'];

/** Three approved companions with an order and an answered greeting each, in both weeks. */
function seed() {
  const state = defaultState() as PersistedState & { greetings: GreetingRecordLike[] };
  const t0 = Date.parse('2026-12-01T00:00:00.000Z');
  state.greetings = [];
  for (const n of [1, 2, 3]) {
    state.users.push({ id: 'u_comp' + n, username: 'Comp' + n, email: `c${n}@test.invalid`, passwordHash: 'h', role: 'PLAYER', region: 'ar', createdAt: t0, accountStatus: 'ACTIVE' });
    state.companions.push({ id: 'cp_' + n, userId: 'u_comp' + n, region: 'ar', gameName: 'PUBG Mobile', intro: 'Hi', hourlyRate: 20, status: 'APPROVED', availability: 'ONLINE', firstApprovedAt: t0, createdAt: t0, updatedAt: t0 });
    for (const [index, week] of [w1, w2].entries()) {
      state.orders.push({ id: `ord_${n}_${index}`, userId: 'u_buyer', companionId: 'cp_' + n, serviceName: 'PUBG', quantity: 1, unitPrice: 200, totalPrice: 200,
        settlementDiamonds: 200 * n, status: 'COMPLETED', fundingStatus: 'SPENT', settlementDone: true,
        createdAt: week.weekStartAt + 10_000, acceptedAt: week.weekStartAt + 20_000, completedAt: week.weekStartAt + 50_000 });
      state.greetings.push({ senderId: 'u_comp' + n, recipientId: `u_new_${n}_${index}`, createdAt: week.weekStartAt + 60_000, repliedAt: week.weekStartAt + 70_000 });
    }
  }
  state.users.push({ id: 'u_buyer', username: 'Buyer', email: 'b@test.invalid', passwordHash: 'h', role: 'USER', region: 'ar', createdAt: t0, accountStatus: 'ACTIVE' });
  state.companionLevelConfigs = [{ id: 'default', launchedAt: w1.weekStartAt, createdAt: w1.weekStartAt, updatedAt: w1.weekStartAt }];
  return state;
}
/** What an undisturbed catch-up of the same data leaves behind: the reference every recovery must equal. */
function reference() {
  const state = seed();
  createCompanionLevelService(state, () => {}, { clock: () => now }).catchUpSettlements(now);
  return outcome(state);
}
const outcome = (state: PersistedState) => ({
  levels: [...state.companionLevels!].sort((a, b) => a.companionId.localeCompare(b.companionId))
    .map(({ companionId, level, score, weeksWithoutOrder, lastSettledWeekKey, latestBreakdown }) => ({ companionId, level, score, weeksWithoutOrder, lastSettledWeekKey, latestBreakdown })),
  settlements: [...state.companionLevelSettlements!].sort((a, b) => a.id.localeCompare(b.id))
    .map(({ id, previousScore, newScore, breakdown }) => ({ id, previousScore, newScore, breakdown })),
  runs: state.companionSettlementRuns!.map(({ weekKey, status, processedCount, failures, lastError }) => ({ weekKey, status, processedCount, failures, lastError })),
});
const everyWeekOnce = companions.flatMap(id => [`cls:${w1.weekKey}:${id}`, `cls:${w2.weekKey}:${id}`]).sort();

/** Timers the test fires by hand. */
function manualTimers() {
  const pending: Array<{ run: () => void; ms: number }> = [];
  return {
    pending,
    timers: { set(run: () => void, ms: number) { const entry = { run, ms }; pending.push(entry); return entry; },
      clear(handle: unknown) { const index = pending.indexOf(handle as typeof pending[number]); if (index >= 0) pending.splice(index, 1); } },
    /** Fires the one waiting timer and waits for the run it starts. */
    async fire() { const entry = pending.shift()!; entry.run(); await new Promise(resolve => setTimeout(resolve, 20)); },
  };
}
afterEach(() => { vi.restoreAllMocks(); });

describe('settlement recovery: the lock', () => {
  it('retries every five minutes while the lock is held elsewhere, then settles every week once', async () => {
    const state = seed();
    const svc = createCompanionLevelService(state, () => {}, { clock: () => now });
    const clock = manualTimers();
    let heldElsewhere = 2;
    const calls: string[] = [];
    const lock: SettlementLock = {
      async acquire(_key, ttl, owner) { calls.push(`acquire:${ttl}:${owner}`); if (heldElsewhere > 0) { heldElsewhere -= 1; return false; } return true; },
      async release(_key, owner) { calls.push('release:' + owner); },
      async renew(_key, _ttl, owner) { calls.push('renew:' + owner); return true; },
    };
    const coordinator = createSettlementCoordinator(catchUpInSteps(svc), { lock, clock: () => now, timers: clock.timers,
      hasPendingWork: () => svc.getSettlementStatus(now).pendingWeeks.length > 0 });

    // Startup right after a process died holding the lock: nothing runs, and a retry is waiting, not next Monday.
    expect(await coordinator.runStartupSafe(now)).toEqual({ ok: true, skippedLock: true, results: [] });
    expect(state.companionLevelSettlements).toHaveLength(0);
    expect(clock.pending.map(entry => entry.ms)).toEqual([5 * 60_000]);
    expect(coordinator.status().nextRetryAt).toBe(now + 5 * 60_000);
    await clock.fire();
    expect(state.companionLevelSettlements).toHaveLength(0);
    expect(clock.pending.map(entry => entry.ms)).toEqual([5 * 60_000]);
    // Third try gets the lock and catches up both weeks.
    await clock.fire();
    expect(outcome(state)).toEqual(reference());
    expect(state.companionLevelSettlements!.map(row => row.id).sort()).toEqual(everyWeekOnce);
    expect(clock.pending).toEqual([]);
    expect(coordinator.status().nextRetryAt).toBeNull();

    // Ten minutes, one owner throughout; renewed before every step; released once, only after it was held.
    const owner = calls[0].split(':').slice(2).join(':');
    expect(calls.filter(call => call.startsWith('acquire'))).toEqual(Array(3).fill(`acquire:600:${owner}`));
    expect(calls.filter(call => call.startsWith('renew'))).toEqual(Array(3).fill('renew:' + owner));
    expect(calls.filter(call => call.startsWith('release'))).toEqual(['release:' + owner]);
    expect(calls.indexOf('release:' + owner)).toBe(calls.length - 1);
  });

  it('releases only its own lock, and stops before the next week when the lock was taken over', async () => {
    const key = 'settlement_test_lock_' + Math.random().toString(36).slice(2);
    const cache = getCache();
    const state = seed();
    const svc = createCompanionLevelService(state, () => {}, { clock: () => now });
    const clock = manualTimers();
    const coordinator = createSettlementCoordinator(catchUpInSteps(svc), { lockKey: key, clock: () => now, timers: clock.timers });

    // Someone else's lock is neither taken nor released.
    await cache.setex(key, 600, 'another-process');
    expect(await coordinator.run('cron', now)).toEqual({ skippedLock: true, results: [] });
    expect(await cache.get(key)).toBe('another-process');
    expect(state.companionLevelSettlements).toHaveLength(0);

    // The lock is lost between the two weeks (it ran out and another process took it): the second week is left alone.
    await cache.del(key);
    const settle = svc.runWeeklySettlement;
    vi.spyOn(svc, 'runWeeklySettlement').mockImplementation(params => {
      const result = settle(params);
      // What a second process does after our lock expired.
      void cache.setex(key, 600, 'another-process');
      return result;
    });
    await expect(coordinator.run('cron', now)).rejects.toThrow('The settlement lock is held elsewhere');
    expect(state.companionSettlementRuns!.map(run => [run.weekKey, run.status])).toEqual([[w1.weekKey, 'COMPLETED']]);
    expect(await cache.get(key)).toBe('another-process');
    expect(clock.pending.map(entry => entry.ms)).toEqual([5 * 60_000]);

    // Once the other process is done, the retry finishes the rest, with nothing settled twice.
    await cache.del(key);
    vi.restoreAllMocks();
    await clock.fire();
    expect(outcome(state)).toEqual(reference());
    expect(await cache.get(key)).toBeNull();
  });
});

describe('settlement recovery: the cache cannot be reached', () => {
  it('logs the failure, retries, then settles behind the in-process queue without settling twice', async () => {
    const state = seed();
    const svc = createCompanionLevelService(state, () => {}, { clock: () => now });
    const clock = manualTimers();
    const error = vi.spyOn(logger, 'error').mockImplementation(() => undefined);
    let cacheUp = false;
    let released = 0;
    const lock: SettlementLock = {
      async acquire() { if (!cacheUp) throw new Error('connect ECONNREFUSED redis://user:secret@cache.internal:6379'); return true; },
      async release() { released += 1; },
      async renew() { return true; },
    };
    const coordinator = createSettlementCoordinator(catchUpInSteps(svc), { lock, clock: () => now, timers: clock.timers,
      hasPendingWork: () => svc.getSettlementStatus(now).pendingWeeks.length > 0 });

    // First failure: an error in the log, nothing settled, a retry in five minutes.
    expect(await coordinator.run('cron', now)).toEqual({ skippedLock: true, results: [] });
    expect(error).toHaveBeenCalledTimes(1);
    expect(error.mock.calls[0][1]).toBe('settlement_lock_unavailable');
    expect(error.mock.calls[0][0]).toMatchObject({ consecutiveFailures: 1, settlingWithoutLock: false, retryInMs: 5 * 60_000 });
    // The log line names the kind of error, not the connection string.
    expect(JSON.stringify(error.mock.calls[0][0])).not.toContain('secret');
    expect(state.companionLevelSettlements).toHaveLength(0);
    expect(clock.pending.map(entry => entry.ms)).toEqual([5 * 60_000]);

    // Still down on the retry: settle anyway, in this process.
    await clock.fire();
    expect(error).toHaveBeenCalledTimes(2);
    expect(error.mock.calls[1][0]).toMatchObject({ consecutiveFailures: 2, settlingWithoutLock: true });
    expect(coordinator.status().withoutLock).toBe(true);
    expect(outcome(state)).toEqual(reference());
    expect(released).toBe(0);
    expect(clock.pending).toEqual([]);

    // Two triggers at once while the cache is still down: one after the other, and nothing is settled again.
    const before = JSON.stringify(outcome(state));
    const both = await Promise.all([coordinator.run('cron', now), coordinator.run('startup', now)]);
    expect(both.map(result => result.results)).toEqual([[], []]);
    expect(JSON.stringify(outcome(state))).toBe(before);

    // The cache comes back: the lock is used again and still nothing changes.
    cacheUp = true;
    expect(await coordinator.run('cron', now)).toEqual({ skippedLock: false, results: [] });
    expect(coordinator.status().withoutLock).toBe(false);
    expect(released).toBe(1);
    expect(state.companionLevelSettlements!.map(row => row.id).sort()).toEqual(everyWeekOnce);
  });
});

describe('settlement recovery: one companion, one week', () => {
  it('settles everyone else when one companion\'s data cannot be read, and that companion later, in order', () => {
    const state = seed();
    let broken = true;
    const stored = state.greetings;
    const svc = createCompanionLevelService(state, () => {}, { clock: () => now, greetingCountProvider: { countRepliedGreetings(query) {
      if (broken && query.companionId === 'cp_2') throw new TypeError('Unreadable greeting row for someone@example.com');
      return stored.filter(row => row.senderId === query.companionUserId && row.repliedAt! >= query.weekStartAt && row.repliedAt! < query.weekEndAt).length;
    } } });

    const first = svc.catchUpSettlements(now);
    // Both weeks are settled for the other two; neither week is held up.
    expect(first.map(week => [week.weekKey, week.status, week.processedCount, week.failedCompanions])).toEqual([[w1.weekKey, 'COMPLETED', 2, 1], [w2.weekKey, 'COMPLETED', 2, 1]]);
    expect(state.companionLevelSettlements!.map(row => row.id).sort()).toEqual(everyWeekOnce.filter(id => !id.endsWith('cp_2')));
    expect(state.companionLevels!.some(row => row.companionId === 'cp_2')).toBe(false);
    // The companion is on record for the week that failed, and waits on the week after it rather than skipping ahead.
    const [run1, run2] = state.companionSettlementRuns!;
    expect(run1.failures).toEqual([{ companionId: 'cp_2', error: 'TypeError: Unreadable greeting row for [address]', failedAt: now }]);
    expect(run2.failures).toEqual([{ companionId: 'cp_2', error: 'EARLIER_WEEK_PENDING', failedAt: now }]);
    expect(svc.getSettlementStatus(now)).toMatchObject({ lastCompletedWeekKey: w2.weekKey, failedWeeks: [], pendingWeeks: [], pendingCompanions: 2 });
    const others = reference();
    expect(outcome(state).levels).toEqual(others.levels.filter(row => row.companionId !== 'cp_2'));

    // Still broken an hour later: nothing changes, nothing is settled twice.
    const later = now + 60 * 60_000;
    expect(svc.catchUpSettlements(later)).toEqual([]);
    expect(state.companionLevelSettlements).toHaveLength(4);
    expect(state.companionSettlementRuns![1].failures![0].error).toBe('EARLIER_WEEK_PENDING');

    // The data is repaired: the next pass settles the earlier week first, then the later one.
    broken = false;
    expect(svc.catchUpSettlements(later)).toEqual([]);
    const mine = state.companionLevelSettlements!.filter(row => row.companionId === 'cp_2');
    expect(mine.map(row => row.weekKey)).toEqual([w1.weekKey, w2.weekKey]);
    expect(mine[1].previousScore).toBe(mine[0].newScore);
    expect(state.companionLevelSettlements!.map(row => row.id).sort()).toEqual(everyWeekOnce);
    expect(state.companionSettlementRuns!.every(run => run.status === 'COMPLETED' && run.failures === undefined && run.processedCount === 3)).toBe(true);
    expect(svc.getSettlementStatus(later)).toMatchObject({ pendingCompanions: 0, pendingWeeks: [], failedWeeks: [] });
    // Same scores and levels as if nothing had gone wrong.
    expect(outcome(state).levels).toEqual(others.levels);
    expect(outcome(state).settlements).toEqual(others.settlements);

    expect(svc.catchUpSettlements(later)).toEqual([]);
    expect(svc.retryPendingCompanions(later)).toBe(0);
    expect(state.companionLevelSettlements).toHaveLength(6);
  });

  it('marks a week FAILED with its reason when a save fails part-way, and recovers without repeats or gaps', () => {
    const state = seed();
    let saves = 0;
    let failAt = 3;
    const svc = createCompanionLevelService(state, () => { saves += 1; if (saves === failAt) throw new Error('disk full while writing for owner@example.com'); }, { clock: () => now });

    expect(() => svc.catchUpSettlements(now)).toThrow('disk full');
    // One companion of the first week is in; the week is FAILED with a reason that carries no address.
    expect(state.companionSettlementRuns).toHaveLength(1);
    expect(state.companionSettlementRuns![0]).toMatchObject({ weekKey: w1.weekKey, status: 'FAILED', processedCount: 1, lastError: 'Error: disk full while writing for [address]' });
    expect(state.companionLevelSettlements!.map(row => row.id)).toEqual([`cls:${w1.weekKey}:cp_1`]);
    expect(svc.getSettlementStatus(now)).toMatchObject({ lastCompletedWeekKey: null, pendingWeeks: [w1.weekKey, w2.weekKey],
      failedWeeks: [{ weekKey: w1.weekKey, lastError: 'Error: disk full while writing for [address]' }] });
    // The later week cannot be settled around the failed one.
    expect(() => svc.runWeeklySettlement({ weekKey: w2.weekKey, nowMs: now })).toThrow(/SETTLEMENT_OUT_OF_ORDER_EARLIER_UNSETTLED/);

    failAt = -1;
    expect(svc.catchUpSettlements(now).map(week => [week.weekKey, week.processedCount, week.skippedCount])).toEqual([[w1.weekKey, 2, 1], [w2.weekKey, 3, 0]]);
    expect(outcome(state)).toEqual(reference());
    expect(state.companionLevelSettlements!.map(row => row.id).sort()).toEqual(everyWeekOnce);
  });

  it('marks a week FAILED for a failure that is not a save, too', () => {
    const state = seed();
    const svc = createCompanionLevelService(state, () => {}, { clock: () => now });
    const real = state.companions;
    // The companion list itself cannot be read.
    state.companions = new Proxy(real, { get(target, key, receiver) { if (key === 'filter') throw new RangeError('companion list unreadable'); return Reflect.get(target, key, receiver); } });
    expect(() => svc.catchUpSettlements(now)).toThrow('companion list unreadable');
    expect(state.companionSettlementRuns).toEqual([expect.objectContaining({ weekKey: w1.weekKey, status: 'FAILED', lastError: 'RangeError: companion list unreadable', processedCount: 0 })]);
    state.companions = real;
    svc.catchUpSettlements(now);
    expect(outcome(state)).toEqual(reference());
  });

  it('retries a failed catch-up every hour, and keeps retrying hourly while a companion is still owed a week', async () => {
    const state = seed();
    let diskFull = true;
    let broken = true;
    const svc = createCompanionLevelService(state, () => { if (diskFull) throw new Error('disk full'); }, { clock: () => now, greetingCountProvider: { countRepliedGreetings(query) {
      if (broken && query.companionId === 'cp_3') throw new Error('bad row');
      return 1;
    } } });
    const clock = manualTimers();
    vi.spyOn(logger, 'error').mockImplementation(() => undefined);
    const status = () => svc.getSettlementStatus(now);
    const coordinator = createSettlementCoordinator(catchUpInSteps(svc), { clock: () => now, timers: clock.timers,
      lock: { async acquire() { return true; }, async release() {}, async renew() { return true; } },
      hasPendingWork: () => status().pendingWeeks.length > 0 || status().pendingCompanions > 0 });

    expect(await coordinator.runStartupSafe(now)).toEqual({ ok: false, skippedLock: false, results: [] });
    expect(status().failedWeeks.map(week => week.weekKey)).toEqual([w1.weekKey]);
    expect(clock.pending.map(entry => entry.ms)).toEqual([60 * 60_000]);

    // The disk is back; one companion's data is still bad: the weeks complete, the hourly retry stays.
    diskFull = false;
    await clock.fire();
    expect(status()).toMatchObject({ failedWeeks: [], pendingWeeks: [], pendingCompanions: 2, lastCompletedWeekKey: w2.weekKey });
    expect(clock.pending.map(entry => entry.ms)).toEqual([60 * 60_000]);

    broken = false;
    await clock.fire();
    expect(status()).toMatchObject({ pendingCompanions: 0 });
    expect(state.companionLevelSettlements!.map(row => row.id).sort()).toEqual(everyWeekOnce);
    expect(clock.pending).toEqual([]);
  });
});

describe('settlement recovery: a week settled by hand', () => {
  it('waits for a running catch-up, takes the same lock, and is refused while the lock is held elsewhere', async () => {
    const state = seed();
    const svc = createCompanionLevelService(state, () => {}, { clock: () => now });
    const clock = manualTimers();
    let heldElsewhere = false;
    let held = 0;
    const order: string[] = [];
    const lock: SettlementLock = {
      async acquire() { if (heldElsewhere) return false; held += 1; expect(held).toBe(1); order.push('acquire'); return true; },
      async release() { held -= 1; order.push('release'); },
      async renew() { return true; },
    };
    let letCatchUpGo = () => {};
    const coordinator = createSettlementCoordinator(async (nowMs, source, lease) => {
      await new Promise<void>(resolve => { letCatchUpGo = resolve; });
      order.push('catch-up');
      return catchUpInSteps(svc)(nowMs, source, lease);
    }, { lock, clock: () => now, timers: clock.timers, hasPendingWork: () => false });

    // Started while the catch-up holds the lock: it runs only after the catch-up let go.
    const automatic = coordinator.run('cron');
    const byHand = coordinator.exclusive(() => { order.push('by-hand'); return svc.runWeeklySettlement({ weekKey: w2.weekKey, nowMs: now }); });
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(order).toEqual(['acquire']);
    letCatchUpGo();
    await automatic;
    const manual = await byHand;
    expect(order).toEqual(['acquire', 'catch-up', 'release', 'acquire', 'by-hand', 'release']);
    expect(manual).toMatchObject({ skippedLock: false, value: { weekKey: w2.weekKey, alreadyCompleted: true } });
    expect(state.companionLevelSettlements!.map(row => row.id).sort()).toEqual(everyWeekOnce);
    expect(outcome(state)).toEqual(reference());

    // Another server holds the lock: nothing runs, and no retry is queued for a one-off request.
    heldElsewhere = true;
    const work = vi.fn();
    expect(await coordinator.exclusive(work)).toEqual({ skippedLock: true, reason: 'busy' });
    expect(work).not.toHaveBeenCalled();
    expect(clock.pending).toEqual([]);

    // An error from the work reaches the caller and the lock is released.
    heldElsewhere = false;
    await expect(coordinator.exclusive(() => { throw new Error('SETTLEMENT_WEEK_NOT_ENDED'); })).rejects.toThrow('SETTLEMENT_WEEK_NOT_ENDED');
    expect(held).toBe(0);
    expect(clock.pending).toEqual([]);
  });
});
