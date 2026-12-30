import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import type { AppContext } from '../../backend/app/context.js';
import type { createOrderFunding } from '../../backend/domain/orderFunding.js';
import { registerBusinessRoutes } from '../../backend/routes/business.js';
import {
  COUPON_FEATURE_UNAVAILABLE,
  hasCouponOrderParameter,
  registerOpsRoutes,
  type CouponGrant,
  type CouponTemplate,
} from '../../backend/routes/ops.js';

describe('coupon backend endpoints remain disabled', () => {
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

  it('rejects duplicate template creation and grant issuance with 503 while preserving historical reads', async () => {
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

  it('rejects POST /api/orders with coupon parameters before funding, holds, or persistence', async () => {
    const couponGrants: CouponGrant[] = [{
      id: 'cg_active_1',
      templateId: 'ct_hist_1',
      userId: 'u_buyer',
      status: 'ACTIVE',
      issuedAt: 1_700_000_000_100,
      expiresAt: 1_900_000_000_000,
    }];
    const orders: unknown[] = [];
    const conversations: unknown[] = [];
    const wallets = { u_buyer: { userId: 'u_buyer', balance: 500, lastUpdated: 1_700_000_000_000 } };
    const persistState = vi.fn();
    const expireDue = vi.fn();
    const reserve = vi.fn();

    const app = express();
    app.use(express.json());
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
        couponTemplates: [],
        couponGrants,
        wallets,
        diamondWallets: {},
        conversations,
        social: { blocked: () => false },
        persistState,
        sendError: (res: express.Response, status: number, code: string, message: string) =>
          res.status(status).json({ error: { code, message }, legacyError: message }),
        getWallet: () => wallets.u_buyer,
        getUserById: (id: string) => (id === 'u_buyer' ? { id: 'u_buyer', role: 'USER', region: 'ar' } : undefined),
        getBanError: () => null,
      } as unknown as AppContext,
      { expireDue, reserve } as unknown as ReturnType<typeof createOrderFunding>,
    );

    const payloads = [
      { companionId: 'cp_1', quantity: 1, couponGrantId: 'cg_active_1', requestId: 'req_coupon_dup_1' },
      { companionId: 'cp_1', quantity: 1, couponGrantId: 'cg_active_1', requestId: 'req_coupon_dup_1' },
      { companionId: 'cp_1', quantity: 1, couponGrantId: 'cg_unknown' },
      { companionId: 'cp_1', quantity: 1, couponId: 'c_legacy_1' },
      { companionId: 'cp_1', quantity: 1, couponCode: 'PROMO2026' },
    ];

    for (const payload of payloads) {
      const res = await request(app).post('/api/orders').send(payload);
      expect(res.status).toBe(COUPON_FEATURE_UNAVAILABLE.status);
      expect(res.body.error).toEqual({
        code: COUPON_FEATURE_UNAVAILABLE.code,
        message: COUPON_FEATURE_UNAVAILABLE.message,
      });
    }

    expect(expireDue).not.toHaveBeenCalled();
    expect(reserve).not.toHaveBeenCalled();
    expect(persistState).not.toHaveBeenCalled();
    expect(orders).toHaveLength(0);
    expect(conversations).toHaveLength(0);
    expect(wallets.u_buyer.balance).toBe(500);
    expect(couponGrants[0].status).toBe('ACTIVE');
  });
});
