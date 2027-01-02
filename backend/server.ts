import { acquireJsonWriter } from './storage/jsonWriter.js';
import { notificationVisible, notifyTimeouts } from './domain/agencyNotifications.js';
import { registerGiftRoutes } from './routes/gifts.js';
import { registerLedgerRoutes } from './routes/assetLedger.js';
import { createAssetLedgerService, migrateStateToV16 } from './domain/assetLedger.js';
import { countryRegion } from './domain/regions.js';
import { storageConnectSources } from './config/storageCsp.js';
import { S3Client } from '@aws-sdk/client-s3';
import { createSnapshotBackup, validateBackupConfig } from './storage/snapshotBackup.js';
import { createSocialState } from './domain/social.js';
import { loadContentWordlistFromEnv } from './domain/contentWordlist.js';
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
import { validateLevelingConfig } from './policy/index.js';
import { hashPassword as hashPasswordArgon } from './auth/password.js';
import { verifyAccessToken } from './auth/tokens.js';
import { getCache } from './cache/redis.js';
import { metricsMiddleware, register as metricsRegister, withdrawPendingCount } from './observability/metrics.js';
import { metricsAccess } from './observability/metricsAccess.js';
import { resolveObjectStore } from './storage/objectStore.js';
import { createReadinessHandler } from './observability/readiness.js';
import { catchUpInSteps, createSettlementCoordinator, startSettlementCron } from './jobs/settlementCron.js';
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
  type ModerationReport,
  type PersistedState,
  type WithdrawalRequest,
  type UserRole,
} from './domain/types.js';
import { getBanError } from './domain/banError.js';
import type { AppContext } from './app/context.js';
import { DATA_DIR, DATA_FILE, legacyHashPassword as hashPassword, loadState, normalizeUserPassword, saveState } from './state/jsonState.js';
import { snapshotStorage } from './state/snapshots.js';
import { configuredSender, createDevicePush } from './domain/devicePush.js';
import { switchSessionFormat } from './auth/sessionCutover.js';
import { registerAuthRoutes } from './routes/auth.js';
import { createAccountDeletion } from './domain/accountDeletion.js';
import { registerAccountDeletion } from './routes/accountDeletion.js';
import { purgeAccountAvatars } from './storage/accountAvatars.js';
import { createAccountRetention, type RetentionRunSummary } from './domain/accountRetention.js';
import { registerAccountRetention } from './routes/accountRetention.js';
import { createRetentionFiles, createRetentionRunLog, oldestSnapshotDays } from './storage/retentionFiles.js';
import { registerBusinessRoutes } from './routes/business.js';
import { playerMembership, type AgencyState } from './domain/agencies.js';
import { sweepLeaves } from './domain/agencyLeave.js';
import { registerAgencyRoutes } from './routes/agencies.js';
import { PLAYER_APPLICATION_API_ROUTES } from '../shared/playerApplications.js';
import { registerPlayerApplicationRoutes } from './routes/playerApplications.js';
import { registerPlayerServiceRoutes } from './routes/playerServices.js';
import { registerCommunityRoutes } from './routes/community.js';
import { registerPersonalProfileRoutes } from './routes/personalProfile.js';
import { registerHomeBannerRoutes } from './routes/homeBanners.js';
import { createOrderFunding } from './domain/orderFunding.js';
import { registerConversationRoutes } from './routes/conversations.js';
import { registerGreetingRoutes } from './routes/greetings.js';
import { buildRechargePackages, moneyConfig, validatePackages } from './policy/moneyConfig.js';
import { registerFinanceRoutes } from './routes/finance.js';
import { registerUploadRoutes } from './routes/uploads.js';
import { createPgProbe } from './storage/postgres.js';
import { createOrderEnricher, registerAdminReportRoutes } from './routes/adminReports.js';
import { registerAdminAccessRoutes } from './routes/adminAccess.js';
import { registerAdminOperationsRoutes } from './routes/adminOperations.js';
import { registerAdminReviewRoutes } from './routes/adminReview.js';
import { registerRegionRoutes } from './routes/regions.js';
import { createCompanionLevelService } from './domain/companionLevelService.js';
import { registerCompanionLevelRoutes } from './routes/companionLevels.js';

const IS_PRODUCTION = process.env.NODE_ENV === 'production';

async function startServer() {
  const env = loadEnv();
  // In production a configured wordlist that cannot be loaded stops startup; elsewhere it is only a warning.
  const contentWordlist = loadContentWordlistFromEnv(env.CONTENT_WORDLIST_PATH, logger, { production: IS_PRODUCTION });
  const pgProbe = createPgProbe(env.DATABASE_URL);
  const RECHARGE_PACKAGES = buildRechargePackages(moneyConfig);
  validatePackages(RECHARGE_PACKAGES, moneyConfig);
  await initSentry();
  validateLevelingConfig();
  const app = express();
  // Historical orders, ledger entries, receipts and audit metadata remain intact on disk.
  app.set('json replacer', publicAssetField);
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
        connectSrc: ["'self'", ...storageConnectSources(env.S3_ENDPOINT, env.S3_BUCKET, env.S3_FORCE_PATH_STYLE),
          ...(googleEnabled ? ['https://accounts.google.com/gsi/'] : [])],
        imgSrc: ["'self'", 'data:', 'blob:', ...(avatarOrigin?.protocol === 'https:' ? [avatarOrigin.origin] : [])],
        ...(googleEnabled ? {
          scriptSrc: ["'self'", 'https://accounts.google.com/gsi/client'],
          frameSrc: ['https://accounts.google.com/gsi/'],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://accounts.google.com/gsi/style'],
        } : {}),
      },
    },
    crossOriginOpenerPolicy: googleEnabled ? { policy: 'same-origin-allow-popups' } : undefined,
  }));
  const allowlist = (process.env.CORS_ALLOWLIST || 'http://localhost:3000,http://localhost:5173').split(',').map(s => s.trim());
  app.use(cors({ origin: allowlist, credentials: true }));
  app.use(rateLimit({ windowMs: 60_000, max: env.RATE_LIMIT_PER_MINUTE, skip: req => ['/healthz', '/ready', '/metrics'].includes(req.path) }));
  if (env.STAGING_MODE === 'true') app.use(stagingAccess(env.STAGING_ACCESS_PASSWORD!));
  app.use(metricsMiddleware());
  app.use(express.json({ limit: '1mb' }));
  app.get('/healthz', (_req, res) => res.json({ ok: true, t: Date.now() }));
  const hasObjectStoreSettings = Boolean(env.S3_BUCKET || env.S3_ACCESS_KEY_ID || env.S3_SECRET_ACCESS_KEY);
  app.get('/ready', createReadinessHandler({
    checkPostgres: env.DATABASE_URL ? () => pgProbe.ping() : undefined,
    isShuttingDown: () => shuttingDown,
    checkCache: async () => (await getCache().ping()) === 'PONG',
    checkObjectStore: hasObjectStoreSettings
      ? async () => Boolean(env.S3_BUCKET && env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY)
        && await resolveObjectStore().ping()
      : undefined,
  }));
  app.get('/metrics', metricsAccess({ token: env.METRICS_TOKEN, production: env.NODE_ENV === 'production' }), async (_req, res) => {
    res.setHeader('Content-Type', metricsRegister.contentType);
    res.end(await metricsRegister.metrics());
  });

  // --- Runtime data ---

  acquireJsonWriter(DATA_DIR);
  const state = loadState();
  if (switchSessionFormat(state, 'bound-v1')) saveState(state);

  const rechargeOrders: RechargeOrder[] = state.rechargeOrders;
  const wallets: Record<string, Wallet> = state.wallets;
  const walletTransactions: WalletTransaction[] = state.walletTransactions;
  const diamondWallets: Record<string, { userId: string; balance: number; lastUpdated: number }> = state.diamondWallets;

  // --- Risk Control State ---
  const dailyRechargeLimits: Record<string, { amount: number; lastReset: number }> = state.dailyRechargeLimits;
  const MAX_DAILY_RECHARGE = moneyConfig.maxDailyRechargeUsd;
  const users = state.users;
  const sessions = state.sessions;
  const companions = state.companions;
  const exposureImpressions24h = new Map<string, number>();
  const exposureClicks24h = new Map<string, number>();
  const couponTemplates: CouponTemplate[] = state.couponTemplates;
  const couponGrants: CouponGrant[] = state.couponGrants;
  const deviceBans: DeviceBan[] = state.deviceBans;
  const exposureLogs: ExposureLog[] = state.exposureLogs;
  const tickets: SupportTicket[] = state.tickets;
  const systemNotifications = state.systemNotifications!;
  const orders = state.orders;
  const reviews: PersistedState['reviews'] = state.reviews;
  const riskEvents: PersistedState['riskEvents'] = state.riskEvents || [];
  const auditLogs = state.auditLogs || [];
  const withdrawalRequests: WithdrawalRequest[] = state.withdrawalRequests || [];
  const moderationReports: ModerationReport[] = state.moderationReports || [];
  const push = createDevicePush(state, getCache, configuredSender(env));
  const persistState = () => push.save(() => saveState(state));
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
      country: 'SA', region: countryRegion('SA') ?? 'ar',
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
      migrateStateToV16(state, now);
    }
    persistState();
    console.log('Demo user restored for local development.');
  };
  ensureDemoBusinessUser();

  const pruneExpiredSessions = () => {
    let removed = 0;
    Object.keys(sessions).forEach(token => {
      const session = sessions[token];
      // A local refresh binding can outlive its legacy login. The middleware
      // still enforces the original legacy expiry independently.
      if (!session || (session.expiresAt <= Date.now() && (session.localRefresh?.expiresAt ?? 0) <= Date.now())) {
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

  const createToken = () => `sess_${crypto.randomBytes(32).toString('hex')}`;
  const getUserById = (userId: string) => users.find(user => user.id === userId);
  const toPublicUser = (user: { id: string; username: string; avatarUrl?: string; email: string; role: UserRole; passwordHash?: string; adminRoleTemplate?: AdminRoleTemplate; permissions?: AdminPermission[] } | undefined) =>
    user
      ? {
          id: user.id,
          username: user.username,
          avatarUrl: user.avatarUrl ?? null,
          email: user.email,
          role: user.role,
          adminRoleTemplate: user.adminRoleTemplate,
          permissions: user.permissions || [],
          hasPassword: Boolean(user.passwordHash && user.passwordHash.trim()),
        }
      : null;

  const lifetimeRechargeUsdForUser = (userId: string) =>
    (Array.isArray(rechargeOrders) ? rechargeOrders : [])
      .filter(o => o.userId === userId && o.status === 'SUCCESS')
      .reduce((s, o) => s + o.amount, 0);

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
  type AuthRequest = express.Request & { authUserId?: string; authUser?: (typeof users)[number] | null; authJti?: string };
  const ordinarySessionBlocked = (user: (typeof users)[number]) =>
    Boolean(user.deletion) || user.accountStatus === 'FROZEN' || user.accountStatus === 'RISK_HOLD';
  const authMiddleware: express.RequestHandler = async (req, res, next) => {
    const unauthorized = () => req.route?.path === PLAYER_APPLICATION_API_ROUTES.getEvidence.path
      ? res.sendStatus(404) : sendError(res, 401, 'AUTH_UNAUTHORIZED', 'Unauthorized');
    const authReq = req as AuthRequest;
    const raw = req.headers.authorization || '';
    const token = raw.startsWith('Bearer ') ? raw.slice(7) : '';
    if (token.includes('.')) {
      const payload = await verifyAccessToken(token);
      if (payload) {
        const user = getUserById(payload.sub);
        if (
          !user
          || ordinarySessionBlocked(user)
          || (user.authVersion ?? 0) !== (payload.authVersion ?? 0)
          || (user.tokenEpoch ?? 0) !== (payload.epoch ?? 0)
        ) {
          return unauthorized();
        }
        authReq.authUserId = payload.sub;
        authReq.authUser = user;
        authReq.authJti = payload.jti;
        return next();
      }
    }
    const session = sessions[token];
    if (!session || session.expiresAt < Date.now()) {
      return unauthorized();
    }
    const user = getUserById(session.userId);
    if (!user || ordinarySessionBlocked(user) || (user.authVersion ?? 0) !== (session.authVersion ?? 0)) {
      return unauthorized();
    }
    authReq.authUserId = session.userId;
    authReq.authUser = user;
    next();
  };
  const requireAdmin = (permission?: AdminPermission): express.RequestHandler => {
    return (req, res, next) => {
      const user = (req as express.Request & { authUser?: (typeof users)[number] }).authUser;
      if (!user || user.role !== 'ADMIN') {
        return sendError(res, 403, 'AUTH_ADMIN_ONLY', 'Admin only');
      }
      const role = user.adminRoleTemplate;
      // Template is a ceiling, never a substitute for the stored grants. Existing
      // super admins predate the ticket grant and retain access without a migration.
      if (permission === 'TICKET_MANAGE' && role === 'SUPER_ADMIN') return next();
      if (!role || !Object.hasOwn(ROLE_TEMPLATES, role) ||
          (role === 'SUPPORT_ADMIN' && permission !== 'TICKET_MANAGE') ||
          (permission && (!ROLE_TEMPLATES[role].includes(permission) || !user.permissions?.includes(permission)))) {
        return sendError(res, 403, 'AUTH_PERMISSION_DENIED', `Permission denied: ${permission ?? 'admin access'}`, { permission });
      }
      next();
    };
  };

  const agencies = state as typeof state & AgencyState;
  const companionLevelService = createCompanionLevelService(state, persistState);
  const appContext: AppContext = {
    agencyState: agencies,
    playerMembership: id => playerMembership(agencies, getUserById, id),
    diamondPolicies: state.diamondPolicies ??= [],
    regionRequests: state.regionRequests!,
    social: createSocialState(state, persistState),
    contentWordlist,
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
    companionGames: state.companionGames!,
    companionServices: state.companionServices!,
    gamePolicies: state.gamePolicies!,
    playerApplications: state.playerApplications!,
    playerDrafts: state.playerDrafts!,
    playerIdempotencyRecords: state.playerIdempotencyRecords!,
    companionLevels: state.companionLevels!,
    companionLevelSettlements: state.companionLevelSettlements!,
    companionLoginDays: state.companionLoginDays!,
    companionSettlementRuns: state.companionSettlementRuns!,
    companionLevelConfigs: state.companionLevelConfigs!,
    companionLevelService,
    orders,
    reviews,
    riskEvents,
    auditLogs,
    withdrawalRequests,
    moderationReports,
    communityPosts: state.communityPosts,
    moderationAppeals: state.moderationAppeals!,
    couponTemplates,
    couponGrants,
    deviceBans,
    exposureLogs,
    tickets,
    systemNotifications,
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
    ledger: createAssetLedgerService(state, persistState),
    ledgerState: state,
    getBanError,
    lifetimeRechargeUsdForUser,
    appendAuditLog,
    createRiskEvent,
  };

  registerLedgerRoutes(app, appContext);
  registerGiftRoutes(app, appContext);
  registerRegionRoutes(app, appContext);
  registerAuthRoutes(app, appContext, push);
  const accountDeletion = createAccountDeletion(state, persistState);
  registerAccountDeletion(app, appContext, accountDeletion);
  const retentionRuns = createRetentionRunLog(path.join(DATA_DIR, 'retention-runs.json'));
  const accountRetention = createAccountRetention(state, persistState, {
    enabled: () => env.ACCOUNT_RETENTION_PURGE_ENABLED === 'true',
    files: createRetentionFiles(),
    recordRun: summary => retentionRuns.append(summary),
    oldestSnapshotDays: now => oldestSnapshotDays(path.join(DATA_DIR, 'snapshots'), now),
    lastTrustedRunAt: async () => (await retentionRuns.read<RetentionRunSummary>())
      .find(run => !run.clockGuard || run.trigger === 'ADMIN')?.startedAt ?? null,
  });
  registerAccountRetention(app, appContext, accountRetention, () => retentionRuns.read<RetentionRunSummary>());
  const orderFunding = createOrderFunding(appContext, (orderId, code) => {
    logger.error({ orderId, code }, 'order_confirmation_deferred');
  });
  registerBusinessRoutes(app, appContext, orderFunding);
  const settlementCoordinator = createSettlementCoordinator(catchUpInSteps(companionLevelService), {
    // Something is left when a week is still unsettled or a settled week still owes a companion.
    hasPendingWork: () => {
      const status = companionLevelService.getSettlementStatus();
      return status.pendingWeeks.length > 0 || status.pendingCompanions > 0;
    },
    autoRetry: env.SETTLEMENT_CRON_DISABLED !== 'true',
  });
  registerCompanionLevelRoutes(app, appContext, companionLevelService, settlementCoordinator);
  registerAgencyRoutes(app, appContext, agencies);
  registerPlayerApplicationRoutes(app, appContext);
  registerPlayerServiceRoutes(app, appContext);
  registerHomeBannerRoutes(app, appContext, state.homeBanners);
  registerCommunityRoutes(app, appContext, state.communityPosts);
  registerPersonalProfileRoutes(app, appContext);
  registerRelationshipRoutes(app, appContext);
  const greetings = state.greetings ??= [];
  registerConversationRoutes(app, appContext, orderFunding.expireDue, greetings);
  registerGreetingRoutes(app, appContext, greetings);

  const enrichOrder = createOrderEnricher(users, companions);


  // --- Admin Domain API (routes live in backend/routes/admin*.ts) ---
  registerAdminAccessRoutes(app, appContext);
  registerAdminReviewRoutes(app, appContext, orderFunding);
  registerAdminOperationsRoutes(app, appContext, enrichOrder);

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
    notificationVisible: item => notificationVisible(appContext, agencies, item),
    systemNotifications,
    communityPosts: state.communityPosts,
    auditLogs,
    walletTransactions,
    persistState,
    appendAuditLog,
  });

  registerUploadRoutes(app, appContext);

  if (env.SETTLEMENT_CRON_DISABLED !== 'true') {
    try {
      companionLevelService.ensureLaunchConfig();
    } catch (err) {
      logger.error({ err }, 'settlement_launch_config_init_failed');
    }
  }

  if (env.SETTLEMENT_CRON_DISABLED !== 'true') {
    void settlementCoordinator.runStartupSafe();
  }

  startSettlementCron(settlementCoordinator);

  // --- Client (H5 + admin) ---
  if (env.SERVE_CLIENT === 'false') {
    // API only: integration tests never load pages, so they skip Vite entirely.
  } else if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      // Never let Vite's file server bypass application or evidence authorization.
      server: { middlewareMode: true, fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', DATA_DIR + '/**'] } },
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

  // Backup configuration is opt-in; the default path creates no S3 client or network calls.
  const backupConfig = { enabled: env.STORAGE_BACKUP_ENABLED === 'true', bucketVisibility: env.S3_BUCKET_VISIBILITY,
    publicBaseUrl: env.S3_PUBLIC_BASE_URL, prefix: env.STORAGE_BACKUP_PREFIX, bucket: env.S3_BUCKET,
    accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY };
  validateBackupConfig(backupConfig);
  const backup = backupConfig.enabled ? createSnapshotBackup(backupConfig, new S3Client({
    endpoint: env.S3_ENDPOINT, region: env.S3_REGION, forcePathStyle: env.S3_FORCE_PATH_STYLE, maxAttempts: 3,
    requestHandler: { connectionTimeout: 3000, requestTimeout: 10000 },
    credentials: { accessKeyId: env.S3_ACCESS_KEY_ID!, secretAccessKey: env.S3_SECRET_ACCESS_KEY! },
  })) : null;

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

  const escalateLeaves = () => {
    try {
      const expired = sweepLeaves(agencies, persistState);
      if (expired.length) notifyTimeouts(appContext, expired);
    }
    catch { logger.error('agency_leave_escalation_failed'); }
  };
  escalateLeaves();
  const leaveTimer = setInterval(escalateLeaves, 60_000);
  leaveTimer.unref();

  const executeAccountDeletions = () => {
    try { accountDeletion.executeDue(); }
    catch { logger.error('account_deletion_execution_failed'); }
    void accountDeletion.cleanupAvatars(purgeAccountAvatars).catch(() => logger.error('account_avatar_cleanup_failed'));
  };
  executeAccountDeletions();
  const deletionTimer = setInterval(executeAccountDeletions, 60_000);
  deletionTimer.unref();

  // At start and once a day. Counts only unless ACCOUNT_RETENTION_PURGE_ENABLED is on.
  const runAccountRetention = () => {
    void accountRetention.run({ trigger: 'TIMER' })
      .then(summary => logger.info({ mode: summary.mode, held: summary.accountsHeld, purged: summary.accountsPurged,
        failed: summary.accountsFailed, invalidDates: summary.accountsInvalidDates, clockGuard: summary.clockGuard }, 'account_retention_run'))
      .catch(error => logger.error({ reason: error instanceof Error ? error.message : 'unknown' }, 'account_retention_run_failed'));
  };
  runAccountRetention();
  const retentionTimer = setInterval(runAccountRetention, 24 * 3600_000);
  retentionTimer.unref();

  // One snapshot per UTC day, checked hourly so a long-running process still rotates.
  const takeSnapshot = () => {
    try {
      const written = snapshotStorage(DATA_FILE, path.join(DATA_DIR, 'snapshots'), Date.now(), env.STORAGE_SNAPSHOT_KEEP);
      if (written) logger.info({ path: written }, 'storage_snapshot_written');
    } catch (error) { logger.error({ err: error }, 'storage_snapshot_failed'); }
    if (backup) void backup.sync(path.join(DATA_DIR, 'snapshots'))
      .then(result => { if (result.uploaded || result.failed) logger.info(result, 'storage_backup_result'); })
      .catch(() => logger.error('storage_backup_failed'));
  };
  takeSnapshot();
  const snapshotTimer = setInterval(takeSnapshot, 3600_000);
  snapshotTimer.unref();

  const gracefulShutdown = (signal: string) => {
    clearInterval(orderExpiryTimer);
    clearInterval(snapshotTimer);
    clearInterval(leaveTimer);
    clearInterval(deletionTimer);
    clearInterval(retentionTimer);
    logger.info({ signal }, 'shutdown_started');
    shuttingDown = true;
    server.close(async () => {
      await pgProbe.close();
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

const retiredFields = new Set(['coinSplit','coinBucket','giftedAmount','giftedBalanceAfter','giftedBalance',
  'purchasedBalance','purchasedDebt','purchasedCoins','giftedCoins','gifted','purchased','frozenPurchased',
  'frozenGifted','giftedAvailable','purchasedAvailable','purchasedBalanceAfter']);
function publicAssetField(key: string, value: unknown) {
  if (retiredFields.has(key)) return undefined;
  if (key === 'bucket' && (value === 'GIFTED' || value === 'PURCHASED')) return 'COIN';
  if (key === 'sourceType' && (value === 'ADMIN_GIFTED' || value === 'ADMIN_PURCHASED')) return 'ADMIN_COIN';
  if (value && typeof value === 'object' && 'purchasedCoins' in value && 'giftedCoins' in value)
    return { ...value, coins: Number(value.purchasedCoins) + Number(value.giftedCoins) };
  if (key === 'payment' && value && typeof value === 'object' && 'gifted' in value && 'purchased' in value)
    return { ...value, coins: Number(value.gifted) + Number(value.purchased) };
  return value;
}
