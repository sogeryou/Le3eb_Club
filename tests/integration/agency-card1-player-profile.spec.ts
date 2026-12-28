import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  PLAYER_APPLICATION_ERROR_CODES,
  PLAYER_IDEMPOTENCY_HEADER,
  PlayerCenterEntrySchema,
  PlayerGamePolicySchema,
  PlayerGameSummarySchema,
  PlayerServiceCreateResponseSchema,
} from '../../shared/playerApplications.js';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';
import { isolatedApp, type IsolatedApp } from '../helpers/isolatedApp.js';

describe('Agency Card 1: multi-game companion profile split, storage migration & J05 service policies', () => {
  let app: IsolatedApp;
  let admin: string;
  let player: string;
  let buyer: string;
  let legacyOrderSnapshot: Record<string, unknown>;

  const login = async (email: string) => {
    const res = await fetch(`${app.origin}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: LOCAL_SEED_PASSWORD }),
    });
    expect(res.status).toBe(200);
    return (await res.json()).token as string;
  };

  const call = async (
    method: string,
    route: string,
    token?: string,
    body?: unknown,
    extraHeaders: Record<string, string> = {},
  ) => {
    const res = await fetch(app.origin + route, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...extraHeaders,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  };

  beforeAll(async () => {
    app = await isolatedApp({ seeded: true });
    admin = await login('admin@local.le3eb.invalid');
    player = await login('pubg@local.le3eb.invalid');
    buyer = await login('buyer1@local.le3eb.invalid');

    // Fund buyer wallet cleanly via sandbox recharge
    const policy = (await call('GET', '/api/money/policy')).body;
    const packages = (await call('GET', '/api/recharge/packages')).body as { id: string; coins: number }[];
    const largest = [...packages].sort((a, b) => b.coins - a.coins)[0];
    const created = await call('POST', '/api/recharge/create', buyer, {
      packageId: largest.id,
      paymentMethod: 'GOOGLE_PAY',
      policyId: policy.policyId,
    });
    expect(created.status).toBe(200);
    const verified = await call('POST', '/api/recharge/verify', buyer, {
      orderId: created.body.id,
      transactionId: 'card1-integration-balance',
      receipt: 'sandbox-ok',
      status: 'SUCCESS',
    });
    expect(verified.body.status).toBe('SUCCESS');

    // Place a historical order before simulating a v16 -> v17 restart migration
    const histOrder = await call('POST', '/api/orders', buyer, {
      companionId: 'local_cp_pubg',
      quantity: 1,
      requestId: 'card1-legacy-order-1',
    });
    expect(histOrder.status).toBe(201);
    expect((await call('POST', `/api/orders/${histOrder.body.id}/cancel`, buyer)).status).toBe(200);

    // Rewrite disk file back to v16 (stripping v17 split collections and order.gameId/serviceId) and restart to test live v16 -> v17 migration!
    await app.restart({}, () => {
      const file = path.join(app.root, 'backend/data/storage.json');
      const state = JSON.parse(readFileSync(file, 'utf8'));
      state.schemaVersion = 16;
      delete state.companionGames;
      delete state.companionServices;
      delete state.gamePolicies;
      delete state.playerIdempotencyRecords;
      const ord = state.orders.find((o: { id: string }) => o.id === histOrder.body.id);
      delete ord.gameId;
      delete ord.serviceId;
      legacyOrderSnapshot = structuredClone(ord);
      writeFileSync(file, JSON.stringify(state, null, 2));
    });
  }, 90_000);

  afterAll(async () => {
    if (app) await app.stop();
  }, 20_000);

  it('migrates v16 companions to v17 on startup while keeping historical orders byte-for-byte untouched', async () => {
    const state = app.state();
    expect(state.schemaVersion).toBe(17);
    expect(state.companionGames.length).toBeGreaterThanOrEqual(3);
    expect(state.companionServices.length).toBeGreaterThanOrEqual(3);

    // Historical order is untouched by v16 -> v17 migration
    const persistedHist = state.orders.find((o: { id: string }) => o.id === legacyOrderSnapshot.id);
    expect(persistedHist).toEqual(legacyOrderSnapshot);

    const center = await call('GET', '/api/player/me/center', player);
    expect(center.status).toBe(200);
    expect(PlayerCenterEntrySchema.safeParse(center.body).success).toBe(true);
    expect(center.body).toMatchObject({
      eligibilityStatus: 'APPROVED',
      playerId: 'local_cp_pubg',
      workStatus: 'ONLINE',
      approvedGameCount: 1,
      listedServiceCount: 1,
    });

    const myGames = await call('GET', '/api/player/me/games', player);
    expect(myGames.status).toBe(200);
    expect(myGames.body.games).toHaveLength(1);
    expect(PlayerGameSummarySchema.safeParse(myGames.body.games[0]).success).toBe(true);
    expect(myGames.body.games[0]).toMatchObject({
      gameId: 'pubg',
      status: 'APPROVED',
      maxServicesPerGame: 1,
    });
  });

  it('enforces J05 per-game service limits, idempotency, policy version checks, unlisted slot counting, and no level price cap', async () => {
    // 1. Default policy cap = 1, already used 1/1
    const pol1 = await call('GET', '/api/player/games/pubg/policy', player);
    expect(pol1.status).toBe(200);
    expect(PlayerGamePolicySchema.safeParse(pol1.body).success).toBe(true);
    expect(pol1.body).toMatchObject({
      gameId: 'pubg',
      policyVersion: 'pol_v1',
      voiceGreetingRequired: false,
      maxServicesPerGame: 1,
      usedServiceCount: 1,
      remainingServiceSlots: 0,
    });

    // Missing Idempotency-Key -> 422
    const noKey = await call('POST', '/api/player/games/pubg/services', player, {
      name: 'Second Service',
      description: 'Blocked without key',
      unit: 'hour',
      unitPrice: 5,
      policyVersion: 'pol_v1',
    });
    expect(noKey.status).toBe(422);
    expect(noKey.body.error.code).toBe(PLAYER_APPLICATION_ERROR_CODES.IDEMPOTENCY_KEY_REQUIRED);

    // Limit reached at 1/1 -> 409 PLAYER_SERVICE_LIMIT_REACHED
    const capped = await call(
      'POST',
      '/api/player/games/pubg/services',
      player,
      {
        name: 'Ranked Squad',
        description: 'High elo carry',
        unit: 'hour',
        unitPrice: 60,
        policyVersion: 'pol_v1',
      },
      { [PLAYER_IDEMPOTENCY_HEADER]: 'card1-cap-attempt-01' },
    );
    expect(capped.status).toBe(409);
    expect(capped.body.error.code).toBe(PLAYER_APPLICATION_ERROR_CODES.SERVICE_LIMIT_REACHED);

    // 2. Unlisting the sole listed service auto-switches workStatus to OFFLINE AND still occupies the slot!
    const unlist = await call(
      'PATCH',
      '/api/player/services/local_cp_pubg',
      player,
      { listed: false },
      { [PLAYER_IDEMPOTENCY_HEADER]: 'card1-unlist-sole-01' },
    );
    expect(unlist.status).toBe(200);
    expect(unlist.body).toMatchObject({ service: { listed: false }, workStatus: 'OFFLINE' });

    // Cannot go ONLINE while 0 listed services exist
    const blockedOnline = await call(
      'PATCH',
      '/api/player/me/work-status',
      player,
      { workStatus: 'ONLINE' },
      { [PLAYER_IDEMPOTENCY_HEADER]: 'card1-online-blocked-01' },
    );
    expect(blockedOnline.status).toBe(409);
    expect(blockedOnline.body.error.code).toBe(PLAYER_APPLICATION_ERROR_CODES.WORK_STATUS_BLOCKED);

    // Unlisted service STILL occupies the slot (1/1)
    const polUnlisted = await call('GET', '/api/player/games/pubg/policy', player);
    expect(polUnlisted.body).toMatchObject({ usedServiceCount: 1, remainingServiceSlots: 0 });

    // Re-listing does NOT auto-switch back to ONLINE
    const relist = await call(
      'PATCH',
      '/api/player/services/local_cp_pubg',
      player,
      { listed: true },
      { [PLAYER_IDEMPOTENCY_HEADER]: 'card1-relist-sole-01' },
    );
    expect(relist.status).toBe(200);
    expect(relist.body).toMatchObject({ service: { listed: true }, workStatus: 'OFFLINE' });

    // Manually go back ONLINE
    const backOnline = await call(
      'PATCH',
      '/api/player/me/work-status',
      player,
      { workStatus: 'ONLINE' },
      { [PLAYER_IDEMPOTENCY_HEADER]: 'card1-online-ok-01' },
    );
    expect(backOnline.status).toBe(200);
    expect(backOnline.body.workStatus).toBe('ONLINE');

    // 3. Cannot delete the last active service (PC-27 -> 409 PLAYER_LAST_SERVICE_REQUIRED)
    const delLast = await call('DELETE', '/api/player/services/local_cp_pubg', player, undefined, {
      [PLAYER_IDEMPOTENCY_HEADER]: 'card1-del-last-01',
    });
    expect(delLast.status).toBe(409);
    expect(delLast.body.error.code).toBe(PLAYER_APPLICATION_ERROR_CODES.LAST_SERVICE_REQUIRED);

    // 4. Admin raises PUBG maxServicesPerGame to 2 -> policyVersion becomes pol_v2
    const raisePolicy = await call('PATCH', '/api/admin/game-policies/pubg', admin, {
      maxServicesPerGame: 2,
      priceRanges: [
        { unit: 'hour', minCoins: 5, maxCoins: 60, enabled: true },
        { unit: 'match', minCoins: 5, maxCoins: 140, enabled: true },
      ],
      reason: 'Raise PUBG service limit to 2 and match price ceiling to 140',
    });
    expect(raisePolicy.status).toBe(200);
    expect(raisePolicy.body).toMatchObject({ gameId: 'pubg', policyVersion: 'pol_v2', maxServicesPerGame: 2 });

    // Stale policyVersion pol_v1 -> 409 PLAYER_POLICY_VERSION_STALE
    const stalePol = await call(
      'POST',
      '/api/player/games/pubg/services',
      player,
      {
        name: 'Ace Duo',
        description: 'Calm comms and macro coaching',
        unit: 'match',
        unitPrice: 120,
        policyVersion: 'pol_v1',
      },
      { [PLAYER_IDEMPOTENCY_HEADER]: 'card1-stale-pol-01' },
    );
    expect(stalePol.status).toBe(409);
    expect(stalePol.body.error.code).toBe(PLAYER_APPLICATION_ERROR_CODES.POLICY_VERSION_STALE);

    // Valid pol_v2 with price 120 Coins (above legacy level cap of 60!) succeeds
    const createPayload = {
      name: 'Ace Duo',
      description: 'Calm comms and macro coaching',
      unit: 'match',
      unitPrice: 120,
      policyVersion: 'pol_v2',
    };
    const createdSvc = await call('POST', '/api/player/games/pubg/services', player, createPayload, {
      [PLAYER_IDEMPOTENCY_HEADER]: 'card1-create-svc-01',
    });
    expect(createdSvc.status).toBe(201);
    expect(PlayerServiceCreateResponseSchema.safeParse(createdSvc.body).success).toBe(true);
    expect(createdSvc.body).toMatchObject({
      service: { name: 'Ace Duo', unit: 'match', unitPrice: 120, listed: true },
      usedServiceCount: 2,
      maxServicesPerGame: 2,
      remainingServiceSlots: 0,
    });
    const secondServiceId = createdSvc.body.service.serviceId as string;

    // Retrying with the exact same Idempotency-Key & payload replays 201 without creating a duplicate
    const replayed = await call('POST', '/api/player/games/pubg/services', player, createPayload, {
      [PLAYER_IDEMPOTENCY_HEADER]: 'card1-create-svc-01',
    });
    expect(replayed.status).toBe(201);
    expect(replayed.body.service.serviceId).toBe(secondServiceId);

    // Reusing the same Idempotency-Key with a DIFFERENT body -> 409 IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_BODY
    const conflictKey = await call(
      'POST',
      '/api/player/games/pubg/services',
      player,
      { ...createPayload, name: 'Different Name' },
      { [PLAYER_IDEMPOTENCY_HEADER]: 'card1-create-svc-01' },
    );
    expect(conflictKey.status).toBe(409);
    expect(conflictKey.body.error.code).toBe(PLAYER_APPLICATION_ERROR_CODES.IDEMPOTENCY_CONFLICT);

    // 3rd service blocked at 2/2
    const thirdSvc = await call(
      'POST',
      '/api/player/games/pubg/services',
      player,
      { ...createPayload, name: 'Third Service' },
      { [PLAYER_IDEMPOTENCY_HEADER]: 'card1-create-svc-03' },
    );
    expect(thirdSvc.status).toBe(409);
    expect(thirdSvc.body.error.code).toBe(PLAYER_APPLICATION_ERROR_CODES.SERVICE_LIMIT_REACHED);

    // Buyer can book the 120-Coin service (verifying no legacy level-band rejection on order creation!)
    const orderAboveLegacyCap = await call('POST', '/api/orders', buyer, {
      companionId: 'local_cp_pubg',
      serviceId: secondServiceId,
      quantity: 1,
      requestId: 'card1-high-price-ord',
    });
    expect(orderAboveLegacyCap.status).toBe(201);
    expect(orderAboveLegacyCap.body).toMatchObject({
      gameId: 'pubg',
      gameName: 'PUBG Mobile',
      serviceId: secondServiceId,
      serviceName: 'Ace Duo',
      serviceUnit: 'match',
      unitPrice: 120,
      totalPrice: 120,
    });
    expect((await call('POST', `/api/orders/${orderAboveLegacyCap.body.id}/cancel`, buyer)).status).toBe(200);

    // 5. Admin lowers PUBG maxServicesPerGame back to 1 -> existing 2 services preserved (not force-deleted or unlisted)
    const lowerPolicy = await call('PATCH', '/api/admin/game-policies/pubg', admin, {
      maxServicesPerGame: 1,
      reason: 'J05 lower PUBG cap back to 1 and preserve grandfathered services',
    });
    expect(lowerPolicy.status).toBe(200);
    const polAfterLower = await call('GET', '/api/player/games/pubg/policy', player);
    expect(polAfterLower.body).toMatchObject({
      maxServicesPerGame: 1,
      usedServiceCount: 2,
      remainingServiceSlots: 0,
    });

    // Editing grandfathered service still works, and deleting it succeeds because 1 service remains
    const edited = await call(
      'PATCH',
      `/api/player/services/${secondServiceId}`,
      player,
      { unitPrice: 140 },
      { [PLAYER_IDEMPOTENCY_HEADER]: 'card1-edit-svc-01' },
    );
    expect(edited.status).toBe(200);
    expect(edited.body.service.unitPrice).toBe(140);

    // Price edit did NOT rewrite the previously created order's snapshot (still 120)
    const oldOrderDetail = await call('GET', `/api/orders/${orderAboveLegacyCap.body.id}`, buyer);
    expect(oldOrderDetail.body).toMatchObject({ unitPrice: 120, totalPrice: 120 });

    const deletedSecond = await call('DELETE', `/api/player/services/${secondServiceId}`, player, undefined, {
      [PLAYER_IDEMPOTENCY_HEADER]: 'card1-del-second-01',
    });
    expect(deletedSecond.status).toBe(200);
    expect(deletedSecond.body.deleted).toBe(true);
  });

  it('serves a multi-game companion across discovery, game filter, directory, and per-game order booking', async () => {
    // Attach a second approved game (Valorant) + service to local_cp_pubg on disk and restart
    await app.restart({}, () => {
      const file = path.join(app.root, 'backend/data/storage.json');
      const state = JSON.parse(readFileSync(file, 'utf8'));
      const now = Date.now();
      state.companionGames.push({
        id: 'cg_local_cp_pubg_val',
        companionId: 'local_cp_pubg',
        userId: 'local_player_pubg',
        gameId: 'val',
        gameName: 'Valorant',
        status: 'APPROVED',
        approvedProfileVersion: 1,
        rank: 'Immortal',
        role: 'Duelist',
        introduction: 'Immortal Valorant duo sessions.',
        coverIntro: 'Immortal duelist',
        createdAt: now,
        updatedAt: now,
      });
      state.companionServices.push({
        id: 'svc_pubg_player_val_1',
        companionId: 'local_cp_pubg',
        companionGameId: 'cg_local_cp_pubg_val',
        userId: 'local_player_pubg',
        gameId: 'val',
        name: 'Valorant Ranked Duo',
        description: 'Fast comms ranked duo',
        unit: 'hour',
        unitPrice: 60,
        listed: true,
        createdAt: now,
        updatedAt: now,
      });
      writeFileSync(file, JSON.stringify(state, null, 2));
    });

    // Directory counts local_cp_pubg online in BOTH pubg and val
    const games = await call('GET', '/api/games', buyer);
    expect(games.status).toBe(200);
    expect(games.body.find((g: { id: string }) => g.id === 'pubg')?.onlineCompanions).toBe(1);
    expect(games.body.find((g: { id: string }) => g.id === 'val')?.onlineCompanions).toBe(1);

    // Storefront ?gameId=val filter discovers the multi-game companion
    const valList = await call('GET', '/api/companions?gameId=val', buyer);
    expect(valList.status).toBe(200);
    expect(valList.body.map((c: { id: string }) => c.id)).toEqual(['local_cp_pubg']);
    expect(valList.body[0].gameIds).toEqual(['pubg', 'val']);

    // Detail endpoint includes both games & services
    const detail = await call('GET', '/api/companions/local_cp_pubg', buyer);
    expect(detail.status).toBe(200);
    expect(detail.body.games).toHaveLength(2);
    expect(detail.body.services.map((s: { id: string }) => s.id)).toEqual(
      expect.arrayContaining(['local_cp_pubg', 'svc_pubg_player_val_1']),
    );

    // Booking the Valorant service resolves gameName='Valorant', gameId='val', unitPrice=60
    // An explicit paused service must never fall back to another game, even for
    // migrated defaults whose serviceId happens to be the companion id.
    const primary = '/api/player/services/local_cp_pubg';
    const pause = await call('PATCH', primary, player, { listed: false }, { [PLAYER_IDEMPOTENCY_HEADER]: 'pause-pubg-only' });
    expect(pause.body.workStatus).toBe('ONLINE');
    const count = app.state().orders.length;
    const blocked = await call('POST', '/api/orders', buyer, {
      companionId: 'local_cp_pubg', serviceId: 'local_cp_pubg', quantity: 1,
    });
    expect(blocked).toMatchObject({ status: 409, body: { error: { code: 'ORDER_SERVICE_UNAVAILABLE' } } });
    expect(app.state().orders).toHaveLength(count);
    expect((await call('PATCH', primary, player, { listed: true }, { [PLAYER_IDEMPOTENCY_HEADER]: 'relist-pubg-only' })).status).toBe(200);

    const valOrder = await call('POST', '/api/orders', buyer, {
      companionId: 'local_cp_pubg',
      serviceId: 'svc_pubg_player_val_1',
      quantity: 2,
      requestId: 'card1-val-order-1',
    });
    expect(valOrder.status).toBe(201);
    expect(valOrder.body).toMatchObject({
      companionId: 'local_cp_pubg',
      gameId: 'val',
      gameName: 'Valorant',
      serviceId: 'svc_pubg_player_val_1',
      serviceName: 'Valorant Ranked Duo',
      serviceUnit: 'hour',
      unitPrice: 60,
      totalPrice: 120,
    });
    expect((await call('POST', `/api/orders/${valOrder.body.id}/cancel`, buyer)).status).toBe(200);

    // Removing the second game (Valorant) succeeds because PUBG still has an active service,
    // then removing the last remaining game (PUBG) is blocked with 409 PLAYER_LAST_SERVICE_REQUIRED
    const removeVal = await call('DELETE', '/api/player/games/val', player, undefined, {
      [PLAYER_IDEMPOTENCY_HEADER]: 'card1-remove-val-01',
    });
    expect(removeVal.status).toBe(200);
    expect(removeVal.body.removed).toBe(true);

    const removeLastGame = await call('DELETE', '/api/player/games/pubg', player, undefined, {
      [PLAYER_IDEMPOTENCY_HEADER]: 'card1-remove-pubg-01',
    });
    expect(removeLastGame.status).toBe(409);
    expect(removeLastGame.body.error.code).toBe(PLAYER_APPLICATION_ERROR_CODES.LAST_SERVICE_REQUIRED);
  });

  it('isolates owners and games, serializes slot races and never deletes the last retained service', async () => {
    const other = await login('fc@local.le3eb.invalid');
    const createPath = '/api/player/games/pubg/services';
    const root = '/api/player/services/';
    const key = (name: string) => ({ [PLAYER_IDEMPOTENCY_HEADER]: 'service-guard-' + name });
    const policy = await call('PATCH', '/api/admin/game-policies/pubg', admin, {
      maxServicesPerGame: 2, reason: 'Exercise competing service writes',
    });
    const input = { name: 'Duo session', description: 'Ranked duo session', unit: 'hour', unitPrice: 10,
      policyVersion: policy.body.policyVersion };
    const create = (name: string) => call('POST', createPath, player, input, key(name));
    const first = 'local_cp_pubg';
    const patch = (id: string, token: string, body: object, name: string) => call('PATCH', root + id, token, body, key(name));
    const remove = (id: string, token: string, name: string) => call('DELETE', root + id, token, undefined, key(name));
    expect((await call('POST', createPath, undefined, input, key('anonymous'))).status).toBe(401);
    expect((await call('POST', createPath, other, input, key('foreign-game'))).status).toBe(404);
    expect((await patch(first, other, { listed: false }, 'foreign-edit')).status).toBe(404);
    expect((await remove(first, other, 'foreign-delete')).status).toBe(404);
    expect((await patch(first, player, { gameId: 'val', listed: false }, 'move')).status).toBe(422);
    expect((await call('POST', createPath, player, { ...input, userId: 'another' }, key('spoof'))).status).toBe(422);
    const race = await Promise.all([create('create-a'), create('create-b')]);
    expect(race.map(r => r.status).sort()).toEqual([201, 409]);
    expect(race.find(r => r.status === 409)?.body.error.code).toBe(PLAYER_APPLICATION_ERROR_CODES.SERVICE_LIMIT_REACHED);
    const second = race.find(r => r.status === 201)!.body.service.serviceId;
    const retries = await Promise.all([1, 2].map(() => patch(second, player, { listed: false }, 'pause')));
    expect(retries[0]).toEqual(retries[1]);
    expect(retries[0].body.service.listed).toBe(false);
    expect((await create('paused-still-counts')).status).toBe(409);
    const deleted = await Promise.all([remove(first, player, 'del-a'), remove(second, player, 'del-b')]);
    expect(deleted.map(r => r.status).sort()).toEqual([200, 409]);
    expect(deleted.find(r => r.status === 409)?.body.error.code).toBe(PLAYER_APPLICATION_ERROR_CODES.LAST_SERVICE_REQUIRED);
    const gone = deleted.find(r => r.status === 200)!.body.serviceId;
    expect((await patch(gone, player, { listed: true }, 'revive')).status).toBe(404);
    const current = await call('GET', '/api/player/games/pubg/policy', player);
    expect(current.body).toMatchObject({ usedServiceCount: 1, remainingServiceSlots: 1 });
    expect((await create('reuse-slot')).status).toBe(201);
  });
});
