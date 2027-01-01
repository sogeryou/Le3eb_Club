import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { verifyLedgerInvariants } from '../../backend/domain/assetLedger.js';
import {
  COUPON_FEATURE_UNAVAILABLE,
  COUPON_PARAMETER_UNSUPPORTED,
  type CouponGrant,
  type CouponTemplate,
} from '../../backend/routes/ops.js';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';
import { isolatedApp } from '../helpers/isolatedApp.js';

describe.sequential('disabled coupon backend endpoints (money-critical)', () => {
  let app: Awaited<ReturnType<typeof isolatedApp>>;
  let adminToken: string;
  let contentAdminToken: string;
  let buyerToken: string;
  let buyer2Token: string;

  const companionId = 'local_cp_pubg';
  const buyerId = 'local_buyer_1';
  const historicalRequestId = 'req_hist_coupon_order_1';
  const historicalPlainRequestId = 'req_hist_plain_order_1';
  const historicalTemplate: CouponTemplate = {
    id: 'ct_hist_existing',
    name: 'Legacy Launch Discount',
    type: 'FIXED',
    value: 5,
    minSpend: 10,
    validityDays: 30,
    maxIssue: 50,
    scope: 'ALL',
    createdAt: 1_700_000_000_000,
  };
  const historicalActiveGrant: CouponGrant = {
    id: 'cg_hist_active',
    templateId: historicalTemplate.id,
    userId: buyerId,
    status: 'ACTIVE',
    issuedAt: 1_700_000_000_100,
    expiresAt: Date.now() + 30 * 86_400_000,
  };
  const historicalUsedGrant: CouponGrant = {
    id: 'cg_hist_used',
    templateId: historicalTemplate.id,
    userId: buyerId,
    status: 'USED',
    issuedAt: 1_700_000_000_100,
    expiresAt: 1_702_592_000_100,
    usedAt: 1_700_000_050_000,
    orderId: 'ord_hist_with_coupon',
  };
  const historicalCouponOrder = {
    id: 'ord_hist_with_coupon',
    userId: buyerId,
    companionId,
    gameId: 'pubg',
    serviceName: 'PUBG Mobile',
    gameName: 'PUBG Mobile',
    serviceUnit: 'hour',
    quantity: 1,
    unitPrice: 15,
    totalPrice: 10,
    settlementDiamonds: 10,
    status: 'COMPLETED' as const,
    fundingStatus: 'SPENT' as const,
    createdAt: 1_700_000_050_000,
    acceptedAt: 1_700_000_060_000,
    startedAt: 1_700_000_070_000,
    completedAt: 1_700_000_100_000,
    updatedAt: 1_700_000_100_000,
    createRequestId: historicalRequestId,
    createRequestSignature: JSON.stringify([companionId, null, 1, historicalUsedGrant.id]),
  };
  const historicalPlainOrder = {
    id: 'ord_hist_plain',
    userId: buyerId,
    companionId,
    gameId: 'pubg',
    serviceName: 'PUBG Mobile',
    gameName: 'PUBG Mobile',
    serviceUnit: 'hour',
    quantity: 1,
    unitPrice: 15,
    totalPrice: 15,
    settlementDiamonds: 15,
    status: 'COMPLETED' as const,
    fundingStatus: 'SPENT' as const,
    createdAt: 1_700_000_110_000,
    acceptedAt: 1_700_000_120_000,
    startedAt: 1_700_000_130_000,
    completedAt: 1_700_000_160_000,
    updatedAt: 1_700_000_160_000,
    createRequestId: historicalPlainRequestId,
    createRequestSignature: JSON.stringify([companionId, null, 1, null]),
  };

  const call = async (method: string, path: string, token?: string, data?: object) => {
    const res = await fetch(app.origin + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(data !== undefined ? { body: JSON.stringify(data) } : {}),
    });
    const text = await res.text();
    let body: unknown = text;
    try {
      body = JSON.parse(text);
    } catch {
      // Non-JSON response (e.g., unregistered route 404).
    }
    return { status: res.status, body: body as Record<string, unknown> };
  };

  const login = async (email: string) => {
    const res = await call('POST', '/api/auth/login', undefined, { email, password: LOCAL_SEED_PASSWORD });
    expect(res.status).toBe(200);
    return String(res.body.token);
  };

  const moneySnapshot = async () => {
    const state = app.state();
    return {
      balance: (await call('GET', '/api/wallet/balance', buyerToken)).body,
      orders: state.orders,
      couponTemplates: state.couponTemplates,
      couponGrants: state.couponGrants,
      walletTransactions: state.walletTransactions,
      assetLedgerEntries: state.assetLedgerEntries,
      assetLots: state.assetLots,
      assetAllocationEdges: state.assetAllocationEdges,
    };
  };

  beforeAll(async () => {
    app = await isolatedApp();
    // Seed historical coupon templates, grants, a completed coupon order, and a completed plain order.
    await app.restart({}, () => {
      const state = app.state();
      state.couponTemplates.push(historicalTemplate);
      state.couponGrants.push(historicalActiveGrant, historicalUsedGrant);
      state.orders.push(historicalCouponOrder, historicalPlainOrder);
      writeFileSync(join(app.root, 'backend/data/storage.json'), JSON.stringify(state));
    });

    [adminToken, contentAdminToken, buyerToken, buyer2Token] = await Promise.all([
      login('admin@local.le3eb.invalid'),
      login('content-admin@local.le3eb.invalid'),
      login('buyer1@local.le3eb.invalid'),
      login('buyer2@local.le3eb.invalid'),
    ]);

    // Fund buyer1 via sandbox recharge so normal orders can succeed and balance invariants are exercised.
    const policyId = (await call('GET', '/api/money/policy', buyerToken)).body.policyId as string;
    const recharge = await call('POST', '/api/recharge/create', buyerToken, {
      policyId,
      packageId: 'usd_10',
      paymentMethod: 'GOOGLE_PAY',
    });
    expect(recharge.status).toBe(200);
    const verified = await call('POST', '/api/recharge/verify', buyerToken, {
      orderId: recharge.body.id,
      transactionId: `tx_coupon_test_${randomUUID()}`,
      receipt: 'sandbox-ok',
      status: 'SUCCESS',
    });
    expect(verified.status).toBe(200);
  }, 60_000);

  afterAll(async () => {
    await app?.stop();
  }, 10_000);

  it('keeps auth boundaries intact and allows read-only historical inspection', async () => {
    expect((await call('GET', '/api/admin/coupon-templates')).status).toBe(401);
    expect((await call('POST', '/api/admin/coupon-templates', undefined, { name: 'NoAuth' })).status).toBe(401);
    expect((await call('POST', '/api/admin/coupon-grants', undefined, { templateId: historicalTemplate.id, userId: buyerId })).status).toBe(401);

    expect((await call('POST', '/api/admin/coupon-templates', buyerToken, { name: 'Buyer' })).status).toBe(403);
    expect((await call('POST', '/api/admin/coupon-grants', contentAdminToken, { templateId: historicalTemplate.id, userId: buyerId })).status).toBe(403);

    // Read-only admin template listing still works for historical inspection.
    const templates = await call('GET', '/api/admin/coupon-templates', adminToken);
    expect(templates.status).toBe(200);
    expect(templates.body).toEqual([historicalTemplate]);

    // Historical order that used a coupon remains readable and completely unaltered.
    const orderDetail = await call('GET', `/api/orders/${historicalCouponOrder.id}`, buyerToken);
    expect(orderDetail.status).toBe(200);
    expect(orderDetail.body).toMatchObject({
      id: historicalCouponOrder.id,
      unitPrice: 15,
      totalPrice: 10,
      status: 'COMPLETED',
    });
    const orderList = await call('GET', '/api/orders', buyerToken);
    expect(orderList.status).toBe(200);
    const items = orderList.body as unknown as Array<{ id: string; totalPrice: number }>;
    expect(items.find(item => item.id === historicalCouponOrder.id)).toMatchObject({
      id: historicalCouponOrder.id,
      totalPrice: 10,
    });
  });

  it('replays historical orders accurately and returns 409 on any changed param or added alias while OFF', async () => {
    const before = await moneySnapshot();

    // Same owner + same requestId + exact same params returns original historical orders (200).
    const couponReplay = await call('POST', '/api/orders', buyerToken, {
      companionId,
      quantity: 1,
      couponGrantId: historicalUsedGrant.id,
      requestId: historicalRequestId,
    });
    expect(couponReplay.status).toBe(200);
    expect(couponReplay.body).toMatchObject({
      id: historicalCouponOrder.id,
      unitPrice: 15,
      totalPrice: 10,
      status: 'COMPLETED',
    });

    const plainReplay = await call('POST', '/api/orders', buyerToken, {
      companionId,
      quantity: 1,
      requestId: historicalPlainRequestId,
    });
    expect(plainReplay.status).toBe(200);
    expect(plainReplay.body).toMatchObject({
      id: historicalPlainOrder.id,
      unitPrice: 15,
      totalPrice: 15,
      status: 'COMPLETED',
    });

    // Replaying an existing coupon-free order with ANY non-empty alias MUST return 409 (not the old order).
    for (const mutatedPlain of [
      { companionId, quantity: 1, couponCode: 'SAVE10', requestId: historicalPlainRequestId },
      { companionId, quantity: 1, couponId: historicalTemplate.id, requestId: historicalPlainRequestId },
      { companionId, quantity: 1, couponGrantId: historicalActiveGrant.id, requestId: historicalPlainRequestId },
      { companionId, quantity: 1, couponGrantId: historicalActiveGrant.id, couponCode: 'SAVE10', requestId: historicalPlainRequestId },
    ]) {
      const mismatch = await call('POST', '/api/orders', buyerToken, mutatedPlain);
      expect(mismatch.status).toBe(409);
      expect((mismatch.body.error as { code: string }).code).toBe('ORDER_REQUEST_MISMATCH');
    }

    // Replaying a historical coupon order with changed params or added alias MUST return 409.
    for (const mutatedCoupon of [
      { companionId, quantity: 2, couponGrantId: historicalUsedGrant.id, requestId: historicalRequestId },
      { companionId, quantity: 1, couponGrantId: historicalActiveGrant.id, requestId: historicalRequestId },
      { companionId, quantity: 1, requestId: historicalRequestId },
      { companionId, quantity: 1, couponGrantId: historicalUsedGrant.id, couponCode: 'EXTRA', requestId: historicalRequestId },
      { companionId, quantity: 1, couponGrantId: historicalUsedGrant.id, couponId: 'c_extra', requestId: historicalRequestId },
    ]) {
      const mismatch = await call('POST', '/api/orders', buyerToken, mutatedCoupon);
      expect(mismatch.status).toBe(409);
      expect((mismatch.body.error as { code: string }).code).toBe('ORDER_REQUEST_MISMATCH');
    }

    // Different owner reusing buyer1's requestId does NOT replay buyer1's order and is rejected with 503.
    const crossUser = await call('POST', '/api/orders', buyer2Token, {
      companionId,
      quantity: 1,
      couponGrantId: historicalUsedGrant.id,
      requestId: historicalRequestId,
    });
    expect(crossUser.status).toBe(COUPON_FEATURE_UNAVAILABLE.status);
    expect(crossUser.body.error).toEqual({
      code: COUPON_FEATURE_UNAVAILABLE.code,
      message: COUPON_FEATURE_UNAVAILABLE.message,
    });

    expect(await moneySnapshot()).toEqual(before);
    expect((await call('GET', '/api/admin/finance/invariants/check', adminToken)).body.balanced).toBe(true);
  });

  it('rejects duplicate issue, claim-probe, and single/mixed new coupon-order requests with zero side effects', async () => {
    const before = await moneySnapshot();

    const templateBody = {
      name: 'Disabled Template',
      type: 'FIXED',
      value: 5,
      minSpend: 10,
      validityDays: 14,
      maxIssue: 10,
      scope: 'ALL',
    };
    const grantBody = { templateId: historicalTemplate.id, userId: buyerId };
    const sharedRequestId = `req_${randomUUID().replace(/-/g, '').slice(0, 16)}`;

    const issueResults = await Promise.all([
      call('POST', '/api/admin/coupon-templates', adminToken, templateBody),
      call('POST', '/api/admin/coupon-templates', adminToken, templateBody),
      call('POST', '/api/admin/coupon-grants', adminToken, grantBody),
      call('POST', '/api/admin/coupon-grants', adminToken, grantBody),
    ]);
    for (const result of issueResults) {
      expect(result.status).toBe(COUPON_FEATURE_UNAVAILABLE.status);
      expect(result.body.error).toEqual({
        code: COUPON_FEATURE_UNAVAILABLE.code,
        message: COUPON_FEATURE_UNAVAILABLE.message,
      });
    }

    // Verify no user claim/redeem route exists or mutates state.
    for (const path of ['/api/coupons/claim', '/api/coupons/redeem', '/api/coupons']) {
      const probe = await call('POST', path, buyerToken, { templateId: historicalTemplate.id });
      expect(probe.status).toBe(404);
    }

    // Single and mixed new coupon-on-order attempts must all fail cleanly with 503 and 0 coins frozen.
    const orderAttempts = [
      await call('POST', '/api/orders', buyerToken, {
        companionId,
        quantity: 1,
        couponGrantId: historicalActiveGrant.id,
        requestId: sharedRequestId,
      }),
      await call('POST', '/api/orders', buyerToken, {
        companionId,
        quantity: 1,
        couponGrantId: historicalActiveGrant.id,
        requestId: sharedRequestId,
      }),
      await call('POST', '/api/orders', buyerToken, {
        companionId,
        quantity: 1,
        couponGrantId: 'cg_nonexistent',
      }),
      await call('POST', '/api/orders', buyerToken, {
        companionId,
        quantity: 1,
        couponId: historicalTemplate.id,
      }),
      await call('POST', '/api/orders', buyerToken, {
        companionId,
        quantity: 1,
        couponCode: 'PROMO50',
      }),
      await call('POST', '/api/orders', buyerToken, {
        companionId,
        quantity: 1,
        couponGrantId: historicalActiveGrant.id,
        couponCode: 'PROMO50',
      }),
      await call('POST', '/api/orders', buyerToken, {
        companionId,
        quantity: 1,
        couponGrantId: historicalActiveGrant.id,
        couponId: historicalTemplate.id,
      }),
      await call('POST', '/api/orders', buyerToken, {
        companionId,
        quantity: 1,
        couponCode: 'PROMO50',
        couponId: historicalTemplate.id,
      }),
    ];
    for (const attempt of orderAttempts) {
      expect(attempt.status).toBe(COUPON_FEATURE_UNAVAILABLE.status);
      expect(attempt.body.error).toEqual({
        code: COUPON_FEATURE_UNAVAILABLE.code,
        message: COUPON_FEATURE_UNAVAILABLE.message,
      });
    }

    expect(await moneySnapshot()).toEqual(before);
    expect((await call('GET', '/api/admin/finance/invariants/check', adminToken)).body.balanced).toBe(true);
    expect(verifyLedgerInvariants(app.state()).violations).toEqual([]);
  });

  it('handles concurrent new coupon orders, historical replay, and a coupon-free order cleanly', async () => {
    const balanceBefore = (await call('GET', '/api/wallet/balance', buyerToken)).body as {
      balance: number;
      frozenCoins: number;
    };
    const grantsBefore = structuredClone(app.state().couponGrants);

    const [couponRes1, couponRes2, replayRes, normalRes, couponRes3] = await Promise.all([
      call('POST', '/api/orders', buyerToken, {
        companionId,
        quantity: 1,
        couponGrantId: historicalActiveGrant.id,
        requestId: `req_c1_${randomUUID().replace(/-/g, '').slice(0, 12)}`,
      }),
      call('POST', '/api/orders', buyerToken, {
        companionId,
        quantity: 1,
        couponGrantId: 'cg_race_fake',
        requestId: `req_c2_${randomUUID().replace(/-/g, '').slice(0, 12)}`,
      }),
      call('POST', '/api/orders', buyerToken, {
        companionId,
        quantity: 1,
        couponGrantId: historicalUsedGrant.id,
        requestId: historicalRequestId,
      }),
      call('POST', '/api/orders', buyerToken, {
        companionId,
        quantity: 1,
        requestId: `req_ok_${randomUUID().replace(/-/g, '').slice(0, 12)}`,
      }),
      call('POST', '/api/orders', buyerToken, {
        companionId,
        quantity: 1,
        couponCode: 'RACE10',
      }),
    ]);

    for (const rejected of [couponRes1, couponRes2, couponRes3]) {
      expect(rejected.status).toBe(COUPON_FEATURE_UNAVAILABLE.status);
      expect(rejected.body.error).toEqual({
        code: COUPON_FEATURE_UNAVAILABLE.code,
        message: COUPON_FEATURE_UNAVAILABLE.message,
      });
    }

    expect(replayRes.status).toBe(200);
    expect(replayRes.body).toMatchObject({ id: historicalCouponOrder.id, totalPrice: 10 });

    expect(normalRes.status).toBe(201);
    const createdOrder = normalRes.body as { id: string; unitPrice: number; totalPrice: number };
    expect(createdOrder.totalPrice).toBe(createdOrder.unitPrice);

    const balanceAfter = (await call('GET', '/api/wallet/balance', buyerToken)).body as {
      balance: number;
      frozenCoins: number;
    };
    expect(balanceAfter.frozenCoins).toBe(createdOrder.totalPrice);
    expect(balanceAfter.balance).toBe(balanceBefore.balance - createdOrder.totalPrice);
    expect(app.state().couponGrants).toEqual(grantsBefore);
    expect((await call('GET', '/api/admin/finance/invariants/check', adminToken)).body.balanced).toBe(true);

    // Cancel the normal order cleanly so the wallet returns to its pre-order balance.
    expect((await call('POST', `/api/orders/${createdOrder.id}/cancel`, buyerToken, {})).status).toBe(200);
    const balanceRestored = (await call('GET', '/api/wallet/balance', buyerToken)).body as {
      balance: number;
      frozenCoins: number;
    };
    expect(balanceRestored.balance).toBe(balanceBefore.balance);
    expect(balanceRestored.frozenCoins).toBe(0);
    expect((await call('GET', '/api/admin/finance/invariants/check', adminToken)).body.balanced).toBe(true);
  });

  it('defaults invalid COUPONS_ENABLED values to OFF and preserves historical data across restart', async () => {
    const beforeState = app.state();
    const beforeTemplates = structuredClone(beforeState.couponTemplates);
    const beforeGrants = structuredClone(beforeState.couponGrants);
    const beforeHistOrder = structuredClone(
      beforeState.orders.find((o: { id: string }) => o.id === historicalCouponOrder.id),
    );
    const beforeBalance = (await call('GET', '/api/wallet/balance', buyerToken)).body;

    expect((await call('GET', '/api/admin/finance/invariants/check', adminToken)).body.balanced).toBe(true);

    // Invalid non-canonical env value must boot cleanly and default to OFF.
    await app.restart({ COUPONS_ENABLED: 'yes' });

    const afterState = app.state();
    expect(afterState.couponTemplates).toEqual(beforeTemplates);
    expect(afterState.couponGrants).toEqual(beforeGrants);
    expect(afterState.orders.find((o: { id: string }) => o.id === historicalCouponOrder.id)).toEqual(beforeHistOrder);
    expect((await call('GET', '/api/wallet/balance', buyerToken)).body).toEqual(beforeBalance);

    // Historical reads and ledger invariants remain healthy after restart.
    expect((await call('GET', '/api/admin/coupon-templates', adminToken)).body).toEqual(beforeTemplates);
    const histOrderAfter = await call('GET', `/api/orders/${historicalCouponOrder.id}`, buyerToken);
    expect(histOrderAfter.status).toBe(200);
    expect(histOrderAfter.body).toMatchObject({ id: historicalCouponOrder.id, totalPrice: 10, status: 'COMPLETED' });

    const invariantsAfter = await call('GET', '/api/admin/finance/invariants/check', adminToken);
    expect(invariantsAfter.status).toBe(200);
    expect(invariantsAfter.body.balanced).toBe(true);
    expect(verifyLedgerInvariants(afterState).violations).toEqual([]);

    // Mutation endpoints remain disabled when COUPONS_ENABLED is non-true.
    expect((await call('POST', '/api/admin/coupon-templates', adminToken, { name: 'AfterRestart' })).status).toBe(
      COUPON_FEATURE_UNAVAILABLE.status,
    );
    expect((await call('POST', '/api/admin/coupon-grants', adminToken, { templateId: historicalTemplate.id, userId: buyerId })).status).toBe(
      COUPON_FEATURE_UNAVAILABLE.status,
    );
    expect((await call('POST', '/api/orders', buyerToken, {
      companionId,
      quantity: 1,
      couponGrantId: historicalActiveGrant.id,
    })).status).toBe(COUPON_FEATURE_UNAVAILABLE.status);
  }, 60_000);

  it('rejects unsupported aliases (400) and alias replay conflicts (409) when ON, preserves couponGrantId redemption, and replays cleanly once turned back OFF', async () => {
    await app.restart({ COUPONS_ENABLED: 'true' });

    const createdTpl = await call('POST', '/api/admin/coupon-templates', adminToken, {
      name: 'Isolated Flag-On Coupon',
      type: 'FIXED',
      value: 2,
      minSpend: 1,
      validityDays: 14,
      maxIssue: 5,
      scope: 'ALL',
    });
    expect(createdTpl.status).toBe(201);
    const tplId = String(createdTpl.body.id);

    const createdGrant = await call('POST', '/api/admin/coupon-grants', adminToken, {
      templateId: tplId,
      userId: buyerId,
    });
    expect(createdGrant.status).toBe(201);
    const grantId = String(createdGrant.body.id);

    // Unsupported non-empty aliases (alone or mixed) must be explicitly rejected with 400 and ZERO state change.
    const beforeUnsupported = await moneySnapshot();
    for (const unsupportedPayload of [
      { companionId, quantity: 1, couponCode: 'SAVE2' },
      { companionId, quantity: 1, couponId: tplId },
      { companionId, quantity: 1, couponCode: 'SAVE2', couponId: tplId },
      { companionId, quantity: 1, couponGrantId: grantId, couponCode: 'SAVE2' },
      { companionId, quantity: 1, couponGrantId: grantId, couponId: tplId },
    ]) {
      const rejected = await call('POST', '/api/orders', buyerToken, unsupportedPayload);
      expect(rejected.status).toBe(COUPON_PARAMETER_UNSUPPORTED.status);
      expect(rejected.body.error).toEqual({
        code: COUPON_PARAMETER_UNSUPPORTED.code,
        message: COUPON_PARAMETER_UNSUPPORTED.message,
      });
    }
    expect(await moneySnapshot()).toEqual(beforeUnsupported);

    // Replaying existing coupon-free order with added alias while ON returns 409.
    for (const conflictPlain of [
      { companionId, quantity: 1, couponCode: 'SAVE2', requestId: historicalPlainRequestId },
      { companionId, quantity: 1, couponId: tplId, requestId: historicalPlainRequestId },
      { companionId, quantity: 1, couponGrantId: grantId, requestId: historicalPlainRequestId },
    ]) {
      const conflict = await call('POST', '/api/orders', buyerToken, conflictPlain);
      expect(conflict.status).toBe(409);
      expect((conflict.body.error as { code: string }).code).toBe('ORDER_REQUEST_MISMATCH');
    }
    expect(await moneySnapshot()).toEqual(beforeUnsupported);

    // Valid couponGrantId alone redeems cleanly with discount and marks grant USED.
    const balanceBefore = (await call('GET', '/api/wallet/balance', buyerToken)).body as {
      balance: number;
      frozenCoins: number;
    };
    const enabledReqId = `req_on_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const couponOrder = await call('POST', '/api/orders', buyerToken, {
      companionId,
      quantity: 1,
      couponGrantId: grantId,
      requestId: enabledReqId,
    });
    expect(couponOrder.status).toBe(201);
    const created = couponOrder.body as { id: string; unitPrice: number; totalPrice: number };
    expect(created.totalPrice).toBe(Math.max(0, created.unitPrice - 2));

    const balanceHeld = (await call('GET', '/api/wallet/balance', buyerToken)).body as {
      balance: number;
      frozenCoins: number;
    };
    expect(balanceHeld.frozenCoins).toBe(created.totalPrice);
    expect(balanceHeld.balance).toBe(balanceBefore.balance - created.totalPrice);
    expect(app.state().couponGrants.find((g: CouponGrant) => g.id === grantId)).toMatchObject({
      status: 'USED',
      orderId: created.id,
    });
    expect((await call('GET', '/api/admin/finance/invariants/check', adminToken)).body.balanced).toBe(true);

    // Same requestId with changed coupon/alias while ON returns 409; exact replay returns 200.
    expect((await call('POST', '/api/orders', buyerToken, {
      companionId,
      quantity: 1,
      couponGrantId: grantId,
      couponCode: 'EXTRA',
      requestId: enabledReqId,
    })).status).toBe(409);
    expect((await call('POST', '/api/orders', buyerToken, {
      companionId,
      quantity: 1,
      couponGrantId: grantId,
      requestId: enabledReqId,
    })).status).toBe(200);

    // Cancel discounted order, then verify coupon-free orders also remain fully compatible while ON.
    expect((await call('POST', `/api/orders/${created.id}/cancel`, buyerToken, {})).status).toBe(200);
    const plainWhileOn = await call('POST', '/api/orders', buyerToken, {
      companionId,
      quantity: 1,
      requestId: `req_plain_on_${randomUUID().replace(/-/g, '').slice(0, 10)}`,
    });
    expect(plainWhileOn.status).toBe(201);
    const plainCreated = plainWhileOn.body as { id: string; unitPrice: number; totalPrice: number };
    expect(plainCreated.totalPrice).toBe(plainCreated.unitPrice);
    expect((await call('POST', `/api/orders/${plainCreated.id}/cancel`, buyerToken, {})).status).toBe(200);

    // Turn COUPONS_ENABLED back OFF: exact replay of the coupon order still returns 200,
    // replay with added alias returns 409, and new coupon mutations return 503.
    await app.restart({ COUPONS_ENABLED: 'false' });

    const replayAfterOff = await call('POST', '/api/orders', buyerToken, {
      companionId,
      quantity: 1,
      couponGrantId: grantId,
      requestId: enabledReqId,
    });
    expect(replayAfterOff.status).toBe(200);
    expect(replayAfterOff.body).toMatchObject({ id: created.id, totalPrice: created.totalPrice });

    expect((await call('POST', '/api/orders', buyerToken, {
      companionId,
      quantity: 1,
      couponGrantId: grantId,
      couponCode: 'ADDED',
      requestId: enabledReqId,
    })).status).toBe(409);

    expect((await call('POST', '/api/admin/coupon-templates', adminToken, { name: 'BlockedAgain' })).status).toBe(
      COUPON_FEATURE_UNAVAILABLE.status,
    );
    expect((await call('POST', '/api/orders', buyerToken, {
      companionId,
      quantity: 1,
      couponGrantId: historicalActiveGrant.id,
    })).status).toBe(COUPON_FEATURE_UNAVAILABLE.status);

    expect((await call('GET', '/api/admin/finance/invariants/check', adminToken)).body.balanced).toBe(true);
    expect(verifyLedgerInvariants(app.state()).violations).toEqual([]);
  }, 60_000);
});
