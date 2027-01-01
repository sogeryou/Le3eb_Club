import express from 'express';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppContext } from '../../backend/app/context.js';
import { parseCouponsEnabled } from '../../backend/config/env.js';
import type { createOrderFunding } from '../../backend/domain/orderFunding.js';
import type { OrderEntity } from '../../backend/domain/types.js';
import { registerBusinessRoutes } from '../../backend/routes/business.js';
import {
  COUPON_FEATURE_UNAVAILABLE,
  COUPON_PARAMETER_UNSUPPORTED,
  hasCouponOrderParameter,
  inspectCouponOrderParameters,
  registerOpsRoutes,
  type CouponGrant,
  type CouponTemplate,
} from '../../backend/routes/ops.js';

const envState = vi.hoisted(() => ({ COUPONS_ENABLED: false }));
vi.mock('../../backend/config/env.js', async importOriginal => {
  const actual = await importOriginal<typeof import('../../backend/config/env.js')>();
  return {
    ...actual,
    loadEnv: () => ({ ...actual.loadEnv(), COUPONS_ENABLED: envState.COUPONS_ENABLED }),
  };
});

afterEach(() => {
  envState.COUPONS_ENABLED = false;
  vi.unstubAllEnvs();
});

describe('COUPONS_ENABLED server-side feature flag parsing', () => {
  it('defaults to false for unset, empty, false, and invalid values, and only enables for exact "true"', () => {
    expect(parseCouponsEnabled(undefined)).toBe(false);
    expect(parseCouponsEnabled('')).toBe(false);
    expect(parseCouponsEnabled('false')).toBe(false);
    expect(parseCouponsEnabled('FALSE')).toBe(false);
    expect(parseCouponsEnabled('TRUE')).toBe(false);
    expect(parseCouponsEnabled(' true ')).toBe(false);
    expect(parseCouponsEnabled('1')).toBe(false);
    expect(parseCouponsEnabled('0')).toBe(false);
    expect(parseCouponsEnabled('yes')).toBe(false);
    expect(parseCouponsEnabled('on')).toBe(false);
    expect(parseCouponsEnabled('invalid-flag')).toBe(false);
    expect(parseCouponsEnabled('true')).toBe(true);
  });

  it.each([undefined, '', 'false', '1', 'TRUE', 'yes', ' true ', 'garbage', 'true'])(
    'loadEnv parses COUPONS_ENABLED=%j strictly without throwing',
    async rawValue => {
      vi.resetModules();
      vi.stubEnv('NODE_ENV', 'test');
      vi.stubEnv('STAGING_MODE', 'false');
      if (rawValue === undefined) {
        delete process.env.COUPONS_ENABLED;
      } else {
        vi.stubEnv('COUPONS_ENABLED', rawValue);
      }
      const actual = await vi.importActual<typeof import('../../backend/config/env.js')>('../../backend/config/env.js');
      expect(actual.loadEnv().COUPONS_ENABLED).toBe(rawValue === 'true');
    },
  );
});

describe('coupon backend endpoints and unified feature flag', () => {
  it('unifies detection of couponGrantId, couponCode, and couponId including mixed payloads', () => {
    expect(inspectCouponOrderParameters(undefined)).toEqual({
      unsupportedAliases: {},
      hasUnsupportedAlias: false,
      hasAnyCouponParam: false,
    });
    expect(inspectCouponOrderParameters(null)).toEqual({
      unsupportedAliases: {},
      hasUnsupportedAlias: false,
      hasAnyCouponParam: false,
    });
    expect(inspectCouponOrderParameters({ companionId: 'cp_1', quantity: 1 })).toEqual({
      couponGrantId: undefined,
      unsupportedAliases: {},
      hasUnsupportedAlias: false,
      hasAnyCouponParam: false,
    });
    expect(inspectCouponOrderParameters({ companionId: 'cp_1', quantity: 1, couponGrantId: '', couponCode: '', couponId: null })).toEqual({
      couponGrantId: undefined,
      unsupportedAliases: {},
      hasUnsupportedAlias: false,
      hasAnyCouponParam: false,
    });
    expect(inspectCouponOrderParameters({ companionId: 'cp_1', quantity: 1, couponGrantId: 'cg_1' })).toEqual({
      couponGrantId: 'cg_1',
      unsupportedAliases: {},
      hasUnsupportedAlias: false,
      hasAnyCouponParam: true,
    });
    expect(inspectCouponOrderParameters({ companionId: 'cp_1', quantity: 1, couponCode: 'SAVE10' })).toEqual({
      couponGrantId: undefined,
      unsupportedAliases: { couponCode: 'SAVE10' },
      hasUnsupportedAlias: true,
      hasAnyCouponParam: true,
    });
    expect(inspectCouponOrderParameters({ companionId: 'cp_1', quantity: 1, couponId: 'c_1' })).toEqual({
      couponGrantId: undefined,
      unsupportedAliases: { couponId: 'c_1' },
      hasUnsupportedAlias: true,
      hasAnyCouponParam: true,
    });
    expect(inspectCouponOrderParameters({ companionId: 'cp_1', quantity: 1, couponGrantId: 'cg_1', couponCode: 'SAVE10', couponId: 'c_1' })).toEqual({
      couponGrantId: 'cg_1',
      unsupportedAliases: { couponCode: 'SAVE10', couponId: 'c_1' },
      hasUnsupportedAlias: true,
      hasAnyCouponParam: true,
    });

    expect(hasCouponOrderParameter({ companionId: 'cp_1', quantity: 1 })).toBe(false);
    expect(hasCouponOrderParameter({ companionId: 'cp_1', quantity: 1, couponGrantId: '   ' })).toBe(true);
    expect(hasCouponOrderParameter({ companionId: 'cp_1', quantity: 1, couponId: 'c_1' })).toBe(true);
    expect(hasCouponOrderParameter({ companionId: 'cp_1', quantity: 1, couponCode: 'SAVE10' })).toBe(true);
  });

  it('rejects duplicate template creation and grant issuance with 503 when OFF while preserving historical reads', async () => {
    envState.COUPONS_ENABLED = false;
    const couponTemplates: CouponTemplate[] = [{
      id: 'ct_hist_1',
      name: 'Historical Launch Coupon',
      type: 'FIXED',
      value: 5,
      minSpend: 10,
      validityDays: 30,
      maxIssue: 100,
      scope: 'ALL',
      createdAt: 1_700_000_000_000,
    }];
    const couponGrants: CouponGrant[] = [{
      id: 'cg_hist_1',
      templateId: 'ct_hist_1',
      userId: 'u_buyer',
      status: 'ACTIVE',
      issuedAt: 1_700_000_000_100,
      expiresAt: 1_900_000_000_000,
    }];
    const beforeTemplates = JSON.stringify(couponTemplates);
    const beforeGrants = JSON.stringify(couponGrants);
    const persistState = vi.fn();
    const appendAuditLog = vi.fn();

    const app = express();
    app.use(express.json());
    registerOpsRoutes(app, {
      sendError: (res, status, code, message) => res.status(status).json({ error: { code, message }, legacyError: message }),
      authMiddleware: (req, _res, next) => {
        (req as express.Request & { authUserId?: string }).authUserId = 'u_admin';
        next();
      },
      requireAdmin: () => (_req, _res, next) => next(),
      getUserById: id => ({ id, role: id === 'u_admin' ? 'ADMIN' : 'USER' }),
      couponTemplates,
      couponGrants,
      deviceBans: [],
      exposureLogs: [],
      tickets: [],
      systemNotifications: [],
      communityPosts: [],
      auditLogs: [],
      walletTransactions: [],
      persistState,
      appendAuditLog,
    });

    const templatePayload = {
      name: 'New Promo',
      type: 'FIXED',
      value: 10,
      minSpend: 20,
      validityDays: 7,
      maxIssue: 10,
      scope: 'ALL',
    };
    const grantPayload = { templateId: 'ct_hist_1', userId: 'u_buyer' };

    for (let attempt = 0; attempt < 3; attempt++) {
      const createTpl = await request(app).post('/api/admin/coupon-templates').send(templatePayload);
      expect(createTpl.status).toBe(COUPON_FEATURE_UNAVAILABLE.status);
      expect(createTpl.body.error).toEqual({
        code: COUPON_FEATURE_UNAVAILABLE.code,
        message: COUPON_FEATURE_UNAVAILABLE.message,
      });

      const issueGrant = await request(app).post('/api/admin/coupon-grants').send(grantPayload);
      expect(issueGrant.status).toBe(COUPON_FEATURE_UNAVAILABLE.status);
      expect(issueGrant.body.error).toEqual({
        code: COUPON_FEATURE_UNAVAILABLE.code,
        message: COUPON_FEATURE_UNAVAILABLE.message,
      });
    }

    const listRes = await request(app).get('/api/admin/coupon-templates');
    expect(listRes.status).toBe(200);
    expect(listRes.body).toEqual(couponTemplates);
    expect(JSON.stringify(couponTemplates)).toBe(beforeTemplates);
    expect(JSON.stringify(couponGrants)).toBe(beforeGrants);
    expect(persistState).not.toHaveBeenCalled();
    expect(appendAuditLog).not.toHaveBeenCalled();
  });

  it('handles replay conflicts (including coupon-free + alias) and blocks single/mixed coupon orders when OFF', async () => {
    envState.COUPONS_ENABLED = false;
    const historicalCouponOrder: OrderEntity = {
      id: 'ord_hist_1',
      userId: 'u_buyer',
      companionId: 'cp_1',
      gameId: 'pubg',
      serviceName: 'PUBG Mobile',
      gameName: 'PUBG Mobile',
      serviceUnit: 'hour',
      quantity: 1,
      unitPrice: 15,
      totalPrice: 10,
      settlementDiamonds: 10,
      status: 'COMPLETED',
      fundingStatus: 'SPENT',
      createdAt: 1_700_000_050_000,
      updatedAt: 1_700_000_100_000,
      createRequestId: 'req_hist_coupon_1',
      createRequestSignature: JSON.stringify(['cp_1', null, 1, 'cg_used_1']),
    };
    const historicalPlainOrder: OrderEntity = {
      id: 'ord_hist_plain_1',
      userId: 'u_buyer',
      companionId: 'cp_1',
      gameId: 'pubg',
      serviceName: 'PUBG Mobile',
      gameName: 'PUBG Mobile',
      serviceUnit: 'hour',
      quantity: 1,
      unitPrice: 15,
      totalPrice: 15,
      settlementDiamonds: 15,
      status: 'COMPLETED',
      fundingStatus: 'SPENT',
      createdAt: 1_700_000_060_000,
      updatedAt: 1_700_000_120_000,
      createRequestId: 'req_hist_plain_1',
      createRequestSignature: JSON.stringify(['cp_1', null, 1, null]),
    };
    const couponGrants: CouponGrant[] = [{
      id: 'cg_active_1',
      templateId: 'ct_hist_1',
      userId: 'u_buyer',
      status: 'ACTIVE',
      issuedAt: 1_700_000_000_100,
      expiresAt: 1_900_000_000_000,
    }];
    const orders: OrderEntity[] = [historicalCouponOrder, historicalPlainOrder];
    const conversations: unknown[] = [];
    const wallets = {
      u_buyer: { userId: 'u_buyer', balance: 500, lastUpdated: 1_700_000_000_000 },
      u_other: { userId: 'u_other', balance: 500, lastUpdated: 1_700_000_000_000 },
    };
    const persistState = vi.fn();
    const expireDue = vi.fn();
    const reserve = vi.fn();
    let currentUser = 'u_buyer';

    const app = express();
    app.use(express.json());
    registerBusinessRoutes(
      app,
      {
        authMiddleware: (req, _res, next) => {
          (req as express.Request & { authUserId?: string }).authUserId = currentUser;
          next();
        },
        requireAdmin: () => (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
        companions: [{
          id: 'cp_1',
          userId: 'u_player',
          gameName: 'PUBG Mobile',
          hourlyRate: 15,
          status: 'APPROVED',
          availability: 'ONLINE',
          region: 'ar',
        }],
        companionGames: [],
        companionServices: [],
        gamePolicies: [],
        orders,
        reviews: [],
        users: [
          { id: 'u_buyer', role: 'USER', region: 'ar', username: 'Buyer' },
          { id: 'u_other', role: 'USER', region: 'ar', username: 'Other' },
          { id: 'u_player', role: 'PLAYER', region: 'ar', username: 'Player' },
        ],
        exposureImpressions24h: new Map(),
        exposureClicks24h: new Map(),
        exposureLogs: [],
        couponTemplates: [],
        couponGrants,
        wallets,
        diamondWallets: {},
        conversations,
        social: { blocked: () => false },
        persistState,
        sendError: (res: express.Response, status: number, code: string, message: string) =>
          res.status(status).json({ error: { code, message }, legacyError: message }),
        getWallet: (id: string) => wallets[id as keyof typeof wallets],
        getUserById: (id: string) => ({ id, role: 'USER', region: 'ar', username: id }),
        getBanError: () => null,
      } as unknown as AppContext,
      { expireDue, reserve } as unknown as ReturnType<typeof createOrderFunding>,
    );

    // 1) Exact historical couponGrantId replay -> 200 original order; exact plain replay -> 200 original order.
    const couponReplay = await request(app).post('/api/orders').send({
      companionId: 'cp_1',
      quantity: 1,
      couponGrantId: 'cg_used_1',
      requestId: 'req_hist_coupon_1',
    });
    expect(couponReplay.status).toBe(200);
    expect(couponReplay.body).toMatchObject({ id: 'ord_hist_1', totalPrice: 10, status: 'COMPLETED' });

    const plainReplay = await request(app).post('/api/orders').send({
      companionId: 'cp_1',
      quantity: 1,
      requestId: 'req_hist_plain_1',
    });
    expect(plainReplay.status).toBe(200);
    expect(plainReplay.body).toMatchObject({ id: 'ord_hist_plain_1', totalPrice: 15, status: 'COMPLETED' });

    // 2) Replaying a coupon-free order with ANY non-empty alias returns 409 (NOT the old order).
    for (const mutatedPlain of [
      { companionId: 'cp_1', quantity: 1, couponCode: 'SAVE10', requestId: 'req_hist_plain_1' },
      { companionId: 'cp_1', quantity: 1, couponId: 'c_1', requestId: 'req_hist_plain_1' },
      { companionId: 'cp_1', quantity: 1, couponGrantId: 'cg_active_1', requestId: 'req_hist_plain_1' },
      { companionId: 'cp_1', quantity: 1, couponGrantId: 'cg_active_1', couponCode: 'SAVE10', requestId: 'req_hist_plain_1' },
    ]) {
      const conflict = await request(app).post('/api/orders').send(mutatedPlain);
      expect(conflict.status).toBe(409);
      expect(conflict.body.error.code).toBe('ORDER_REQUEST_MISMATCH');
    }

    // 3) Replaying a historical coupon order with changed params or added alias returns 409.
    for (const mutatedCoupon of [
      { companionId: 'cp_1', quantity: 2, couponGrantId: 'cg_used_1', requestId: 'req_hist_coupon_1' },
      { companionId: 'cp_1', quantity: 1, couponGrantId: 'cg_active_1', requestId: 'req_hist_coupon_1' },
      { companionId: 'cp_1', quantity: 1, requestId: 'req_hist_coupon_1' },
      { companionId: 'cp_1', quantity: 1, couponGrantId: 'cg_used_1', couponCode: 'EXTRA', requestId: 'req_hist_coupon_1' },
      { companionId: 'cp_1', quantity: 1, couponGrantId: 'cg_used_1', couponId: 'c_extra', requestId: 'req_hist_coupon_1' },
    ]) {
      const conflict = await request(app).post('/api/orders').send(mutatedCoupon);
      expect(conflict.status).toBe(409);
      expect(conflict.body.error.code).toBe('ORDER_REQUEST_MISMATCH');
    }

    // 4) Cross-user requestId reuse cannot replay another user's order -> blocked with 503.
    currentUser = 'u_other';
    const otherUserAttempt = await request(app).post('/api/orders').send({
      companionId: 'cp_1',
      quantity: 1,
      couponGrantId: 'cg_used_1',
      requestId: 'req_hist_coupon_1',
    });
    expect(otherUserAttempt.status).toBe(COUPON_FEATURE_UNAVAILABLE.status);
    expect(otherUserAttempt.body.error.code).toBe(COUPON_FEATURE_UNAVAILABLE.code);

    // 5) New orders with single or mixed coupon parameters fail with 503 before expireDue, reserve, or persist.
    currentUser = 'u_buyer';
    const expireCountBeforeNew = expireDue.mock.calls.length;
    const newPayloads = [
      { companionId: 'cp_1', quantity: 1, couponGrantId: 'cg_active_1', requestId: 'req_coupon_dup_1' },
      { companionId: 'cp_1', quantity: 1, couponGrantId: 'cg_active_1', requestId: 'req_coupon_dup_1' },
      { companionId: 'cp_1', quantity: 1, couponGrantId: 'cg_unknown' },
      { companionId: 'cp_1', quantity: 1, couponId: 'c_legacy_1' },
      { companionId: 'cp_1', quantity: 1, couponCode: 'PROMO2026' },
      { companionId: 'cp_1', quantity: 1, couponGrantId: 'cg_active_1', couponCode: 'PROMO2026' },
      { companionId: 'cp_1', quantity: 1, couponGrantId: 'cg_active_1', couponId: 'c_legacy_1' },
      { companionId: 'cp_1', quantity: 1, couponCode: 'PROMO2026', couponId: 'c_legacy_1' },
    ];
    for (const payload of newPayloads) {
      const res = await request(app).post('/api/orders').send(payload);
      expect(res.status).toBe(COUPON_FEATURE_UNAVAILABLE.status);
      expect(res.body.error).toEqual({
        code: COUPON_FEATURE_UNAVAILABLE.code,
        message: COUPON_FEATURE_UNAVAILABLE.message,
      });
    }

    expect(expireDue.mock.calls.length).toBe(expireCountBeforeNew);
    expect(reserve).not.toHaveBeenCalled();
    expect(persistState).not.toHaveBeenCalled();
    expect(orders).toHaveLength(2);
    expect(conversations).toHaveLength(0);
    expect(wallets.u_buyer.balance).toBe(500);
    expect(couponGrants[0].status).toBe('ACTIVE');
  });

  it('rejects unsupported aliases when ON (400), detects replay alias conflicts (409), and preserves couponGrantId redemption', async () => {
    envState.COUPONS_ENABLED = true;
    const couponTemplates: CouponTemplate[] = [];
    const couponGrants: CouponGrant[] = [];
    const orders: OrderEntity[] = [];
    const conversations: unknown[] = [];
    const wallets = { u_buyer: { userId: 'u_buyer', balance: 100, lastUpdated: 1_700_000_000_000 } };
    const persistState = vi.fn();
    const expireDue = vi.fn();
    const reserve = vi.fn((order: OrderEntity, coupon?: CouponGrant) => {
      orders.push(order);
      wallets.u_buyer.balance -= order.totalPrice;
      if (coupon) {
        coupon.status = 'USED';
        coupon.orderId = order.id;
      }
      return order;
    });

    const app = express();
    app.use(express.json());
    registerOpsRoutes(app, {
      sendError: (res, status, code, message) => res.status(status).json({ error: { code, message }, legacyError: message }),
      authMiddleware: (req, _res, next) => {
        (req as express.Request & { authUserId?: string }).authUserId = 'u_admin';
        next();
      },
      requireAdmin: () => (_req, _res, next) => next(),
      getUserById: id => ({ id, role: id === 'u_admin' ? 'ADMIN' : 'USER' }),
      couponTemplates,
      couponGrants,
      deviceBans: [],
      exposureLogs: [],
      tickets: [],
      systemNotifications: [],
      communityPosts: [],
      auditLogs: [],
      walletTransactions: [],
      persistState,
      appendAuditLog: vi.fn(),
    });
    registerBusinessRoutes(
      app,
      {
        authMiddleware: (req, _res, next) => {
          (req as express.Request & { authUserId?: string }).authUserId = 'u_buyer';
          next();
        },
        requireAdmin: () => (_req: express.Request, _res: express.Response, next: express.NextFunction) => next(),
        companions: [{
          id: 'cp_1',
          userId: 'u_player',
          gameName: 'PUBG Mobile',
          hourlyRate: 15,
          status: 'APPROVED',
          availability: 'ONLINE',
          region: 'ar',
        }],
        companionGames: [],
        companionServices: [],
        gamePolicies: [],
        orders,
        reviews: [],
        users: [
          { id: 'u_buyer', role: 'USER', region: 'ar', username: 'Buyer' },
          { id: 'u_player', role: 'PLAYER', region: 'ar', username: 'Player' },
        ],
        exposureImpressions24h: new Map(),
        exposureClicks24h: new Map(),
        exposureLogs: [],
        couponTemplates,
        couponGrants,
        wallets,
        diamondWallets: {},
        conversations,
        social: { blocked: () => false },
        persistState,
        sendError: (res: express.Response, status: number, code: string, message: string) =>
          res.status(status).json({ error: { code, message }, legacyError: message }),
        getWallet: () => wallets.u_buyer,
        getUserById: (id: string) => ({ id, role: 'USER', region: 'ar', username: id }),
        getBanError: () => null,
      } as unknown as AppContext,
      { expireDue, reserve } as unknown as ReturnType<typeof createOrderFunding>,
    );

    const createdTpl = await request(app).post('/api/admin/coupon-templates').send({
      name: 'Test 5 Off',
      type: 'FIXED',
      value: 5,
      minSpend: 10,
      validityDays: 14,
      maxIssue: 5,
      scope: 'ALL',
    });
    expect(createdTpl.status).toBe(201);

    const createdGrant = await request(app).post('/api/admin/coupon-grants').send({
      templateId: createdTpl.body.id,
      userId: 'u_buyer',
    });
    expect(createdGrant.status).toBe(201);
    const grantId = String(createdGrant.body.id);

    // Unsupported aliases alone or mixed with couponGrantId MUST reject with 400 (never silently charge full price).
    for (const unsupported of [
      { companionId: 'cp_1', quantity: 1, couponCode: 'SAVE10' },
      { companionId: 'cp_1', quantity: 1, couponId: 'c_1' },
      { companionId: 'cp_1', quantity: 1, couponCode: 'SAVE10', couponId: 'c_1' },
      { companionId: 'cp_1', quantity: 1, couponGrantId: grantId, couponCode: 'SAVE10' },
      { companionId: 'cp_1', quantity: 1, couponGrantId: grantId, couponId: 'c_1' },
    ]) {
      const rejected = await request(app).post('/api/orders').send(unsupported);
      expect(rejected.status).toBe(COUPON_PARAMETER_UNSUPPORTED.status);
      expect(rejected.body.error).toEqual({
        code: COUPON_PARAMETER_UNSUPPORTED.code,
        message: COUPON_PARAMETER_UNSUPPORTED.message,
      });
    }
    expect(expireDue).not.toHaveBeenCalled();
    expect(reserve).not.toHaveBeenCalled();
    expect(orders).toHaveLength(0);
    expect(wallets.u_buyer.balance).toBe(100);
    expect(couponGrants[0].status).toBe('ACTIVE');

    // Valid couponGrantId alone applies discount cleanly.
    const discountedOrder = await request(app).post('/api/orders').send({
      companionId: 'cp_1',
      quantity: 1,
      couponGrantId: grantId,
      requestId: 'req_enabled_coupon_1',
    });
    expect(discountedOrder.status).toBe(201);
    expect(discountedOrder.body).toMatchObject({ unitPrice: 15, totalPrice: 10 });
    expect(reserve).toHaveBeenCalledTimes(1);
    expect(wallets.u_buyer.balance).toBe(90);
    expect(couponGrants[0].status).toBe('USED');

    // Exact replay returns 200; adding alias or changing couponGrantId returns 409.
    const exactReplay = await request(app).post('/api/orders').send({
      companionId: 'cp_1',
      quantity: 1,
      couponGrantId: grantId,
      requestId: 'req_enabled_coupon_1',
    });
    expect(exactReplay.status).toBe(200);
    expect(exactReplay.body).toMatchObject({ id: discountedOrder.body.id, totalPrice: 10 });

    for (const conflictPayload of [
      { companionId: 'cp_1', quantity: 1, couponGrantId: grantId, couponCode: 'SAVE10', requestId: 'req_enabled_coupon_1' },
      { companionId: 'cp_1', quantity: 1, couponGrantId: grantId, couponId: 'c_1', requestId: 'req_enabled_coupon_1' },
      { companionId: 'cp_1', quantity: 1, couponGrantId: 'cg_other', requestId: 'req_enabled_coupon_1' },
      { companionId: 'cp_1', quantity: 1, requestId: 'req_enabled_coupon_1' },
    ]) {
      const conflict = await request(app).post('/api/orders').send(conflictPayload);
      expect(conflict.status).toBe(409);
      expect(conflict.body.error.code).toBe('ORDER_REQUEST_MISMATCH');
    }
  });
});
