import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { isolatedApp } from '../helpers/isolatedApp.js';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';
import { previousRiyadhWeekBounds, riyadhWeekBounds } from '../../shared/companionLevelRules.js';

describe.sequential('companion level & task center backend integration', () => {
  let app: Awaited<ReturnType<typeof isolatedApp>>;
  let admin: string;
  let buyer: string;
  let pubg: string;
  let fc: string;

  const call = async (method: string, route: string, token?: string, data?: object) => {
    const response = await fetch(app.origin + route, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(data ? { body: JSON.stringify(data) } : {}),
    });
    return { status: response.status, body: response.status === 204 ? null : await response.json() };
  };

  const login = async (account: string) => {
    const result = await call('POST', '/api/auth/login', undefined, {
      email: `${account}@local.le3eb.invalid`,
      password: LOCAL_SEED_PASSWORD,
    });
    expect(result.status).toBe(200);
    return result.body.token as string;
  };

  beforeAll(async () => {
    app = await isolatedApp({ startupTimeoutMs: 45_000 });
    [admin, buyer, pubg, fc] = await Promise.all(['admin', 'buyer1', 'pubg', 'fc'].map(login));

    // Fund buyer with coins for gift + order testing
    const policy = (await call('GET', '/api/money/policy')).body;
    const packages = (await call('GET', '/api/recharge/packages')).body as { id: string; coins: number }[];
    const pkg = [...packages].sort((a, b) => b.coins - a.coins)[0];
    const created = await call('POST', '/api/recharge/create', buyer, {
      packageId: pkg.id,
      paymentMethod: 'GOOGLE_PAY',
      policyId: policy.policyId,
    });
    expect(created.status).toBe(200);
    const verified = await call('POST', '/api/recharge/verify', buyer, {
      orderId: created.body.id,
      transactionId: `lvl-bal-${randomUUID()}`,
      receipt: 'sandbox-ok',
      status: 'SUCCESS',
    });
    expect(verified.body.status).toBe('SUCCESS');
  }, 90_000);

  afterAll(async () => {
    if (app) await app.stop();
  }, 20_000);

  it('enforces strict owner-companion-only privacy (401/403) and never leaks companion level on public/buyer endpoints', async () => {
    const privateRoutes = [
      '/api/companions/me/level',
      '/api/companions/me/level/breakdown',
      '/api/companions/me/level/estimate',
      '/api/companions/me/tasks',
      '/api/companions/local_cp_pubg/level',
      '/api/companions/local_cp_pubg/level/breakdown',
      '/api/companions/local_cp_pubg/level/estimate',
      '/api/companions/local_cp_pubg/tasks',
    ];

    for (const route of privateRoutes) {
      expect((await call('GET', route)).status).toBe(401);
      expect((await call('GET', route, buyer)).status).toBe(403);
      expect((await call('GET', route, admin)).status).toBe(403);
    }

    // Another companion (fc) cannot view pubg's level/tasks/breakdown/estimate
    for (const suffix of ['level', 'level/breakdown', 'level/estimate', 'tasks']) {
      expect((await call('GET', `/api/companions/local_cp_pubg/${suffix}`, fc)).status).toBe(403);
    }

    // Owner companion (pubg) can read all 4 endpoints via both /me and own companionId
    const myLevel = await call('GET', '/api/companions/me/level', pubg);
    expect(myLevel.status).toBe(200);
    expect(myLevel.body).toMatchObject({
      companionId: 'local_cp_pubg',
      isRanked: false,
      level: 1,
      exposure: { pool: 'NORMAL', multiplier: 1, isUnrankedDefault: true },
    });
    expect((await call('GET', '/api/companions/local_cp_pubg/level', pubg)).status).toBe(200);

    // Public / buyer-facing endpoints must NEVER leak companion level or score fields
    const forbiddenKeys = ['level', 'levelLabel', 'companionLevel', 'weeklyPointsBreakdown', 'weeklyStats', 'justLeveledUpThisWeek'];
    const publicList = await call('GET', '/api/companions', buyer);
    expect(publicList.status).toBe(200);
    for (const row of publicList.body as Record<string, unknown>[]) {
      for (const key of forbiddenKeys) expect(row).not.toHaveProperty(key);
    }
    const publicDetail = await call('GET', '/api/companions/local_cp_pubg', buyer);
    expect(publicDetail.status).toBe(200);
    for (const key of forbiddenKeys) expect(publicDetail.body).not.toHaveProperty(key);

    const rankings = await call('GET', '/api/companions/rankings', buyer);
    expect(rankings.status).toBe(200);
    for (const row of rankings.body as Record<string, unknown>[]) {
      for (const key of forbiddenKeys) expect(row).not.toHaveProperty(key);
    }
  });

  it('tracks login days, deleted posts without clawback, excludes gifts and refunds, and computes live tasks & estimates', async () => {
    // 1. Companion already logged in during beforeAll -> loginDays === 1 (+3 pts)
    const tasksBefore = await call('GET', '/api/companions/me/tasks', pubg);
    expect(tasksBefore.status).toBe(200);
    expect(tasksBefore.body.giftIncomeCountsForPoints).toBe(false);
    expect(tasksBefore.body.stats.loginDays).toBe(1);
    expect(tasksBefore.body.tasks.find((t: { id: string }) => t.id === 'login').earnedPts).toBe(3);

    // 2. Companion publishes a post, then deletes it -> points must NOT be retroactively deducted!
    const postForm = new FormData();
    postForm.set('metadata', JSON.stringify({
      clientId: randomUUID(),
      content: 'Looking for PUBG duo tonight!',
      gameId: 'pubg',
    }));
    const createdPostRes = await fetch(app.origin + '/api/community/posts', {
      method: 'POST',
      headers: { Authorization: `Bearer ${pubg}` },
      body: postForm,
    });
    expect(createdPostRes.status).toBe(201);
    const createdPostBody = await createdPostRes.json() as { id: string };
    const deletedPost = await call('DELETE', `/api/community/posts/${createdPostBody.id}`, pubg);
    expect([200, 204]).toContain(deletedPost.status);

    const afterPostDelete = await call('GET', '/api/companions/me/tasks', pubg);
    expect(afterPostDelete.body.stats.postDays).toBe(1);
    expect(afterPostDelete.body.tasks.find((t: { id: string }) => t.id === 'post').earnedPts).toBe(5);

    // 3. Buyer sends a gift -> gift income MUST NOT count toward revenue points!
    const catalog = (await call('GET', '/api/gifts/catalog')).body as { id: string; price: number }[];
    const giftItem = catalog[0];
    const sentGift = await call('POST', '/api/gifts/send', buyer, {
      requestId: randomUUID(),
      companionId: 'local_cp_pubg',
      giftId: giftItem.id,
      quantity: 5,
      unitPrice: giftItem.price,
    });
    expect(sentGift.status).toBe(201);

    const afterGift = await call('GET', '/api/companions/me/tasks', pubg);
    expect(afterGift.body.stats.qualifyingOrderDiamonds).toBe(0);
    expect(afterGift.body.tasks.find((t: { id: string }) => t.id === 'revenue').earnedPts).toBe(0);

    // 4. Buyer places order -> companion accepts quickly (<5min) -> starts -> buyer completes -> leaves 5-star review
    const order = await call('POST', '/api/orders', buyer, { companionId: 'local_cp_pubg', quantity: 2 });
    expect(order.status).toBe(201);
    expect((await call('POST', `/api/orders/${order.body.id}/accept`, pubg)).status).toBe(200);
    expect((await call('POST', `/api/orders/${order.body.id}/start`, pubg)).status).toBe(200);
    expect((await call('POST', `/api/orders/${order.body.id}/start`, buyer)).status).toBe(200);
    expect((await call('POST', `/api/orders/${order.body.id}/complete`, buyer)).status).toBe(200);
    expect((await call('POST', '/api/reviews', buyer, { orderId: order.body.id, rating: 5, content: 'Awesome teammate!' })).status).toBe(201);

    // 5. Buyer places a second order and immediately cancels (<5min before companion response) -> excluded from accept denominator & revenue
    const quickCancel = await call('POST', '/api/orders', buyer, { companionId: 'local_cp_pubg', quantity: 1 });
    expect(quickCancel.status).toBe(201);
    expect((await call('POST', `/api/orders/${quickCancel.body.id}/cancel`, buyer)).status).toBe(200);

    const tasksAfter = await call('GET', '/api/companions/me/tasks', pubg);
    expect(tasksAfter.body.stats).toMatchObject({
      loginDays: 1,
      postDays: 1,
      acceptTimelyCount: 1,
      acceptTotalCount: 1,
      acceptanceRate: 1,
      newUsersServed: 1,
      repeatUsersServed: 0,
      totalStars: 5,
      qualifyingOrderCount: 1,
    });
    expect(tasksAfter.body.stats.qualifyingOrderDiamonds).toBe(order.body.settlementDiamonds);

    const estimate = await call('GET', '/api/companions/me/level/estimate', pubg);
    expect(estimate.status).toBe(200);
    expect(estimate.body.projectedScore).toBe(tasksAfter.body.totalEarned);
    expect(estimate.body.projectedDecay).toBe(0);
    expect(estimate.body.projectedPenalty).toBe(0);
  });

  it('settles completed weeks idempotently via admin endpoint and ranks by real stored level (not price) with fair unranked default', async () => {
    // Non-admin cannot invoke settlement
    expect((await call('POST', '/api/admin/companion-levels/settle', pubg, {})).status).toBe(403);
    expect((await call('POST', '/api/admin/companion-levels/settle', buyer, {})).status).toBe(403);

    // Seed a completed previous week with activity, plus stored L6 for low-priced pubg vs L1 for high-priced fc
    const prevWeek = previousRiyadhWeekBounds(Date.now());
    await app.restart({}, () => {
      const file = path.join(app.root, 'backend/data/storage.json');
      const state = JSON.parse(readFileSync(file, 'utf8'));
      // Anchor launch cutoff to prevWeek so prevWeek is the first post-launch completed week
      state.companionLevelConfigs = [{ id: 'default', launchedAt: prevWeek.weekStartAt, createdAt: prevWeek.weekStartAt, updatedAt: prevWeek.weekStartAt }];
      const pubgCp = state.companions.find((c: { id: string }) => c.id === 'local_cp_pubg');
      const fcCp = state.companions.find((c: { id: string }) => c.id === 'local_cp_fc');
      // Deliberately give L1-destined fc a MUCH higher price ($55) and L6-destined pubg a low price ($6)
      pubgCp.hourlyRate = 6;
      pubgCp.availability = 'ONLINE';
      pubgCp.firstApprovedAt = prevWeek.weekStartAt - 86_400_000;
      fcCp.hourlyRate = 55;
      fcCp.availability = 'ONLINE';
      fcCp.firstApprovedAt = prevWeek.weekStartAt - 86_400_000;

      // Give pubg high qualifying revenue in prevWeek to push them to L6 (3000+ pts = 60,000+ diamonds)
      state.orders.push({
        id: 'ord_prev_pubg_big',
        userId: state.users.find((u: { email: string }) => u.email === 'buyer2@local.le3eb.invalid').id,
        companionId: 'local_cp_pubg',
        serviceName: 'PUBG Mobile',
        quantity: 1,
        unitPrice: 60000,
        totalPrice: 60000,
        settlementDiamonds: 60000,
        status: 'COMPLETED',
        fundingStatus: 'SPENT',
        settlementDone: true,
        createdAt: prevWeek.weekStartAt + 10_000,
        acceptedAt: prevWeek.weekStartAt + 20_000,
        completedAt: prevWeek.weekStartAt + 50_000,
      });
      // Keep a third companion unranked by removing any level record later (or check before/after)
      writeFileSync(file, JSON.stringify(state, null, 2));
    });

    // Re-login after restart
    [admin, buyer, pubg, fc] = await Promise.all(['admin', 'buyer1', 'pubg', 'fc'].map(login));

    const firstSettle = await call('POST', '/api/admin/companion-levels/settle', admin, { weekKey: prevWeek.weekKey });
    expect(firstSettle.status).toBe(200);
    expect(firstSettle.body).toMatchObject({
      weekKey: prevWeek.weekKey,
      status: 'COMPLETED',
      alreadyCompleted: false,
    });
    expect(firstSettle.body.processedCount).toBeGreaterThanOrEqual(2);

    // Re-running settlement for the same week is idempotent (zero double-counting!)
    const secondSettle = await call('POST', '/api/admin/companion-levels/settle', admin, { weekKey: prevWeek.weekKey });
    expect(secondSettle.status).toBe(200);
    expect(secondSettle.body).toMatchObject({
      weekKey: prevWeek.weekKey,
      status: 'COMPLETED',
      alreadyCompleted: true,
      processedCount: 0,
    });

    // Verify pubg is L6 (score >= 3000) and fc is L1 (score 0)
    const pubgLevel = await call('GET', '/api/companions/me/level', pubg);
    expect(pubgLevel.body.level).toBe(6);
    expect(pubgLevel.body.isRanked).toBe(true);
    expect(pubgLevel.body.lastSettledWeekKey).toBe(prevWeek.weekKey);

    const pubgBreakdown = await call('GET', `/api/companions/me/level/breakdown?weekKey=${prevWeek.weekKey}`, pubg);
    expect(pubgBreakdown.status).toBe(200);
    expect(pubgBreakdown.body.history).toHaveLength(1);
    expect(pubgBreakdown.body.history[0].newLevel).toBe(6);

    const fcLevel = await call('GET', '/api/companions/me/level', fc);
    expect(fcLevel.body.level).toBe(1);

    // Verify recommendation ranking uses REAL stored level (L6 low-price pubg outranks L1 high-price fc!)
    const rankings = await call('GET', '/api/companions/rankings?limit=20', buyer);
    expect(rankings.status).toBe(200);
    const list = rankings.body as Array<{ companionId: string; rank: number; poolTag: string; scoreBreakdown: { quality: number } }>;
    const pubgRank = list.find(r => r.companionId === 'local_cp_pubg');
    const fcRank = list.find(r => r.companionId === 'local_cp_fc');
    expect(pubgRank).toBeDefined();
    expect(fcRank).toBeDefined();
    expect(pubgRank!.poolTag).toBe('HIGH_PERFORMING');
    expect(fcRank!.poolTag).toBe('NEW');
    expect(pubgRank!.rank).toBeLessThan(fcRank!.rank);
    // scoreBreakdown.quality must NOT leak the raw L6 multiplier (1.35)
    expect(pubgRank!.scoreBreakdown.quality).toBeLessThanOrEqual(1);
  }, 90_000);

  it('enforces 409 chronological order on manual settle and catches up missed weeks automatically on startup', async () => {
    const prevWeek = previousRiyadhWeekBounds(Date.now());
    const olderWeek = riyadhWeekBounds(prevWeek.weekStartAt - 1);

    // Seed 2 missed post-launchedAt completed weeks (olderWeek and prevWeek) with NO run records
    await app.restart({ SETTLEMENT_CRON_DISABLED: 'true' }, () => {
      const file = path.join(app.root, 'backend/data/storage.json');
      const state = JSON.parse(readFileSync(file, 'utf8'));
      state.companionLevels = [];
      state.companionLevelSettlements = [];
      state.companionSettlementRuns = [];
      state.companionLevelConfigs = [{
        id: 'default',
        launchedAt: olderWeek.weekStartAt,
        createdAt: olderWeek.weekStartAt,
        updatedAt: olderWeek.weekStartAt,
      }];
      writeFileSync(file, JSON.stringify(state, null, 2));
    });
    [admin] = await Promise.all(['admin'].map(login));

    // Manual settle of prevWeek while olderWeek is still unsettled -> 409 SETTLEMENT_OUT_OF_ORDER
    const tooEarly = await call('POST', '/api/admin/companion-levels/settle', admin, { weekKey: prevWeek.weekKey });
    expect(tooEarly.status).toBe(409);
    expect(tooEarly.body.error.code).toBe('SETTLEMENT_OUT_OF_ORDER');
    expect(tooEarly.body.error.message).toContain(olderWeek.weekKey);

    // Restart with cron/catch-up enabled -> server catches up BOTH olderWeek and prevWeek chronologically on startup
    await app.restart({ SETTLEMENT_CRON_DISABLED: 'false' });
    [admin, pubg] = await Promise.all(['admin', 'pubg'].map(login));

    // Wait briefly for async startup catch-up to complete
    let settledKeys: string[] = [];
    for (let i = 0; i < 30; i += 1) {
      const breakdown = await call('GET', '/api/companions/me/level/breakdown', pubg);
      settledKeys = (breakdown.body.history as Array<{ weekKey: string }>).map(h => h.weekKey);
      if (settledKeys.includes(olderWeek.weekKey) && settledKeys.includes(prevWeek.weekKey)) break;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    expect(settledKeys).toContain(olderWeek.weekKey);
    expect(settledKeys).toContain(prevWeek.weekKey);

    // Manual settle of olderWeek AFTER prevWeek is already COMPLETED -> 409 SETTLEMENT_OUT_OF_ORDER
    const tooLate = await call('POST', '/api/admin/companion-levels/settle', admin, { weekKey: olderWeek.weekKey });
    expect(tooLate.status).toBe(409);
    expect(tooLate.body.error.code).toBe('SETTLEMENT_OUT_OF_ORDER');
    expect(tooLate.body.error.message).toContain(prevWeek.weekKey);
  }, 90_000);
});
