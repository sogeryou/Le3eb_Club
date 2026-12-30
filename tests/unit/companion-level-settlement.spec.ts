import { describe, expect, it } from 'vitest';
import { defaultState, migrateState, STORAGE_SCHEMA_VERSION } from '../../backend/state/jsonState.js';
import { createCompanionLevelService, type GreetingRecordLike } from '../../backend/domain/companionLevelService.js';
import type { PersistedState } from '../../backend/domain/types.js';
import { riyadhWeekBoundsFromKey } from '../../shared/companionLevelRules.js';

function seedState(): PersistedState & { greetings?: GreetingRecordLike[] } {
  const state = defaultState() as PersistedState & { greetings?: GreetingRecordLike[] };
  const t0 = Date.parse('2026-12-01T00:00:00.000Z');
  state.users.push(
    { id: 'u_comp1', username: 'Comp1', email: 'c1@test.invalid', passwordHash: 'h', role: 'PLAYER', region: 'ar', createdAt: t0, accountStatus: 'ACTIVE' },
    { id: 'u_comp2', username: 'Comp2', email: 'c2@test.invalid', passwordHash: 'h', role: 'PLAYER', region: 'ar', createdAt: t0, accountStatus: 'ACTIVE' },
    { id: 'u_comp3', username: 'Comp3', email: 'c3@test.invalid', passwordHash: 'h', role: 'PLAYER', region: 'ar', createdAt: t0, accountStatus: 'ACTIVE' },
    { id: 'u_buyer1', username: 'Buyer1', email: 'b1@test.invalid', passwordHash: 'h', role: 'USER', region: 'ar', createdAt: t0, accountStatus: 'ACTIVE' },
    { id: 'u_buyer2', username: 'Buyer2', email: 'b2@test.invalid', passwordHash: 'h', role: 'USER', region: 'ar', createdAt: t0, accountStatus: 'ACTIVE' },
  );
  state.companions.push(
    { id: 'cp_1', userId: 'u_comp1', region: 'ar', gameName: 'PUBG Mobile', intro: 'Hi', hourlyRate: 20, status: 'APPROVED', availability: 'ONLINE', firstApprovedAt: t0, createdAt: t0, updatedAt: t0 },
    { id: 'cp_2', userId: 'u_comp2', region: 'ar', gameName: 'PUBG Mobile', intro: 'Hi', hourlyRate: 20, status: 'APPROVED', availability: 'ONLINE', firstApprovedAt: t0, createdAt: t0, updatedAt: t0 },
    { id: 'cp_3', userId: 'u_comp3', region: 'ar', gameName: 'PUBG Mobile', intro: 'Hi', hourlyRate: 20, status: 'APPROVED', availability: 'ONLINE', firstApprovedAt: t0, createdAt: t0, updatedAt: t0 },
  );
  return state;
}

describe('companion level settlement engine', () => {
  const week1 = riyadhWeekBoundsFromKey('2026-12-21'); // Mon 2026-12-21 00:00 -> Mon 2026-12-28 00:00 Riyadh
  const week2 = riyadhWeekBoundsFromKey('2026-12-28'); // Mon 2026-12-28 00:00 -> Mon 2027-01-04 00:00 Riyadh
  const settleWeek1At = week1.weekEndAt + 4 * 60 * 60 * 1000; // Mon 04:00 Riyadh
  const settleWeek2At = week2.weekEndAt + 4 * 60 * 60 * 1000;

  it('counts Riyadh boundaries, daily post cap without deleted-post clawback, greetings replied, 5-min rates, new vs repeat users, and excludes gifts & refunds', () => {
    const state = seedState();
    let saves = 0;
    const svc = createCompanionLevelService(state, () => { saves += 1; }, { clock: () => settleWeek1At });

    // Login days: 2 logins same Riyadh day + 1 login Sunday 23:59 Riyadh (Week 1) + 1 login Monday 00:00 Riyadh (Week 2)
    svc.recordCompanionLoginDay('u_comp1', week1.weekStartAt + 1000);
    svc.recordCompanionLoginDay('u_comp1', week1.weekStartAt + 2 * 60 * 60 * 1000); // same Riyadh day -> deduplicated
    svc.recordCompanionLoginDay('u_comp1', week1.weekEndAt - 1000); // Sun 23:59:59 Riyadh -> Week 1 day 2
    svc.recordCompanionLoginDay('u_comp1', week1.weekEndAt); // Mon 00:00:00 Riyadh -> Week 2 day 1
    expect(saves).toBe(3);

    // Posts: 2 posts on Day 1 (counts as 1 day), 1 post on Day 2 that is later DELETED (must NOT lose points!)
    state.communityPosts.push(
      { id: 'p1', clientId: 'c1', userId: 'u_comp1', content: 'A', gameId: null, timestamp: week1.weekStartAt + 1000, imageMimes: [], likedBy: [], comments: [] },
      { id: 'p2', clientId: 'c2', userId: 'u_comp1', content: 'B', gameId: null, timestamp: week1.weekStartAt + 5000, imageMimes: [], likedBy: [], comments: [] },
      { id: 'p3', clientId: 'c3', userId: 'u_comp1', content: 'C', gameId: null, timestamp: week1.weekStartAt + 25 * 60 * 60 * 1000, deletedAt: week1.weekStartAt + 26 * 60 * 60 * 1000, imageMimes: [], likedBy: [], comments: [] },
    );

    // Greetings (PR #136 shape): 2 replied by distinct users, 1 unreplied (excluded), 1 duplicate recipient (deduplicated)
    state.greetings = [
      { senderId: 'u_comp1', recipientId: 'u_buyer1', createdAt: week1.weekStartAt + 1000, repliedAt: week1.weekStartAt + 2000 },
      { senderId: 'u_comp1', recipientId: 'u_buyer1', createdAt: week1.weekStartAt + 3000, repliedAt: week1.weekStartAt + 4000 },
      { senderId: 'u_comp1', recipientId: 'u_buyer2', createdAt: week1.weekStartAt + 5000, repliedAt: week1.weekStartAt + 6000 },
      { senderId: 'u_comp1', recipientId: 'u_unreplied', createdAt: week1.weekStartAt + 7000 },
    ];

    // Chat turns for Reply Rate (5 min):
    // Turn 1: buyer sends 2 consecutive msgs, comp replies in 2 min -> timely
    // Turn 2: buyer sends msg, comp replies in 6 min -> late (total 1/2 = 50% -> 0 pts, wait let's add 2 more timely turns -> 3/4 = 75% -> 20 pts)
    state.conversations.push({
      id: 'conv_1',
      participants: ['u_comp1', 'u_buyer1'],
      readThrough: {},
      createdAt: week1.weekStartAt,
      messages: [
        { sequence: 1, senderId: 'u_buyer1', content: 'hi', createdAt: week1.weekStartAt + 10_000 },
        { sequence: 2, senderId: 'u_buyer1', content: 'there?', createdAt: week1.weekStartAt + 20_000 },
        { sequence: 3, senderId: 'u_comp1', content: 'hey!', createdAt: week1.weekStartAt + 120_000 }, // 110s -> timely
        { sequence: 4, senderId: 'u_buyer1', content: 'q2', createdAt: week1.weekStartAt + 500_000 },
        { sequence: 5, senderId: 'u_comp1', content: 'late', createdAt: week1.weekStartAt + 900_000 }, // 400s -> late
        { sequence: 6, senderId: 'u_buyer1', content: 'q3', createdAt: week1.weekStartAt + 1_000_000 },
        { sequence: 7, senderId: 'u_comp1', content: 'fast', createdAt: week1.weekStartAt + 1_050_000 }, // 50s -> timely
        { sequence: 8, senderId: 'u_buyer1', content: 'q4', createdAt: week1.weekStartAt + 2_000_000 },
        { sequence: 9, senderId: 'u_comp1', content: 'fast2', createdAt: week1.weekStartAt + 2_100_000 }, // 100s -> timely
      ],
    });

    // Orders in Week 1:
    // o1: Buyer1 first-ever order, accepted in 2 min, completed, 100 diamonds
    // o2: Buyer1 SECOND order in SAME Week 1 -> must NOT count Buyer1 as Repeat User in Week 1! Accepted in 1 min, completed, 100 diamonds
    // o3: Buyer2 cancels within 2 min before companion responds -> EXCLUDED from acceptance denominator AND revenue!
    // o4: Completed order that was later REFUNDED (via wallet REFUND tx) -> EXCLUDED from revenue/users/stars!
    // o5: Admin-cancelled disputed order -> EXCLUDED!
    state.orders.push(
      { id: 'o1', userId: 'u_buyer1', companionId: 'cp_1', serviceName: 'PUBG', quantity: 1, unitPrice: 100, totalPrice: 100, settlementDiamonds: 100, status: 'COMPLETED', fundingStatus: 'SPENT', settlementDone: true, createdAt: week1.weekStartAt + 100_000, acceptedAt: week1.weekStartAt + 220_000, completedAt: week1.weekStartAt + 300_000 },
      { id: 'o2', userId: 'u_buyer1', companionId: 'cp_1', serviceName: 'PUBG', quantity: 1, unitPrice: 100, totalPrice: 100, settlementDiamonds: 100, status: 'COMPLETED', fundingStatus: 'SPENT', settlementDone: true, createdAt: week1.weekStartAt + 400_000, acceptedAt: week1.weekStartAt + 460_000, completedAt: week1.weekStartAt + 500_000 },
      { id: 'o3', userId: 'u_buyer2', companionId: 'cp_1', serviceName: 'PUBG', quantity: 1, unitPrice: 50, totalPrice: 50, settlementDiamonds: 50, status: 'CANCELLED', cancellationReason: 'CANCELLED', fundingStatus: 'RELEASED', createdAt: week1.weekStartAt + 600_000, cancelledAt: week1.weekStartAt + 720_000 },
      { id: 'o4', userId: 'u_buyer2', companionId: 'cp_1', serviceName: 'PUBG', quantity: 1, unitPrice: 200, totalPrice: 200, settlementDiamonds: 200, status: 'COMPLETED', fundingStatus: 'SPENT', settlementDone: true, createdAt: week1.weekStartAt + 800_000, acceptedAt: week1.weekStartAt + 850_000, completedAt: week1.weekStartAt + 900_000 },
      { id: 'o5', userId: 'u_buyer2', companionId: 'cp_1', serviceName: 'PUBG', quantity: 1, unitPrice: 200, totalPrice: 200, settlementDiamonds: 200, status: 'CANCELLED', cancellationReason: 'ADMIN_CANCELLED', fundingStatus: 'RELEASED', createdAt: week1.weekStartAt + 1_000_000, acceptedAt: week1.weekStartAt + 1_050_000, cancelledAt: week1.weekStartAt + 1_100_000 },
    );
    // Mark o4 as refunded
    state.walletTransactions.push(
      { id: 'tx_ref_o4', userId: 'u_buyer2', type: 'REFUND', amount: 200, referenceId: 'o4', timestamp: week1.weekStartAt + 950_000, description: 'Refund o4' },
      // Gift income of 1000 diamonds -> must be completely excluded!
      { id: 'tx_gift', userId: 'u_comp1', type: 'INCOME', currency: 'DIAMOND', amount: 1000, timestamp: week1.weekStartAt + 200_000, description: 'Gift', gift: { icon: '🌹', name: 'Rose', quantity: 10, giftId: 'rose', companionId: 'cp_1', unitPrice: 100, policyId: 'p1', diamonds: 1000, giftIncomeUsd: 100 } },
    );
    // Reviews: 20 stars on o1+o2 (split via 4 reviews? 1 review per order: 5 stars on o1 + 5 on o2 -> 10, add review on refunded o4 = 5 which must be excluded!)
    state.reviews.push(
      { id: 'r1', orderId: 'o1', userId: 'u_buyer1', companionId: 'cp_1', rating: 5, content: 'Great', status: 'APPROVED', createdAt: week1.weekStartAt + 350_000 },
      { id: 'r2', orderId: 'o2', userId: 'u_buyer1', companionId: 'cp_1', rating: 5, content: 'Great', status: 'APPROVED', createdAt: week1.weekStartAt + 550_000 },
      { id: 'r4_refunded', orderId: 'o4', userId: 'u_buyer2', companionId: 'cp_1', rating: 5, content: 'Refunded', status: 'APPROVED', createdAt: week1.weekStartAt + 910_000 },
    );

    const summary = svc.runWeeklySettlement({ weekKey: '2026-12-21', nowMs: settleWeek1At });
    expect(summary.status).toBe('COMPLETED');
    expect(summary.processedCount).toBe(3);

    const cp1 = state.companionLevels!.find(l => l.companionId === 'cp_1')!;
    expect(cp1.latestWeeklyStats).toMatchObject({
      loginDays: 2,
      postDays: 2,
      greetingsReplied: 2,
      replyTimelyCount: 3,
      replyTotalCount: 4,
      responseRate: 0.75,
      // Eligible orders: o1, o2, o4, o5 (o3 excluded because buyer cancelled within 5 min before response) -> 4/4 = 1.0
      acceptTimelyCount: 4,
      acceptTotalCount: 4,
      acceptanceRate: 1,
      newUsersServed: 1, // Buyer1 only (o4 refunded -> Buyer2 excluded)
      repeatUsersServed: 0, // Buyer1's 2nd order in same week does NOT count as repeat!
      totalStars: 10, // r4_refunded excluded!
      qualifyingOrderDiamonds: 200, // o1 (100) + o2 (100); o4 refunded & gift (1000) excluded!
      qualifyingOrderCount: 2,
    });
    expect(cp1.latestBreakdown!.tasks).toEqual({
      login: 6, // 2 * 3
      post: 10, // 2 * 5
      greet: 10, // 2 * 5
      reply: 20, // 75%
      accept: 35, // 100%
      newUsers: 10, // 1 * 10
      repeatUsers: 0,
      rating: 0, // 10 < 20
      revenue: 10, // floor(200 / 20)
    });
    expect(cp1.score).toBe(101); // 81 activity + 20 service = 101 -> LV.2!
    expect(cp1.level).toBe(2);
    expect(cp1.justLeveledUpThisWeek).toBe(true);

    // Week 2: Buyer1 places 2 more completed orders -> NOW counts once as Repeat User (+5), NOT New User!
    // Also companion leveled up in Week 1 -> ZERO decay in Week 2!
    state.orders.push(
      { id: 'o6', userId: 'u_buyer1', companionId: 'cp_1', serviceName: 'PUBG', quantity: 1, unitPrice: 40, totalPrice: 40, settlementDiamonds: 40, status: 'COMPLETED', fundingStatus: 'SPENT', settlementDone: true, createdAt: week2.weekStartAt + 10_000, acceptedAt: week2.weekStartAt + 20_000, completedAt: week2.weekStartAt + 50_000 },
      { id: 'o7', userId: 'u_buyer1', companionId: 'cp_1', serviceName: 'PUBG', quantity: 1, unitPrice: 40, totalPrice: 40, settlementDiamonds: 40, status: 'COMPLETED', fundingStatus: 'SPENT', settlementDone: true, createdAt: week2.weekStartAt + 60_000, acceptedAt: week2.weekStartAt + 70_000, completedAt: week2.weekStartAt + 90_000 },
    );
    svc.runWeeklySettlement({ weekKey: '2026-12-28', nowMs: settleWeek2At });
    const cp1Week2 = state.companionLevels!.find(l => l.companionId === 'cp_1')!;
    expect(cp1Week2.latestWeeklyStats!.newUsersServed).toBe(0);
    expect(cp1Week2.latestWeeklyStats!.repeatUsersServed).toBe(1); // capped at once per buyer per week
    expect(cp1Week2.latestBreakdown!.tasks.repeatUsers).toBe(5);
    expect(cp1Week2.latestBreakdown!.decay).toBe(0); // level-up protection!
  });

  it('is idempotent on reruns and crash-resumable with zero double-counting', () => {
    const state = seedState();
    // Give all 3 companions 1 completed order in week 1 so each earns points
    for (const [idx, cpId] of ['cp_1', 'cp_2', 'cp_3'].entries()) {
      state.orders.push({
        id: `ord_${idx}`,
        userId: 'u_buyer1',
        companionId: cpId,
        serviceName: 'PUBG',
        quantity: 1,
        unitPrice: 200,
        totalPrice: 200,
        settlementDiamonds: 200,
        status: 'COMPLETED',
        fundingStatus: 'SPENT',
        settlementDone: true,
        createdAt: week1.weekStartAt + 10_000,
        acceptedAt: week1.weekStartAt + 20_000,
        completedAt: week1.weekStartAt + 50_000,
      });
    }

    // Fail on the 3rd persist call (call 1 = run IN_PROGRESS, call 2 = cp_1 commit, call 3 = cp_2 commit -> FAIL!)
    let persistCalls = 0;
    let shouldFail = true;
    const flakyPersist = () => {
      persistCalls += 1;
      if (shouldFail && persistCalls === 3) {
        throw new Error('SIMULATED_DISK_CRASH');
      }
    };

    const svc = createCompanionLevelService(state, flakyPersist, { clock: () => settleWeek1At });
    expect(() => svc.runWeeklySettlement({ weekKey: '2026-12-21', nowMs: settleWeek1At })).toThrow('SIMULATED_DISK_CRASH');

    // cp_1 committed, cp_2 rolled back, run marked FAILED
    expect(state.companionLevelSettlements).toHaveLength(1);
    expect(state.companionLevelSettlements![0].companionId).toBe('cp_1');
    const cp1ScoreAfterCrash = state.companionLevels!.find(l => l.companionId === 'cp_1')!.score;
    expect(cp1ScoreAfterCrash).toBeGreaterThan(0);
    expect(state.companionLevels!.find(l => l.companionId === 'cp_2')).toBeUndefined();
    expect(state.companionSettlementRuns![0].status).toBe('FAILED');

    // Resume after crash -> skips cp_1 (zero double-counting!) and finishes cp_2 & cp_3
    shouldFail = false;
    const resumed = svc.resumeIncompleteSettlements(settleWeek1At);
    expect(resumed).toHaveLength(1);
    expect(resumed[0]).toMatchObject({ status: 'COMPLETED', processedCount: 2, skippedCount: 1, totalCompanions: 3 });
    expect(state.companionLevels!.find(l => l.companionId === 'cp_1')!.score).toBe(cp1ScoreAfterCrash);
    expect(state.companionLevelSettlements).toHaveLength(3);

    // Re-running again is a complete no-op
    const rerun = svc.runWeeklySettlement({ weekKey: '2026-12-21', nowMs: settleWeek1At });
    expect(rerun).toMatchObject({ status: 'COMPLETED', alreadyCompleted: true, processedCount: 0, skippedCount: 3 });
    expect(state.companionLevels!.find(l => l.companionId === 'cp_1')!.score).toBe(cp1ScoreAfterCrash);
    expect(state.companionLevelSettlements).toHaveLength(3);
  });

  it('never backfills pre-launch history when migrating v17 -> v18', () => {
    const legacy = defaultState();
    legacy.schemaVersion = 17;
    const preLaunch = Date.parse('2026-11-01T12:00:00.000Z');
    legacy.users.push(
      { id: 'u_c', username: 'C', email: 'c@test.invalid', passwordHash: 'h', role: 'PLAYER', region: 'ar', createdAt: preLaunch },
      { id: 'u_b', username: 'B', email: 'b@test.invalid', passwordHash: 'h', role: 'USER', region: 'ar', createdAt: preLaunch },
    );
    legacy.companions.push({
      id: 'cp_old', userId: 'u_c', region: 'ar', gameName: 'PUBG Mobile', intro: 'Hi', hourlyRate: 30,
      status: 'APPROVED', availability: 'ONLINE', firstApprovedAt: preLaunch, createdAt: preLaunch, updatedAt: preLaunch,
    });
    const originalCompanion = structuredClone(legacy.companions[0]);
    legacy.orders.push({
      id: 'ord_old', userId: 'u_b', companionId: 'cp_old', serviceName: 'PUBG', quantity: 1, unitPrice: 500, totalPrice: 500,
      settlementDiamonds: 500, status: 'COMPLETED', fundingStatus: 'SPENT', settlementDone: true,
      createdAt: preLaunch + 1000, acceptedAt: preLaunch + 2000, completedAt: preLaunch + 3000,
    });

    const migrated = migrateState(legacy, true);
    expect(migrated.schemaVersion).toBe(STORAGE_SCHEMA_VERSION);
    // Existing companion row untouched (PG mirror parity) and NO backfilled level rows!
    expect(migrated.companions[0]).toEqual(originalCompanion);
    expect(migrated.companionLevels).toHaveLength(0);
    expect(migrated.companionLevelSettlements).toHaveLength(0);
    expect(migrated.companionLevelConfigs).toHaveLength(1);

    const svc = createCompanionLevelService(migrated, () => {});
    // Attempting to settle a fully pre-launch week skips it cleanly
    const preLaunchWeek = svc.runWeeklySettlement({ weekKey: '2026-10-19', nowMs: Date.now() });
    expect(preLaunchWeek.status).toBe('SKIPPED_PRE_LAUNCH');
    expect(migrated.companionLevels).toHaveLength(0);
    // Even if the launch week is queried, pre-launch orders before cutoff are excluded!
    const launchWeekStats = svc.computeWeeklyStatsForCompanion(migrated.companions[0], riyadhWeekBoundsFromKey('2026-10-26'));
    expect(launchWeekStats.qualifyingOrderDiamonds).toBe(0);
    expect(launchWeekStats.newUsersServed).toBe(0);
    // Unranked companion still gets fair NORMAL 1.0x default exposure
    expect(svc.getExposureForCompanion('cp_old')).toEqual({
      level: null,
      pool: 'NORMAL',
      multiplier: 1.0,
      isUnrankedDefault: true,
    });
  });
});
