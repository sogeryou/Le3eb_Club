import { createSocialState } from './domain/social.js';
import { registerRelationshipRoutes } from './routes/relationships.js';
import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import {
  RechargePackage,
  RechargeOrder,
  Wallet,
  WalletTransaction
} from '../shared/types.js';
import { loadEnv } from './config/env.js';
import { stagingAccess, verifyStagingAccess } from './middleware/stagingAccess.js';
import { logger } from './logging/logger.js';
import { catchAsyncErrors, jsonErrorHandler } from './middleware/errors.js';
import { assertRateInLevelBand, validateLevelingConfig } from './policy/index.js';
import { levelFromHourlyRate } from './policy/leveling.js';
import { hashPassword as hashPasswordArgon } from './auth/password.js';
import { verifyAccessToken } from './auth/tokens.js';
import { getCache } from './cache/redis.js';
import { metricsMiddleware, register as metricsRegister, withdrawPendingCount } from './observability/metrics.js';
import { zValidate } from './middleware/validate.js';
import { AdminOperatorPatchSchema } from '../shared/schemas.js';
import { resolveObjectStore } from './storage/objectStore.js';
import { createReadinessHandler } from './observability/readiness.js';
import { startSettlementCron } from './jobs/settlementCron.js';
import {
  registerOpsRoutes,
  type CouponTemplate,
  type CouponGrant,
  type DeviceBan,
  type ExposureLog,
  type SupportTicket,
} from './routes/ops.js';
import { initSentry } from './observability/sentry.js';
import {
  ROLE_TEMPLATES,
  type AdminPermission,
  type AdminRoleTemplate,
  type BanModuleKey,
  type ModerationReport,
  type PersistedState,
  type WithdrawalRequest,
  type UserRole,
} from './domain/types.js';
import type { AppContext } from './app/context.js';
import { DATA_DIR, DATA_FILE, legacyHashPassword as hashPassword, loadState, normalizeUserPassword, saveState } from './state/jsonState.js';
import { snapshotStorage } from './state/snapshots.js';
import { registerAuthRoutes } from './routes/auth.js';
import { registerBusinessRoutes } from './routes/business.js';
import { registerCommunityRoutes } from './routes/community.js';
import { registerPersonalProfileRoutes } from './routes/personalProfile.js';
import { registerHomeBannerRoutes } from './routes/homeBanners.js';
import { createOrderFunding } from './domain/orderFunding.js';
import { registerConversationRoutes } from './routes/conversations.js';
import { buildRechargePackages, moneyConfig, validatePackages } from './policy/moneyConfig.js';
import { findCatalogGame, resolveStoredGame } from '../shared/games.js';
import { registerFinanceRoutes } from './routes/finance.js';
import { registerUploadRoutes } from './routes/uploads.js';
import { createOrderEnricher, registerAdminReportRoutes } from './routes/adminReports.js';
import { cursorPaginate, paginate, parseSortDir, sortByKey } from './routes/listQuery.js';
import { adminBodies, parseAdminBody } from './routes/adminSchemas.js';

const IS_PRODUCTION = process.env.NODE_ENV === 'production';

async function startServer() {
  const env = loadEnv();
  const RECHARGE_PACKAGES = buildRechargePackages(moneyConfig);
  validatePackages(RECHARGE_PACKAGES, moneyConfig);
  await initSentry();
  validateLevelingConfig();
  const app = express();
  // Must run before any route or middleware is registered.
  catchAsyncErrors(app);
  const PORT = env.PORT;
  let shuttingDown = false;
  app.set('trust proxy', 1);
  const googleEnabled = Boolean(process.env.GOOGLE_AUTH_CLIENT_ID);
  const avatarOrigin = URL.canParse(env.S3_PUBLIC_BASE_URL ?? '') ? new URL(env.S3_PUBLIC_BASE_URL!) : null;
  app.use(helmet({
    contentSecurityPolicy: env.NODE_ENV !== 'production' ? false : {
      directives: {
        mediaSrc: ["'self'", 'blob:'],
        imgSrc: ["'self'", 'data:', 'blob:', ...(avatarOrigin?.protocol === 'https:' ? [avatarOrigin.origin] : [])],
        ...(googleEnabled ? {
          scriptSrc: ["'self'", 'https://accounts.google.com/gsi/client'],
          frameSrc: ['https://accounts.google.com/gsi/'],
          connectSrc: ["'self'", 'https://accounts.google.com/gsi/'],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://accounts.google.com/gsi/style'],
        } : {}),
      },
    },
    crossOriginOpenerPolicy: googleEnabled ? { policy: 'same-origin-allow-popups' } : undefined,
  }));
  const allowlist = (process.env.CORS_ALLOWLIST || 'http://localhost:3000,http://localhost:5173').split(',').map(s => s.trim());
  app.use(cors({ origin: allowlist, credentials: true }));
  app.use(rateLimit({ windowMs: 60_000, max: 600, skip: req => ['/healthz', '/ready', '/metrics'].includes(req.path) }));
  if (env.STAGING_MODE === 'true') app.use(stagingAccess(env.STAGING_ACCESS_PASSWORD!));
  app.use(metricsMiddleware());
  app.use(express.json({ limit: '1mb' }));
  app.get('/healthz', (_req, res) => res.json({ ok: true, t: Date.now() }));
  const hasObjectStoreSettings = Boolean(env.S3_BUCKET || env.S3_ACCESS_KEY_ID || env.S3_SECRET_ACCESS_KEY);
  app.get('/ready', createReadinessHandler({
    isShuttingDown: () => shuttingDown,
    checkCache: async () => (await getCache().ping()) === 'PONG',
    checkObjectStore: hasObjectStoreSettings
      ? async () => Boolean(env.S3_BUCKET && env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY)
        && await resolveObjectStore().ping()
      : undefined,
  }));
  app.get('/metrics', async (_req, res) => {
    res.setHeader('Content-Type', metricsRegister.contentType);
    res.end(await metricsRegister.metrics());
  });

  // --- Runtime data ---

  const state = loadState();

  const rechargeOrders: RechargeOrder[] = state.rechargeOrders;
  const wallets: Record<string, Wallet> = state.wallets;
  const walletTransactions: WalletTransaction[] = state.walletTransactions;
  const diamondWallets: Record<string, { userId: string; balance: number; lastUpdated: number }> = state.diamondWallets;

  // --- Risk Control State ---
  const dailyRechargeLimits: Record<string, { amount: number; lastReset: number }> = state.dailyRechargeLimits;
  const MAX_DAILY_RECHARGE = moneyConfig.maxDailyRechargeUsd;
  const users = state.users;
  const sessions: Record<string, { token: string; userId: string; expiresAt: number }> = state.sessions;
  const companions = state.companions;
  const exposureImpressions24h = new Map<string, number>();
  const exposureClicks24h = new Map<string, number>();
  const couponTemplates: CouponTemplate[] = state.couponTemplates;
  const couponGrants: CouponGrant[] = state.couponGrants;
  const deviceBans: DeviceBan[] = state.deviceBans;
  const exposureLogs: ExposureLog[] = state.exposureLogs;
  const tickets: SupportTicket[] = state.tickets;
  const orders = state.orders;
  const reviews: Array<{
    id: string;
    orderId: string;
    userId: string;
    companionId: string;
    rating: number;
    content: string;
    status: 'PENDING' | 'APPROVED' | 'REJECTED';
    moderationReason?: string;
    createdAt: number;
    updatedAt?: number;
  }> = state.reviews;
  const riskEvents: Array<{
    id: string;
    type: 'HIGH_FREQUENCY_RECHARGE' | 'ORDER_DISPUTE' | 'NEGATIVE_BALANCE';
    relatedEntityId: string;
    severity: 'LOW' | 'MEDIUM' | 'HIGH';
    status: 'OPEN' | 'RESOLVED';
    description: string;
    createdAt: number;
    resolvedAt?: number;
    resolvedBy?: string;
  }> = state.riskEvents || [];
  const auditLogs = state.auditLogs || [];
  const withdrawalRequests: WithdrawalRequest[] = state.withdrawalRequests || [];
  const moderationReports: ModerationReport[] = state.moderationReports || [];
  const persistState = () => saveState(state);
  const pruneProductionSeedAccounts = () => {
    if (!IS_PRODUCTION || process.env.ALLOW_DEMO_SEED === 'true') return;
    const before = users.length;
    for (let i = users.length - 1; i >= 0; i -= 1) {
      const user = users[i];
      const isDefaultDemo = user.id === 'user_1' && user.email === 'demo@le3eb.club';
      const isDefaultAdmin = user.id === 'admin_1' && user.email === 'admin@le3eb.club';
      if (isDefaultDemo || isDefaultAdmin) {
        users.splice(i, 1);
        delete wallets[user.id];
        delete diamondWallets[user.id];
      }
    }
    if (users.length !== before) {
      persistState();
    }
  };
  pruneProductionSeedAccounts();

  const ensureAdminSeed = async () => {
    const existingAdmin = users.find(user => user.role === 'ADMIN');
    if (existingAdmin) {
      normalizeUserPassword(existingAdmin);
      if (!existingAdmin.adminRoleTemplate) {
        existingAdmin.adminRoleTemplate = 'SUPER_ADMIN';
      }
      if (!existingAdmin.permissions || existingAdmin.permissions.length === 0) {
        existingAdmin.permissions = [...ROLE_TEMPLATES[existingAdmin.adminRoleTemplate]];
      }
      persistState();
      return;
    }
    const adminEmail = process.env.ADMIN_EMAIL;
    const adminPassword = process.env.ADMIN_PASSWORD;
    if (IS_PRODUCTION && (!adminEmail || !adminPassword)) {
      logger.warn('admin_seed_skipped_set_ADMIN_EMAIL_and_ADMIN_PASSWORD');
      return;
    }
    if (!adminEmail || !adminPassword) {
      logger.warn('admin_seed_skipped_missing_env');
      return;
    }
    const now = Date.now();
    users.push({
      id: 'admin_1',
      username: 'ops_admin',
      email: adminEmail || 'admin@le3eb.club',
      passwordHash: await hashPasswordArgon(adminPassword),
      role: 'ADMIN',
      adminRoleTemplate: 'SUPER_ADMIN',
      permissions: [...ROLE_TEMPLATES.SUPER_ADMIN],
      createdAt: now,
      gender: 'U',
      accountStatus: 'ACTIVE',
      followCount: 0,
      lastLoginAt: now
    });
    persistState();
    console.log(`Admin seed user restored: ${adminEmail || 'admin@le3eb.club'}`);
  };
  await ensureAdminSeed();

  /** Keep local development usable without shipping demo credentials to production. */
  const ensureDemoBusinessUser = () => {
    if (IS_PRODUCTION || process.env.ALLOW_DEMO_SEED !== 'true') return;
    const hasNonAdmin = users.some(u => u.role !== 'ADMIN');
    if (hasNonAdmin) return;
    const now = Date.now();
    users.push({
      id: 'user_1',
      username: 'demo_user',
      email: 'demo@le3eb.club',
      passwordHash: hashPassword('demo123'),
      role: 'USER',
      createdAt: now,
      gender: 'U',
      accountStatus: 'ACTIVE',
      followCount: 0,
      lastLoginAt: now
    });
    if (!wallets.user_1) {
      wallets.user_1 = { userId: 'user_1', balance: 120, lastUpdated: now };
    }
    persistState();
    console.log('Demo user restored for local development.');
  };
  ensureDemoBusinessUser();

  const pruneExpiredSessions = () => {
    let removed = 0;
    Object.keys(sessions).forEach(token => {
      const session = sessions[token];
      if (!session || session.expiresAt <= Date.now()) {
        delete sessions[token];
        removed += 1;
      }
    });
    if (removed > 0) {
      persistState();
      console.log(`Pruned ${removed} expired sessions on startup.`);
    }
  };
  pruneExpiredSessions();

  // --- Helper Functions ---
  const getWallet = (userId: string): Wallet => {
    if (!wallets[userId]) {
      wallets[userId] = { userId, balance: 0, lastUpdated: Date.now() };
      persistState();
    }
    return wallets[userId];
  };

  const addCoins = (userId: string, amount: number, referenceId: string, description: string) => {
    const wallet = getWallet(userId);
    wallet.balance += amount;
    wallet.lastUpdated = Date.now();
    
    const transaction: WalletTransaction = {
      id: `tx_${Math.random().toString(36).substr(2, 9)}`,
      userId,
      type: 'RECHARGE',
      amount,
      balanceAfter: wallet.balance,
      referenceId,
      timestamp: Date.now(),
      description
    };
    walletTransactions.unshift(transaction);
    persistState();
    return transaction;
  };
  const createToken = () => `sess_${crypto.randomBytes(32).toString('hex')}`;
  const getUserById = (userId: string) => users.find(user => user.id === userId);
  const toPublicUser = (user: { id: string; username: string; avatarUrl?: string; email: string; role: UserRole; adminRoleTemplate?: AdminRoleTemplate; permissions?: AdminPermission[] } | undefined) =>
    user
      ? {
          id: user.id,
          username: user.username,
          avatarUrl: user.avatarUrl ?? null,
          email: user.email,
          role: user.role,
          adminRoleTemplate: user.adminRoleTemplate,
          permissions: user.permissions || []
        }
      : null;

  const getBanError = (user: (typeof users)[number] | undefined, module: BanModuleKey): string | null => {
    if (!user) return '用户不存在';
    if (user.accountStatus === 'FROZEN') return '账号已冻结';
    if (user.accountStatus === 'RISK_HOLD' && (module === 'RECHARGE' || module === 'WITHDRAW')) return '账号风控中，暂不可充值/提现';
    if (user.banModules?.[module]) return '该能力已被封禁';
    return null;
  };

  const lifetimeRechargeUsdForUser = (userId: string) =>
    (Array.isArray(rechargeOrders) ? rechargeOrders : [])
      .filter(o => o.userId === userId && o.status === 'SUCCESS')
      .reduce((s, o) => s + o.amount, 0);

  const adjustCoinsDelta = (userId: string, delta: number, referenceId: string, description: string) => {
    const wallet = getWallet(userId);
    const next = wallet.balance + delta;
    if (next < 0) return { ok: false as const, error: '金币余额不足' };
    wallet.balance = next;
    wallet.lastUpdated = Date.now();
    walletTransactions.unshift({
      id: `tx_${Math.random().toString(36).slice(2, 11)}`,
      userId,
      type: 'ADMIN_ADJUST',
      amount: delta,
      balanceAfter: next,
      referenceId,
      timestamp: Date.now(),
      description
    });
    persistState();
    return { ok: true as const };
  };

  const adjustDiamondDelta = (userId: string, delta: number, referenceId: string, description: string) => {
    if (!diamondWallets[userId]) {
      diamondWallets[userId] = { userId, balance: 0, lastUpdated: Date.now() };
    }
    const next = diamondWallets[userId].balance + delta;
    if (next < 0) return { ok: false as const, error: '钻石余额不足' };
    diamondWallets[userId].balance = next;
    diamondWallets[userId].lastUpdated = Date.now();
    walletTransactions.unshift({
      id: `tx_d_${Math.random().toString(36).slice(2, 11)}`,
      userId,
      type: delta >= 0 ? 'INCOME' : 'WITHDRAW',
      amount: delta,
      balanceAfter: next,
      referenceId,
      timestamp: Date.now(),
      description
    });
    persistState();
    return { ok: true as const };
  };

  const appendAuditLog = (
    actorUserId: string,
    action: string,
    targetType: PersistedState['auditLogs'][number]['targetType'],
    targetId: string,
    metadata?: Record<string, unknown>
  ) => {
    const prevHash = auditLogs[0]?.hash || 'GENESIS';
    const timestamp = Date.now();
    const payload = `${prevHash}:${actorUserId}:${action}:${targetType}:${targetId}:${timestamp}:${JSON.stringify(metadata || {})}`;
    const hash = crypto.createHash('sha256').update(payload).digest('hex');
    auditLogs.unshift({
      id: `audit_${Math.random().toString(36).slice(2, 9)}`,
      actorUserId,
      action,
      targetType,
      targetId,
      metadata,
      timestamp,
      prevHash,
      hash
    });
  };
  const createRiskEvent = (
    type: 'HIGH_FREQUENCY_RECHARGE' | 'ORDER_DISPUTE' | 'NEGATIVE_BALANCE',
    relatedEntityId: string,
    severity: 'LOW' | 'MEDIUM' | 'HIGH',
    description: string
  ) => {
    riskEvents.unshift({
      id: `risk_${Math.random().toString(36).slice(2, 9)}`,
      type,
      relatedEntityId,
      severity,
      status: 'OPEN',
      description,
      createdAt: Date.now()
    });
  };
  const sendError = (
    res: express.Response,
    status: number,
    code: string,
    message: string,
    details?: Record<string, unknown>
  ) => {
    return res.status(status).json({
      error: { code, message, ...(details ? { details } : {}) },
      legacyError: message
    });
  };
  const authMiddleware: express.RequestHandler = async (req, res, next) => {
    const raw = req.headers.authorization || '';
    const token = raw.startsWith('Bearer ') ? raw.slice(7) : '';
    if (token.includes('.')) {
      const payload = await verifyAccessToken(token);
      if (payload) {
        (req as any).authUserId = payload.sub;
        (req as any).authUser = getUserById(payload.sub) || null;
        return next();
      }
    }
    const session = sessions[token];
    if (!session || session.expiresAt < Date.now()) {
      return sendError(res, 401, 'AUTH_UNAUTHORIZED', 'Unauthorized');
    }
    (req as any).authUserId = session.userId;
    (req as any).authUser = getUserById(session.userId) || null;
    next();
  };
  const requireAdmin = (permission?: AdminPermission): express.RequestHandler => {
    return (req, res, next) => {
      const user = (req as any).authUser as { role?: UserRole; permissions?: AdminPermission[]; id?: string } | null;
      if (!user || user.role !== 'ADMIN') {
        return sendError(res, 403, 'AUTH_ADMIN_ONLY', 'Admin only');
      }
      if (permission && !(user.permissions || []).includes(permission)) {
        return sendError(res, 403, 'AUTH_PERMISSION_DENIED', `Permission denied: ${permission}`, { permission });
      }
      next();
    };
  };

  const appContext: AppContext = {
    social: createSocialState(state, persistState),
    conversations: state.conversations,
    rechargePackages: RECHARGE_PACKAGES,
    rechargeOrders,
    wallets,
    walletTransactions,
    diamondWallets,
    dailyRechargeLimits,
    maxDailyRecharge: MAX_DAILY_RECHARGE,
    users,
    sessions,
    companions,
    orders,
    reviews,
    riskEvents,
    auditLogs,
    withdrawalRequests,
    moderationReports,
    couponTemplates,
    couponGrants,
    deviceBans,
    exposureLogs,
    tickets,
    exposureImpressions24h,
    exposureClicks24h,
    persistState,
    authMiddleware,
    requireAdmin,
    sendError,
    createToken,
    getUserById,
    toPublicUser,
    getWallet,
    addCoins,
    getBanError,
    lifetimeRechargeUsdForUser,
    adjustCoinsDelta,
    adjustDiamondDelta,
    appendAuditLog,
    createRiskEvent,
  };

  registerAuthRoutes(app, appContext);
  const orderFunding = createOrderFunding(appContext);
  registerBusinessRoutes(app, appContext, orderFunding);
  registerHomeBannerRoutes(app, appContext, state.homeBanners);
  registerCommunityRoutes(app, appContext, state.communityPosts);
  registerPersonalProfileRoutes(app, appContext);
  registerRelationshipRoutes(app, appContext);
  registerConversationRoutes(app, appContext, orderFunding.expireDue);

  const enrichOrder = createOrderEnricher(users, companions);

  const publicUserFields = (u: (typeof users)[number]) => ({
    id: u.id,
    username: u.username,
    email: u.email,
    role: u.role,
    gender: u.gender ?? 'U',
    phone: u.phone || '',
    country: u.country || '',
    createdAt: u.createdAt,
    lastLoginAt: u.lastLoginAt ?? u.createdAt,
    accountStatus: u.accountStatus ?? 'ACTIVE',
    followCount: u.followCount ?? 0,
    deviceId: u.deviceId || '',
    deviceModel: u.deviceModel || '',
    banModules: u.banModules || {}
  });

  // --- Admin Domain API ---
  app.get('/api/admin/dashboard', authMiddleware, requireAdmin(), (req, res) => {
    const openRisks = riskEvents.filter(event => event.status === 'OPEN');
    const unresolvedDisputes = orders.filter(order => order.status === 'DISPUTED');
    const rechargePending = rechargeOrders.filter(order => order.status === 'PENDING');
    res.json({
      me: toPublicUser((req as any).authUser),
      metrics: {
        companionsPending: companions.filter(c => c.status === 'PENDING' || c.status === 'PENDING_REVIEW').length,
        ordersDisputed: unresolvedDisputes.length,
        reviewsRejected: reviews.filter(review => review.status === 'REJECTED').length,
        openRiskEvents: openRisks.length,
        rechargePending: rechargePending.length
      },
      latestAuditLogs: auditLogs.slice(0, 30)
    });
  });

  app.get('/api/admin/role-templates', authMiddleware, requireAdmin(), (req, res) => {
    res.json(ROLE_TEMPLATES);
  });

  app.post('/api/admin/users/:id/role-template', authMiddleware, requireAdmin(), (req, res) => {
    const user = users.find(item => item.id === req.params.id);
    if (!user) return sendError(res, 404, 'ADMIN_USER_NOT_FOUND', 'User not found');
    if (user.role !== 'ADMIN') return sendError(res, 400, 'ADMIN_TARGET_NOT_ADMIN', 'Target user is not admin');
    // Role templates grant permissions, so only a super admin may assign them,
    // and never to itself (no self-escalation, no locking out the last super admin).
    const actor = (req as any).authUser as { id?: string; adminRoleTemplate?: AdminRoleTemplate } | null;
    if (actor?.adminRoleTemplate !== 'SUPER_ADMIN') {
      return sendError(res, 403, 'ADMIN_SUPER_ADMIN_ONLY', 'Only a super admin can change admin roles');
    }
    if (actor.id === user.id) return sendError(res, 403, 'ADMIN_SELF_ROLE_CHANGE', 'Admins cannot change their own role');
    const roleTemplate = req.body?.roleTemplate as AdminRoleTemplate;
    if (!roleTemplate || !ROLE_TEMPLATES[roleTemplate]) {
      return sendError(res, 400, 'ADMIN_ROLE_TEMPLATE_INVALID', 'Invalid roleTemplate');
    }
    user.adminRoleTemplate = roleTemplate;
    user.permissions = [...ROLE_TEMPLATES[roleTemplate]];
    appendAuditLog((req as any).authUserId, 'ADMIN_ROLE_TEMPLATE_UPDATE', 'finance', user.id, { roleTemplate });
    persistState();
    res.json(toPublicUser(user));
  });

  app.get('/api/admin/companions', authMiddleware, requireAdmin('COMPANION_REVIEW'), (req, res) => {
    const q = String(req.query.q || '').toLowerCase();
    const status = String(req.query.status || '');
    const sortBy = String(req.query.sortBy || 'updatedAt') as 'updatedAt' | 'createdAt' | 'hourlyRate' | 'status' | 'id';
    const sortDir = parseSortDir(req.query.sortDir);
    const filtered = companions.filter(item => {
      const matchQ = !q || item.id.toLowerCase().includes(q) || item.gameName.toLowerCase().includes(q);
      const matchStatus = !status || item.status === status || (status === 'PENDING_REVIEW' && (item.status === 'PENDING' || !resolveStoredGame(item.gameName)));
      return matchQ && matchStatus;
    });
    const sorted = sortByKey(filtered, sortBy, sortDir);
    res.json(cursorPaginate(sorted.map(companion => ({
      ...companion,
      status: companion.status === 'PENDING' ? 'PENDING_REVIEW' : companion.status,
      displayName: getUserById(companion.userId)?.username ?? null,
      avatarUrl: getUserById(companion.userId)?.avatarUrl ?? null,
      canonicalGameName: resolveStoredGame(companion.gameName)?.name ?? null,
      gameResolutionRequired: !resolveStoredGame(companion.gameName),
    })), req.query.page, req.query.pageSize, req.query.cursor));
  });

  app.post('/api/admin/companions/:id/review', authMiddleware, requireAdmin('COMPANION_REVIEW'), (req, res) => {
    const companion = companions.find(item => item.id === req.params.id);
    if (!companion) return sendError(res, 404, 'COMPANION_NOT_FOUND', 'Companion not found');
    const body = parseAdminBody(adminBodies.companionReview, req, res, sendError, 'ADMIN_ACTION_REQUIRED', 'Use APPROVE or REJECT');
    if (!body) return;
    const action = body.action;
    const reason = body.reason?.trim() ?? '';
    if (action === 'APPROVE' && !resolveStoredGame(companion.gameName)) return sendError(res, 422, 'COMPANION_GAME_REQUIRES_RESOLUTION', 'Select a supported game before approving');
    if (action === 'REJECT' && (!reason || reason.length > 1000)) return sendError(res, 400, 'COMPANION_REJECTION_REASON_REQUIRED', 'Enter a rejection reason (1–1000 characters)');
    if (companion.userId === (req as any).authUserId) return sendError(res, 403, 'COMPANION_SELF_REVIEW', 'You cannot review your own application');
    if (companion.status !== 'PENDING' && companion.status !== 'PENDING_REVIEW') return sendError(res, 409, 'COMPANION_REVIEW_NOT_PENDING', 'Only pending applications can be reviewed');
    if (body.expectedUpdatedAt !== undefined && body.expectedUpdatedAt !== companion.updatedAt) return sendError(res, 409, 'COMPANION_REVIEW_STALE', 'Application changed; reload before reviewing');
    companion.status = action === 'APPROVE' ? 'APPROVED' : 'REJECTED';
    if (action === 'REJECT') companion.rejectionReason = reason;
    else delete companion.rejectionReason;
    const applicant = getUserById(companion.userId);
    if (action === 'APPROVE' && applicant?.role === 'USER') applicant.role = 'PLAYER';
    companion.updatedAt = Date.now();
    appendAuditLog((req as any).authUserId, `COMPANION_${action}`, 'companion', companion.id, { status: companion.status, ...(action === 'REJECT' ? { reason } : {}) });
    persistState();
    res.json(companion);
  });

  app.patch('/api/admin/companions/:id/game', authMiddleware, requireAdmin('COMPANION_REVIEW'), (req, res) => {
    const companion = companions.find(item => item.id === req.params.id);
    if (!companion) return sendError(res, 404, 'COMPANION_NOT_FOUND', 'Companion not found');
    const game = typeof req.body?.gameId === 'string' ? findCatalogGame(req.body.gameId) : undefined;
    if (!game) return sendError(res, 400, 'COMPANION_GAME_INVALID', 'Select a supported game');
    const previous = companion.gameName;
    companion.gameName = game.name;
    companion.status = 'PENDING_REVIEW';
    delete companion.rejectionReason;
    companion.updatedAt = Date.now();
    appendAuditLog((req as any).authUserId, 'COMPANION_GAME_RESOLVE', 'companion', companion.id, { previous, gameId: game.id, gameName: game.name });
    persistState();
    res.json(companion);
  });

  app.patch('/api/admin/companions/:id/operator', authMiddleware, requireAdmin('COMPANION_REVIEW'), zValidate(AdminOperatorPatchSchema), (req, res) => {
    const companion = companions.find(item => item.id === req.params.id);
    if (!companion) return sendError(res, 404, 'COMPANION_NOT_FOUND', 'Companion not found');
    const body = (req as express.Request & { validatedBody: { hourlyRate?: number; services?: Array<{ id: string; name: string; unitPrice: number; unit: string }> } }).validatedBody;
    const hourlyRate = body.hourlyRate;
    const services = body.services;
    const nextRate = typeof hourlyRate === 'number' && hourlyRate > 0
      ? hourlyRate
      : Array.isArray(services) && services.length > 0
        ? services[0].unitPrice
        : companion.hourlyRate;
    const level = levelFromHourlyRate(nextRate);
    const band = assertRateInLevelBand(level, nextRate);
    if (!band.ok) {
      return sendError(res, 422, 'PRICE_OUT_OF_LEVEL_BAND', 'hourlyRate out of level band', { band: band.band, level });
    }
    if (typeof hourlyRate === 'number' && hourlyRate > 0) {
      companion.hourlyRate = hourlyRate;
    }
    if (Array.isArray(services) && services.length > 0) {
      companion.services = services;
      companion.hourlyRate = services[0].unitPrice;
    }
    companion.updatedAt = Date.now();
    appendAuditLog((req as any).authUserId, 'COMPANION_OPERATOR_UPDATE', 'companion', companion.id, {
      hourlyRate: companion.hourlyRate,
      services: companion.services
    });
    persistState();
    res.json(companion);
  });

  app.get('/api/admin/orders', authMiddleware, requireAdmin('ORDER_OPERATE'), (req, res) => {
    const q = String(req.query.q || '').toLowerCase();
    const status = String(req.query.status || '');
    const sortBy = String(req.query.sortBy || 'updatedAt') as 'updatedAt' | 'createdAt' | 'totalPrice' | 'status' | 'id';
    const sortDir = parseSortDir(req.query.sortDir);
    const filtered = orders.filter(item => {
      const matchQ = !q || item.id.toLowerCase().includes(q) || item.serviceName.toLowerCase().includes(q);
      const matchStatus = !status || item.status === status;
      return matchQ && matchStatus;
    });
    const sorted = sortByKey(filtered, sortBy, sortDir);
    res.json(cursorPaginate(sorted, req.query.page, req.query.pageSize, req.query.cursor));
  });

  app.post('/api/admin/orders/:id/action', authMiddleware, requireAdmin('ORDER_OPERATE'), (req, res) => {
    const order = orders.find(item => item.id === req.params.id);
    if (!order) return sendError(res, 404, 'ORDER_NOT_FOUND', 'Order not found');
    const action = req.body?.action;
    if (action !== 'FORCE_CANCEL' && action !== 'RESOLVE_DISPUTE' && action !== 'SETTLE_DISPUTE') {
      return sendError(res, 400, 'ADMIN_ACTION_REQUIRED', 'Use FORCE_CANCEL, RESOLVE_DISPUTE or SETTLE_DISPUTE');
    }
    if (action === 'SETTLE_DISPUTE') {
      if (order.status !== 'DISPUTED' || order.serviceDisputedAt === undefined || !order.completionProof ||
        order.fundingStatus !== 'HELD' || order.settlementDone) {
        return sendError(res, 409, 'ORDER_DISPUTE_NOT_SETTLEABLE', 'Only held service disputes with completion proof can be settled');
      }
      const companion = companions.find(item => item.id === order.companionId);
      if (!companion) return sendError(res, 409, 'ORDER_RECIPIENT_UNAVAILABLE', 'The order recipient is unavailable');
      return res.json(orderFunding.complete(order, companion.userId, Date.now(), (req as any).authUserId));
    }
    if (action === 'FORCE_CANCEL') {
      if (order.fundingStatus === 'SPENT' || order.settlementDone) {
        return sendError(res, 409, 'ORDER_ALREADY_SETTLED', 'Settled orders require a reviewed refund');
      }
      if (order.status === 'CANCELLED') return res.json(order);
      return res.json(orderFunding.cancel(order, 'ADMIN_CANCELLED', Date.now(), (req as any).authUserId));
    } else {
      if (order.status !== 'DISPUTED' || order.startException || order.serviceDisputedAt || order.fundingStatus === 'HELD' || order.fundingStatus === 'RELEASED') {
        return sendError(res, 409, 'ORDER_FUNDING_REQUIRES_RESOLUTION', 'This order requires an explicit financial resolution');
      }
      order.status = 'COMPLETED';
      order.updatedAt = Date.now();
      const relatedOpenRisk = riskEvents.find(event => event.relatedEntityId === order.id && event.status === 'OPEN');
      if (relatedOpenRisk) {
        relatedOpenRisk.status = 'RESOLVED';
        relatedOpenRisk.resolvedAt = Date.now();
        relatedOpenRisk.resolvedBy = (req as any).authUserId;
      }
    }
    appendAuditLog((req as any).authUserId, `ORDER_${action}`, 'order', order.id, { status: order.status });
    persistState();
    res.json(order);
  });

  app.get('/api/admin/reviews', authMiddleware, requireAdmin('REVIEW_MODERATE'), (req, res) => {
    const q = String(req.query.q || '').toLowerCase();
    const status = String(req.query.status || '');
    const sortBy = String(req.query.sortBy || 'updatedAt') as 'updatedAt' | 'createdAt' | 'rating' | 'status' | 'id';
    const sortDir = parseSortDir(req.query.sortDir);
    const filtered = reviews.filter(item => {
      const matchQ = !q || item.id.toLowerCase().includes(q) || item.content.toLowerCase().includes(q);
      const matchStatus = !status || item.status === status;
      return matchQ && matchStatus;
    });
    const sorted = sortByKey(filtered, sortBy, sortDir);
    res.json(cursorPaginate(sorted, req.query.page, req.query.pageSize, req.query.cursor));
  });

  app.post('/api/admin/reviews/:id/moderate', authMiddleware, requireAdmin('REVIEW_MODERATE'), (req, res) => {
    const review = reviews.find(item => item.id === req.params.id);
    if (!review) return sendError(res, 404, 'REVIEW_NOT_FOUND', 'Review not found');
    const body = parseAdminBody(adminBodies.reviewModerate, req, res, sendError, 'ADMIN_ACTION_REQUIRED', 'Use APPROVE or REJECT');
    if (!body) return;
    const action = body.action;
    review.status = action === 'APPROVE' ? 'APPROVED' : 'REJECTED';
    review.updatedAt = Date.now();
    review.moderationReason = body.reason || review.moderationReason;
    appendAuditLog((req as any).authUserId, `REVIEW_${action}`, 'review', review.id, { reason: review.moderationReason });
    persistState();
    res.json(review);
  });

  app.get('/api/admin/risk-events', authMiddleware, requireAdmin('RISK_REVIEW'), (req, res) => {
    const status = String(req.query.status || '');
    const severity = String(req.query.severity || '');
    const sortBy = String(req.query.sortBy || 'createdAt') as 'createdAt' | 'resolvedAt' | 'severity' | 'status' | 'id';
    const sortDir = parseSortDir(req.query.sortDir);
    const filtered = riskEvents.filter(item => {
      const matchStatus = !status || item.status === status;
      const matchSeverity = !severity || item.severity === severity;
      return matchStatus && matchSeverity;
    });
    const sorted = sortByKey(filtered, sortBy, sortDir);
    res.json(cursorPaginate(sorted, req.query.page, req.query.pageSize, req.query.cursor));
  });

  app.post('/api/admin/risk-events/:id/resolve', authMiddleware, requireAdmin('RISK_REVIEW'), (req, res) => {
    const event = riskEvents.find(item => item.id === req.params.id);
    if (!event) return sendError(res, 404, 'RISK_EVENT_NOT_FOUND', 'Risk event not found');
    event.status = 'RESOLVED';
    event.resolvedAt = Date.now();
    event.resolvedBy = (req as any).authUserId;
    appendAuditLog((req as any).authUserId, 'RISK_RESOLVE', 'risk', event.id, { type: event.type });
    persistState();
    res.json(event);
  });

  app.get('/api/admin/finance/reconciliation', authMiddleware, requireAdmin('FINANCE_RECON'), (req, res) => {
    const start = Number(req.query.start || 0);
    const end = Number(req.query.end || Date.now());
    const txRecords = walletTransactions.filter(tx => tx.timestamp >= start && tx.timestamp <= end);
    const completedOrders = orders.filter(order => order.status === 'COMPLETED' && (order.completedAt || 0) >= start && (order.completedAt || 0) <= end);
    const successfulRecharges = rechargeOrders.filter(order => order.status === 'SUCCESS' && order.timestamp >= start && order.timestamp <= end);
    const totalRechargeUsd = successfulRecharges.reduce((sum, order) => sum + order.amount, 0);
    const totalOrderCoins = completedOrders.reduce((sum, order) => sum + order.totalPrice, 0);
    const totalRefundCoins = txRecords.filter(tx => tx.type === 'REFUND').reduce((sum, tx) => sum + Math.abs(tx.amount), 0);
    const totalIncomeCoins = txRecords.filter(tx => tx.type === 'INCOME').reduce((sum, tx) => sum + tx.amount, 0);
    res.json({
      range: { start, end },
      summary: {
        totalRechargeUsd,
        totalOrderCoins,
        totalRefundCoins,
        totalIncomeCoins
      },
      records: txRecords.slice(0, 300)
    });
  });

  app.get('/api/admin/audit-logs', authMiddleware, requireAdmin(), (req, res) => {
    const action = String(req.query.action || '');
    const actorUserId = String(req.query.actorUserId || '');
    const start = Number(req.query.start || 0);
    const end = Number(req.query.end || Date.now());
    const sortBy = String(req.query.sortBy || 'timestamp') as 'timestamp' | 'action' | 'actorUserId' | 'targetType' | 'id';
    const sortDir = parseSortDir(req.query.sortDir);
    const filtered = auditLogs.filter(log => {
      const matchAction = !action || log.action === action;
      const matchActor = !actorUserId || log.actorUserId === actorUserId;
      const matchTime = log.timestamp >= start && log.timestamp <= end;
      return matchAction && matchActor && matchTime;
    });
    const sorted = sortByKey(filtered, sortBy, sortDir);
    res.json(cursorPaginate(sorted, req.query.page, req.query.pageSize, req.query.cursor));
  });

  app.get('/api/admin/audit-logs/report', authMiddleware, requireAdmin(), (req, res) => {
    const start = Number(req.query.start || 0);
    const end = Number(req.query.end || Date.now());
    const scoped = auditLogs.filter(log => log.timestamp >= start && log.timestamp <= end);
    const actorMap: Record<string, { actorUserId: string; actionCount: number; lastActionAt: number; actionTypes: Record<string, number> }> = {};
    scoped.forEach(log => {
      if (!actorMap[log.actorUserId]) {
        actorMap[log.actorUserId] = { actorUserId: log.actorUserId, actionCount: 0, lastActionAt: 0, actionTypes: {} };
      }
      const row = actorMap[log.actorUserId];
      row.actionCount += 1;
      row.lastActionAt = Math.max(row.lastActionAt, log.timestamp);
      row.actionTypes[log.action] = (row.actionTypes[log.action] || 0) + 1;
    });
    res.json({
      range: { start, end },
      totalLogs: scoped.length,
      actors: Object.values(actorMap).sort((a, b) => b.actionCount - a.actionCount)
    });
  });

  app.get('/api/admin/audit-logs/export', authMiddleware, requireAdmin(), (req, res) => {
    const start = Number(req.query.start || 0);
    const end = Number(req.query.end || Date.now());
    const filtered = auditLogs.filter(log => log.timestamp >= start && log.timestamp <= end);
    const rows = [
      'id,actorUserId,action,targetType,targetId,timestamp,prevHash,hash',
      ...filtered.map(log =>
        [log.id, log.actorUserId, log.action, log.targetType, log.targetId, log.timestamp, log.prevHash, log.hash]
          .map(value => `"${String(value).replace(/"/g, '""')}"`)
          .join(',')
      )
    ];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="audit-logs.csv"');
    res.send(rows.join('\n'));
  });


  app.get('/api/admin/operations/users', authMiddleware, requireAdmin(), (req, res) => {
    try {
      const q = String(req.query.q || '').toLowerCase();
      const status = String(req.query.status || '');
      const filtered = users.filter(u => {
        const st = u.accountStatus || 'ACTIVE';
        const matchQ =
          !q ||
          u.id.toLowerCase().includes(q) ||
          u.username.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q);
        const matchStatus = !status || st === status;
        return matchQ && matchStatus;
      });
      const sortDir = parseSortDir(req.query.sortDir);
      const sorted = sortByKey(filtered, 'createdAt', sortDir);
      const pageItems = sorted.map(u => ({
        ...publicUserFields(u),
        coins: getWallet(u.id).balance,
        diamonds: diamondWallets?.[u.id]?.balance ?? 0,
        lifetimeRechargeUsd: lifetimeRechargeUsdForUser(u.id),
        isCompanion: !!companions.find(c => c.userId === u.id && c.status === 'APPROVED')
      }));
      res.json(cursorPaginate(pageItems, req.query.page, req.query.pageSize, req.query.cursor));
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      console.error('[admin/operations/users]', err);
      res.status(500).json({ error: { code: 'ADMIN_OPERATIONS_USERS_FAILED', message }, legacyError: message });
    }
  });

  app.get('/api/admin/operations/users/:id', authMiddleware, requireAdmin(), (req, res) => {
    const u = users.find(x => x.id === req.params.id);
    if (!u) return sendError(res, 404, 'ADMIN_USER_NOT_FOUND', 'User not found');
    const cp = companions.find(c => c.userId === u.id);
    const ordersAsBuyer = orders.filter(o => o.userId === u.id).map(enrichOrder);
    const ordersAsCompanion = cp ? orders.filter(o => o.companionId === cp.id).map(enrichOrder) : [];
    const txs = walletTransactions.filter(t => t.userId === u.id).slice(0, 200);
    const recharges = rechargeOrders.filter(r => r.userId === u.id).slice(0, 150);
    res.json({
      user: publicUserFields(u),
      wallet: getWallet(u.id),
      diamondWallet: diamondWallets[u.id] || { userId: u.id, balance: 0, lastUpdated: Date.now() },
      lifetimeRechargeUsd: lifetimeRechargeUsdForUser(u.id),
      companion: cp || null,
      ordersAsBuyer,
      ordersAsCompanion,
      transactions: txs,
      recharges
    });
  });

  app.post('/api/admin/operations/users/:id/wallet-adjust', authMiddleware, requireAdmin('RECHARGE_MANUAL'), (req, res) => {
    const u = users.find(x => x.id === req.params.id);
    if (!u) return sendError(res, 404, 'ADMIN_USER_NOT_FOUND', 'User not found');
    // Deltas must be whole numbers sent as JSON numbers: Number('abc') is NaN, and
    // NaN slips past the `next < 0` balance guard and would be persisted.
    const body = parseAdminBody(adminBodies.walletAdjust, req, res, sendError, 'ADMIN_REASON_INVALID', 'reason must be text of at most 500 characters');
    if (!body) return;
    const wholeDelta = (value: unknown) => (value === undefined ? 0 : Number.isSafeInteger(value) ? value as number : null);
    const coinDelta = wholeDelta(body.coinDelta);
    const diamondDelta = wholeDelta(body.diamondDelta);
    if (coinDelta === null || diamondDelta === null) {
      return sendError(res, 400, 'ADMIN_WALLET_DELTA_INVALID', 'coinDelta and diamondDelta must be whole numbers');
    }
    const reason = (body.reason ?? '').trim();
    if (!reason) return sendError(res, 400, 'ADMIN_REASON_REQUIRED', 'reason required');
    if (coinDelta === 0 && diamondDelta === 0) return sendError(res, 400, 'ADMIN_WALLET_DELTA_REQUIRED', 'coinDelta or diamondDelta required');
    // Check both balances before touching either, so a failed diamond change
    // cannot leave a coin change already applied.
    if (getWallet(u.id).balance + coinDelta < 0) return sendError(res, 400, 'WALLET_ADJUST_FAILED', '金币余额不足');
    if ((diamondWallets[u.id]?.balance ?? 0) + diamondDelta < 0) return sendError(res, 400, 'WALLET_ADJUST_FAILED', '钻石余额不足');
    if (coinDelta !== 0) {
      const r = adjustCoinsDelta(u.id, coinDelta, `adm_${Date.now()}`, `[后台调账] ${reason}`);
      if (!r.ok) return sendError(res, 400, 'WALLET_ADJUST_FAILED', r.error);
    }
    if (diamondDelta !== 0) {
      const r = adjustDiamondDelta(u.id, diamondDelta, `adm_d_${Date.now()}`, `[后台调账-钻石] ${reason}`);
      if (!r.ok) return sendError(res, 400, 'WALLET_ADJUST_FAILED', r.error);
    }
    appendAuditLog((req as any).authUserId, 'USER_WALLET_ADJUST', 'user', u.id, { coinDelta, diamondDelta, reason });
    persistState();
    res.json({ ok: true, wallet: getWallet(u.id), diamondWallet: diamondWallets[u.id] || { userId: u.id, balance: 0, lastUpdated: Date.now() } });
  });

  app.post('/api/admin/operations/users/:id/voucher', authMiddleware, requireAdmin('RECHARGE_MANUAL'), (req, res) => {
    const u = users.find(x => x.id === req.params.id);
    if (!u) return sendError(res, 404, 'ADMIN_USER_NOT_FOUND', 'User not found');
    const body = parseAdminBody(adminBodies.voucher, req, res, sendError, 'ADMIN_VOUCHER_COINS_INVALID', 'coins must be a whole number from 1 to 1,000,000');
    if (!body) return;
    const coins = body.coins;
    const code = body.code || 'MANUAL';
    const ref = `voucher_${Date.now()}`;
    const r = adjustCoinsDelta(u.id, coins, ref, `[代金券] ${code}`);
    if (!r.ok) return sendError(res, 400, 'ADMIN_VOUCHER_GRANT_FAILED', r.error);
    appendAuditLog((req as any).authUserId, 'USER_VOUCHER_GRANT', 'user', u.id, { coins, code });
    persistState();
    res.json({ ok: true, wallet: getWallet(u.id) });
  });

  app.post('/api/admin/operations/users/:id/account-status', authMiddleware, requireAdmin('RISK_REVIEW'), (req, res) => {
    const u = users.find(x => x.id === req.params.id);
    if (!u) return sendError(res, 404, 'ADMIN_USER_NOT_FOUND', 'User not found');
    if (u.role === 'ADMIN') return sendError(res, 400, 'ADMIN_ACCOUNT_STATUS_FORBIDDEN', 'Cannot change admin account here');
    const body = parseAdminBody(adminBodies.accountStatus, req, res, sendError, 'ADMIN_ACCOUNT_STATUS_INVALID', 'Invalid accountStatus or banModules');
    if (!body) return;
    u.accountStatus = body.accountStatus;
    if (body.banModules) u.banModules = body.banModules;
    appendAuditLog((req as any).authUserId, 'USER_ACCOUNT_STATUS', 'user', u.id, {
      accountStatus: u.accountStatus,
      banModules: u.banModules
    });
    persistState();
    res.json(publicUserFields(u));
  });

  app.post('/api/admin/operations/users/:id/profile', authMiddleware, requireAdmin('RISK_REVIEW'), (req, res) => {
    const u = users.find(x => x.id === req.params.id);
    if (!u) return sendError(res, 404, 'ADMIN_USER_NOT_FOUND', 'User not found');
    if (u.role === 'ADMIN') return sendError(res, 400, 'ADMIN_PROFILE_EDIT_FORBIDDEN', 'Cannot edit admin profile here');
    const body = parseAdminBody(adminBodies.profile, req, res, sendError, 'ADMIN_PROFILE_INVALID', 'Invalid profile fields');
    if (!body) return;
    const { username, gender, phone, country } = body;
    if (u.birthDate && gender !== undefined && gender !== u.gender) {
      return sendError(res, 409, 'USER_GENDER_LOCKED', 'Confirmed gender cannot be changed');
    }
    if (username !== undefined) {
      if (users.some(x => x.id !== u.id && x.username === username)) {
        return sendError(res, 409, 'ADMIN_USERNAME_TAKEN', 'Username taken');
      }
      u.username = username;
    }
    if (gender !== undefined) u.gender = gender;
    if (phone !== undefined) u.phone = phone;
    if (country !== undefined) u.country = country;
    appendAuditLog((req as any).authUserId, 'USER_PROFILE_UPDATE', 'user', u.id, { username: u.username, gender: u.gender });
    persistState();
    res.json(publicUserFields(u));
  });

  app.get('/api/admin/operations/withdrawals', authMiddleware, requireAdmin('FINANCE_RECON'), (req, res) => {
    const status = String(req.query.status || '');
    const filtered = withdrawalRequests.filter(w => !status || w.status === status);
    const sorted = sortByKey(filtered, 'createdAt', 'desc');
    const enriched = sorted.map(w => ({
      ...w,
      username: users.find(u => u.id === w.userId)?.username
    }));
    res.json(cursorPaginate(enriched, req.query.page, req.query.pageSize, req.query.cursor));
  });

  app.post('/api/admin/operations/withdrawals/:id/review', authMiddleware, requireAdmin('FINANCE_RECON'), (req, res) => {
    const w = withdrawalRequests.find(x => x.id === req.params.id);
    if (!w) return sendError(res, 404, 'WITHDRAWAL_NOT_FOUND', 'Withdrawal not found');
    if (w.status !== 'PENDING') return sendError(res, 400, 'WITHDRAWAL_NOT_PENDING', 'Not pending');
    const body = parseAdminBody(adminBodies.withdrawalReview, req, res, sendError, 'WITHDRAWAL_DECISION_REQUIRED', 'decision APPROVE|REJECT required; note at most 1000 characters');
    if (!body) return;
    const decision = body.decision;
    const note = body.note ?? '';
    if (decision === 'APPROVE') {
      const bal = diamondWallets[w.userId]?.balance ?? 0;
      if (bal < w.diamondAmount) return sendError(res, 400, 'WALLET_INSUFFICIENT_DIAMONDS', 'Insufficient diamond balance');
      const r = adjustDiamondDelta(w.userId, -w.diamondAmount, w.id, `提现通过 ${w.id}`);
      if (!r.ok) return sendError(res, 400, 'WITHDRAWAL_REVIEW_FAILED', r.error);
      w.status = 'APPROVED';
    } else {
      w.status = 'REJECTED';
    }
    w.reviewedAt = Date.now();
    w.reviewedBy = (req as any).authUserId;
    w.adminNote = note;
    appendAuditLog((req as any).authUserId, `WITHDRAW_${decision}`, 'withdrawal', w.id, { status: w.status, note });
    persistState();
    res.json(w);
  });

  app.get('/api/admin/operations/reports', authMiddleware, requireAdmin('REVIEW_MODERATE'), (req, res) => {
    const status = String(req.query.status || '');
    const filtered = moderationReports.filter(r => !status || r.status === status);
    const sorted = sortByKey(filtered, 'createdAt', 'desc');
    const enriched = sorted.map(r => ({
      ...r,
      reporterUsername: users.find(u => u.id === r.reporterUserId)?.username
    }));
    res.json(cursorPaginate(enriched, req.query.page, req.query.pageSize, req.query.cursor));
  });

  app.post('/api/admin/operations/reports/:id/resolve', authMiddleware, requireAdmin('REVIEW_MODERATE'), (req, res) => {
    const r = moderationReports.find(x => x.id === req.params.id);
    if (!r) return sendError(res, 404, 'REPORT_NOT_FOUND', 'Report not found');
    const body = parseAdminBody(adminBodies.reportResolve, req, res, sendError, 'REPORT_STATUS_INVALID', 'status RESOLVED|DISMISSED required; note at most 1000 characters');
    if (!body) return;
    r.status = body.status;
    r.resolutionNote = body.note ?? '';
    appendAuditLog((req as any).authUserId, 'REPORT_RESOLVE', 'report', r.id, { status: r.status });
    persistState();
    res.json(r);
  });

  registerAdminReportRoutes(app, appContext, enrichOrder);

  registerFinanceRoutes(app, appContext);

  registerOpsRoutes(app, {
    sendError,
    authMiddleware,
    requireAdmin,
    getUserById,
    couponTemplates,
    couponGrants,
    deviceBans,
    exposureLogs,
    tickets,
    walletTransactions,
    persistState,
    appendAuditLog,
  });

  registerUploadRoutes(app, appContext);

  startSettlementCron(async weekKey => {
    logger.info({ weekKey }, 'settlement_cron_tick');
  });

  // --- Vite Integration ---
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distCandidates = [path.join(process.cwd(), 'dist'), path.join(process.cwd(), 'client', 'dist')];
    const distPath = distCandidates.find(candidate => fs.existsSync(path.join(candidate, 'index.html')));
    if (!distPath) {
      throw new Error('Production build not found. Run npm run build before starting NODE_ENV=production.');
    }
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }
  app.use(jsonErrorHandler);

  const server = app.listen(PORT, '0.0.0.0', () => {
    logger.info({ port: PORT }, 'server_started');
    if (env.STAGING_MODE === 'true') {
      void verifyStagingAccess(`http://127.0.0.1:${PORT}`, env.STAGING_ACCESS_PASSWORD!)
        .then(() => logger.info('staging_access_verified: private homepage and readiness protected; authenticated session works'))
        .catch(() => { logger.error('staging_access_verification_failed'); process.exit(1); });
    }
  });

  const expireWaitingOrders = () => {
    try { orderFunding.expireDue(); }
    catch (error) { logger.error({ err: error }, 'order_hold_expiry_failed'); }
  };
  expireWaitingOrders();
  const orderExpiryTimer = setInterval(expireWaitingOrders, 10_000);
  orderExpiryTimer.unref();

  // One snapshot per UTC day, checked hourly so a long-running process still rotates.
  const takeSnapshot = () => {
    try {
      const written = snapshotStorage(DATA_FILE, path.join(DATA_DIR, 'snapshots'), Date.now(), env.STORAGE_SNAPSHOT_KEEP);
      if (written) logger.info({ path: written }, 'storage_snapshot_written');
    } catch (error) { logger.error({ err: error }, 'storage_snapshot_failed'); }
  };
  takeSnapshot();
  const snapshotTimer = setInterval(takeSnapshot, 3600_000);
  snapshotTimer.unref();

  const gracefulShutdown = (signal: string) => {
    clearInterval(orderExpiryTimer);
    clearInterval(snapshotTimer);
    logger.info({ signal }, 'shutdown_started');
    shuttingDown = true;
    server.close(() => {
      logger.info('shutdown_complete');
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 30_000).unref();
  };
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  // Request rejections are caught by catchAsyncErrors; anything else (timers,
  // fire-and-forget promises) is logged instead of killing the process, since
  // Railway only restarts a crashing service three times.
  process.on('unhandledRejection', reason => logger.error({ err: reason }, 'unhandled_rejection'));
  // State may be corrupt after an uncaught exception: stop with a failure code
  // so Railway's ON_FAILURE policy restarts the service.
  process.on('uncaughtException', error => {
    logger.fatal({ err: error }, 'uncaught_exception');
    clearInterval(orderExpiryTimer);
    server.close(() => process.exit(1));
    setTimeout(() => process.exit(1), 5_000).unref();
  });
}

startServer();
