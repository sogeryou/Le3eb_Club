import { describe, expect, it } from 'vitest';
import {
  PlayerCenterEntrySchema,
  PlayerGamePolicySchema,
  PlayerGameSummarySchema,
} from '../../shared/playerApplications.js';
import { migrateStateToV16 } from '../../backend/domain/assetLedger.js';
import {
  buildPlayerCenterEntry,
  buildPlayerGameSummaries,
  canPlayerGoOnline,
  migrateCompanionProfilesToV17,
  resolveGamePolicy,
  validateServicePriceAgainstPolicy,
  verifyCompanionSplitInvariants,
} from '../../backend/domain/companionProfile.js';
import { gameDirectory } from '../../backend/domain/gameDirectory.js';
import { bookableServices, publicCompanion } from '../../backend/domain/publicCompanion.js';
import type { CompanionEntity, OrderEntity, PersistedState, UserEntity } from '../../backend/domain/types.js';
import {
  defaultState,
  migrateState,
  STORAGE_SCHEMA_VERSION,
  validateStoredCollections,
} from '../../backend/state/jsonState.js';
import { validateSnapshot } from '../../scripts/pg-import.js';

const NOW = 1_765_000_000_000;

function makeV16LegacySnapshot(): PersistedState {
  const base = defaultState();
  base.schemaVersion = 16;
  const users: UserEntity[] = [
    {
      id: 'u_p1',
      username: 'Noor',
      email: 'noor@example.invalid',
      passwordHash: 'salt:hash',
      role: 'PLAYER',
      region: 'ar',
      createdAt: NOW - 10_000,
      playlinks: [
        {
          id: 'pubg',
          gameName: 'PUBG Mobile',
          posterUrl: '/game-pubg.jpg',
          nickname: 'Noor#ME',
          rank: 'Ace',
          server: 'Middle East',
          role: 'Sniper',
          style: 'Steady',
        },
      ],
    },
    {
      id: 'u_p2',
      username: 'Tariq',
      email: 'tariq@example.invalid',
      passwordHash: 'salt:hash',
      role: 'PLAYER',
      region: 'ar',
      createdAt: NOW - 9_000,
    },
    {
      id: 'u_p3',
      username: 'Maya',
      email: 'maya@example.invalid',
      passwordHash: 'salt:hash',
      role: 'USER',
      region: 'ar',
      createdAt: NOW - 8_000,
    },
    {
      id: 'u_p4',
      username: 'LegacyUnresolved',
      email: 'legacy@example.invalid',
      passwordHash: 'salt:hash',
      role: 'PLAYER',
      region: 'ar',
      createdAt: NOW - 7_000,
    },
    {
      id: 'u_buyer',
      username: 'Buyer',
      email: 'buyer@example.invalid',
      passwordHash: 'salt:hash',
      role: 'USER',
      region: 'ar',
      createdAt: NOW - 6_000,
    },
  ];
  const companions: CompanionEntity[] = [
    {
      id: 'cp_noor',
      userId: 'u_p1',
      region: 'ar',
      serviceLanguage: 'ar',
      gameName: 'PUBG Mobile',
      intro: 'Calm ranked PUBG Mobile squad sessions.',
      hourlyRate: 15,
      serviceUnit: 'match',
      status: 'APPROVED',
      availability: 'ONLINE',
      createdAt: NOW - 5_000,
      updatedAt: NOW - 4_000,
    },
    {
      id: 'cp_tariq',
      userId: 'u_p2',
      region: 'ar',
      serviceLanguage: 'ar',
      gameName: 'Tactical Duo',
      intro: 'Competitive Valorant coach and duo.',
      hourlyRate: 20,
      status: 'APPROVED',
      availability: 'BUSY',
      createdAt: NOW - 5_000,
      updatedAt: NOW - 3_000,
      services: [
        { id: 'svc_default', name: 'Val 陪玩', unitPrice: 20, unit: '小时' },
        { id: 'svc_ranked', name: 'Ranked Match', unitPrice: 12, unit: '局' },
      ],
    },
    {
      id: 'cp_maya',
      userId: 'u_p3',
      region: 'ar',
      serviceLanguage: 'ar',
      gameName: 'League of Legends',
      intro: 'Support main looking to coach.',
      hourlyRate: 10,
      status: 'REJECTED',
      rejectionReason: 'Please add more details',
      availability: 'OFFLINE',
      createdAt: NOW - 5_000,
      updatedAt: NOW - 2_000,
      services: [{ id: 'svc_default', name: 'LoL 陪玩', unitPrice: 10, unit: '小时' }],
    },
    {
      id: 'cp_unresolved',
      userId: 'u_p4',
      region: 'ar',
      serviceLanguage: 'ar',
      gameName: 'Battle Royale',
      intro: 'Old unresolved game label',
      hourlyRate: 8,
      status: 'PENDING_REVIEW',
      availability: 'OFFLINE',
      createdAt: NOW - 5_000,
      updatedAt: NOW - 1_000,
    },
  ];
  const historicalOrders: OrderEntity[] = [
    {
      id: 'ord_hist_1',
      userId: 'u_buyer',
      companionId: 'cp_noor',
      serviceName: 'PUBG Mobile',
      gameName: 'PUBG Mobile',
      serviceUnit: 'match',
      quantity: 2,
      unitPrice: 15,
      totalPrice: 30,
      settlementDiamonds: 30,
      status: 'COMPLETED',
      settlementDone: true,
      fundingStatus: 'SPENT',
      createdAt: NOW - 3_000,
      completedAt: NOW - 2_000,
      updatedAt: NOW - 2_000,
    },
  ];

  base.users = users;
  base.companions = companions;
  base.orders = historicalOrders;
  base.wallets = {
    u_buyer: { userId: 'u_buyer', balance: 50, lastUpdated: NOW },
  };
  delete base.companionGames;
  delete base.companionServices;
  delete base.gamePolicies;
  delete base.playerIdempotencyRecords;
  migrateStateToV16(base, NOW);
  base.schemaVersion = 16;
  return base;
}

describe('Card 1: v16 -> v17 companion profile split migration & invariants', () => {
  it('migrates legacy companions losslessly, disambiguates duplicate svc_default IDs, and leaves historical orders untouched', () => {
    const legacy = makeV16LegacySnapshot();
    const originalOrders = structuredClone(legacy.orders);

    const migrated = migrateState(legacy, true);
    expect(migrated.schemaVersion).toBe(STORAGE_SCHEMA_VERSION);
    expect(STORAGE_SCHEMA_VERSION).toBe(17);

    // Historical orders MUST remain byte-for-byte untouched ("旧订单不改")
    expect(migrated.orders).toEqual(originalOrders);
    expect(migrated.orders[0]).not.toHaveProperty('gameId');
    expect(migrated.orders[0]).not.toHaveProperty('serviceId');

    // Last edit time does not establish when the original approval took place.
    expect(migrated.companions.find(c => c.id === 'cp_noor')?.firstApprovedAt).toBeUndefined();
    expect(migrated.companions.find(c => c.id === 'cp_maya')?.firstApprovedAt).toBeUndefined();

    // Per-game rows created for all 4 legacy companions
    expect(migrated.companionGames).toHaveLength(4);
    const noorGame = migrated.companionGames!.find(g => g.companionId === 'cp_noor')!;
    expect(noorGame).toMatchObject({
      id: 'cg_cp_noor_pubg',
      companionId: 'cp_noor',
      userId: 'u_p1',
      gameId: 'pubg',
      gameName: 'PUBG Mobile',
      status: 'APPROVED',
      approvedProfileVersion: 1,
      gameAccountId: 'Noor#ME',
      rank: 'Ace',
      server: 'Middle East',
      role: 'Sniper',
      style: 'Steady',
    });

    const tariqGame = migrated.companionGames!.find(g => g.companionId === 'cp_tariq')!;
    expect(tariqGame).toMatchObject({
      gameId: 'val',
      gameName: 'Valorant',
      status: 'APPROVED',
      approvedProfileVersion: 1,
    });

    const mayaGame = migrated.companionGames!.find(g => g.companionId === 'cp_maya')!;
    expect(mayaGame).toMatchObject({
      gameId: 'lol',
      status: 'REJECTED',
      approvedProfileVersion: 0,
      latestRejectionReason: 'Please add more details',
    });

    const unresolvedGame = migrated.companionGames!.find(g => g.companionId === 'cp_unresolved')!;
    expect(unresolvedGame).toMatchObject({
      gameId: 'legacy:battle_royale',
      gameName: 'Battle Royale',
      status: 'PENDING_REVIEW',
      approvedProfileVersion: 0,
    });

    // Services migrated with globally unique IDs and canonical units (hour/match)
    const allServiceIds = migrated.companionServices!.map(s => s.id);
    expect(new Set(allServiceIds).size).toBe(allServiceIds.length);
    expect(migrated.companionServices!.find(s => s.companionId === 'cp_noor')).toMatchObject({
      id: 'cp_noor',
      unit: 'match',
      unitPrice: 15,
      listed: true,
    });
    const tariqServices = migrated.companionServices!.filter(s => s.companionId === 'cp_tariq');
    expect(tariqServices).toHaveLength(2);
    expect(tariqServices.map(s => [s.legacyServiceId, s.unit, s.unitPrice])).toEqual([
      ['svc_default', 'hour', 20],
      ['svc_ranked', 'match', 12],
    ]);
    // Second companion's colliding 'svc_default' gets a disambiguated PK while preserving legacyServiceId
    const mayaSvc = migrated.companionServices!.find(s => s.companionId === 'cp_maya')!;
    expect(mayaSvc.id).toBe('cp_maya:svc_default');
    expect(mayaSvc.legacyServiceId).toBe('svc_default');
    expect(mayaSvc.unit).toBe('hour');

    // Invariants & strict PG snapshot schema pass cleanly
    expect(verifyCompanionSplitInvariants(migrated, { requireBackfill: true })).toEqual({ ok: true, errors: [] });
    expect(validateSnapshot(migrated).schemaVersion).toBe(17);

    // Idempotent re-run produces identical split state
    const secondRun = structuredClone(migrated);
    migrateCompanionProfilesToV17(secondRun);
    expect(secondRun.companionGames).toEqual(migrated.companionGames);
    expect(secondRun.companionServices).toEqual(migrated.companionServices);
  });

  it('enforces strict version gating and catches broken companion split invariants', () => {
    const v16WithSplit = makeV16LegacySnapshot();
    v16WithSplit.companionGames = [
      {
        id: 'cg_bad',
        companionId: 'cp_noor',
        userId: 'u_p1',
        gameId: 'pubg',
        gameName: 'PUBG Mobile',
        status: 'APPROVED',
        approvedProfileVersion: 1,
        introduction: 'bad',
        coverIntro: 'bad',
        createdAt: NOW,
        updatedAt: NOW,
      },
    ];
    expect(() => validateStoredCollections(v16WithSplit as unknown as Record<string, unknown>)).toThrow(
      'COMPANION_SPLIT_VERSION_INVALID',
    );
    expect(() => validateSnapshot(v16WithSplit)).toThrow('COMPANION_SPLIT_VERSION_INVALID');

    const v17Missing = defaultState();
    delete v17Missing.companionGames;
    expect(() => validateStoredCollections(v17Missing as unknown as Record<string, unknown>)).toThrow(
      /missing companionGames/,
    );

    // Broken invariant: duplicate active (companionId, gameId)
    const migrated = migrateState(makeV16LegacySnapshot(), true);
    migrated.companionGames!.push({
      ...migrated.companionGames![0],
      id: 'cg_duplicate_active',
    });
    expect(verifyCompanionSplitInvariants(migrated).ok).toBe(false);
    expect(() => validateSnapshot(migrated)).toThrow('COMPANION_SPLIT_INVARIANT_FAILED');
  });
});

describe('Card 1: Multi-game projection, directory, work status, and policy validation', () => {
  it('projects one companion identity with multiple approved games across storefront and directory', () => {
    const state = migrateState(makeV16LegacySnapshot(), true);
    const noor = state.companions.find(c => c.id === 'cp_noor')!;
    const noorUser = state.users.find(u => u.id === 'u_p1')!;

    // Add a second approved game (Valorant) + a pending third game (LoL) under the same companion identity
    state.companionGames!.push(
      {
        id: 'cg_cp_noor_val',
        companionId: noor.id,
        userId: noor.userId,
        gameId: 'val',
        gameName: 'Valorant',
        status: 'APPROVED',
        approvedProfileVersion: 1,
        rank: 'Ascendant',
        role: 'Controller',
        introduction: 'Valorant ranked duo and VOD reviews.',
        coverIntro: 'Ascendant controller',
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: 'cg_cp_noor_lol',
        companionId: noor.id,
        userId: noor.userId,
        gameId: 'lol',
        gameName: 'League of Legends',
        status: 'PENDING_REVIEW',
        approvedProfileVersion: 0,
        introduction: 'Pending LoL game must not leak to public storefront.',
        coverIntro: 'Pending LoL',
        createdAt: NOW,
        updatedAt: NOW,
      },
    );
    state.companionServices!.push(
      {
        id: 'svc_noor_val_1',
        companionId: noor.id,
        companionGameId: 'cg_cp_noor_val',
        userId: noor.userId,
        gameId: 'val',
        name: 'Ranked Duo',
        description: 'Ascendant controller duo',
        unit: 'hour',
        unitPrice: 120,
        listed: true,
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: 'svc_noor_val_unlisted',
        companionId: noor.id,
        companionGameId: 'cg_cp_noor_val',
        userId: noor.userId,
        gameId: 'val',
        name: 'Hidden Unlisted',
        description: 'Should not appear on storefront',
        unit: 'match',
        unitPrice: 50,
        listed: false,
        createdAt: NOW,
        updatedAt: NOW,
      },
    );

    const card = publicCompanion(noor, noorUser, state.orders, state.reviews, state.companionGames, state.companionServices)!;
    expect(card.gameIds).toEqual(['pubg', 'val']);
    expect(card.games).toHaveLength(2);
    expect(card.games![1]).toMatchObject({
      gameId: 'val',
      gameName: 'Valorant',
      gamePreferences: { rank: 'Ascendant', role: 'Controller' },
    });
    expect(card.games![1].services.map(s => s.id)).toEqual(['svc_noor_val_1']);

    // Public bookableServices excludes unlisted services and unapproved games
    expect(bookableServices(noor, card.gameName, state.companionGames, state.companionServices)).toEqual([
      { id: 'cp_noor', name: 'PUBG Mobile', unitPrice: 15, unit: 'match' },
      { id: 'svc_noor_val_1', name: 'Ranked Duo', unitPrice: 120, unit: 'hour' },
    ]);

    // Directory counts Noor online in BOTH pubg and val, and NOT in pending lol
    const dir = gameDirectory(state.companions, state.users, state.companionGames, state.companionServices);
    expect(dir.find(g => g.id === 'pubg')?.onlineCompanions).toBe(1);
    expect(dir.find(g => g.id === 'val')?.onlineCompanions).toBe(1);
    expect(dir.find(g => g.id === 'lol')?.onlineCompanions).toBe(0);

    // Card 0 contract DTOs parse cleanly
    const center = buildPlayerCenterEntry(state, noorUser.id);
    expect(PlayerCenterEntrySchema.safeParse(center).success).toBe(true);
    expect(center).toMatchObject({
      eligibilityStatus: 'APPROVED',
      playerId: 'cp_noor',
      workStatus: 'ONLINE',
      approvedGameCount: 2,
      listedServiceCount: 2,
    });
    const summaries = buildPlayerGameSummaries(state, noor.id, 'ar');
    expect(summaries).toHaveLength(3);
    for (const summary of summaries) {
      expect(PlayerGameSummarySchema.safeParse(summary).success).toBe(true);
    }

    // Both billing units share inclusive default bounds and voice greeting is optional
    const policy = resolveGamePolicy('val', 'ar', state.gamePolicies, 2)!;
    expect(PlayerGamePolicySchema.safeParse(policy).success).toBe(true);
    expect(policy.voiceGreetingRequired).toBe(false);
    for (const unit of ['hour', 'match'] as const) {
      expect(validateServicePriceAgainstPolicy(policy, unit, 4).ok).toBe(false);
      expect(validateServicePriceAgainstPolicy(policy, unit, 5).ok).toBe(true);
      expect(validateServicePriceAgainstPolicy(policy, unit, 60).ok).toBe(true);
      expect(validateServicePriceAgainstPolicy(policy, unit, 61).ok).toBe(false);
    }

    // Suspending companion hides from storefront and blocks going online
    noor.suspended = true;
    noor.suspendedReason = 'Policy violation';
    expect(publicCompanion(noor, noorUser, state.orders, state.reviews, state.companionGames, state.companionServices)).toBeNull();
    expect(canPlayerGoOnline(state, noorUser, noor).ok).toBe(false);
    expect(buildPlayerCenterEntry(state, noorUser.id).eligibilityStatus).toBe('SUSPENDED');
  });
});
