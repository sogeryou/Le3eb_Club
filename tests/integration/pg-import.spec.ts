import { createAssetLedgerService, migrateStateToV16 } from '../../backend/domain/assetLedger.js';
import { migrateCompanionProfilesToV17 } from '../../backend/domain/companionProfile.js';
import { describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { importSnapshot } from '../../scripts/pg-import.js';
import { syntheticSnapshot } from '../../scripts/pg-fixture.js';
import { createPgProbe } from '../../backend/storage/postgres.js';
import { defaultState, migrateState } from '../../backend/state/jsonState.js';
import { createAccountDeletion, COOLING_MS } from '../../backend/domain/accountDeletion.js';

describe.skipIf(!process.env.PG_IMPORT_TEST_URL)('isolated PG import transaction', () => {
  it('rolls back foreign-key failures, checks every collection, retries without duplication and refuses conflicting rows', async () => {
    const url = process.env.PG_IMPORT_TEST_URL!;
    const client = new PrismaClient({ datasources: { db: { url } }, log: [] });
    const probe = createPgProbe(url);
    try {
      // Never clear an existing database; callers must provide a clean dedicated DB.
      expect(await client.user.count()).toBe(0);
      const fixture = syntheticSnapshot();
      const overPrecision = structuredClone(fixture);
      overPrecision.wallets.synthetic.balance = 0.1234567890123;
      await expect(importSnapshot(client, overPrecision)).rejects.toThrow('Decimal precision');
      expect(await client.user.count()).toBe(0);
      const bad = structuredClone(fixture);
      bad.tickets[0].userId = 'absent';
      await expect(importSnapshot(client, bad)).rejects.toThrow();
      expect(await client.user.count()).toBe(0);
      expect(await client.companionExposureLog.count()).toBe(0);
      const first = await importSnapshot(client, fixture);
      expect((await client.user.findUnique({ where: { id: fixture.users[0].id } }))?.appleSubject).toBe(fixture.users[0].appleSubject);
      expect(Object.values(first).every(c => c.inserted === c.source && c.matched === c.source)).toBe(true);
      expect(await probe.ping()).toBe(true);
      const second = await importSnapshot(client, fixture);
      expect(Object.values(second).every(c => c.inserted === 0 && c.source === c.matched && c.before === c.after)).toBe(true);
      const conflict = structuredClone(fixture);
      conflict.users[0].username = 'conflicting';
      await expect(importSnapshot(client, conflict)).rejects.toThrow('Stored field conflict');
      const drift = fixture.users[0].id;
      await client.user.update({ where: { id: drift }, data: { username: 'database drift' } });
      await expect(importSnapshot(client, fixture)).rejects.toThrow('Stored field conflict');
    } finally { await probe.close(); await client.$disconnect(); }
  }, 30_000);
  it('imports v16 ledger, region, single-balance, and finalized account-deletion snapshots strictly and rejects tampered fields', async () => {
    const client = new PrismaClient({ datasources: { db: { url: process.env.PG_IMPORT_TEST_URL! } }, log: [] });
    try {
      const state = defaultState();
      const userId = 'account-deletion-mirror-user';
      state.users.push({
        id: userId, username: 'Before Name', email: 'before@fixture.invalid', passwordHash: 'before-hash',
        role: 'USER', region: 'tr', regionRevision: 1, createdAt: 1,
      });
      state.wallets[userId] = { userId, balance: 100, giftedBalance: 30, lastUpdated: 1 };
      migrateStateToV16(state);
      const lifecycle = createAccountDeletion(state, () => {});
      lifecycle.request(userId, true, 1);
      lifecycle.executeDue(1 + COOLING_MS);

      const ledger = createAssetLedgerService(state, () => {});
      const buyer = 'pg-debt';
      state.users.push({ id: buyer, username: 'Buyer', email: 'pg-buyer@fixture.invalid', passwordHash: '', role: 'USER', createdAt: 1 });
      ledger.recordRecharge({ userId: buyer, amount: 100, rechargeOrderId: 'pg1', description: 'purchase' });
      ledger.recordAdminAdjust({ userId: buyer, coinDelta: -80, reason: 'debit' });
      ledger.recordRefundClawback({ userId: buyer, amount: 100, rechargeOrderId: 'pg1', description: 'refund' });
      ledger.recordRecharge({ userId: buyer, amount: 50, rechargeOrderId: 'pg2', description: 'repay' });
      const broken = structuredClone(state);
      broken.wallets[buyer].balance++;
      await expect(importSnapshot(client, broken)).rejects.toThrow('LEDGER_MIGRATION_INVARIANT_FAILED');
      expect(await client.assetLedgerEntry.count()).toBe(0);
      const first = await importSnapshot(client, state);
      for (const name of ['assetLedgerEntries','assetAllocationEdges','assetLots','debtObligations']) expect(first[name].inserted).toBeGreaterThan(0);
      const rows = await client.$queryRaw<{ debt: number }[]>`SELECT SUM(("deltas"->>'RECOVERABLE_DEBT')::int)::int AS debt FROM "AssetLedgerEntry" WHERE "userId" = ${buyer}`;
      expect(rows[0].debt).toBe(30);
      expect((await client.wallet.findUniqueOrThrow({ where: { userId: buyer } })).recoverableDebt?.toNumber()).toBe(rows[0].debt);
      expect(first.users.inserted).toBe(2);
      expect(first.wallets.inserted).toBe(2);
      expect(first.walletTransactions.inserted).toBe(state.walletTransactions.length);

      const second = await importSnapshot(client, state);
      expect(second.users.inserted).toBe(0);

      const tampered = structuredClone(state) as Record<string, unknown>;
      (tampered.users as Record<string, unknown>[])[0].extraUnknown = true;
      await expect(importSnapshot(client, tampered)).rejects.toThrow(/Invalid schema v11-v14 snapshot/);
    } finally { await client.$disconnect(); }
  }, 30000);

  it('adds v17 profiles to an existing v16 mirror atomically without rewriting historical orders', async () => {
    const client = new PrismaClient({ datasources: { db: { url: process.env.PG_IMPORT_TEST_URL! } }, log: [] });
    try {
      const legacy = defaultState();
      legacy.schemaVersion = 16;
      for (const id of ['legacy-player', 'legacy-buyer']) {
        legacy.users.push({ id, username: id, email: id + '@fixture.invalid', passwordHash: 'hash', role: 'USER', createdAt: 1 });
      }
      legacy.companions.push({
        id: 'legacy-cp', userId: 'legacy-player', gameName: 'PUBG Mobile', intro: 'Original',
        hourlyRate: 18, status: 'APPROVED', availability: 'ONLINE', createdAt: 1, updatedAt: 200,
      });
      legacy.orders.push({
        id: 'legacy-order', userId: 'legacy-buyer', companionId: 'legacy-cp', serviceName: 'Original',
        quantity: 2, unitPrice: 12, totalPrice: 24, status: 'CANCELLED', createdAt: 100,
      });
      await importSnapshot(client, legacy);
      const readOrder = () => client.order.findUniqueOrThrow({ where: { id: 'legacy-order' } });
      const original = await readOrder();
      const upgraded = migrateState(structuredClone(legacy), true);
      const conflict = structuredClone(upgraded);
      conflict.orders[0].serviceName = 'Changed';
      await expect(importSnapshot(client, conflict)).rejects.toThrow('Stored field conflict in orders');
      const where = { companionId: 'legacy-cp' };
      expect(await client.companionGame.count({ where })).toBe(0);
      expect(await client.companionService.count({ where })).toBe(0);
      const first = await importSnapshot(client, upgraded);
      expect(first.companionGames.inserted).toBe(1);
      expect(first.companionServices.inserted).toBe(1);
      expect(first.orders.inserted).toBe(0);
      const retry = await importSnapshot(client, upgraded);
      expect(Object.values(retry).every(row => row.inserted === 0 && row.source === row.matched)).toBe(true);
      expect(await readOrder()).toEqual(original);
    } finally { await client.$disconnect(); }
  }, 30000);

  it('imports v17 split companion games, services, game policies, and idempotency records strictly and idempotently', async () => {
    const client = new PrismaClient({ datasources: { db: { url: process.env.PG_IMPORT_TEST_URL! } }, log: [] });
    try {
      const state = defaultState();
      state.schemaVersion = 17;
      state.users.push({
        id: 'pg-player-1',
        username: 'MultiGamePlayer',
        email: 'pg-player-1@fixture.invalid',
        passwordHash: 'hash',
        role: 'PLAYER',
        region: 'ar',
        createdAt: 1000,
      });
      state.companions.push({
        id: 'pg_cp_1',
        userId: 'pg-player-1',
        region: 'ar',
        serviceLanguage: 'ar',
        gameName: 'PUBG Mobile',
        intro: 'Multi-game companion',
        hourlyRate: 15,
        serviceUnit: 'hour',
        status: 'APPROVED',
        availability: 'ONLINE',
        firstApprovedAt: 1000,
        createdAt: 1000,
        updatedAt: 1000,
      });
      migrateCompanionProfilesToV17(state);
      state.companionGames!.push({
        id: 'cg_pg_cp_1_val',
        companionId: 'pg_cp_1',
        userId: 'pg-player-1',
        gameId: 'val',
        gameName: 'Valorant',
        status: 'APPROVED',
        approvedProfileVersion: 1,
        rank: 'Ascendant',
        introduction: 'Valorant duo',
        coverIntro: 'Ascendant duo',
        createdAt: 1000,
        updatedAt: 1000,
      });
      state.companionServices!.push({
        id: 'svc_pg_cp_1_val',
        companionId: 'pg_cp_1',
        companionGameId: 'cg_pg_cp_1_val',
        userId: 'pg-player-1',
        gameId: 'val',
        name: 'Ranked Duo',
        description: 'Valorant ranked duo',
        unit: 'match',
        unitPrice: 120,
        listed: true,
        createdAt: 1000,
        updatedAt: 1000,
      });
      state.gamePolicies!.push({
        id: 'val',
        gameId: 'val',
        policyVersion: 'pol_v2',
        enabled: true,
        screenshotRequired: true,
        maxServicesPerGame: 2,
        priceRanges: [
          { unit: 'hour', minCoins: 10, maxCoins: 300, enabled: true },
          { unit: 'match', minCoins: 10, maxCoins: 200, enabled: true },
        ],
        updatedAt: 1000,
        updatedBy: 'pg-admin',
      });
      state.playerIdempotencyRecords!.push({
        id: 'player.service.create:val:pg-player-1:key-12345678',
        scope: 'player.service.create:val',
        userId: 'pg-player-1',
        requestKey: 'key-12345678',
        requestHash: 'abc123',
        statusCode: 201,
        responseBody: { serviceId: 'svc_pg_cp_1_val' },
        createdAt: 1000,
      });

      const first = await importSnapshot(client, state);
      expect(first.companionGames.inserted).toBe(2);
      expect(first.companionServices.inserted).toBe(2);
      expect(first.gamePolicies.inserted).toBe(1);
      expect(first.playerIdempotencyRecords.inserted).toBe(1);

      const second = await importSnapshot(client, state);
      expect(second.companionGames.inserted).toBe(0);
      expect(second.companionServices.inserted).toBe(0);
      expect(second.gamePolicies.inserted).toBe(0);
      expect(second.playerIdempotencyRecords.inserted).toBe(0);

      const storedSvc = await client.companionService.findUniqueOrThrow({ where: { id: 'svc_pg_cp_1_val' } });
      expect(storedSvc.unitPrice.toNumber()).toBe(120);
      expect(storedSvc.unit).toBe('match');
    } finally { await client.$disconnect(); }
  }, 30000);

  it('imports v18 companion levels, weekly settlements, login days, settlement runs, and config strictly and idempotently', async () => {
    const client = new PrismaClient({ datasources: { db: { url: process.env.PG_IMPORT_TEST_URL! } }, log: [] });
    try {
      const state = defaultState();
      state.schemaVersion = 18;
      state.users.push({
        id: 'pg-lvl-player',
        username: 'LevelPlayer',
        email: 'pg-lvl-player@fixture.invalid',
        passwordHash: 'hash',
        role: 'PLAYER',
        region: 'ar',
        createdAt: 1000,
      });
      state.companions.push({
        id: 'pg_cp_lvl',
        userId: 'pg-lvl-player',
        region: 'ar',
        serviceLanguage: 'ar',
        gameName: 'PUBG Mobile',
        intro: 'Level companion',
        hourlyRate: 15,
        serviceUnit: 'hour',
        status: 'APPROVED',
        availability: 'ONLINE',
        firstApprovedAt: 1000,
        createdAt: 1000,
        updatedAt: 1000,
      });
      migrateCompanionProfilesToV17(state);
      const breakdown = {
        activity: 80,
        service: 40,
        totalEarned: 120,
        decay: 0,
        penalty: 0,
        scoreDelta: 120,
        tasks: { login: 15, post: 15, greet: 15, reply: 35, accept: 0, newUsers: 20, repeatUsers: 0, rating: 10, revenue: 10 },
      };
      const stats = {
        loginDays: 5,
        postDays: 3,
        greetingsReplied: 3,
        replyTimelyCount: 9,
        replyTotalCount: 10,
        responseRate: 0.9,
        acceptTimelyCount: 0,
        acceptTotalCount: 0,
        acceptanceRate: null,
        newUsersServed: 2,
        repeatUsersServed: 0,
        totalStars: 50,
        qualifyingOrderDiamonds: 200,
        qualifyingOrderCount: 2,
      };
      state.companionLevels!.push({
        id: 'pg_cp_lvl',
        companionId: 'pg_cp_lvl',
        userId: 'pg-lvl-player',
        level: 2,
        score: 120,
        justLeveledUpThisWeek: true,
        weeksWithoutOrder: 0,
        consecutiveL1Weeks: 0,
        lastSettledWeekKey: '2026-12-21',
        lastSettledAt: 1798419600000,
        latestBreakdown: breakdown,
        latestWeeklyStats: stats,
        createdAt: 1798419600000,
        updatedAt: 1798419600000,
      });
      state.companionLevelSettlements!.push({
        id: 'cls:2026-12-21:pg_cp_lvl',
        weekKey: '2026-12-21',
        weekStartAt: 1797800400000,
        weekEndAt: 1798405200000,
        companionId: 'pg_cp_lvl',
        userId: 'pg-lvl-player',
        previousLevel: 1,
        previousScore: 0,
        newLevel: 2,
        newScore: 120,
        leveledUp: true,
        previousWeeksWithoutOrder: 0,
        newWeeksWithoutOrder: 0,
        breakdown,
        stats,
        settledAt: 1798419600000,
      });
      state.companionLoginDays!.push({
        id: 'pg-lvl-player:2026-12-21',
        userId: 'pg-lvl-player',
        day: '2026-12-21',
        firstSeenAt: 1797810000000,
      });
      state.companionSettlementRuns!.push({
        id: '2026-12-21',
        weekKey: '2026-12-21',
        weekStartAt: 1797800400000,
        weekEndAt: 1798405200000,
        status: 'COMPLETED',
        startedAt: 1798419590000,
        completedAt: 1798419600000,
        processedCount: 1,
        skippedCount: 0,
        totalCompanions: 1,
      });
      state.companionLevelConfigs!.push({
        id: 'pg-lvl-config',
        launchedAt: 1797000000000,
        createdAt: 1797000000000,
        updatedAt: 1797000000000,
      });

      const first = await importSnapshot(client, state);
      expect(first.companionLevels.inserted).toBe(1);
      expect(first.companionLevelSettlements.inserted).toBe(1);
      expect(first.companionLoginDays.inserted).toBe(1);
      expect(first.companionSettlementRuns.inserted).toBe(1);
      expect(first.companionLevelConfigs.inserted).toBe(1);

      const second = await importSnapshot(client, state);
      expect(second.companionLevels.inserted).toBe(0);
      expect(second.companionLevelSettlements.inserted).toBe(0);
      expect(second.companionLoginDays.inserted).toBe(0);
      expect(second.companionSettlementRuns.inserted).toBe(0);
      expect(second.companionLevelConfigs.inserted).toBe(0);
    } finally { await client.$disconnect(); }
  }, 30000);

});
