import { fingerprints, referenceOf } from './payoutAccount.js';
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
  | 'OPEN_DISPUTE' | 'UNSETTLED_ORDER' | 'OUTSTANDING_DEBT' | 'UNPAID_WITHDRAWAL' | 'PENDING_PAYMENT' | 'HELD_FUNDS'
  | 'OPEN_RISK_EVENT' | 'OPEN_REPORT' | 'ADMIN_RETAIN' | 'INVALID_DATES';
export type RetainReasonCode = NonNullable<NonNullable<NonNullable<UserEntity['deletion']>['retention']>['retain']>['reasonCode'];
/** A purge is not trusted when the clock moved back, or forward by more than this, since the last trusted run. */
export const CLOCK_JUMP_MS = 30 * DAY;

export type RetentionFiles = {
  countProfileFiles(userId: string, retained: Set<string>): Promise<number>;
  purgeProfileFiles(userId: string, retained: Set<string>): Promise<void>;
  /** Must succeed when a file is already gone. */
  deleteAttachments(kind: AttachmentKind, keys: string[]): Promise<void>;
  countUploadLeftovers(userId: string): Promise<number>;
  purgeUploadLeftovers(userId: string): Promise<void>;
};

type Age = 'DUE' | 'WAIT' | 'REVIEW';
type Scope = {
  state: PersistedState;
  user: UserEntity;
  id: string;
  now: number;
  closedAt: number;
  /** The account is kept back this run; its plans are counted but nothing is claimed or changed. */
  held: boolean;
  companionIds: Set<string>;
  files: RetentionFiles;
  /** Device bans already counted for another account in this run. */
  claimedBans: Set<string>;
  /** Profile deadline has passed. */
  profileDue: boolean;
  /** Latest of the dates a record carries. Null when none is set, or one is damaged or in the future. */
  date(...values: unknown[]): number | null;
  /**
   * Whether a record has been kept for `period`, counted from the latest of closure, its own date and `floor`.
   * A record without a usable date is never due: it needs a person to look at it.
   */
  age(period: number, at: number | null, floor?: number): Age;
  /** The account exists and is not closed. */
  active(userId: string | undefined): boolean;
  /** Closure date of another account; undefined when it is not closed, null when its dates are unusable. */
  closureOf(userId: string | undefined): number | null | undefined;
};

type Plan = {
  /** Items due now. */
  items: number;
  /** Items past their date that belong to something another account still uses. They follow automatically later. */
  deferred?: number;
  /** Items a person has to look at: an open case past its period, or a record whose date cannot be trusted. */
  review?: number;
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
const isDate = (value: unknown, now: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= now;
/** Both dates of a closed account are usable: whole numbers, not in the future, request before closure. */
export function closureDates(user: UserEntity, now: number) {
  const deletion = user.deletion;
  if (!deletion || !isDate(deletion.requestedAt, now) || !isDate(deletion.anonymizedAt, now) ||
    deletion.requestedAt > deletion.anonymizedAt) return null;
  return { requestedAt: deletion.requestedAt, closedAt: deletion.anonymizedAt };
}
const isClosed = (user: UserEntity | undefined) => Boolean(user?.deletion && user.deletion.anonymizedAt !== undefined);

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
/** Splits rows into those that are due and those whose date needs a person; rows still inside their period are dropped. */
function byAge<T>(scope: Scope, rows: T[], period: number, at: (row: T) => number | null) {
  const due: T[] = [], review: T[] = [];
  for (const row of rows) {
    const age = scope.age(period, at(row));
    if (age === 'DUE') due.push(row); else if (age === 'REVIEW') review.push(row);
  }
  return { due, review };
}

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
function financialText<T>(id: string, rows: (scope: Scope) => T[], at: (scope: Scope, row: T) => number | null,
  dirty: (row: T) => boolean, clean: (row: T) => void): RetentionCategory {
  return { id, tier: 'FINANCIAL_5Y', action: 'DEIDENTIFY', status: 'ACTIVE', anchor: 'CLOSED', plan(scope) {
    const sort = () => byAge(scope, rows(scope).filter(dirty), FINANCIAL_MS, row => at(scope, row));
    const first = sort();
    return { items: first.due.length, review: first.review.length, apply: () => sort().due.forEach(clean) };
  } };
}

const IDENTITY_KEEP = new Set(['id', 'username', 'email', 'passwordHash', 'role', 'createdAt', 'accountStatus', 'authVersion',
  'tokenEpoch', 'region', 'deletion', 'deletionReview']);
const TOMBSTONE_EMAIL = /^deleted-[0-9a-f-]{36}@deleted\.invalid$/;
const COMPANION_GAME_FIELDS = ['coverUrl', 'coverImageKey', 'gameAccountId', 'latestRejectionReason', 'voiceGreeting',
  'rank', 'role', 'server', 'platform', 'style'] as const;

const ordersOf = (scope: Scope) => scope.state.orders.filter(o => o.userId === scope.id || scope.companionIds.has(o.companionId));
const roleIn = (scope: Scope, order: OrderEntity) => order.userId === scope.id ? 'buyer' as const : 'companion' as const;
const orderDate = (scope: Scope, o: OrderEntity) => scope.date(o.createdAt, o.updatedAt, o.completedAt, o.cancelledAt);
const counterparty = (scope: Scope, order: OrderEntity) => order.userId === scope.id
  ? scope.state.companions.find(c => c.id === order.companionId)?.userId : order.userId;
/** Who wrote the dispute text: a service dispute comes from the buyer, a start issue from whoever reported it. */
const disputeAuthor = (o: OrderEntity) => o.serviceDisputedAt !== undefined ? 'buyer' : o.startException?.reportedBy;
const REDACTED_AGENCY = 'Deleted account';

function retainedCovers(state: PersistedState, id: string) {
  return new Set((state.agencies ?? []).flatMap(a =>
    a.status === 'ACTIVE' && a.profile.coverKey?.startsWith('uploads/' + id + '/agency_cover/') ? [a.profile.coverKey] : []));
}

/**
 * How a record on an order both parties share is treated. While the other party is active the record is theirs
 * too and waits. When both are closed it is counted from the later closure.
 */
function sharedOrderRule(scope: Scope, order: OrderEntity): { wait: true } | { review: true } | { floor: number } {
  const other = counterparty(scope, order);
  if (scope.active(other)) return { wait: true };
  const closure = scope.closureOf(other);
  if (closure === null) return { review: true };
  return { floor: closure ?? 0 };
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
  // Likes the account gave. Like counts are computed from these lists, so they stay right.
  { id: 'social-likes', tier: 'PROFILE_30D', action: 'DELETE', status: 'ACTIVE', anchor: 'REQUESTED', plan(scope) {
    if (!scope.profileDue) return NONE;
    const { state, id } = scope;
    const lists = () => state.communityPosts.flatMap(post => [post, ...post.comments]).filter(row => row.likedBy?.includes(id));
    return { items: lists().length, apply: () => { for (const row of lists()) row.likedBy = row.likedBy!.filter(liker => liker !== id); } };
  } },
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
  // An agency the account owned and that is dissolved: its name, intro, cover and edit history go.
  // The row and its numbers stay. An agency that is still running is never touched.
  { id: 'agency-dissolved', tier: 'PROFILE_30D', action: 'DELETE', status: 'ACTIVE', anchor: 'REQUESTED', plan(scope) {
    if (!scope.profileDue) return NONE;
    const { state, id } = scope;
    const dirty = () => (state.agencies ?? []).filter(a => a.status === 'DISSOLVED' && a.ownerId === id &&
      (a.profile.name !== REDACTED_AGENCY || a.profile.intro !== '' || a.profile.coverKey !== undefined ||
        (a.profileChanges?.length ?? 0) > 0 || a.pendingCover !== undefined));
    return { items: dirty().length, apply: () => {
      for (const agency of dirty()) {
        agency.profile = { name: REDACTED_AGENCY, intro: '' };
        delete agency.profileChanges;
        delete agency.pendingCover;
      }
    } };
  } },
  profileRows('region-requests', ({ state, id, now }) => [
    { rows: state.regionRequests, match: (row: { userId: string; status: string; expiresAt: number }) =>
      row.userId === id && !(row.status === 'PENDING' && row.expiresAt > now) },
  ]),
  profileRows('exposure-logs', ({ state, id, companionIds }) => [
    { rows: state.exposureLogs, match: (row: { viewerId?: string; companionId: string }) => row.viewerId === id || companionIds.has(row.companionId) },
  ]),
  profileRows('payout-account-saved', ({ state, id }) => [
    { rows: state.savedPayoutAccounts, match: (r: { userId: string }) => r.userId === id },
  ]),

  // ---- 1 year: security and fraud records ----
  // Listed before the deleting entries so record IDs are still known when both fall due in one run.
  // Only entries that are about this account: what it did, what was done to it, and records only it owns.
  // An entry about an order waits while the other party is active. A device ban's entry is sealed with the ban.
  { id: 'security-audit-logs', tier: 'SECURITY_1Y', action: 'SEAL', status: 'ACTIVE', anchor: 'CLOSED', plan(scope) {
    const { state, user, id } = scope;
    const sort = () => {
      const sealed = new Set(user.deletion!.retention?.sealedAuditIds);
      const owned = new Set<string>([
        ...state.rechargeOrders.filter(r => r.userId === id).map(r => r.id),
        ...state.withdrawalRequests.filter(w => w.userId === id).map(w => w.id),
        ...state.tickets.filter(t => t.userId === id).map(t => t.id),
        ...state.moderationReports.filter(r => r.reporterUserId === id).map(r => r.id),
        ...(state.moderationAppeals ?? []).filter(a => a.authorUserId === id).map(a => a.id),
        ...state.reviews.filter(r => r.userId === id).map(r => r.id),
        ...scope.companionIds,
      ]);
      const orders = new Map(ordersOf(scope).map(o => [o.id, o]));
      const due: string[] = [];
      let deferred = 0, review = 0;
      for (const log of state.auditLogs) {
        if (sealed.has(log.id) || log.action === 'DEVICE_BAN') continue;
        const order = orders.get(log.targetId);
        let floor = 0;
        if (order) {
          const rule = sharedOrderRule(scope, order);
          if ('wait' in rule) { if (scope.age(SECURITY_MS, scope.date(log.timestamp)) === 'DUE') deferred++; continue; }
          if ('review' in rule) { review++; continue; }
          floor = rule.floor;
        } else if (!(log.actorUserId === id || (log.targetType === 'user' && log.targetId === id) ||
          log.metadata?.userId === id || owned.has(log.targetId))) continue;
        const age = scope.age(SECURITY_MS, scope.date(log.timestamp), floor);
        if (age === 'DUE') due.push(log.id); else if (age === 'REVIEW') review++;
      }
      return { due, deferred, review };
    };
    const first = sort();
    return { items: first.due.length, deferred: first.deferred, review: first.review, apply: () => {
      const retention = user.deletion!.retention ?? {};
      user.deletion!.retention = { ...retention, sealedAuditIds: [...(retention.sealedAuditIds ?? []), ...sort().due] };
    } };
  } },
  { id: 'security-risk-events', tier: 'SECURITY_1Y', action: 'DELETE', status: 'ACTIVE', anchor: 'CLOSED', plan(scope) {
    const { state, id } = scope;
    const sort = () => {
      const own = new Set([id, ...state.rechargeOrders.filter(r => r.userId === id).map(r => r.id),
        ...state.withdrawalRequests.filter(w => w.userId === id).map(w => w.id)]);
      const orders = new Map(ordersOf(scope).map(o => [o.id, o]));
      const due: typeof state.riskEvents = [];
      let deferred = 0, review = 0;
      for (const event of state.riskEvents) {
        const order = orders.get(event.relatedEntityId);
        if (!order && !own.has(event.relatedEntityId)) continue;
        if (event.status !== 'RESOLVED') continue;
        const at = scope.date(event.createdAt, event.resolvedAt);
        let floor = 0;
        if (order) {
          const rule = sharedOrderRule(scope, order);
          if ('wait' in rule) { if (scope.age(SECURITY_MS, at) === 'DUE') deferred++; continue; }
          if ('review' in rule) { review++; continue; }
          floor = rule.floor;
        }
        const age = scope.age(SECURITY_MS, at, floor);
        if (age === 'DUE') due.push(event); else if (age === 'REVIEW') review++;
      }
      return { due, deferred, review };
    };
    const first = sort();
    return { items: first.due.length, deferred: first.deferred, review: first.review, apply: () => {
      const doomed = new Set(sort().due);
      removeWhere(state.riskEvents, event => doomed.has(event));
    } };
  } },
  // A ban stays one year from the later of the account's closure and the ban's own date, so closing an account
  // never lifts a ban early. A ban on a device an active account still uses is not removed.
  { id: 'security-device-bans', tier: 'SECURITY_1Y', action: 'DELETE', status: 'ACTIVE', anchor: 'CLOSED', plan(scope) {
    const { state, user, now } = scope;
    const keys = () => new Set(user.deletion!.retention?.deviceBanKeys);
    const inUse = (deviceId: string) => state.users.some(row => row.deviceId === deviceId && !isClosed(row));
    const sort = (claim: boolean) => {
      const due: typeof state.deviceBans = [];
      let deferred = 0, review = 0;
      for (const ban of state.deviceBans) {
        const key = deviceBanKey(ban.deviceId);
        if (!keys().has(key) || scope.claimedBans.has(key)) continue;
        // Every closed account that used this device counts: the latest closure decides.
        const closures = state.users.filter(row => row.deletion?.retention?.deviceBanKeys?.includes(key)).map(row => closureDates(row, now));
        const age = closures.some(dates => !dates) ? 'REVIEW'
          : scope.age(SECURITY_MS, scope.date(ban.createdAt), Math.max(...closures.map(dates => dates!.closedAt)));
        if (age === 'REVIEW') review++;
        else if (age === 'DUE' && inUse(ban.deviceId)) deferred++;
        else if (age === 'DUE') due.push(ban);
        if (claim && age !== 'WAIT') scope.claimedBans.add(key);
      }
      return { due, deferred, review };
    };
    const first = sort(!scope.held);
    return { items: first.due.length, deferred: first.deferred, review: first.review, apply: () => {
      const gone = new Set(first.due.filter(ban => state.deviceBans.includes(ban) && !inUse(ban.deviceId)).map(ban => deviceBanKey(ban.deviceId)));
      // The ban's own audit entry names the device: seal it together with the ban, not before.
      const sealed = state.auditLogs.filter(log => log.action === 'DEVICE_BAN' && gone.has(deviceBanKey(log.targetId))).map(log => log.id);
      removeWhere(state.deviceBans, ban => gone.has(deviceBanKey(ban.deviceId)));
      for (const row of state.users) {
        const retention = row.deletion?.retention;
        if (!retention?.deviceBanKeys?.some(key => gone.has(key))) continue;
        const left = retention.deviceBanKeys.filter(key => !gone.has(key));
        const { deviceBanKeys: _dropped, ...rest } = retention;
        row.deletion!.retention = { ...rest, ...(left.length ? { deviceBanKeys: left } : {}) };
      }
      if (sealed.length) {
        const retention = user.deletion!.retention ?? {};
        user.deletion!.retention = { ...retention, sealedAuditIds: [...new Set([...(retention.sealedAuditIds ?? []), ...sealed])] };
      }
    } };
  } },
  // Reports the account filed and appeals it made. Reports other people filed about it are theirs and stay.
  // An open report or appeal is never removed automatically: past one year it is listed for a person to close.
  { id: 'security-moderation', tier: 'SECURITY_1Y', action: 'DELETE', status: 'ACTIVE', anchor: 'CLOSED', plan(scope) {
    const { state, id, files } = scope;
    const ownKey = (key: string) => key.startsWith(`uploads/${id}/reports/`);
    const sort = () => {
      const reports = byAge(scope, state.moderationReports.filter(r => r.reporterUserId === id), SECURITY_MS, r => scope.date(r.createdAt, r.resolvedAt));
      const appeals = byAge(scope, (state.moderationAppeals ?? []).filter(a => a.authorUserId === id), SECURITY_MS, a => scope.date(a.createdAt, a.reviewedAt));
      const closed = reports.due.filter(r => r.status !== 'PENDING');
      // An attachment outside the account's own folder is not this account's file: leave the report for a person.
      const clean = closed.filter(r => (r.attachments ?? []).every(a => ownKey(a.key)));
      const done = appeals.due.filter(a => a.status !== 'PENDING');
      return { reports: clean, appeals: done,
        review: reports.review.length + appeals.review.length + (reports.due.length - clean.length) + (appeals.due.length - done.length) };
    };
    const first = sort();
    return { items: first.reports.length + first.appeals.length, review: first.review,
      before: () => removeFiles(files, 'report', sort().reports.flatMap(r => (r.attachments ?? []).map(a => a.key))),
      apply: () => {
        const now = sort(), doomed = new Set<unknown>([...now.reports, ...now.appeals]);
        removeWhere(state.moderationReports, row => doomed.has(row));
        removeWhere(state.moderationAppeals, row => doomed.has(row));
      } };
  } },
  // An open ticket is never removed automatically: past one year it is listed for a person to close.
  { id: 'support-tickets', tier: 'SECURITY_1Y', action: 'DELETE', status: 'ACTIVE', anchor: 'CLOSED', plan(scope) {
    const { state, id, files } = scope;
    type Ticket = PersistedState['tickets'][number];
    // The account's own uploads, and what staff uploaded when replying to it.
    const foreign = (t: Ticket) => (t.attachments ?? []).some(a => !a.key.startsWith(`uploads/${id}/tickets/`)) ||
      t.responses.some(r => (r.attachments ?? []).some(a => !a.key.startsWith(`uploads/${r.authorId}/tickets/`)));
    const sort = () => {
      const aged = byAge(scope, state.tickets.filter(t => t.userId === id), SECURITY_MS,
        t => scope.date(t.createdAt, t.updatedAt, t.resolvedAt, ...t.responses.map(r => r.createdAt)));
      const due = aged.due.filter(t => t.status === 'RESOLVED' && !foreign(t));
      return { due, review: aged.review.length + aged.due.length - due.length };
    };
    const keys = () => sort().due.flatMap(t => [...(t.attachments ?? []), ...t.responses.flatMap(r => r.attachments ?? [])].map(a => a.key));
    const first = sort();
    return { items: first.due.length, review: first.review,
      before: () => removeFiles(files, 'ticket', keys()),
      apply: () => { const doomed = new Set(sort().due); removeWhere(state.tickets, row => doomed.has(row)); } };
  } },
  // Uploads that were never attached to a ticket or report. Waits until no ticket or report of the account is left.
  { id: 'security-upload-leftovers', tier: 'SECURITY_1Y', action: 'DELETE', status: 'ACTIVE', anchor: 'CLOSED', async plan(scope) {
    const { state, user, id, now, files } = scope;
    if (scope.age(SECURITY_MS, scope.closedAt) !== 'DUE' || user.deletion!.retention?.uploadLeftoversPurgedAt) return NONE;
    if (state.tickets.some(t => t.userId === id) || state.moderationReports.some(r => r.reporterUserId === id)) return NONE;
    return { items: await files.countUploadLeftovers(id), force: true, before: () => files.purgeUploadLeftovers(id),
      apply: () => { user.deletion!.retention = { ...user.deletion!.retention, uploadLeftoversPurgedAt: now }; } };
  } },

  // ---- 5 years: transaction and financial records ----
  // Amounts, IDs, dates and states never change here, so the other party's orders and the ledger stay balanced.
  // Store transaction IDs and payout references stay: they stop the same payment from being recorded twice.
  financialText('finance-wallet-transactions', s => s.state.walletTransactions.filter(t => t.userId === s.id), (s, t) => s.date(t.timestamp),
    t => t.description !== RETENTION_PLACEHOLDER, t => { t.description = RETENTION_PLACEHOLDER; }),
  financialText('finance-recharges', s => s.state.rechargeOrders.filter(r => r.userId === s.id), (s, r) => s.date(r.timestamp),
    r => r.riskReason !== undefined, r => { delete r.riskReason; }),
  financialText('finance-withdrawals', s => s.state.withdrawalRequests.filter(w => w.userId === s.id),
    (s, w) => s.date(w.createdAt, w.reviewedAt, w.paidAt, w.sentAt, w.failedAt, w.cancelledAt),
    w => w.adminNote !== undefined, w => { delete w.adminNote; }),
  financialText('finance-orders', s => s.state.orders.filter(o => o.userId === s.id), orderDate,
    o => o.createRequestId !== undefined || o.createRequestSignature !== undefined,
    o => { delete o.createRequestId; delete o.createRequestSignature; }),
  // Only what the closed account wrote or uploaded. The other party's text and files on a shared order stay.
  // The dispute text is also copied into the order's risk event when the dispute is opened: that copy goes with it.
  { id: 'finance-order-evidence', tier: 'FINANCIAL_5Y', action: 'DELETE', status: 'ACTIVE', anchor: 'CLOSED', plan(scope) {
    const { files, state } = scope;
    const sort = () => {
      const aged = byAge(scope, ordersOf(scope), FINANCIAL_MS, o => orderDate(scope, o));
      const work = aged.due.map(order => {
        const role = roleIn(scope, order);
        const reason = order.disputeReason !== undefined && disputeAuthor(order) === role;
        const exception = order.startException?.reportedBy === role && order.startException.reason !== '';
        const texts = [...(reason ? [order.disputeReason!] : []), ...(exception ? [order.startException!.reason] : [])];
        return { order, reason, exception,
          attachments: role === 'buyer' ? order.disputeAttachments ?? [] : [],
          proof: role === 'companion' ? order.completionProof : undefined,
          events: state.riskEvents.filter(event => event.type === 'ORDER_DISPUTE' && event.relatedEntityId === order.id &&
            texts.some(text => text !== '' && event.description.includes(text))) };
      });
      return { work, review: aged.review.length };
    };
    const size = (w: ReturnType<typeof sort>['work'][number]) =>
      Number(w.reason) + Number(w.exception) + w.attachments.length + Number(Boolean(w.proof)) + w.events.length;
    const first = sort();
    return { items: first.work.reduce((sum, w) => sum + size(w), 0), review: first.review,
      before: () => removeFiles(files, 'order-proof', sort().work.flatMap(w => [...w.attachments.map(a => a.id), ...(w.proof ? [w.proof.id] : [])])),
      apply: () => {
        for (const w of sort().work) {
          for (const event of w.events) event.description = RETENTION_PLACEHOLDER;
          if (w.reason) delete w.order.disputeReason;
          if (w.exception) w.order.startException!.reason = '';
          if (w.attachments.length) w.order.disputeAttachments = [];
          if (w.proof) delete w.order.completionProof;
        }
      } };
  } },
  // The grant row stays because a template's issued count is the number of its rows. It no longer points to
  // the account or to an order, and it can no longer be used.
  { id: 'finance-coupons', tier: 'FINANCIAL_5Y', action: 'DEIDENTIFY', status: 'ACTIVE', anchor: 'CLOSED', plan(scope) {
    const { state, id } = scope;
    const sort = () => byAge(scope, state.couponGrants.filter(row => row.userId === id), FINANCIAL_MS, row => scope.date(row.issuedAt, row.usedAt));
    const first = sort();
    return { items: first.due.length, review: first.review.length, apply: () => {
      for (const row of sort().due) {
        delete row.userId;
        delete row.orderId;
        if (row.status === 'ACTIVE') row.status = 'EXPIRED';
      }
    } };
  } },
  financialText('payout-account-withdrawal-snapshot', s => s.state.withdrawalRequests.filter(w => w.userId === s.id),
    s => s.closedAt, w => w.accountSnapshot !== undefined, w => { delete w.accountSnapshot; }),
  { id: 'payout-reference-fingerprint', tier: 'FINANCIAL_5Y', action: 'DEIDENTIFY', status: 'ACTIVE', anchor: 'CLOSED',
    plan(scope) {
      if (scope.age(FINANCIAL_MS, scope.closedAt) !== 'DUE') return NONE;
      const rows = scope.state.withdrawalRequests.filter(w => w.userId === scope.id && (w.orderRef || w.sealedReference));
      const ready: typeof rows = [];
      for (const row of rows) {
        try {
          const ref = referenceOf(row);
          if (ref && fingerprints(ref).length) ready.push(row);
        } catch { /* Unreadable references need manual review. Never lose duplicate protection. */ }
      }
      return { items: ready.length, review: rows.length - ready.length, apply() {
        for (const row of ready) {
          row.orderRefFingerprint = fingerprints(referenceOf(row)!)[0];
          delete row.orderRef;
          delete row.sealedReference;
        }
      } };
    } },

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
  /** Accounts and items a purge would handle now. Accounts that are kept back are not included. */
  dueAccounts: number; dueItems: number;
  /** Items of accounts that are kept back this run. */
  heldItems: number;
  /** Items that wait for another account that still uses them. */
  deferredItems: number;
  /** Items a person has to look at: open cases past their period, and records with unusable dates. */
  reviewItems: number;
  purgedItems: number; failedAccounts: number;
};
/** Counts only: no account IDs, names, text or file names. */
export type RetentionRunSummary = {
  id: string; mode: 'DRY_RUN' | 'PURGE'; trigger: 'TIMER' | 'ADMIN'; startedAt: number; finishedAt: number;
  accountsScanned: number; accountsHeld: number; accountsPurged: number; accountsFailed: number;
  /** Closed accounts whose request or closure date is missing, damaged or in the future. Nothing of theirs is removed. */
  accountsInvalidDates: number;
  /** Set when a purge was turned into a dry run because the clock moved back or jumped ahead. */
  clockGuard: 'BACKWARD' | 'JUMP' | null;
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
  /** Start time of the latest run whose clock is trusted: one that was not stopped by the clock guard, or an admin preview. */
  lastTrustedRunAt?(): number | null | Promise<number | null>;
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
  if (state.withdrawalRequests.some(w => w.userId === id && (w.status === 'PENDING' || w.status === 'IN_TRANSIT' || w.status === 'APPROVED'))) reasons.push('UNPAID_WITHDRAWAL');
  const recharges = state.rechargeOrders.filter(r => r.userId === id);
  if (recharges.some(r => ['PENDING', 'PAID'].includes(r.status))) reasons.push('PENDING_PAYMENT');
  if ((state.wallets[id]?.frozenCoins ?? 0) > 0 || (state.diamondWallets[id]?.frozenBalance ?? 0) > 0) reasons.push('HELD_FUNDS');
  const related = new Set([id, ...orders.map(o => o.id), ...recharges.map(r => r.id),
    ...state.withdrawalRequests.filter(w => w.userId === id).map(w => w.id)]);
  if (user.deletionReview || state.riskEvents.some(e => e.status === 'OPEN' && related.has(e.relatedEntityId))) reasons.push('OPEN_RISK_EVENT');
  // A report someone else filed about this account, its orders, companion profile or content, and that is still open.
  const reportable = new Set([id, ...orders.map(o => o.id), ...companionIds,
    ...state.communityPosts.flatMap(post => [...(post.userId === id ? [post.id] : []),
      ...post.comments.filter(comment => comment.userId === id).map(comment => comment.id)])]);
  if (state.moderationReports.some(r => r.status === 'PENDING' && r.reporterUserId !== id && reportable.has(r.targetId))) reasons.push('OPEN_REPORT');
  if (user.deletion?.retention?.retain) reasons.push('ADMIN_RETAIN');
  return reasons;
}

export function createAccountRetention(state: PersistedState, persist: () => void, deps: RetentionDeps) {
  const atomic = createAtomic(state, persist);
  let running = false;
  const closedAccounts = () => state.users.filter(isClosed);

  const scopeFor = (user: UserEntity, now: number, dates: { requestedAt: number; closedAt: number }, held: boolean, claimedBans: Set<string>): Scope => {
    const date: Scope['date'] = (...values) => {
      const present = values.filter(value => value !== undefined);
      return present.length && present.every(value => isDate(value, now)) ? Math.max(...present as number[]) : null;
    };
    return { state, user, id: user.id, now, files: deps.files, held, claimedBans, closedAt: dates.closedAt, date,
      companionIds: new Set(state.companions.filter(c => c.userId === user.id).map(c => c.id)),
      profileDue: dates.requestedAt + PROFILE_MS <= now,
      age: (period, at, floor = 0) => at === null ? 'REVIEW' : Math.max(dates.closedAt, at, floor) + period <= now ? 'DUE' : 'WAIT',
      active: userId => { const row = state.users.find(candidate => candidate.id === userId); return Boolean(row) && !isClosed(row); },
      closureOf: userId => {
        const row = state.users.find(candidate => candidate.id === userId);
        return isClosed(row) ? closureDates(row!, now)?.closedAt ?? null : undefined;
      } };
  };

  const noteHeld = (summary: RetentionRunSummary, user: UserEntity, reasons: HoldReason[], now: number) => {
    summary.accountsHeld++;
    for (const reason of reasons) summary.holds[reason] = (summary.holds[reason] ?? 0) + 1;
    if (summary.mode === 'PURGE') recordHold(user, reasons, now);
  };

  /** One account. Throws only on an unexpected fault, which the caller counts without stopping the run. */
  async function handle(user: UserEntity, summary: RetentionRunSummary, now: number, claimedBans: Set<string>) {
    const dates = closureDates(user, now);
    if (!dates) {
      summary.accountsInvalidDates++;
      noteHeld(summary, user, ['INVALID_DATES'], now);
      return;
    }
    const reasons = retentionHoldReasons(state, user);
    const scope = scopeFor(user, now, dates, reasons.length > 0, claimedBans);
    const plans: { category: RetentionCategory; plan: Plan }[] = [];
    for (const category of RETENTION_CATEGORIES) plans.push({ category, plan: await category.plan(scope) });
    // Counted only after every plan of the account succeeded, so a fault does not leave half an account in the totals.
    for (const { category, plan } of plans) {
      const stat = summary.categories[category.id];
      stat.deferredItems += plan.deferred ?? 0;
      stat.reviewItems += plan.review ?? 0;
      if (scope.held) stat.heldItems += plan.items;
      else { stat.dueItems += plan.items; if (plan.items > 0) stat.dueAccounts++; }
    }
    if (scope.held) return noteHeld(summary, user, reasons, now);
    if (summary.mode !== 'PURGE') return;

    let failed = false;
    const ready: typeof plans = [];
    for (const entry of plans) {
      const { category, plan } = entry;
      if (category.status !== 'ACTIVE' || !plan.apply || !(plan.items > 0 || plan.force)) continue;
      // A retain mark or a new dispute may arrive while files are counted or removed: look again before each
      // class of files, so at most the class in progress is affected.
      const late = retentionHoldReasons(state, user);
      if (late.length) return noteHeld(summary, user, late, now);
      try { await plan.before?.(); ready.push(entry); }
      catch (error) {
        failed = true;
        summary.categories[category.id].failedAccounts++;
        logger.error({ category: category.id, reason: error instanceof Error ? error.message : 'unknown' }, 'account_retention_files_failed');
      }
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

  async function execute(now: number, trigger: RetentionRunSummary['trigger'], mode: RetentionRunSummary['mode'],
    clockGuard: RetentionRunSummary['clockGuard']) {
    const began = Date.now();
    const summary: RetentionRunSummary = { id: 'retention_' + randomUUID(), mode, trigger, startedAt: now, finishedAt: now,
      accountsScanned: 0, accountsHeld: 0, accountsPurged: 0, accountsFailed: 0, accountsInvalidDates: 0, clockGuard,
      holds: {}, oldestSnapshotDays: null,
      categories: Object.fromEntries(RETENTION_CATEGORIES.map(c => [c.id, { tier: c.tier, action: c.action, status: c.status,
        dueAccounts: 0, dueItems: 0, heldItems: 0, deferredItems: 0, reviewItems: 0, purgedItems: 0, failedAccounts: 0 }])) };
    const claimedBans = new Set<string>();
    for (const user of closedAccounts()) {
      summary.accountsScanned++;
      // One account's fault (a storage time-out, damaged data) must not stop the others or lose the summary.
      try { await handle(user, summary, now, claimedBans); }
      catch (error) {
        summary.accountsFailed++;
        logger.error({ reason: error instanceof Error ? error.message : 'unknown' }, 'account_retention_account_failed');
      }
    }
    try { summary.oldestSnapshotDays = await deps.oldestSnapshotDays?.(now) ?? null; }
    catch { summary.oldestSnapshotDays = null; }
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

  async function start(now: number, trigger: RetentionRunSummary['trigger'], wanted: RetentionRunSummary['mode']) {
    if (running) throw Error('RETENTION_RUN_IN_PROGRESS');
    running = true;
    try {
      let mode = wanted, clockGuard: RetentionRunSummary['clockGuard'] = null;
      if (trigger === 'TIMER') {
        // Removal cannot be undone, so a clock that moved back or leapt ahead only gets a dry run.
        // An admin preview is a person looking at the numbers: it is never blocked and resets the reference.
        const trusted = await Promise.resolve(deps.lastTrustedRunAt?.()).catch(() => null);
        if (typeof trusted === 'number' && now < trusted) clockGuard = 'BACKWARD';
        else if (typeof trusted === 'number' && now - trusted > CLOCK_JUMP_MS) clockGuard = 'JUMP';
        if (clockGuard) mode = 'DRY_RUN';
      }
      const summary = await execute(now, trigger, mode, clockGuard);
      try { await deps.recordRun(summary); }
      catch (error) { logger.error({ reason: error instanceof Error ? error.message : 'unknown' }, 'account_retention_summary_not_saved'); }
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
