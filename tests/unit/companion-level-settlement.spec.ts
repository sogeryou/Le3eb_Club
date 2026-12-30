import { describe, expect, it } from 'vitest';
import { defaultState, migrateState, STORAGE_SCHEMA_VERSION } from '../../backend/state/jsonState.js';
import { createCompanionLevelService, type GreetingRecordLike } from '../../backend/domain/companionLevelService.js';
import { createSettlementCoordinator } from '../../backend/jobs/settlementCron.js';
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

  it('catches up a single missed Monday with no prior run record', () => {
    const state = seedState();
    const w1 = riyadhWeekBoundsFromKey('2026-12-21');
    state.companionLevelConfigs = [{ id: 'default', launchedAt: w1.weekStartAt, createdAt: w1.weekStartAt, updatedAt: w1.weekStartAt }];
    state.orders.push({
      id: 'ord_miss1',
      userId: 'u_buyer1',
      companionId: 'cp_1',
      serviceName: 'PUBG',
      quantity: 1,
      unitPrice: 200,
      totalPrice: 200,
      settlementDiamonds: 200,
      status: 'COMPLETED',
      fundingStatus: 'SPENT',
      settlementDone: true,
      createdAt: w1.weekStartAt + 10_000,
      acceptedAt: w1.weekStartAt + 20_000,
      completedAt: w1.weekStartAt + 50_000,
    });

    // Server was down on Mon 2026-12-28 04:00 Riyadh and starts up Wed 2026-12-30 with NO run records
    const wednesday = Date.parse('2026-12-30T10:00:00.000Z');
    const svc = createCompanionLevelService(state, () => {}, { clock: () => wednesday });
    expect(state.companionSettlementRuns).toHaveLength(0);

    const caughtUp = svc.catchUpSettlements(wednesday);
    expect(caughtUp.map(r => r.weekKey)).toEqual(['2026-12-21']);
    expect(caughtUp[0]).toMatchObject({ status: 'COMPLETED', processedCount: 3, alreadyCompleted: false });
    expect(state.companionLevels!.find(l => l.companionId === 'cp_1')!.lastSettledWeekKey).toBe('2026-12-21');

    // Second catch-up call is a no-op
    expect(svc.catchUpSettlements(wednesday)).toEqual([]);
  });

  it('catches up 3 consecutive missed Mondays strictly oldest -> newest', () => {
    const state = seedState();
    const w1 = riyadhWeekBoundsFromKey('2026-12-07');
    const w2 = riyadhWeekBoundsFromKey('2026-12-14');
    const w3 = riyadhWeekBoundsFromKey('2026-12-21');
    state.companionLevelConfigs = [{ id: 'default', launchedAt: w1.weekStartAt, createdAt: w1.weekStartAt, updatedAt: w1.weekStartAt }];

    // W1: big order -> 155 pts -> levels up to L2 (decay protected in W2!)
    state.orders.push({
      id: 'o_3w_1',
      userId: 'u_buyer1',
      companionId: 'cp_1',
      serviceName: 'PUBG',
      quantity: 1,
      unitPrice: 2200,
      totalPrice: 2200,
      settlementDiamonds: 2200,
      status: 'COMPLETED',
      fundingStatus: 'SPENT',
      settlementDone: true,
      createdAt: w1.weekStartAt + 10_000,
      acceptedAt: w1.weekStartAt + 20_000,
      completedAt: w1.weekStartAt + 50_000,
    });
    // W2: returning buyer1 order -> Repeat User (+5) + accept (+35) + revenue (+1) = +41, decay = 0 due to W1 level-up!
    state.orders.push({
      id: 'o_3w_2',
      userId: 'u_buyer1',
      companionId: 'cp_1',
      serviceName: 'PUBG',
      quantity: 1,
      unitPrice: 20,
      totalPrice: 20,
      settlementDiamonds: 20,
      status: 'COMPLETED',
      fundingStatus: 'SPENT',
      settlementDone: true,
      createdAt: w2.weekStartAt + 10_000,
      acceptedAt: w2.weekStartAt + 20_000,
      completedAt: w2.weekStartAt + 50_000,
    });
    // W3: no orders -> L2 decay (4%) + 1 week inactivity (-50)

    const now = Date.parse('2026-12-30T10:00:00.000Z');
    const svc = createCompanionLevelService(state, () => {}, { clock: () => now });
    const caughtUp = svc.catchUpSettlements(now);
    expect(caughtUp.map(r => r.weekKey)).toEqual(['2026-12-07', '2026-12-14', '2026-12-21']);

    const history = state.companionLevelSettlements!
      .filter(s => s.companionId === 'cp_1')
      .sort((a, b) => a.weekStartAt - b.weekStartAt);
    expect(history.map(h => h.weekKey)).toEqual(['2026-12-07', '2026-12-14', '2026-12-21']);
    // W1: accept(35) + new_user(10) + revenue(110) = 155 -> L2, leveledUp=true
    expect(history[0]).toMatchObject({ newScore: 155, newLevel: 2, leveledUp: true });
    // W2: decay=0 (protected from W1 level-up), +41 -> 196, L2, leveledUp=false
    expect(history[1]).toMatchObject({ previousScore: 155, newScore: 196, newLevel: 2, leveledUp: false });
    expect(history[1].breakdown.decay).toBe(0);
    // W3: floor(196 * 0.04) = 7 decay + 50 inactivity -> 196 - 57 = 139, L2
    expect(history[2]).toMatchObject({ previousScore: 196, newScore: 139, newLevel: 2, newWeeksWithoutOrder: 1 });
    expect(history[2].breakdown.decay).toBe(7);
    expect(history[2].breakdown.penalty).toBe(50);
    expect(state.companionLevels!.find(l => l.companionId === 'cp_1')).toMatchObject({
      score: 139,
      level: 2,
      lastSettledWeekKey: '2026-12-21',
    });
  });

  it('stops immediately on mid-catch-up crash and resumes without settling later weeks early or double-counting', () => {
    const state = seedState();
    const w1 = riyadhWeekBoundsFromKey('2026-12-07');
    const w2 = riyadhWeekBoundsFromKey('2026-12-14');
    const w3 = riyadhWeekBoundsFromKey('2026-12-21');
    state.companionLevelConfigs = [{ id: 'default', launchedAt: w1.weekStartAt, createdAt: w1.weekStartAt, updatedAt: w1.weekStartAt }];

    for (const [wIdx, bounds] of [w1, w2, w3].entries()) {
      for (const cpId of ['cp_1', 'cp_2', 'cp_3']) {
        state.orders.push({
          id: `ord_crash_${wIdx}_${cpId}`,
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
          createdAt: bounds.weekStartAt + 10_000,
          acceptedAt: bounds.weekStartAt + 20_000,
          completedAt: bounds.weekStartAt + 50_000,
        });
      }
    }

    // Reference clean uninterrupted run on a clone
    const cleanState = structuredClone(state);
    const now = Date.parse('2026-12-30T10:00:00.000Z');
    createCompanionLevelService(cleanState, () => {}, { clock: () => now }).catchUpSettlements(now);

    // Flaky run: W1 uses 5 persist calls (run start + 3 companions + run complete);
    // fail on persist call 8 (W2 run start = 6, W2 cp_1 = 7, W2 cp_2 = 8 -> FAIL!)
    let calls = 0;
    let shouldFail = true;
    const flakySvc = createCompanionLevelService(
      state,
      () => {
        calls += 1;
        if (shouldFail && calls === 8) throw new Error('DISK_CRASH_IN_WEEK2');
      },
      { clock: () => now },
    );

    expect(() => flakySvc.catchUpSettlements(now)).toThrow('DISK_CRASH_IN_WEEK2');
    // W1 completed, W2 FAILED after cp_1, W3 NEVER started!
    expect(state.companionSettlementRuns!.find(r => r.weekKey === '2026-12-07')?.status).toBe('COMPLETED');
    expect(state.companionSettlementRuns!.find(r => r.weekKey === '2026-12-14')?.status).toBe('FAILED');
    expect(state.companionSettlementRuns!.find(r => r.weekKey === '2026-12-21')).toBeUndefined();
    expect(state.companionLevelSettlements!.filter(s => s.weekKey === '2026-12-21')).toHaveLength(0);
    expect(state.companionLevelSettlements!.filter(s => s.weekKey === '2026-12-14')).toHaveLength(1);

    // Resume after restart -> finishes W2 (skipping cp_1) and then settles W3
    shouldFail = false;
    const resumed = flakySvc.catchUpSettlements(now);
    expect(resumed.map(r => r.weekKey)).toEqual(['2026-12-14', '2026-12-21']);
    expect(resumed[0]).toMatchObject({ weekKey: '2026-12-14', processedCount: 2, skippedCount: 1, status: 'COMPLETED' });
    expect(resumed[1]).toMatchObject({ weekKey: '2026-12-21', processedCount: 3, skippedCount: 0, status: 'COMPLETED' });

    // Every companion's final level & score matches the uninterrupted run identically
    for (const cpId of ['cp_1', 'cp_2', 'cp_3']) {
      const actual = state.companionLevels!.find(l => l.companionId === cpId)!;
      const expected = cleanState.companionLevels!.find(l => l.companionId === cpId)!;
      expect(actual.level).toBe(expected.level);
      expect(actual.score).toBe(expected.score);
      expect(actual.latestBreakdown).toEqual(expected.latestBreakdown);
    }
  });

  it('produces identical results between on-time settlement and delayed catch-up (excluding post-weekEndAt events)', () => {
    const w1 = riyadhWeekBoundsFromKey('2026-12-07');
    const w2 = riyadhWeekBoundsFromKey('2026-12-14');
    const w3 = riyadhWeekBoundsFromKey('2026-12-21');

    const applyWeek1Events = (s: ReturnType<typeof seedState>) => {
      s.companionLoginDays!.push({ id: `u_comp1:2026-12-08`, userId: 'u_comp1', day: '2026-12-08', firstSeenAt: w1.weekStartAt + 25 * 3_600_000 });
      s.communityPosts.push({ id: 'p_w1', clientId: 'c1', userId: 'u_comp1', content: 'W1', gameId: null, timestamp: w1.weekStartAt + 10_000, imageMimes: [], likedBy: [], comments: [] });
      s.greetings = [{ senderId: 'u_comp1', recipientId: 'u_buyer2', createdAt: w1.weekStartAt + 10_000, repliedAt: w1.weekStartAt + 20_000 }];
      s.orders.push({
        id: 'ord_p_w1',
        userId: 'u_buyer1',
        companionId: 'cp_1',
        serviceName: 'PUBG',
        quantity: 1,
        unitPrice: 1000,
        totalPrice: 1000,
        settlementDiamonds: 1000,
        status: 'COMPLETED',
        fundingStatus: 'SPENT',
        settlementDone: true,
        createdAt: w1.weekStartAt + 10_000,
        acceptedAt: w1.weekStartAt + 20_000,
        completedAt: w1.weekStartAt + 50_000,
      });
      s.reviews.push({ id: 'rev_p_w1', orderId: 'ord_p_w1', userId: 'u_buyer1', companionId: 'cp_1', rating: 5, content: 'Nice', status: 'APPROVED', createdAt: w1.weekStartAt + 60_000 });
    };

    const applyWeek2Events = (s: ReturnType<typeof seedState>) => {
      s.companionLoginDays!.push({ id: `u_comp1:2026-12-15`, userId: 'u_comp1', day: '2026-12-15', firstSeenAt: w2.weekStartAt + 25 * 3_600_000 });
      s.orders.push({
        id: 'ord_p_w2',
        userId: 'u_buyer1',
        companionId: 'cp_1',
        serviceName: 'PUBG',
        quantity: 1,
        unitPrice: 400,
        totalPrice: 400,
        settlementDiamonds: 400,
        status: 'COMPLETED',
        fundingStatus: 'SPENT',
        settlementDone: true,
        createdAt: w2.weekStartAt + 10_000,
        acceptedAt: w2.weekStartAt + 20_000,
        completedAt: w2.weekStartAt + 50_000,
      });
    };

    const applyWeek3Events = (s: ReturnType<typeof seedState>) => {
      // Events occurring AFTER w1 & w2 ended, including a late Week 3 refund on W1's order
      s.companionLoginDays!.push({ id: `u_comp1:2026-12-22`, userId: 'u_comp1', day: '2026-12-22', firstSeenAt: w3.weekStartAt + 25 * 3_600_000 });
      s.communityPosts.push({ id: 'p_w3', clientId: 'c3', userId: 'u_comp1', content: 'W3', gameId: null, timestamp: w3.weekStartAt + 10_000, imageMimes: [], likedBy: [], comments: [] });
      s.orders.push({
        id: 'ord_p_w3',
        userId: 'u_buyer2',
        companionId: 'cp_1',
        serviceName: 'PUBG',
        quantity: 1,
        unitPrice: 5000,
        totalPrice: 5000,
        settlementDiamonds: 5000,
        status: 'COMPLETED',
        fundingStatus: 'SPENT',
        settlementDone: true,
        createdAt: w3.weekStartAt + 10_000,
        acceptedAt: w3.weekStartAt + 20_000,
        completedAt: w3.weekStartAt + 50_000,
      });
      s.walletTransactions.push({
        id: 'tx_late_refund_w3',
        userId: 'u_buyer1',
        type: 'REFUND',
        amount: 1000,
        referenceId: 'ord_p_w1',
        timestamp: w3.weekStartAt + 100_000,
        description: 'Late refund in Week 3',
      });
    };

    // State A: settled strictly on-time at Mon 04:00 Riyadh each week
    const onTimeState = seedState();
    onTimeState.companionLevelConfigs = [{ id: 'default', launchedAt: w1.weekStartAt, createdAt: w1.weekStartAt, updatedAt: w1.weekStartAt }];
    const onTimeSvc = createCompanionLevelService(onTimeState, () => {});
    applyWeek1Events(onTimeState);
    onTimeSvc.runWeeklySettlement({ weekKey: '2026-12-07', nowMs: w1.weekEndAt + 4 * 3_600_000 });
    applyWeek2Events(onTimeState);
    onTimeSvc.runWeeklySettlement({ weekKey: '2026-12-14', nowMs: w2.weekEndAt + 4 * 3_600_000 });
    applyWeek3Events(onTimeState);

    // State B: missed both Mondays; all Week 1 + 2 + 3 events already exist before delayed catch-up on Wed of Week 3
    const delayedState = seedState();
    delayedState.companionLevelConfigs = [{ id: 'default', launchedAt: w1.weekStartAt, createdAt: w1.weekStartAt, updatedAt: w1.weekStartAt }];
    applyWeek1Events(delayedState);
    applyWeek2Events(delayedState);
    applyWeek3Events(delayedState);
    const delayedNow = w3.weekStartAt + 2 * 24 * 3_600_000;
    const delayedSvc = createCompanionLevelService(delayedState, () => {}, { clock: () => delayedNow });
    const caughtUp = delayedSvc.catchUpSettlements(delayedNow);
    expect(caughtUp.map(r => r.weekKey)).toEqual(['2026-12-07', '2026-12-14']);

    for (const wk of ['2026-12-07', '2026-12-14']) {
      const a = onTimeState.companionLevelSettlements!.find(s => s.weekKey === wk && s.companionId === 'cp_1')!;
      const b = delayedState.companionLevelSettlements!.find(s => s.weekKey === wk && s.companionId === 'cp_1')!;
      expect(b.previousLevel).toBe(a.previousLevel);
      expect(b.previousScore).toBe(a.previousScore);
      expect(b.newLevel).toBe(a.newLevel);
      expect(b.newScore).toBe(a.newScore);
      expect(b.leveledUp).toBe(a.leveledUp);
      expect(b.newWeeksWithoutOrder).toBe(a.newWeeksWithoutOrder);
      expect(b.breakdown).toEqual(a.breakdown);
      expect(b.stats).toEqual(a.stats);
    }
    const levelA = onTimeState.companionLevels!.find(l => l.companionId === 'cp_1')!;
    const levelB = delayedState.companionLevels!.find(l => l.companionId === 'cp_1')!;
    expect(levelB.level).toBe(levelA.level);
    expect(levelB.score).toBe(levelA.score);
    expect(levelB.justLeveledUpThisWeek).toBe(levelA.justLeveledUpThisWeek);
    expect(levelB.weeksWithoutOrder).toBe(levelA.weeksWithoutOrder);
  });

  it('respects exact launchedAt week boundary and enforces strict chronological order on manual weekKey', () => {
    const state = seedState();
    const w0 = riyadhWeekBoundsFromKey('2026-12-07');
    const w1 = riyadhWeekBoundsFromKey('2026-12-14');
    const w2 = riyadhWeekBoundsFromKey('2026-12-21');
    // launchedAt is exact Monday 00:00 Riyadh of w1 (= w0.weekEndAt)
    state.companionLevelConfigs = [{ id: 'default', launchedAt: w1.weekStartAt, createdAt: w1.weekStartAt, updatedAt: w1.weekStartAt }];
    const now = Date.parse('2026-12-30T10:00:00.000Z');
    const svc = createCompanionLevelService(state, () => {}, { clock: () => now });

    // w0 ends === launchedAt -> MUST NOT be in pending weeks or backfilled
    expect(svc.listPendingSettlementWeeks(now).map(w => w.weekKey)).toEqual([w1.weekKey, w2.weekKey]);
    expect(svc.runWeeklySettlement({ weekKey: w0.weekKey, nowMs: now }).status).toBe('SKIPPED_PRE_LAUNCH');

    // Out-of-order: settling w2 while earlier post-launchedAt w1 is unsettled -> REJECTED!
    expect(() => svc.runWeeklySettlement({ weekKey: w2.weekKey, nowMs: now })).toThrow(/SETTLEMENT_OUT_OF_ORDER_EARLIER_UNSETTLED/);
    expect(state.companionLevelSettlements).toHaveLength(0);

    // Settling w1 then w2 in order succeeds
    expect(svc.runWeeklySettlement({ weekKey: w1.weekKey, nowMs: now }).status).toBe('COMPLETED');
    expect(svc.runWeeklySettlement({ weekKey: w2.weekKey, nowMs: now }).status).toBe('COMPLETED');

    // Out-of-order: settling earlier w1 after later w2 is already COMPLETED -> REJECTED!
    expect(() => svc.runWeeklySettlement({ weekKey: w1.weekKey, nowMs: now })).toThrow(/SETTLEMENT_OUT_OF_ORDER_LATER_SETTLED/);
  });

  it('serializes concurrent startup and cron triggers and survives startup catch-up failures gracefully', async () => {
    const state = seedState();
    const w1 = riyadhWeekBoundsFromKey('2026-12-21');
    state.companionLevelConfigs = [{ id: 'default', launchedAt: w1.weekStartAt, createdAt: w1.weekStartAt, updatedAt: w1.weekStartAt }];
    const now = Date.parse('2026-12-30T10:00:00.000Z');
    const svc = createCompanionLevelService(state, () => {}, { clock: () => now });

    // 1. Concurrent startup + cron ticks serialize cleanly behind lock without double-settling
    let lockHeld = false;
    let activeCount = 0;
    let maxConcurrency = 0;
    const coordinator = createSettlementCoordinator(
      async currentNow => {
        activeCount += 1;
        maxConcurrency = Math.max(maxConcurrency, activeCount);
        await new Promise(resolve => setTimeout(resolve, 20));
        const res = svc.catchUpSettlements(currentNow);
        activeCount -= 1;
        return res;
      },
      {
        clock: () => now,
        lock: {
          async acquire() {
            if (lockHeld) return false;
            lockHeld = true;
            return true;
          },
          async release() {
            lockHeld = false;
          },
        },
      },
    );

    const [startupRes, cronRes] = await Promise.all([
      coordinator.run('startup', now),
      coordinator.run('cron', now),
    ]);
    expect(maxConcurrency).toBe(1);
    expect(startupRes.results.map(r => r.weekKey)).toEqual(['2026-12-21']);
    expect(cronRes.results).toEqual([]); // already settled by startup -> zero double-counting!
    expect(state.companionLevelSettlements!.filter(s => s.weekKey === '2026-12-21')).toHaveLength(3);

    // 2. Distributed lock busy skips cleanly
    lockHeld = true;
    const busyRes = await coordinator.run('cron', now);
    expect(busyRes).toEqual({ skippedLock: true, results: [] });
    lockHeld = false;

    // 3. Startup failure is caught, logged, releases lock, and NEVER throws
    const errors: unknown[] = [];
    let released = false;
    const failingCoordinator = createSettlementCoordinator(
      () => {
        throw new Error('STARTUP_PERSIST_FAILURE');
      },
      {
        onError: err => { errors.push(err); },
        lock: {
          async acquire() { return true; },
          async release() { released = true; },
        },
      },
    );
    const startupOutcome = await failingCoordinator.runStartupSafe(now);
    expect(startupOutcome).toEqual({ ok: false, skippedLock: false, results: [] });
    expect(errors).toHaveLength(1);
    expect(released).toBe(true);
  });
});
