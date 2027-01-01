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
  hasCouponOrderParameter,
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
  it('detects coupon parameters on order payloads without blocking plain orders', () => {
    expect(hasCouponOrderParameter(undefined)).toBe(false);
    expect(hasCouponOrderParameter(null)).toBe(false);
    expect(hasCouponOrderParameter({ companionId: 'cp_1', quantity: 1 })).toBe(false);
    expect(hasCouponOrderParameter({ companionId: 'cp_1', quantity: 1, couponGrantId: '' })).toBe(false);
    expect(hasCouponOrderParameter({ companionId: 'cp_1', quantity: 1, couponGrantId: undefined })).toBe(false);
    expect(hasCouponOrderParameter({ companionId: 'cp_1', quantity: 1, couponGrantId: 'cg_1' })).toBe(true);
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

  it('replays historical coupon orders and conflicts on changed params before blocking new coupon orders when OFF', async () => {
    envState.COUPONS_ENABLED = false;
    const historicalOrder: OrderEntity = {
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
    const couponGrants: CouponGrant[] = [{
      id: 'cg_active_1',
      templateId: 'ct_hist_1',
      userId: 'u_buyer',
      status: 'ACTIVE',
      issuedAt: 1_700_000_000_100,
      expiresAt: 1_900_000_000_000,
    }];
    const orders: OrderEntity[] = [historicalOrder];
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

    // 1) Same owner + same requestId + same params replays original historical coupon order (200).
    const replay = await request(app).post('/api/orders').send({
      companionId: 'cp_1',
      quantity: 1,
      couponGrantId: 'cg_used_1',
      requestId: 'req_hist_coupon_1',
    });
    expect(replay.status).toBe(200);
    expect(replay.body).toMatchObject({ id: 'ord_hist_1', totalPrice: 10, status: 'COMPLETED' });
    expect(expireDue).toHaveBeenCalledTimes(1);

    // 2) Same owner + same requestId + changed params returns 409 ORDER_REQUEST_MISMATCH.
    for (const mutated of [
      { companionId: 'cp_1', quantity: 2, couponGrantId: 'cg_used_1', requestId: 'req_hist_coupon_1' },
      { companionId: 'cp_1', quantity: 1, couponGrantId: 'cg_active_1', requestId: 'req_hist_coupon_1' },
      { companionId: 'cp_1', quantity: 1, requestId: 'req_hist_coupon_1' },
    ]) {
      const conflict = await request(app).post('/api/orders').send(mutated);
      expect(conflict.status).toBe(409);
      expect(conflict.body.error.code).toBe('ORDER_REQUEST_MISMATCH');
    }

    // 3) Different owner reusing same requestId cannot replay another user's order -> blocked with 503.
    currentUser = 'u_other';
    const otherUserAttempt = await request(app).post('/api/orders').send({
      companionId: 'cp_1',
      quantity: 1,
      couponGrantId: 'cg_used_1',
      requestId: 'req_hist_coupon_1',
    });
    expect(otherUserAttempt.status).toBe(COUPON_FEATURE_UNAVAILABLE.status);
    expect(otherUserAttempt.body.error.code).toBe(COUPON_FEATURE_UNAVAILABLE.code);

    // 4) New coupon orders (fresh/no requestId) are rejected with 503 before expireDue, reserve, or persistence.
    currentUser = 'u_buyer';
    const expireCountBeforeNew = expireDue.mock.calls.length;
    const newPayloads = [
      { companionId: 'cp_1', quantity: 1, couponGrantId: 'cg_active_1', requestId: 'req_coupon_dup_1' },
      { companionId: 'cp_1', quantity: 1, couponGrantId: 'cg_active_1', requestId: 'req_coupon_dup_1' },
      { companionId: 'cp_1', quantity: 1, couponGrantId: 'cg_unknown' },
      { companionId: 'cp_1', quantity: 1, couponId: 'c_legacy_1' },
      { companionId: 'cp_1', quantity: 1, couponCode: 'PROMO2026' },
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
    expect(orders).toHaveLength(1);
    expect(conversations).toHaveLength(0);
    expect(wallets.u_buyer.balance).toBe(500);
    expect(couponGrants[0].status).toBe('ACTIVE');
  });

  it('preserves existing create, grant, and order discount semantics when COUPONS_ENABLED is explicitly ON', async () => {
    envState.COUPONS_ENABLED = true;
    const couponTemplates: CouponTemplate[] = [];
    const couponGrants: CouponGrant[] = [];
    const orders: OrderEntity[] = [];
    const conversations: unknown[] = [];
    const wallets = { u_buyer: { userId: 'u_buyer', balance: 100, lastUpdated: 1_700_000_000_000 } };
    const persistState = vi.fn();
    const reserve = vi.fn((order: OrderEntity, coupon?: CouponGrant) => {
      orders.push(order);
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
      { expireDue: vi.fn(), reserve } as unknown as ReturnType<typeof createOrderFunding>,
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
    expect(couponTemplates).toHaveLength(1);

    const createdGrant = await request(app).post('/api/admin/coupon-grants').send({
      templateId: createdTpl.body.id,
      userId: 'u_buyer',
    });
    expect(createdGrant.status).toBe(201);
    expect(couponGrants).toHaveLength(1);

    const discountedOrder = await request(app).post('/api/orders').send({
      companionId: 'cp_1',
      quantity: 1,
      couponGrantId: createdGrant.body.id,
      requestId: 'req_enabled_coupon_1',
    });
    expect(discountedOrder.status).toBe(201);
    expect(discountedOrder.body).toMatchObject({ unitPrice: 15, totalPrice: 10 });
    expect(reserve).toHaveBeenCalledTimes(1);
    expect(couponGrants[0].status).toBe('USED');
  });
});
