import { COMPLETION_WINDOW_MS } from '../domain/orderFunding.js';
import { validateAgencyOrders } from '../domain/agencyAttribution.js';
import { validateAgencyState } from '../domain/agencies.js';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  ROLE_TEMPLATES,
  type AdminPermission,
  type PersistedState,
  type UserEntity,
} from '../domain/types.js';
import { migrateStateToV16, unifyCoins, protectLedger, verifyLedgerInvariants } from '../domain/assetLedger.js';
import {
  migrateCompanionProfilesToV17,
  reconcileLegacyCompanions,
  verifyCompanionSplitInvariants,
} from '../domain/companionProfile.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
// Defaults to backend/data next to the code (dist-server/backend/data once
// built), which is where the staging volume is mounted. STORAGE_DATA_DIR moves
// it, e.g. to a volume path that does not depend on the build layout.
export const DATA_DIR = process.env.STORAGE_DATA_DIR
  ? path.resolve(process.env.STORAGE_DATA_DIR)
  : path.join(__dirname, '..', 'data');
export const DATA_FILE = path.join(DATA_DIR, 'storage.json');
export const STORAGE_SCHEMA_VERSION = 18;

export const legacyHashPassword = (password: string, salt = crypto.randomBytes(16).toString('hex')) => {
  const digest = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${digest}`;
};

export const legacyVerifyPassword = (password: string, storedHash: string) => {
  const [salt, digest] = storedHash.split(':');
  if (!salt || !digest) return false;
  const candidate = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(digest, 'hex');
  return expected.length === candidate.length && crypto.timingSafeEqual(expected, candidate);
};

export const normalizeUserPassword = (user: UserEntity) => {
  if (!user.passwordHash && user.password) {
    user.passwordHash = legacyHashPassword(user.password);
  }
  delete user.password;
};

export const defaultState = (): PersistedState => ({
  schemaVersion: STORAGE_SCHEMA_VERSION,
  regionRequests: [],
  homeBanners: [],
  communityPosts: [],
  relationships: [],
  socialNotifications: [],
  pushDevices: [],
  greetings: [],
  systemNotifications: [],
  rechargeOrders: [],
  wallets: {},
  walletTransactions: [],
  diamondWallets: {},
  assetLedgerEntries: [],
  assetLots: [],
  assetAllocationEdges: [],
  debtObligations: [],
  dailyRechargeLimits: {},
  users: [],
  sessions: {},
  companions: [],
  companionGames: [],
  companionServices: [],
  gamePolicies: [],
  agencies: [],
  agencyOrderAttributions: [],
  agencyMemberships: [],
  agencyApplications: [],
  agencyInvitations: [],
  agencyCooldowns: [],
  agencyWrites: [],
  playerApplications: [],
  playerDrafts: [],
  playerIdempotencyRecords: [],
  companionLevels: [],
  companionLevelSettlements: [],
  companionLoginDays: [],
  companionSettlementRuns: [],
  companionLevelConfigs: [],
  conversations: [],
  orders: [],
  reviews: [],
  riskEvents: [],
  auditLogs: [],
  diamondPolicies: [],
  financeReviews: [],
  savedPayoutAccounts: [],
  withdrawalRequests: [],
  moderationReports: [],
  moderationAppeals: [],
  couponTemplates: [],
  couponGrants: [],
  deviceBans: [],
  exposureLogs: [],
  tickets: [],
});

export const sanitizePersistedState = (s: PersistedState) => {
  if (!Array.isArray(s.regionRequests)) s.regionRequests = [];
  if (!Array.isArray(s.communityPosts)) s.communityPosts = [];
  if (!Array.isArray(s.relationships)) s.relationships = [];
  if (!Array.isArray(s.socialNotifications)) s.socialNotifications = [];
  if (!Array.isArray(s.pushDevices)) s.pushDevices = [];
  if (!Array.isArray(s.greetings)) s.greetings = [];
  if (!Array.isArray(s.systemNotifications)) s.systemNotifications = [];
  if (!Array.isArray(s.homeBanners)) s.homeBanners = [];
  if (!Array.isArray(s.rechargeOrders)) (s as any).rechargeOrders = [];
  if (!Array.isArray(s.walletTransactions)) (s as any).walletTransactions = [];
  if (!s.wallets || typeof s.wallets !== 'object' || Array.isArray(s.wallets)) (s as any).wallets = {};
  if (!s.diamondWallets || typeof s.diamondWallets !== 'object' || Array.isArray(s.diamondWallets)) (s as any).diamondWallets = {};
  if (!Array.isArray(s.assetLedgerEntries)) s.assetLedgerEntries = [];
  if (!Array.isArray(s.assetLots)) s.assetLots = [];
  if (!Array.isArray(s.assetAllocationEdges)) s.assetAllocationEdges = [];
  if (!Array.isArray(s.debtObligations)) s.debtObligations = [];
  if (!s.dailyRechargeLimits || typeof s.dailyRechargeLimits !== 'object' || Array.isArray(s.dailyRechargeLimits)) {
    (s as any).dailyRechargeLimits = {};
  }
  if (!Array.isArray(s.users)) (s as any).users = [];
  if (!Array.isArray(s.companions)) (s as any).companions = [];
  if (!Array.isArray(s.companionGames)) s.companionGames = [];
  if (!Array.isArray(s.companionServices)) s.companionServices = [];
  if (!Array.isArray(s.gamePolicies)) s.gamePolicies = [];
  s.agencies ??= [];
  s.agencyMemberships ??= [];
  s.agencyApplications ??= [];
  s.agencyInvitations ??= [];
  s.agencyCooldowns ??= [];
  s.agencyWrites ??= [];
  s.playerApplications ??= [];
  s.playerDrafts ??= [];
  if (!Array.isArray(s.playerIdempotencyRecords)) s.playerIdempotencyRecords = [];
  if (!Array.isArray(s.companionLevels)) s.companionLevels = [];
  if (!Array.isArray(s.companionLevelSettlements)) s.companionLevelSettlements = [];
  if (!Array.isArray(s.companionLoginDays)) s.companionLoginDays = [];
  if (!Array.isArray(s.companionSettlementRuns)) s.companionSettlementRuns = [];
  if (!Array.isArray(s.companionLevelConfigs)) s.companionLevelConfigs = [];
  if (!Array.isArray(s.conversations)) s.conversations = [];
  if (!Array.isArray(s.orders)) (s as any).orders = [];
  if (!Array.isArray(s.reviews)) (s as any).reviews = [];
  if (!Array.isArray(s.riskEvents)) (s as any).riskEvents = [];
  if (!Array.isArray(s.auditLogs)) (s as any).auditLogs = [];
  if (!Array.isArray((s as any).withdrawalRequests)) (s as any).withdrawalRequests = [];
  if (!Array.isArray((s as any).moderationReports)) (s as any).moderationReports = [];
  if (!Array.isArray((s as any).moderationAppeals)) (s as any).moderationAppeals = [];
  if (!Array.isArray((s as any).couponTemplates)) (s as any).couponTemplates = [];
  if (!Array.isArray((s as any).couponGrants)) (s as any).couponGrants = [];
  if (!Array.isArray((s as any).deviceBans)) (s as any).deviceBans = [];
  if (!Array.isArray((s as any).exposureLogs)) (s as any).exposureLogs = [];
  if (!Array.isArray((s as any).tickets)) (s as any).tickets = [];
  if (!s.sessions || typeof s.sessions !== 'object' || Array.isArray(s.sessions)) (s as any).sessions = {};
};

export const migrateState = (raw: unknown, isProduction = process.env.NODE_ENV === 'production'): PersistedState => {
  const base = defaultState();
  const parsed = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const rawVersion = typeof parsed.schemaVersion === 'number' ? parsed.schemaVersion : 1;

  const merged: PersistedState = {
    ...base,
    ...parsed,
    schemaVersion: rawVersion
  } as PersistedState;

  // v1 -> v2: align missing timestamps in seed-like data.
  if (merged.schemaVersion < 2) {
    Object.values(merged.wallets).forEach(wallet => {
      if (!wallet.lastUpdated || wallet.lastUpdated <= 0) {
        wallet.lastUpdated = Date.now();
      }
    });
    merged.users.forEach(user => {
      if (!user.createdAt || user.createdAt <= 0) {
        user.createdAt = Date.now();
      }
    });
    merged.schemaVersion = 2;
  }

  // v2 -> v3: normalize mutable entities with updatedAt.
  if (merged.schemaVersion < 3) {
    merged.orders.forEach(order => {
      if (!order.updatedAt || order.updatedAt <= 0) {
        order.updatedAt = order.completedAt || order.startedAt || order.acceptedAt || order.createdAt || Date.now();
      }
    });
    merged.reviews.forEach(review => {
      if (!review.updatedAt || review.updatedAt <= 0) {
        review.updatedAt = review.createdAt || Date.now();
      }
    });
    merged.schemaVersion = 3;
  }

  // v3 -> v4: remove expired sessions during startup migration.
  if (merged.schemaVersion < 4) {
    Object.keys(merged.sessions).forEach(token => {
      const session = merged.sessions[token];
      if (!session || session.expiresAt <= Date.now()) {
        delete merged.sessions[token];
      }
    });
    merged.schemaVersion = 4;
  }

  // v4 -> v5: bootstrap admin domain state and permissions.
  if (merged.schemaVersion < 5) {
    const adminExists = merged.users.some(user => user.role === 'ADMIN');
    if (!isProduction && !adminExists && process.env.ALLOW_DEMO_SEED === 'true') {
      merged.users.push({
        id: 'admin_1',
        username: 'ops_admin',
        email: process.env.ADMIN_EMAIL || 'admin@le3eb.club',
        passwordHash: legacyHashPassword(process.env.ADMIN_PASSWORD || 'demo-seed-change-me'),
        role: 'ADMIN',
        permissions: ['COMPANION_REVIEW', 'ORDER_OPERATE', 'REVIEW_MODERATE', 'RISK_REVIEW', 'FINANCE_RECON', 'RECHARGE_MANUAL'],
        createdAt: Date.now()
      });
    }
    if (!Array.isArray((merged as any).riskEvents)) {
      (merged as any).riskEvents = [];
    }
    if (!Array.isArray((merged as any).auditLogs)) {
      (merged as any).auditLogs = [];
    }
    merged.users.forEach(user => {
      if (user.role === 'ADMIN' && (!user.permissions || user.permissions.length === 0)) {
        user.permissions = ['COMPANION_REVIEW', 'ORDER_OPERATE', 'REVIEW_MODERATE', 'RISK_REVIEW', 'FINANCE_RECON', 'RECHARGE_MANUAL'];
      }
    });
    merged.schemaVersion = 5;
  }

  // v5 -> v6: normalize admin role templates.
  if (merged.schemaVersion < 6) {
    merged.users.forEach(user => {
      if (user.role === 'ADMIN') {
        if (!user.adminRoleTemplate) {
          user.adminRoleTemplate = 'SUPER_ADMIN';
        }
        if (!user.permissions || user.permissions.length === 0) {
          user.permissions = ROLE_TEMPLATES[user.adminRoleTemplate];
        }
      }
    });
    merged.schemaVersion = 6;
  }

  if (merged.schemaVersion < 7) {
    // v6 -> v7 is backward compatible; no data transform required.
    merged.schemaVersion = 7;
  }

  if (merged.schemaVersion < 8) {
    if (!Array.isArray(merged.users)) {
      merged.users = [];
    }
    merged.users.forEach(user => {
      if (!user.gender) user.gender = 'U';
      if (!user.accountStatus) user.accountStatus = 'ACTIVE';
      if (typeof user.followCount !== 'number') user.followCount = 0;
      if (!user.lastLoginAt) user.lastLoginAt = user.createdAt && user.createdAt > 0 ? user.createdAt : Date.now();
    });
    if (!Array.isArray(merged.companions)) {
      merged.companions = [];
    }
    merged.companions.forEach(row => {
      if (!row.services || row.services.length === 0) {
        row.services = [{ id: 'svc_default', name: `${row.gameName} 陪玩`, unitPrice: row.hourlyRate, unit: '小时' }];
      }
    });
    if (!Array.isArray((merged as any).withdrawalRequests)) {
      (merged as any).withdrawalRequests = [];
    }
    if (!Array.isArray((merged as any).moderationReports)) {
      (merged as any).moderationReports = [];
    }
    merged.schemaVersion = 8;
  }

  if (merged.schemaVersion < 9) {
    merged.users.forEach(normalizeUserPassword);
    merged.schemaVersion = 9;
  }

  if (merged.schemaVersion < 10) {
    for (const u of merged.users) {
      const bm = u.banModules as Record<string, boolean> | undefined;
      if (bm?.CHAT) {
        bm.PRIVATE_CHAT = true;
        bm.GROUP_CHAT = true;
        delete bm.CHAT;
      }
    }
    merged.schemaVersion = 10;
  }

  if (merged.schemaVersion < 11) {
    if (!Array.isArray((merged as PersistedState).couponTemplates)) (merged as PersistedState).couponTemplates = [];
    if (!Array.isArray((merged as PersistedState).couponGrants)) (merged as PersistedState).couponGrants = [];
    if (!Array.isArray((merged as PersistedState).deviceBans)) (merged as PersistedState).deviceBans = [];
    if (!Array.isArray((merged as PersistedState).exposureLogs)) (merged as PersistedState).exposureLogs = [];
    if (!Array.isArray((merged as PersistedState).tickets)) (merged as PersistedState).tickets = [];
    merged.schemaVersion = 11;
  }

  if (merged.schemaVersion < 12) {
    for (const user of merged.users) {
      if (user.role === 'ADMIN' && (user.adminRoleTemplate === 'SUPER_ADMIN' || user.adminRoleTemplate === 'CONTENT_ADMIN')) {
        user.permissions = [...new Set<AdminPermission>([...(user.permissions ?? []), 'BANNER_MANAGE'])];
      }
    }
    merged.schemaVersion = 12;
  }

  if (merged.schemaVersion < 13) {
    if (!Array.isArray(merged.regionRequests)) merged.regionRequests = [];
    for (const user of merged.users) {
      if (user.role === 'ADMIN' && user.adminRoleTemplate === 'SUPER_ADMIN') {
        user.permissions = [...new Set<AdminPermission>([...(user.permissions ?? []), 'REGION_REVIEW'])];
      }
    }
    // Unknown legacy coin provenance is entirely purchased. The offline migration never guesses gifts.
    merged.schemaVersion = 13;
  }

  if (merged.schemaVersion < 14) {
    // v13 -> v14 adds account deletion lifecycle fields (optional on users/messages/posts/reviews/recharges);
    // preserve v13 region/bucket initialization above and bump schema version cleanly.
    merged.schemaVersion = 14;
  }

  if (merged.schemaVersion < 15) {
    // v14 -> v15 initializes append-only 7-account asset ledger opening balances, lots, held edges, and debts idempotently.
    sanitizePersistedState(merged);
    migrateStateToV16(merged);
    merged.schemaVersion = 16;
  } else if (merged.schemaVersion === 15) {
    unifyCoins(merged);
    merged.schemaVersion = 16;
  }

  if (merged.schemaVersion < 17) {
    // v16 -> v17 splits legacy companion records into Companion -> CompanionGame -> CompanionService
    // without touching historical orders or reviews.
    sanitizePersistedState(merged);
    migrateCompanionProfilesToV17(merged);
    merged.schemaVersion = 17;
  } else {
    sanitizePersistedState(merged);
    reconcileLegacyCompanions(merged);
  }

  if (merged.schemaVersion < 18) {
    // v17 -> v18 adds Companion Level & Task Center storage.
    // Pre-launch history is never backfilled: existing companions stay byte-for-byte untouched
    // and start unranked, with a deterministic launch cutoff derived from pre-launch records.
    sanitizePersistedState(merged);
    if (merged.companionLevelConfigs!.length === 0 && merged.companions.length > 0) {
      let maxHistoricalTs = 0;
      for (const c of merged.companions) maxHistoricalTs = Math.max(maxHistoricalTs, c.updatedAt || 0, c.createdAt || 0, c.firstApprovedAt || 0);
      for (const o of merged.orders) maxHistoricalTs = Math.max(maxHistoricalTs, o.completedAt || 0, o.updatedAt || 0, o.createdAt || 0);
      for (const p of merged.communityPosts) maxHistoricalTs = Math.max(maxHistoricalTs, p.timestamp || 0);
      for (const r of merged.reviews) maxHistoricalTs = Math.max(maxHistoricalTs, r.createdAt || 0);
      for (const conv of merged.conversations) {
        for (const m of conv.messages) maxHistoricalTs = Math.max(maxHistoricalTs, m.createdAt || 0);
      }
      const cutoff = maxHistoricalTs > 0 ? maxHistoricalTs + 1 : 1;
      merged.companionLevelConfigs!.push({
        id: 'default',
        launchedAt: cutoff,
        createdAt: cutoff,
        updatedAt: cutoff,
      });
    }
    merged.schemaVersion = 18;
  }

  if (!isProduction && (!Array.isArray(merged.users) || merged.users.length === 0)) {
    merged.users = structuredClone(base.users);
  }

  merged.users.forEach(normalizeUserPassword);
  sanitizePersistedState(merged);
  merged.schemaVersion = STORAGE_SCHEMA_VERSION;
  protectLedger(merged)();
  return merged;
};

// These collections already existed before the latest schema. Newer optional
// collections may be absent in older snapshots that share the same version.
const REQUIRED_CURRENT_COLLECTIONS = [
  'wallets', 'orders', 'walletTransactions', 'users', 'rechargeOrders', 'diamondWallets',
] as const;

export function validateStoredCollections(snapshot: Record<string, unknown>) {
  const version = Object.hasOwn(snapshot, 'schemaVersion') ? snapshot.schemaVersion : 1;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1 || version > STORAGE_SCHEMA_VERSION) {
    throw new Error('Invalid storage.json: unsupported schemaVersion.');
  }
  if (version >= 12) {
    for (const key of REQUIRED_CURRENT_COLLECTIONS) {
      if (!Object.hasOwn(snapshot, key)) throw new Error(`Invalid storage.json: missing ${key}.`);
    }
  } else if (!REQUIRED_CURRENT_COLLECTIONS.some(key => Object.hasOwn(snapshot, key))) {
    throw new Error('Invalid storage.json: no business collections.');
  }

  for (const key of ['assetLedgerEntries','assetLots','assetAllocationEdges','debtObligations']) {
    if (version >= 15 && !Array.isArray(snapshot[key])) throw Error('Invalid storage.json: missing ' + key);
    if (version < 15 && Array.isArray(snapshot[key]) && snapshot[key].length) throw Error('LEDGER_VERSION_INVALID');
  }
  for (const key of ['companionGames', 'companionServices']) {
    if (version >= 17 && !Array.isArray(snapshot[key])) throw new Error('Invalid storage.json: missing ' + key);
    if (version < 17 && Array.isArray(snapshot[key]) && snapshot[key].length) throw new Error('COMPANION_SPLIT_VERSION_INVALID');
  }
  for (const [key, fallback] of Object.entries(defaultState())) {
    if (key === 'schemaVersion' || !Object.hasOwn(snapshot, key)) continue;
    const value = snapshot[key];
    const valid = Array.isArray(fallback)
      ? Array.isArray(value)
      : value !== null && typeof value === 'object' && !Array.isArray(value);
    if (!valid) throw new Error(`Invalid storage.json: invalid ${key} collection.`);
  }
}

export const loadState = (): PersistedState => {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  let raw: string;
  try {
    raw = fs.readFileSync(DATA_FILE, 'utf-8');
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== 'ENOENT') {
      throw new Error(`Cannot read storage.json (${code ?? 'unknown error'}).`, { cause: error });
    }
    const base = defaultState();
    saveState(base);
    return base;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    // JSON parser errors can quote content from the database.
    throw new Error('Invalid JSON in storage.json. Startup stopped before writing data.');
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid storage.json: expected a JSON object.');
  }
  validateStoredCollections(parsed as Record<string, unknown>);
  const migrated = migrateState(parsed);
  validateAgencyState(migrated);
  validateAgencyOrders(migrated);
  if (!verifyLedgerInvariants(migrated).balanced) throw Error('LEDGER_STARTUP_RECONCILIATION_FAILED');
  if (!verifyCompanionSplitInvariants(migrated, { requireBackfill: true }).ok) {
    throw Error('COMPANION_SPLIT_STARTUP_INVARIANT_FAILED');
  }
  // Only the first successful startup on the new version starts legacy clocks.
  const now = Date.now();
  for (const order of migrated.orders) {
    if (order.status === 'AWAITING_COMPLETION' && order.autoConfirmAt === undefined) {
      const base = order.completionProof && Number.isSafeInteger(order.completionProof.submittedAt)
        ? Math.max(now, order.completionProof.submittedAt) : now;
      order.autoConfirmAt = base + COMPLETION_WINDOW_MS;
    }
  }
  saveState(migrated);
  return migrated;
};

export const saveState = (state: PersistedState) => {
  sanitizePersistedState(state);
  const committed = protectLedger(state);
  // A crash during a write must leave the previous complete financial state readable.
  const temporary = DATA_FILE + '.' + crypto.randomUUID() + '.tmp';
  try {
    fs.writeFileSync(temporary, JSON.stringify({ ...state, schemaVersion: STORAGE_SCHEMA_VERSION }, null, 2), {
      encoding: 'utf-8', mode: 0o600,
    });
    fs.renameSync(temporary, DATA_FILE);
    committed();
  } catch (error) {
    try { fs.rmSync(temporary, { force: true }); } catch { /* keep the original write error */ }
    throw error;
  }
};
