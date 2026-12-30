import { randomUUID } from 'node:crypto';
import { createAtomic, deviceBanKey } from './accountDeletion.js';
import { appendLifecycleAudit } from './lifecycleAudit.js';
import type { OrderEntity, PersistedState, UserEntity } from './types.js';
import { logger } from '../logging/logger.js';

const DAY = 86_400_000;
/** Profile data: removed no later than 30 days after the request. */
export const PROFILE_MS = 30 * DAY;
/** Security and fraud records: kept one year after the account is closed. */
export const SECURITY_MS = 365 * DAY;
/** Transaction and financial records: kept five years (one leap day) after the account is closed. */
export const FINANCIAL_MS = 1826 * DAY;
export const RETENTION_PLACEHOLDER = 'Removed after retention period';

export type RetentionTier = 'PROFILE_30D' | 'SECURITY_1Y' | 'FINANCIAL_5Y' | 'RETAINED' | 'UNASSIGNED';
export type RetentionAction = 'DELETE' | 'DEIDENTIFY' | 'SEAL' | 'KEEP' | 'TBD';
/** ACTIVE is purged when due. RETAINED is kept and only checked. PENDING_INTEGRATION waits for fields from another change. */
export type RetentionStatus = 'ACTIVE' | 'RETAINED' | 'PENDING_INTEGRATION';
export type RetentionAnchor = 'REQUESTED' | 'CLOSED' | 'RECORD';
export type AttachmentKind = 'ticket' | 'report' | 'order-proof';
export type HoldReason =
  | 'OPEN_DISPUTE' | 'UNSETTLED_ORDER' | 'OUTSTANDING_DEBT' | 'UNPAID_WITHDRAWAL' | 'PENDING_PAYMENT' | 'OPEN_RISK_EVENT' | 'ADMIN_RETAIN';
export type RetainReasonCode = NonNullable<NonNullable<NonNullable<UserEntity['deletion']>['retention']>['retain']>['reasonCode'];

export type RetentionFiles = {
  countProfileFiles(userId: string, retained: Set<string>): Promise<number>;
  purgeProfileFiles(userId: string, retained: Set<string>): Promise<void>;
  /** Must succeed when a file is already gone. */
  deleteAttachments(kind: AttachmentKind, keys: string[]): Promise<void>;
  countUploadLeftovers(userId: string): Promise<number>;
  purgeUploadLeftovers(userId: string): Promise<void>;
};

type Scope = {
  state: PersistedState;
  user: UserEntity;
  id: string;
  now: number;
  companionIds: Set<string>;
  files: RetentionFiles;
  /** Profile deadline has passed. */
  profileDue: boolean;
  /** A record dated `at` has been kept for `period` since the later of closure and its own date. */
  kept(period: number, at?: number): boolean;
  active(userId: string | undefined): boolean;
};

type Plan = {
  /** Items due now. */
  items: number;
  /** Items past their date that wait for an open case or belong to something another account still uses. */
  deferred?: number;
  /** Runs although no item is counted, to record that an empty location was checked. */
  force?: boolean;
  /** File removal. Runs before the state change, so a file is never left behind without the row that points to it. */
  before?: () => Promise<void>;
  /** Synchronous state change. Selects its rows again, so it is safe after an await. */
  apply?: () => void;
};

export type RetentionCategory = {
  id: string;
  tier: RetentionTier;
  action: RetentionAction;
  status: RetentionStatus;
  anchor: RetentionAnchor;
  plan(scope: Scope): Plan | Promise<Plan>;
};

const NONE: Plan = { items: 0 };
const latest = (...values: (number | undefined)[]) => Math.max(0, ...values.filter((value): value is number => typeof value === 'number'));

/** Removes matching rows in place: route modules keep references to these arrays. */
function removeWhere<T>(rows: T[] | undefined, match: (row: T) => boolean) {
  if (!rows) return 0;
  let removed = 0;
  for (let i = rows.length - 1; i >= 0; i--) if (match(rows[i])) { rows.splice(i, 1); removed++; }
  return removed;
}
const removeFiles = async (files: RetentionFiles, kind: AttachmentKind, keys: string[]) => {
  if (keys.length) await files.deleteAttachments(kind, keys);
};
const count = <T>(rows: T[] | undefined, match: (row: T) => boolean) => (rows ?? []).filter(match).length;

/** Deletes every matching row once the profile deadline has passed. */
function profileRows(id: string, select: (scope: Scope) => { rows: unknown[] | undefined; match: (row: never) => boolean }[]): RetentionCategory {
  return { id, tier: 'PROFILE_30D', action: 'DELETE', status: 'ACTIVE', anchor: 'REQUESTED', plan(scope) {
    if (!scope.profileDue) return NONE;
    const sets = () => select(scope) as { rows: unknown[] | undefined; match: (row: unknown) => boolean }[];
    return { items: sets().reduce((sum, set) => sum + count(set.rows, set.match), 0),
      apply: () => { for (const set of sets()) removeWhere(set.rows, set.match); } };
  } };
}

/** Replaces free text on the account's own financial rows once they have been kept five years. */
function financialText<T>(id: string, rows: (scope: Scope) => T[], at: (row: T) => number, dirty: (row: T) => boolean, clean: (row: T) => void): RetentionCategory {
  return { id, tier: 'FINANCIAL_5Y', action: 'DEIDENTIFY', status: 'ACTIVE', anchor: 'CLOSED', plan(scope) {
    const due = () => rows(scope).filter(row => dirty(row) && scope.kept(FINANCIAL_MS, at(row)));
    return { items: due().length, apply: () => due().forEach(clean) };
  } };
}

const pending = (id: string, tier: RetentionTier): RetentionCategory =>
  ({ id, tier, action: 'TBD', status: 'PENDING_INTEGRATION', anchor: 'CLOSED', plan: () => NONE });

const IDENTITY_KEEP = new Set(['id', 'username', 'email', 'passwordHash', 'role', 'createdAt', 'accountStatus', 'authVersion',
  'tokenEpoch', 'region', 'deletion', 'deletionReview']);
const TOMBSTONE_EMAIL = /^deleted-[0-9a-f-]{36}@deleted\.invalid$/;
const COMPANION_GAME_FIELDS = ['coverUrl', 'coverImageKey', 'gameAccountId', 'latestRejectionReason', 'voiceGreeting',
  'rank', 'role', 'server', 'platform', 'style'] as const;

const ordersOf = (scope: Scope) => scope.state.orders.filter(o => o.userId === scope.id || scope.companionIds.has(o.companionId));
const roleIn = (scope: Scope, order: OrderEntity) => order.userId === scope.id ? 'buyer' as const : 'companion' as const;
const orderDate = (o: OrderEntity) => latest(o.createdAt, o.updatedAt, o.completedAt, o.cancelledAt);
const counterparty = (scope: Scope, order: OrderEntity) => order.userId === scope.id
  ? scope.state.companions.find(c => c.id === order.companionId)?.userId : order.userId;
/** Who wrote the dispute text: a service dispute comes from the buyer, a start issue from whoever reported it. */
const disputeAuthor = (o: OrderEntity) => o.serviceDisputedAt !== undefined ? 'buyer' : o.startException?.reportedBy;

function retainedCovers(state: PersistedState, id: string) {
  return new Set((state.agencies ?? []).flatMap(a =>
    a.status === 'ACTIVE' && a.profile.coverKey?.startsWith('uploads/' + id + '/agency_cover/') ? [a.profile.coverKey] : []));
}

function relatedRecordIds(scope: Scope) {
  const { state, id } = scope;
  return new Set<string>([id,
    ...ordersOf(scope).map(o => o.id),
    ...state.rechargeOrders.filter(r => r.userId === id).map(r => r.id),
    ...state.withdrawalRequests.filter(w => w.userId === id).map(w => w.id),
    ...state.tickets.filter(t => t.userId === id).map(t => t.id),
    ...state.moderationReports.filter(r => r.reporterUserId === id).map(r => r.id),
    ...(state.moderationAppeals ?? []).filter(a => a.authorUserId === id).map(a => a.id),
    ...state.reviews.filter(r => r.userId === id).map(r => r.id),
    ...scope.companionIds,
  ]);
}

/**
 * Every place that holds data of a closed account is listed here once. To add a place (for example a saved
 * payout account), add an entry: the run, the dry-run report and the admin view pick it up from this list.
 */
export const RETENTION_CATEGORIES: RetentionCategory[] = [
  // ---- 30 days: profile data ----
  { id: 'profile-identity', tier: 'PROFILE_30D', action: 'DELETE', status: 'ACTIVE', anchor: 'REQUESTED', plan(scope) {
    if (!scope.profileDue) return NONE;
    const { user } = scope;
    const residue = () => Object.keys(user).filter(key => !IDENTITY_KEEP.has(key));
    const items = residue().length + Number(user.username !== 'Deleted account') + Number(!TOMBSTONE_EMAIL.test(user.email)) +
      Number(user.passwordHash !== '');
    return { items, apply: () => {
      for (const key of residue()) Reflect.deleteProperty(user, key);
      user.username = 'Deleted account';
      user.passwordHash = '';
      if (!TOMBSTONE_EMAIL.test(user.email)) user.email = `deleted-${randomUUID()}@deleted.invalid`;
    } };
  } },
  { id: 'profile-images', tier: 'PROFILE_30D', action: 'DELETE', status: 'ACTIVE', anchor: 'REQUESTED', async plan(scope) {
    const { user, state, id, now, files } = scope;
    if (!scope.profileDue || user.deletion!.retention?.profileFilesPurgedAt) return NONE;
    const retained = retainedCovers(state, id);
    return { items: await files.countProfileFiles(id, retained), force: true,
      before: () => files.purgeProfileFiles(id, retainedCovers(state, id)),
      apply: () => { user.deletion!.retention = { ...user.deletion!.retention, profileFilesPurgedAt: now }; } };
  } },
  { id: 'profile-companion', tier: 'PROFILE_30D', action: 'DELETE', status: 'ACTIVE', anchor: 'REQUESTED', plan(scope) {
    if (!scope.profileDue) return NONE;
    const { state, id } = scope;
    const companions = () => state.companions.filter(c => c.userId === id && (c.intro !== '' || (c.services?.length ?? 0) > 0 ||
      c.rejectionReason !== undefined || c.suspendedReason !== undefined || c.serviceLanguage !== undefined));
    const games = () => (state.companionGames ?? []).filter(g => g.userId === id && (g.introduction !== '' || g.coverIntro !== '' ||
      COMPANION_GAME_FIELDS.some(field => g[field] !== undefined)));
    const services = () => (state.companionServices ?? []).filter(s => s.userId === id &&
      (s.description !== '' || s.name !== RETENTION_PLACEHOLDER || s.listed));
    return { items: companions().length + games().length + services().length, apply: () => {
      for (const c of companions()) {
        c.intro = ''; c.services = []; c.availability = 'OFFLINE';
        delete c.rejectionReason; delete c.suspendedReason; delete c.serviceLanguage;
      }
      for (const g of games()) {
        g.introduction = ''; g.coverIntro = '';
        for (const field of COMPANION_GAME_FIELDS) delete g[field];
      }
      for (const s of services()) { s.description = ''; s.name = RETENTION_PLACEHOLDER; s.listed = false; }
    } };
  } },
  profileRows('profile-applications', ({ state, id }) => [
    { rows: state.playerApplications, match: (row: { userId: string }) => row.userId === id },
    { rows: state.playerDrafts, match: (row: { userId: string }) => row.userId === id },
    { rows: state.playerIdempotencyRecords, match: (row: { userId: string }) => row.userId === id },
  ]),
  { id: 'profile-sessions', tier: 'PROFILE_30D', action: 'DELETE', status: 'ACTIVE', anchor: 'REQUESTED', plan(scope) {
    if (!scope.profileDue) return NONE;
    const { state, id } = scope;
    const tokens = () => Object.keys(state.sessions).filter(token => state.sessions[token].userId === id);
    return { items: tokens().length + count(state.pushDevices, d => d.userId === id) + Number(id in state.dailyRechargeLimits),
      apply: () => {
        for (const token of tokens()) delete state.sessions[token];
        removeWhere(state.pushDevices, d => d.userId === id);
        delete state.dailyRechargeLimits[id];
      } };
  } },
  // The account's own follows and blocks. Another account's follow or block of this one is that account's data.
  profileRows('social-relationships', ({ state, id }) => [
    { rows: state.relationships, match: (row: { actorId: string }) => row.actorId === id },
  ]),
  // The account's own inbox. Notifications in other inboxes stay.
  profileRows('social-notifications', ({ state, id }) => [
    { rows: state.socialNotifications, match: (row: { recipientId: string }) => row.recipientId === id },
    { rows: state.systemNotifications, match: (row: { recipientId: string }) => row.recipientId === id },
  ]),
  // Membership, applications, received invitations and cached replies. The agency itself and invitations
  // the account sent to other people stay.
  profileRows('agency-history', ({ state, id }) => [
    { rows: state.agencyMemberships, match: (row: { userId: string; leftAt?: number }) => row.userId === id && row.leftAt != null },
    { rows: state.agencyApplications, match: (row: { userId: string; status: string }) => row.userId === id && row.status !== 'PENDING_REVIEW' },
    { rows: state.agencyInvitations, match: (row: { userId: string; status: string }) => row.userId === id && row.status !== 'PENDING' },
    { rows: state.agencyWrites, match: (row: { userId: string }) => row.userId === id },
  ]),
  profileRows('region-requests', ({ state, id, now }) => [
    { rows: state.regionRequests, match: (row: { userId: string; status: string; expiresAt: number }) =>
      row.userId === id && !(row.status === 'PENDING' && row.expiresAt > now) },
  ]),
  profileRows('exposure-logs', ({ state, id, companionIds }) => [
    { rows: state.exposureLogs, match: (row: { viewerId?: string; companionId: string }) => row.viewerId === id || companionIds.has(row.companionId) },
  ]),
  pending('payout-account-saved', 'UNASSIGNED'),

  // ---- 1 year: security and fraud records ----
  // Listed before the deleting entries so related record IDs are still known when both fall due in one run.
  { id: 'security-audit-logs', tier: 'SECURITY_1Y', action: 'SEAL', status: 'ACTIVE', anchor: 'CLOSED', plan(scope) {
    const { state, user, id } = scope;
    const due = () => {
      const sealed = new Set(user.deletion!.retention?.sealedAuditIds), related = relatedRecordIds(scope);
      const banKeys = new Set(user.deletion!.retention?.deviceBanKeys);
      return state.auditLogs.filter(log => !sealed.has(log.id) && scope.kept(SECURITY_MS, log.timestamp) &&
        (log.actorUserId === id || related.has(log.targetId) || log.metadata?.userId === id ||
          (log.action === 'DEVICE_BAN' && banKeys.has(deviceBanKey(log.targetId)))));
    };
    return { items: due().length, apply: () => {
      const ids = due().map(log => log.id);
      const retention = user.deletion!.retention ?? {};
      user.deletion!.retention = { ...retention, sealedAuditIds: [...(retention.sealedAuditIds ?? []), ...ids] };
    } };
  } },
  { id: 'security-risk-events', tier: 'SECURITY_1Y', action: 'DELETE', status: 'ACTIVE', anchor: 'CLOSED', plan(scope) {
    const { state, id } = scope;
    const sort = () => {
      const own = new Set([id, ...state.rechargeOrders.filter(r => r.userId === id).map(r => r.id),
        ...state.withdrawalRequests.filter(w => w.userId === id).map(w => w.id)]);
      const shared = new Map(ordersOf(scope).map(o => [o.id, counterparty(scope, o)]));
      const due: typeof state.riskEvents = [], deferred: typeof state.riskEvents = [];
      for (const event of state.riskEvents) {
        if (!own.has(event.relatedEntityId) && !shared.has(event.relatedEntityId)) continue;
        if (event.status !== 'RESOLVED' || !scope.kept(SECURITY_MS, latest(event.createdAt, event.resolvedAt))) continue;
        // An order event also belongs to the other party while that account is active.
        (shared.has(event.relatedEntityId) && scope.active(shared.get(event.relatedEntityId)) ? deferred : due).push(event);
      }
      return { due, deferred };
    };
    const first = sort();
    return { items: first.due.length, deferred: first.deferred.length, apply: () => {
      const doomed = new Set(sort().due);
      removeWhere(state.riskEvents, event => doomed.has(event));
    } };
  } },
  { id: 'security-device-bans', tier: 'SECURITY_1Y', action: 'DELETE', status: 'ACTIVE', anchor: 'RECORD', plan(scope) {
    const { state, user, now } = scope;
    const keys = () => new Set(user.deletion!.retention?.deviceBanKeys);
    const inUse = (deviceId: string) => state.users.some(row => row.deviceId === deviceId && !row.deletion?.anonymizedAt);
    // Counted from the day the ban was created, as decided for bans that no longer point to an account.
    const aged = () => state.deviceBans.filter(ban => keys().has(deviceBanKey(ban.deviceId)) && ban.createdAt + SECURITY_MS <= now);
    const due = () => aged().filter(ban => !inUse(ban.deviceId));
    return { items: due().length, deferred: aged().length - due().length, apply: () => {
      const gone = new Set(due().map(ban => deviceBanKey(ban.deviceId)));
      // The ban's own audit entry names the device and is as old as the ban: seal it before the reference is dropped.
      const sealed = state.auditLogs.filter(log => log.action === 'DEVICE_BAN' && gone.has(deviceBanKey(log.targetId))).map(log => log.id);
      removeWhere(state.deviceBans, ban => gone.has(deviceBanKey(ban.deviceId)));
      const left = [...keys()].filter(key => !gone.has(key));
      const { deviceBanKeys: _dropped, ...rest } = user.deletion!.retention ?? {};
      user.deletion!.retention = { ...rest, ...(left.length ? { deviceBanKeys: left } : {}),
        ...(sealed.length ? { sealedAuditIds: [...new Set([...(rest.sealedAuditIds ?? []), ...sealed])] } : {}) };
    } };
  } },
  // Reports the account filed and appeals it made. Reports other people filed about it are theirs and stay.
  { id: 'security-moderation', tier: 'SECURITY_1Y', action: 'DELETE', status: 'ACTIVE', anchor: 'CLOSED', plan(scope) {
    const { state, id, files } = scope;
    const reports = (open: boolean) => state.moderationReports.filter(r => r.reporterUserId === id &&
      (r.status === 'PENDING') === open && scope.kept(SECURITY_MS, latest(r.createdAt, r.resolvedAt)));
    const appeals = (open: boolean) => (state.moderationAppeals ?? []).filter(a => a.authorUserId === id &&
      (a.status === 'PENDING') === open && scope.kept(SECURITY_MS, latest(a.createdAt, a.reviewedAt)));
    return { items: reports(false).length + appeals(false).length, deferred: reports(true).length + appeals(true).length,
      before: () => removeFiles(files, 'report', reports(false).flatMap(r => (r.attachments ?? []).map(a => a.key))),
      apply: () => {
        const doomed = new Set<unknown>([...reports(false), ...appeals(false)]);
        removeWhere(state.moderationReports, row => doomed.has(row));
        removeWhere(state.moderationAppeals, row => doomed.has(row));
      } };
  } },
  { id: 'support-tickets', tier: 'SECURITY_1Y', action: 'DELETE', status: 'ACTIVE', anchor: 'CLOSED', plan(scope) {
    const { state, id, files } = scope;
    const tickets = (open: boolean) => state.tickets.filter(t => t.userId === id && (t.status !== 'RESOLVED') === open &&
      scope.kept(SECURITY_MS, latest(t.createdAt, t.updatedAt, t.resolvedAt, ...t.responses.map(r => r.createdAt))));
    const keys = () => tickets(false).flatMap(t => [...(t.attachments ?? []), ...t.responses.flatMap(r => r.attachments ?? [])].map(a => a.key));
    return { items: tickets(false).length, deferred: tickets(true).length,
      before: () => removeFiles(files, 'ticket', keys()),
      apply: () => { const doomed = new Set(tickets(false)); removeWhere(state.tickets, row => doomed.has(row)); } };
  } },
  // Uploads that were never attached to a ticket or report. Waits until no ticket or report of the account is left.
  { id: 'security-upload-leftovers', tier: 'SECURITY_1Y', action: 'DELETE', status: 'ACTIVE', anchor: 'CLOSED', async plan(scope) {
    const { state, user, id, now, files } = scope;
    if (!scope.kept(SECURITY_MS) || user.deletion!.retention?.uploadLeftoversPurgedAt) return NONE;
    if (state.tickets.some(t => t.userId === id) || state.moderationReports.some(r => r.reporterUserId === id)) return NONE;
    return { items: await files.countUploadLeftovers(id), force: true, before: () => files.purgeUploadLeftovers(id),
      apply: () => { user.deletion!.retention = { ...user.deletion!.retention, uploadLeftoversPurgedAt: now }; } };
  } },

  // ---- 5 years: transaction and financial records ----
  // Amounts, IDs, dates and states never change here, so the other party's orders and the ledger stay balanced.
  financialText('finance-wallet-transactions', s => s.state.walletTransactions.filter(t => t.userId === s.id), t => t.timestamp,
    t => t.description !== RETENTION_PLACEHOLDER, t => { t.description = RETENTION_PLACEHOLDER; }),
  financialText('finance-recharges', s => s.state.rechargeOrders.filter(r => r.userId === s.id), r => r.timestamp,
    r => r.riskReason !== undefined, r => { delete r.riskReason; }),
  financialText('finance-withdrawals', s => s.state.withdrawalRequests.filter(w => w.userId === s.id),
    w => latest(w.createdAt, w.reviewedAt, w.paidAt, w.cancelledAt),
    w => w.adminNote !== undefined || w.orderRef !== undefined, w => { delete w.adminNote; delete w.orderRef; }),
  financialText('finance-orders', s => s.state.orders.filter(o => o.userId === s.id), orderDate,
    o => o.createRequestId !== undefined || o.createRequestSignature !== undefined,
    o => { delete o.createRequestId; delete o.createRequestSignature; }),
  // Only what the closed account wrote or uploaded. The other party's text and files on a shared order stay.
  { id: 'finance-order-evidence', tier: 'FINANCIAL_5Y', action: 'DELETE', status: 'ACTIVE', anchor: 'CLOSED', plan(scope) {
    const { files } = scope;
    const work = () => ordersOf(scope).filter(o => scope.kept(FINANCIAL_MS, orderDate(o))).map(order => {
      const role = roleIn(scope, order);
      return { order,
        reason: order.disputeReason !== undefined && disputeAuthor(order) === role,
        exception: order.startException?.reportedBy === role && order.startException.reason !== '',
        attachments: role === 'buyer' ? order.disputeAttachments ?? [] : [],
        proof: role === 'companion' ? order.completionProof : undefined };
    });
    const size = (w: ReturnType<typeof work>[number]) =>
      Number(w.reason) + Number(w.exception) + w.attachments.length + Number(Boolean(w.proof));
    return { items: work().reduce((sum, w) => sum + size(w), 0),
      before: () => removeFiles(files, 'order-proof', work().flatMap(w => [...w.attachments.map(a => a.id), ...(w.proof ? [w.proof.id] : [])])),
      apply: () => {
        for (const w of work()) {
          if (w.reason) delete w.order.disputeReason;
          if (w.exception) w.order.startException!.reason = '';
          if (w.attachments.length) w.order.disputeAttachments = [];
          if (w.proof) delete w.order.completionProof;
        }
      } };
  } },
  { id: 'finance-coupons', tier: 'FINANCIAL_5Y', action: 'DELETE', status: 'ACTIVE', anchor: 'CLOSED', plan(scope) {
    const { state, id } = scope;
    const due = (row: PersistedState['couponGrants'][number]) => row.userId === id && scope.kept(FINANCIAL_MS, latest(row.issuedAt, row.usedAt));
    return { items: count(state.couponGrants, due), apply: () => { removeWhere(state.couponGrants, due); } };
  } },
  pending('payout-account-withdrawal-snapshot', 'UNASSIGNED'),

  // ---- kept: rows with no personal data. Anything counted here is leftover text that should not exist. ----
  { id: 'content-placeholders', tier: 'RETAINED', action: 'KEEP', status: 'RETAINED', anchor: 'CLOSED', plan({ state, id }) {
    return { items: state.conversations.reduce((sum, c) => sum + count(c.messages, m => m.senderId === id && m.content !== ''), 0) +
      state.communityPosts.reduce((sum, post) => sum + Number(post.userId === id && (post.content !== '' || post.imageMimes.length > 0)) +
        count(post.comments, comment => comment.userId === id && comment.content !== ''), 0) +
      count(state.reviews, review => review.userId === id && review.content !== '') };
  } },
  // Append-only and frozen by design: entries, lots, edges, debts and balances are never edited or removed.
  { id: 'finance-ledger', tier: 'RETAINED', action: 'KEEP', status: 'RETAINED', anchor: 'CLOSED', plan: () => NONE },
  { id: 'account-tombstone', tier: 'RETAINED', action: 'KEEP', status: 'RETAINED', anchor: 'CLOSED', plan: () => NONE },
];

export type RetentionCategorySummary = {
  tier: RetentionTier; action: RetentionAction; status: RetentionStatus;
  dueAccounts: number; dueItems: number; deferredItems: number; purgedItems: number; failedAccounts: number;
};
/** Counts only: no account IDs, names, text or file names. */
export type RetentionRunSummary = {
  id: string; mode: 'DRY_RUN' | 'PURGE'; trigger: 'TIMER' | 'ADMIN'; startedAt: number; finishedAt: number;
  accountsScanned: number; accountsHeld: number; accountsPurged: number; accountsFailed: number;
  holds: Partial<Record<HoldReason, number>>;
  categories: Record<string, RetentionCategorySummary>;
  oldestSnapshotDays: number | null;
};

export type RetentionDeps = {
  /** The owner's switch. While false every run is a dry run. */
  enabled(): boolean;
  files: RetentionFiles;
  recordRun(summary: RetentionRunSummary): void | Promise<void>;
  oldestSnapshotDays?(now: number): number | null | Promise<number | null>;
};

/** Audit entries only the highest admin role may read. The entries themselves are never changed. */
export function sealedAuditIds(state: Pick<PersistedState, 'users'>) {
  return new Set(state.users.flatMap(user => user.deletion?.retention?.sealedAuditIds ?? []));
}

export function retentionHoldReasons(state: PersistedState, user: UserEntity): HoldReason[] {
  const id = user.id, reasons: HoldReason[] = [];
  const companionIds = new Set(state.companions.filter(c => c.userId === id).map(c => c.id));
  const orders = state.orders.filter(o => o.userId === id || companionIds.has(o.companionId));
  if (orders.some(o => o.status === 'DISPUTED')) reasons.push('OPEN_DISPUTE');
  if (orders.some(o => (!['COMPLETED', 'CANCELLED', 'DISPUTED'].includes(o.status)) || o.fundingStatus === 'HELD' ||
    (o.status === 'COMPLETED' && !o.settlementDone))) reasons.push('UNSETTLED_ORDER');
  if ((state.wallets[id]?.balance ?? 0) < 0 || (state.wallets[id]?.recoverableDebt ?? 0) > 0 ||
    (state.debtObligations ?? []).some(d => d.userId === id && d.remainingAmount > 0)) reasons.push('OUTSTANDING_DEBT');
  if (state.withdrawalRequests.some(w => w.userId === id && (w.status === 'PENDING' || w.status === 'APPROVED'))) reasons.push('UNPAID_WITHDRAWAL');
  const recharges = state.rechargeOrders.filter(r => r.userId === id);
  if (recharges.some(r => ['PENDING', 'PAID'].includes(r.status))) reasons.push('PENDING_PAYMENT');
  const related = new Set([id, ...orders.map(o => o.id), ...recharges.map(r => r.id),
    ...state.withdrawalRequests.filter(w => w.userId === id).map(w => w.id)]);
  if (user.deletionReview || state.riskEvents.some(e => e.status === 'OPEN' && related.has(e.relatedEntityId))) reasons.push('OPEN_RISK_EVENT');
  if (user.deletion?.retention?.retain) reasons.push('ADMIN_RETAIN');
  return reasons;
}

export function createAccountRetention(state: PersistedState, persist: () => void, deps: RetentionDeps) {
  const atomic = createAtomic(state, persist);
  let running = false;
  const closedAccounts = () => state.users.filter(user => user.deletion?.anonymizedAt);

  const scopeFor = (user: UserEntity, now: number): Scope => {
    const deletion = user.deletion!, closedAt = deletion.anonymizedAt!;
    return { state, user, id: user.id, now, files: deps.files,
      companionIds: new Set(state.companions.filter(c => c.userId === user.id).map(c => c.id)),
      profileDue: deletion.requestedAt + PROFILE_MS <= now,
      kept: (period, at = 0) => Math.max(closedAt, at) + period <= now,
      active: userId => state.users.some(row => row.id === userId && !row.deletion?.anonymizedAt) };
  };

  async function execute(now: number, trigger: RetentionRunSummary['trigger'], mode: RetentionRunSummary['mode']) {
    const began = Date.now();
    const summary: RetentionRunSummary = { id: 'retention_' + randomUUID(), mode, trigger, startedAt: now, finishedAt: now,
      accountsScanned: 0, accountsHeld: 0, accountsPurged: 0, accountsFailed: 0, holds: {}, oldestSnapshotDays: null,
      categories: Object.fromEntries(RETENTION_CATEGORIES.map(c => [c.id, { tier: c.tier, action: c.action, status: c.status,
        dueAccounts: 0, dueItems: 0, deferredItems: 0, purgedItems: 0, failedAccounts: 0 }])) };
    for (const user of closedAccounts()) {
      summary.accountsScanned++;
      const scope = scopeFor(user, now);
      const plans: { category: RetentionCategory; plan: Plan }[] = [];
      for (const category of RETENTION_CATEGORIES) {
        const plan = await category.plan(scope), stat = summary.categories[category.id];
        stat.dueItems += plan.items;
        stat.deferredItems += plan.deferred ?? 0;
        if (plan.items > 0) stat.dueAccounts++;
        plans.push({ category, plan });
      }
      const reasons = retentionHoldReasons(state, user);
      if (reasons.length) {
        summary.accountsHeld++;
        for (const reason of reasons) summary.holds[reason] = (summary.holds[reason] ?? 0) + 1;
        if (mode === 'PURGE') recordHold(user, reasons, now);
        continue;
      }
      if (mode !== 'PURGE') continue;

      let failed = false;
      const ready: typeof plans = [];
      for (const entry of plans) {
        const { category, plan } = entry;
        if (category.status !== 'ACTIVE' || !plan.apply || !(plan.items > 0 || plan.force)) continue;
        try { await plan.before?.(); ready.push(entry); }
        catch { failed = true; summary.categories[category.id].failedAccounts++; }
      }
      const changed = ready.filter(entry => entry.plan.items > 0);
      if (ready.length || user.deletion!.retention?.hold) {
        try {
          atomic(() => {
            // File removal awaited above; a new dispute or debt may have appeared meanwhile.
            if (retentionHoldReasons(state, user).length) throw Error('RETENTION_HELD');
            for (const entry of ready) entry.plan.apply!();
            if (user.deletion!.retention?.hold) {
              const { hold: _cleared, ...rest } = user.deletion!.retention;
              user.deletion!.retention = rest;
            }
            if (changed.length) {
              appendLifecycleAudit(state, user.id, 'ACCOUNT_RETENTION_PURGED', 'user', user.id,
                { requestId: user.deletion!.requestId, categories: Object.fromEntries(changed.map(e => [e.category.id, e.plan.items])) }, now);
            }
          });
          for (const entry of changed) summary.categories[entry.category.id].purgedItems += entry.plan.items;
          if (changed.length) summary.accountsPurged++;
        } catch (error) {
          logger.error({ reason: error instanceof Error ? error.message : 'unknown' }, 'account_retention_purge_failed');
          failed = true;
          for (const entry of ready) summary.categories[entry.category.id].failedAccounts++;
        }
      }
      if (failed) summary.accountsFailed++;
    }
    summary.oldestSnapshotDays = await deps.oldestSnapshotDays?.(now) ?? null;
    summary.finishedAt = now + (Date.now() - began);
    return summary;
  }

  function recordHold(user: UserEntity, reasons: HoldReason[], now: number) {
    const current = user.deletion!.retention?.hold;
    if (current && current.reasons.join() === reasons.join()) return;
    try {
      atomic(() => {
        user.deletion!.retention = { ...user.deletion!.retention, hold: { reasons, since: now } };
        appendLifecycleAudit(state, user.id, 'ACCOUNT_RETENTION_HELD', 'user', user.id,
          { requestId: user.deletion!.requestId, reasons }, now);
      });
    } catch { /* The hold still applies; recording it is retried on the next run. */ }
  }

  async function start(now: number, trigger: RetentionRunSummary['trigger'], mode: RetentionRunSummary['mode']) {
    if (running) throw Error('RETENTION_RUN_IN_PROGRESS');
    running = true;
    try {
      const summary = await execute(now, trigger, mode);
      await deps.recordRun(summary);
      return summary;
    } finally { running = false; }
  }

  /** Scheduled run: purges only while the switch is on, otherwise counts. */
  const run = (options: { now?: number; trigger?: RetentionRunSummary['trigger'] } = {}) =>
    start(options.now ?? Date.now(), options.trigger ?? 'TIMER', deps.enabled() ? 'PURGE' : 'DRY_RUN');
  /** Counts what a run would do. Never changes state or files. */
  const preview = (now = Date.now()) => start(now, 'ADMIN', 'DRY_RUN');

  const closing = (userId: string) => {
    const user = state.users.find(row => row.id === userId);
    if (!user?.deletion) throw Error('RETENTION_ACCOUNT_NOT_FOUND');
    return user;
  };
  function setRetain(userId: string, input: { reasonCode: RetainReasonCode; note?: string }, actor: string, now = Date.now()) {
    const user = closing(userId);
    atomic(() => {
      user.deletion!.retention = { ...user.deletion!.retention,
        retain: { reasonCode: input.reasonCode, ...(input.note ? { note: input.note } : {}), setBy: actor, setAt: now } };
      appendLifecycleAudit(state, actor, 'ACCOUNT_RETENTION_RETAIN_SET', 'user', userId,
        { requestId: user.deletion!.requestId, reasonCode: input.reasonCode }, now);
    });
  }
  function clearRetain(userId: string, actor: string, now = Date.now()) {
    const user = closing(userId);
    if (!user.deletion!.retention?.retain) return;
    atomic(() => {
      const { retain: _cleared, ...rest } = user.deletion!.retention!;
      user.deletion!.retention = rest;
      appendLifecycleAudit(state, actor, 'ACCOUNT_RETENTION_RETAIN_CLEARED', 'user', userId, { requestId: user.deletion!.requestId }, now);
    });
  }
  /** Accounts that are currently kept back, for the admin view. Not stored in run summaries. */
  const holds = () => state.users.flatMap(user => {
    const retention = user.deletion?.retention;
    if (!retention?.hold && !retention?.retain) return [];
    return [{ userId: user.id, reasons: retention.hold?.reasons ?? ['ADMIN_RETAIN'], since: retention.hold?.since ?? retention.retain!.setAt,
      retain: retention.retain ?? null }];
  });
  const categories = () => RETENTION_CATEGORIES.map(({ id, tier, action, status, anchor }) => ({ id, tier, action, status, anchor }));

  return { run, preview, setRetain, clearRetain, holds, categories, enabled: () => deps.enabled() };
}
