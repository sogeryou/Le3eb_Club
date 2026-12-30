import { payoutEnv } from '../helpers/payoutFixture.js';
import { fingerprints } from '../../backend/domain/payoutAccount.js';
import { beforeEach, afterEach, vi, describe, expect, it } from 'vitest';
import { migrateStateToV16, verifyLedgerInvariants } from '../../backend/domain/assetLedger.js';
import { validateAgencyState } from '../../backend/domain/agencies.js';
import { defaultState } from '../../backend/state/jsonState.js';
import { createAccountDeletion, COOLING_MS, deviceBanKey } from '../../backend/domain/accountDeletion.js';
import {
  createAccountRetention, FINANCIAL_MS, PROFILE_MS, RETENTION_CATEGORIES, RETENTION_PLACEHOLDER, SECURITY_MS,
  sealedAuditIds, type RetentionFiles, type RetentionRunSummary,
} from '../../backend/domain/accountRetention.js';
import type { PersistedState } from '../../backend/domain/types.js';

const REQUESTED = 1_000_000;
beforeEach(() => { vi.stubEnv('PAYOUT_KEYRING', payoutEnv.PAYOUT_KEYRING); });
afterEach(() => { vi.unstubAllEnvs(); });
const CLOSED = REQUESTED + COOLING_MS;
const DAY = 86_400_000;

function fakeFiles() {
  const profile = new Map<string, number>();
  const deleted: string[] = [];
  const leftovers = new Map<string, number>();
  let failing = false;
  const brokenCount = new Set<string>();
  const files: RetentionFiles = {
    countProfileFiles: async id => { if (brokenCount.has(id)) throw Error('list timeout'); return profile.get(id) ?? 0; },
    purgeProfileFiles: async id => { if (failing) throw Error('storage down'); profile.delete(id); },
    deleteAttachments: async (kind, keys) => { if (failing) throw Error('storage down'); deleted.push(...keys.map(key => kind + ':' + key)); },
    countUploadLeftovers: async id => leftovers.get(id) ?? 0,
    purgeUploadLeftovers: async id => { if (failing) throw Error('storage down'); leftovers.delete(id); },
  };
  return { files, profile, deleted, leftovers, brokenCount, fail: (value: boolean) => { failing = value; } };
}

/** A closed account `u` with data in every registered place, and a live counterparty `peer`. All data is synthetic. */
function fixture(options: { enabled?: boolean; persist?: () => void; clock?: boolean; recordRun?: (run: RetentionRunSummary) => void } = {}) {
  const state = defaultState();
  const person = (id: string, extra: Partial<PersistedState['users'][number]> = {}) => state.users.push({
    id, username: 'Name ' + id, email: id + '@example.test', passwordHash: 'hash', role: 'USER', createdAt: 1,
    accountStatus: 'ACTIVE', ...extra });
  person('u', { deviceId: 'device-u', profileBio: 'bio', phone: '+10000000000' });
  person('peer', { deviceId: 'device-peer' });
  person('admin', { role: 'ADMIN', adminRoleTemplate: 'SUPER_ADMIN' });
  state.wallets.u = { userId: 'u', balance: 40, lastUpdated: 1 };
  state.wallets.peer = { userId: 'peer', balance: 70, lastUpdated: 1 };
  state.diamondWallets.u = { userId: 'u', balance: 5, lastUpdated: 1 };
  state.diamondWallets.peer = { userId: 'peer', balance: 90, lastUpdated: 1 };
  state.companions.push(
    { id: 'c-u', userId: 'u', gameName: 'Game', intro: 'my intro', hourlyRate: 10, status: 'APPROVED', availability: 'ONLINE',
      createdAt: 1, updatedAt: 1, serviceLanguage: 'ar', suspendedReason: 'note' },
    { id: 'c-peer', userId: 'peer', gameName: 'Game', intro: 'peer intro', hourlyRate: 10, status: 'APPROVED', availability: 'ONLINE',
      createdAt: 1, updatedAt: 1 });
  state.companionGames = [{ id: 'g-u', companionId: 'c-u', userId: 'u', gameId: 'game', gameName: 'Game', status: 'APPROVED',
    approvedProfileVersion: 1, rank: 'Gold', server: 'EU', introduction: 'intro', coverIntro: 'cover', createdAt: 1, updatedAt: 1 }];
  state.companionServices = [{ id: 's-u', companionId: 'c-u', companionGameId: 'g-u', userId: 'u', gameId: 'game',
    name: 'Carry by me', description: 'desc', unit: 'HOUR' as never, unitPrice: 10, listed: true, createdAt: 1, updatedAt: 1 }];
  state.deviceBans.push(
    { deviceId: 'device-u', reason: 'fraud', createdAt: 500, createdBy: 'admin' },
    { deviceId: 'device-peer', reason: 'other account', createdAt: 500, createdBy: 'admin' });
  migrateStateToV16(state);
  const deletion = createAccountDeletion(state, () => {});
  deletion.request('u', true, REQUESTED);
  expect(deletion.executeDue(CLOSED)).toBe(1);

  // Rows that exist after closure. Buyer order: u bought from peer. Companion order: peer bought from u.
  state.orders.push(
    { id: 'o-buy', userId: 'u', companionId: 'c-peer', serviceName: 'svc', quantity: 1, unitPrice: 10, totalPrice: 10,
      status: 'COMPLETED', settlementDone: true, fundingStatus: 'SPENT', createdAt: 10, completedAt: 20,
      createRequestId: 'req-1', createRequestSignature: 'sig-1', disputeReason: 'buyer text', serviceDisputedAt: 15,
      disputeAttachments: [{ id: 'att-buyer', name: 'a.png', mime: 'image/png' }],
      completionProof: { id: 'proof-peer', mime: 'image/png', submittedAt: 14 } },
    { id: 'o-sell', userId: 'peer', companionId: 'c-u', serviceName: 'svc', quantity: 1, unitPrice: 10, totalPrice: 10,
      status: 'COMPLETED', settlementDone: true, fundingStatus: 'SPENT', createdAt: 10, completedAt: 20,
      disputeReason: 'peer text', serviceDisputedAt: 15, disputeAttachments: [{ id: 'att-peer', name: 'b.png', mime: 'image/png' }],
      completionProof: { id: 'proof-u', mime: 'image/png', submittedAt: 14 } });
  state.walletTransactions.push(
    { id: 't-u', userId: 'u', type: 'ORDER_PAY', amount: -10, referenceId: 'o-buy', timestamp: 20, description: 'Paid Name peer' },
    { id: 't-peer', userId: 'peer', type: 'INCOME', amount: 10, referenceId: 'o-buy', timestamp: 20, description: 'Income from u' });
  state.rechargeOrders.push({ id: 'r-u', userId: 'u', packageId: 'p', amount: 1, coins: 100, paymentMethod: 'GOOGLE_PAY',
    status: 'COMPLETED' as never, transactionId: 'store-1', timestamp: 5, riskReason: 'velocity note' });
  state.withdrawalRequests.push({ id: 'w-u', userId: 'u', diamondAmount: 150, feeUsd: 0, payoutUsd: 1, channel: 'BANK',
    status: 'PAID', createdAt: 6, paidAt: 8, adminNote: 'paid to account', orderRef: 'ref-1' });
  state.couponGrants.push(
    { id: 'cg-u', templateId: 'tpl', userId: 'u', status: 'USED', issuedAt: 3, expiresAt: 9, usedAt: 4 },
    { id: 'cg-peer', templateId: 'tpl', userId: 'peer', status: 'ACTIVE', issuedAt: 3, expiresAt: 9 });
  state.riskEvents.push(
    { id: 'risk-u', type: 'HIGH_FREQUENCY_RECHARGE', relatedEntityId: 'u', severity: 'LOW', status: 'RESOLVED', description: 'd', createdAt: 7, resolvedAt: 8 },
    { id: 'risk-shared', type: 'ORDER_DISPUTE', relatedEntityId: 'o-buy', severity: 'LOW', status: 'RESOLVED', description: 'd', createdAt: 7, resolvedAt: 8 },
    { id: 'risk-peer', type: 'HIGH_FREQUENCY_RECHARGE', relatedEntityId: 'peer', severity: 'LOW', status: 'RESOLVED', description: 'd', createdAt: 7, resolvedAt: 8 });
  state.moderationReports.push(
    { id: 'rep-by-u', reporterUserId: 'u', targetType: 'USER', targetId: 'peer', reason: 'r', status: 'RESOLVED', createdAt: 7, resolvedAt: 8,
      attachments: [{ id: 'a1', key: 'uploads/u/reports/' + 'a'.repeat(32) + '.png', mime: 'image/png' }] },
    { id: 'rep-open-by-u', reporterUserId: 'u', targetType: 'USER', targetId: 'peer', reason: 'r', status: 'PENDING', createdAt: 7 },
    { id: 'rep-about-u', reporterUserId: 'peer', targetType: 'USER', targetId: 'u', reason: 'r', status: 'RESOLVED', createdAt: 7, resolvedAt: 8 });
  state.moderationAppeals = [
    { id: 'ap-u', targetType: 'COMMUNITY_POST' as never, targetId: 'p1', postId: 'p1', authorUserId: 'u', reason: 'r', status: 'REJECTED', createdAt: 7, reviewedAt: 8, takedownAt: 6 },
    { id: 'ap-peer', targetType: 'COMMUNITY_POST' as never, targetId: 'p2', postId: 'p2', authorUserId: 'peer', reason: 'r', status: 'REJECTED', createdAt: 7, reviewedAt: 8, takedownAt: 6 }];
  state.tickets.push(
    { id: 'tk-u', userId: 'u', subject: 's', body: 'b', status: 'RESOLVED', createdAt: 7, resolvedAt: 8,
      attachments: [{ id: 'f1', key: 'uploads/u/tickets/' + 'b'.repeat(32) + '.png', mime: 'image/png' }],
      responses: [{ authorId: 'admin', authorRole: 'ADMIN', body: 'reply', createdAt: 8,
        attachments: [{ id: 'f2', key: 'uploads/admin/tickets/' + 'c'.repeat(32) + '.png', mime: 'image/png' }] }] },
    { id: 'tk-open-u', userId: 'u', subject: 's', body: 'b', status: 'OPEN', createdAt: 7, responses: [] },
    { id: 'tk-peer', userId: 'peer', subject: 's', body: 'b', status: 'RESOLVED', createdAt: 7, resolvedAt: 8, responses: [] });
  state.relationships.push(
    { actorId: 'u', userId: 'peer', type: 'FOLLOW', createdAt: 2 },
    { actorId: 'peer', userId: 'u', type: 'BLOCK', createdAt: 2 });
  state.socialNotifications.push(
    { id: 'sn-u', actorId: 'peer', recipientId: 'u', kind: 'FOLLOW' as never, timestamp: 2 },
    { id: 'sn-peer', actorId: 'u', recipientId: 'peer', kind: 'FOLLOW' as never, timestamp: 2 });
  state.systemNotifications = [
    { id: 'sys-u', recipientId: 'u', kind: 'TICKET_REPLY' as never, ticketId: 'tk-u', ticketSubject: 's', timestamp: 2 },
    { id: 'sys-peer', recipientId: 'peer', kind: 'TICKET_REPLY' as never, timestamp: 2 }];
  state.sessions.stale = { token: 'stale', userId: 'u', expiresAt: 9 };
  state.pushDevices = [{ id: 'pd', userId: 'u', provider: 'fcm', installationHash: 'i', tokenHash: 't', epoch: 1, authVersion: 1, expiresAt: 9 }];
  state.playerIdempotencyRecords = [{ id: 'idem', scope: 's', userId: 'u', requestKey: 'k', requestHash: 'h', statusCode: 200, createdAt: 2 }];
  state.regionRequests = [{ id: 'rr-u', userId: 'u', from: 'ar', target: 'tr', reason: 'moved', waiveDiamonds: true,
    acknowledgedAssetLoss: true, snapshot: {} as never, status: 'REJECTED', createdAt: 2, expiresAt: 3 }];
  state.exposureLogs.push(
    { id: 'ex-viewer', companionId: 'c-peer', viewerId: 'u', eventType: 'click', createdAt: 2 },
    { id: 'ex-owner', companionId: 'c-u', viewerId: 'peer', eventType: 'click', createdAt: 2 },
    { id: 'ex-peer', companionId: 'c-peer', viewerId: 'peer', eventType: 'click', createdAt: 2 });
  state.agencies = [{ id: 'ag', publicId: '123456', ownerId: 'peer', region: 'ar', status: 'ACTIVE',
    profile: { name: 'Guild', intro: 'i' } as never, createdAt: 1, version: 1 }];
  state.agencyMemberships = [
    { id: 'm-peer', agencyId: 'ag', userId: 'peer', joinedAt: 1 },
    { id: 'm-u', agencyId: 'ag', userId: 'u', joinedAt: 1, leftAt: CLOSED, leaveMethod: 'ACCOUNT_DELETED' }];
  state.agencyApplications = [{ id: 'app-u', userId: 'u', region: 'ar', type: 'JOIN_AGENCY', agencyId: 'ag', version: 1, status: 'APPROVED' as never, submittedAt: 1 }];
  state.agencyInvitations = [
    { id: 'inv-to-u', agencyId: 'ag', userId: 'u', senderId: 'peer', sentAt: 1, expiresAt: 2, version: 1, status: 'EXPIRED' as never },
    { id: 'inv-from-u', agencyId: 'ag', userId: 'peer', senderId: 'u', sentAt: 1, expiresAt: 2, version: 1, status: 'EXPIRED' as never }];
  state.agencyWrites = [{ id: 'aw-u', scope: 's', userId: 'u', requestKey: 'k', requestHash: 'h', statusCode: 200, createdAt: 2 }];
  state.auditLogs.push(
    { id: 'audit-old-u', actorUserId: 'admin', action: 'USER_PROFILE_UPDATE', targetType: 'user', targetId: 'u', metadata: { username: 'Old Name' }, timestamp: 4, prevHash: 'x', hash: 'y' },
    { id: 'audit-ban', actorUserId: 'admin', action: 'DEVICE_BAN', targetType: 'user', targetId: 'device-u', metadata: { reason: 'fraud' }, timestamp: 500, prevHash: 'x', hash: 'y' },
    { id: 'audit-peer', actorUserId: 'admin', action: 'USER_PROFILE_UPDATE', targetType: 'user', targetId: 'peer', metadata: {}, timestamp: 4, prevHash: 'x', hash: 'y' });

  const io = fakeFiles();
  io.profile.set('u', 3);
  io.leftovers.set('u', 2);
  const runs: RetentionRunSummary[] = [];
  let enabled = options.enabled ?? true;
  const retention = createAccountRetention(state, options.persist ?? (() => {}), {
    enabled: () => enabled, files: io.files, recordRun: options.recordRun ?? (run => { runs.push(run); }), oldestSnapshotDays: () => 3,
    // As the server does: the latest run the clock guard did not stop, or an admin preview.
    ...(options.clock ? { lastTrustedRunAt: () => [...runs].reverse().find(run => !run.clockGuard || run.trigger === 'ADMIN')?.startedAt ?? null } : {}),
  });
  /** Closes one more synthetic account through the real deletion flow. */
  const closeAccount = (id: string, requestedAt: number, extra: Partial<PersistedState['users'][number]> = {}) => {
    person(id, extra);
    state.wallets[id] = { userId: id, balance: 0, lastUpdated: 1 };
    state.diamondWallets[id] = { userId: id, balance: 0, lastUpdated: 1 };
    deletion.request(id, true, requestedAt);
    deletion.executeDue(requestedAt + COOLING_MS);
    expect(state.users.find(user => user.id === id)?.deletion?.anonymizedAt).toBe(requestedAt + COOLING_MS);
    return requestedAt + COOLING_MS;
  };
  return { state, retention, io, runs, closeAccount, setEnabled: (value: boolean) => { enabled = value; } };
}

const ids = (rows: { id: string }[]) => rows.map(row => row.id).sort();
/** Key order is not part of the stored format: a rollback may put a restored field last. */
const canon = (value: unknown): string => JSON.stringify(value, (_key, item) => item && typeof item === 'object' && !Array.isArray(item)
  ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item);
const money = (state: PersistedState) => JSON.stringify({
  wallets: state.wallets, diamonds: state.diamondWallets,
  tx: state.walletTransactions.map(t => [t.id, t.userId, t.type, t.amount, t.referenceId, t.timestamp, t.balanceAfter]),
  orders: state.orders.map(o => [o.id, o.userId, o.companionId, o.totalPrice, o.unitPrice, o.quantity, o.status, o.settlementDone, o.fundingStatus]),
  recharges: state.rechargeOrders.map(r => [r.id, r.userId, r.amount, r.coins, r.status, r.transactionId]),
  withdrawals: state.withdrawalRequests.map(w => [w.id, w.userId, w.diamondAmount, w.feeUsd, w.payoutUsd, w.status]),
  ledger: (state.assetLedgerEntries ?? []).map(e => [e.id, e.seq, e.userId, e.category, e.deltas, e.snapshotsAfter, e.idempotencyKey]),
  lots: state.assetLots, edges: state.assetAllocationEdges, debts: state.debtObligations,
});
const peerRows = (state: PersistedState) => JSON.stringify({
  user: state.users.find(u => u.id === 'peer'), order: state.orders.find(o => o.id === 'o-sell')?.disputeReason,
  tx: state.walletTransactions.find(t => t.id === 't-peer'), ledger: state.assetLedgerEntries?.filter(e => e.userId === 'peer'),
  ticket: state.tickets.find(t => t.id === 'tk-peer'), appeal: state.moderationAppeals?.find(a => a.id === 'ap-peer'),
  coupon: state.couponGrants.find(c => c.id === 'cg-peer'), risk: state.riskEvents.find(r => r.id === 'risk-peer'),
  agency: state.agencies, membership: state.agencyMemberships?.find(m => m.id === 'm-peer'),
  companion: state.companions.find(c => c.id === 'c-peer'),
});

describe('retention registry', () => {
  it('registers each data class once with a tier, an action and a status', () => {
    const seen = new Set<string>();
    for (const category of RETENTION_CATEGORIES) {
      expect(seen.has(category.id)).toBe(false);
      seen.add(category.id);
      expect(['PROFILE_30D', 'SECURITY_1Y', 'FINANCIAL_5Y', 'RETAINED', 'UNASSIGNED']).toContain(category.tier);
      expect(['ACTIVE', 'RETAINED', 'PENDING_INTEGRATION']).toContain(category.status);
    }
    const byId = (id: string) => RETENTION_CATEGORIES.find(category => category.id === id);
    expect(byId('payout-account-saved')?.status).toBe('ACTIVE');
    expect(byId('payout-account-withdrawal-snapshot')?.status).toBe('ACTIVE');
    expect(byId('content-placeholders')?.status).toBe('RETAINED');
    expect(byId('account-tombstone')?.status).toBe('RETAINED');
    expect(byId('finance-ledger')?.status).toBe('RETAINED');
    expect(byId('security-audit-logs')?.action).toBe('SEAL');
    expect([PROFILE_MS, SECURITY_MS, FINANCIAL_MS]).toEqual([30 * DAY, 365 * DAY, 1826 * DAY]);
  });
});

describe('dry run and the switch', () => {
  it('only counts while the switch is off, and leaves state and files untouched', async () => {
    const { state, retention, io, runs } = fixture({ enabled: false });
    const before = JSON.stringify(state);
    const summary = await retention.run({ now: CLOSED + FINANCIAL_MS, trigger: 'TIMER' });
    expect(summary.mode).toBe('DRY_RUN');
    expect(JSON.stringify(state)).toBe(before);
    expect(io.deleted).toEqual([]);
    expect(io.profile.get('u')).toBe(3);
    expect(summary.accountsScanned).toBe(1);
    expect(summary.categories['profile-sessions'].dueItems).toBe(2);
    expect(summary.categories['finance-wallet-transactions'].dueItems).toBe(3);
    expect(summary.categories['finance-wallet-transactions'].purgedItems).toBe(0);
    expect(summary.oldestSnapshotDays).toBe(3);
    expect(runs).toEqual([summary]);
  });

  it('previews without deleting even when the switch is on', async () => {
    const { state, retention } = fixture({ enabled: true });
    const before = JSON.stringify(state);
    const summary = await retention.preview(CLOSED + FINANCIAL_MS);
    expect(summary.mode).toBe('DRY_RUN');
    expect(summary.trigger).toBe('ADMIN');
    expect(JSON.stringify(state)).toBe(before);
  });

  it('writes a summary with counts only', async () => {
    const { retention } = fixture();
    const text = JSON.stringify(await retention.run({ now: CLOSED + FINANCIAL_MS, trigger: 'TIMER' }));
    for (const secret of ['"u"', 'peer', 'example.test', 'device-u', 'rep-by-u', 'tk-u', 'uploads/', 'fraud']) {
      expect(text).not.toContain(secret);
    }
  });

  it('does not touch an account that is still in its cooling period', async () => {
    const { state, retention } = fixture();
    state.users.push({ id: 'cooling', username: 'Still Here', email: 'c@example.test', passwordHash: 'h', role: 'USER', createdAt: 1,
      deletion: { requestId: 'rq', requestedAt: 1, executeAfter: 2, confirmedDiamonds: 0, assetSnapshot: { coins: 0, diamonds: 0, revision: 'r' } } });
    const summary = await retention.run({ now: CLOSED + FINANCIAL_MS, trigger: 'TIMER' });
    expect(summary.accountsScanned).toBe(1);
    expect(state.users.find(u => u.id === 'cooling')?.username).toBe('Still Here');
  });
});

describe('30 days: profile data', () => {
  const due = REQUESTED + PROFILE_MS;

  it('keeps everything one millisecond before the deadline', async () => {
    const { state, retention, io } = fixture();
    const before = JSON.stringify(state);
    const summary = await retention.run({ now: due - 1, trigger: 'TIMER' });
    expect(JSON.stringify(state)).toBe(before);
    expect(io.profile.get('u')).toBe(3);
    expect(summary.accountsPurged).toBe(0);
  });

  it('removes profile data and files at the deadline, and nothing from the longer tiers', async () => {
    const { state, retention, io } = fixture();
    const user = state.users.find(u => u.id === 'u')!;
    user.profileBio = 'left behind by a later code path';
    const summary = await retention.run({ now: due, trigger: 'TIMER' });
    expect(summary.mode).toBe('PURGE');
    expect(Object.keys(user).sort()).toEqual(['accountStatus', 'authVersion', 'createdAt', 'deletion', 'email', 'id', 'passwordHash', 'role', 'username']);
    expect(io.profile.has('u')).toBe(false);
    expect(user.deletion?.retention?.profileFilesPurgedAt).toBe(due);
    expect(state.companions.find(c => c.id === 'c-u')).toMatchObject({ intro: '', services: [] });
    expect(state.companions.find(c => c.id === 'c-u')).not.toHaveProperty('serviceLanguage');
    expect(state.companions.find(c => c.id === 'c-u')).not.toHaveProperty('suspendedReason');
    expect(state.companionGames![0]).not.toHaveProperty('rank');
    expect(state.companionGames![0]).not.toHaveProperty('server');
    expect(state.companionServices![0]).toMatchObject({ name: RETENTION_PLACEHOLDER, description: '' });
    expect(state.sessions).toEqual({});
    expect(state.pushDevices).toEqual([]);
    expect(state.playerIdempotencyRecords).toEqual([]);
    expect(state.relationships).toEqual([{ actorId: 'peer', userId: 'u', type: 'BLOCK', createdAt: 2 }]);
    expect(ids(state.socialNotifications)).toEqual(['sn-peer']);
    expect(ids(state.systemNotifications!)).toEqual(['sys-peer']);
    expect(state.regionRequests).toEqual([]);
    expect(ids(state.exposureLogs)).toEqual(['ex-peer']);
    expect(ids(state.agencyMemberships!)).toEqual(['m-peer']);
    expect(state.agencyApplications).toEqual([]);
    expect(ids(state.agencyInvitations!)).toEqual(['inv-from-u']);
    expect(state.agencyWrites).toEqual([]);
    expect(state.agencies).toHaveLength(1);
    expect(() => validateAgencyState(state)).not.toThrow();
    // Longer tiers are untouched.
    expect(ids(state.riskEvents)).toContain('risk-u');
    expect(ids(state.tickets)).toContain('tk-u');
    expect(state.walletTransactions.find(t => t.id === 't-u')?.description).toBe('Paid Name peer');
    expect(state.auditLogs.some(log => log.action === 'ACCOUNT_RETENTION_PURGED' && log.targetId === 'u')).toBe(true);
  });
});

describe('1 year: security and fraud records', () => {
  const due = CLOSED + SECURITY_MS;

  it('keeps them one millisecond before the deadline', async () => {
    const { state, retention, io } = fixture();
    await retention.run({ now: due - 1, trigger: 'TIMER' });
    expect(ids(state.riskEvents)).toEqual(['risk-peer', 'risk-shared', 'risk-u']);
    expect(ids(state.tickets)).toEqual(['tk-open-u', 'tk-peer', 'tk-u']);
    expect(ids(state.moderationReports)).toEqual(['rep-about-u', 'rep-by-u', 'rep-open-by-u']);
    expect(sealedAuditIds(state).has('audit-old-u')).toBe(false);
    expect(io.deleted).toEqual([]);
  });

  it('removes closed records and their images at the deadline, and defers what is open or shared', async () => {
    const { state, retention, io } = fixture();
    const summary = await retention.run({ now: due, trigger: 'TIMER' });
    // The shared order event stays while the other party is active; the other party's rows stay.
    expect(ids(state.riskEvents)).toEqual(['risk-peer', 'risk-shared']);
    expect(ids(state.tickets)).toEqual(['tk-open-u', 'tk-peer']);
    expect(ids(state.moderationReports)).toEqual(['rep-about-u', 'rep-open-by-u']);
    expect(ids(state.moderationAppeals!)).toEqual(['ap-peer']);
    expect(io.deleted.sort()).toEqual([
      'report:uploads/u/reports/' + 'a'.repeat(32) + '.png',
      'ticket:uploads/admin/tickets/' + 'c'.repeat(32) + '.png',
      'ticket:uploads/u/tickets/' + 'b'.repeat(32) + '.png',
    ]);
    // Open cases are never removed automatically: past one year they are listed for a person.
    expect(summary.categories['support-tickets']).toMatchObject({ purgedItems: 1, deferredItems: 0, reviewItems: 1 });
    expect(summary.categories['security-moderation']).toMatchObject({ purgedItems: 2, deferredItems: 0, reviewItems: 1 });
    expect(summary.categories['security-risk-events']).toMatchObject({ purgedItems: 1, deferredItems: 1 });
    // Financial tier untouched.
    expect(state.withdrawalRequests[0].adminNote).toBe('paid to account');
  });

  it('keeps an old ban for one year after the account closes, so closing never lifts a ban early', async () => {
    const { state, retention } = fixture();
    const user = state.users.find(u => u.id === 'u')!;
    expect(user.deletion?.retention?.deviceBanKeys).toEqual([deviceBanKey('device-u')]);
    expect(user).not.toHaveProperty('deviceId');
    // The ban was created at t=500, long before the closure.
    for (const now of [CLOSED + DAY, 500 + SECURITY_MS, due - 1]) {
      const summary = await retention.run({ now, trigger: 'TIMER' });
      expect(state.deviceBans).toHaveLength(2);
      expect(summary.categories['security-device-bans']).toMatchObject({ dueItems: 0, purgedItems: 0 });
    }
    expect(sealedAuditIds(state).has('audit-ban')).toBe(false);
    await retention.run({ now: due, trigger: 'TIMER' });
    expect(state.deviceBans.map(ban => ban.deviceId)).toEqual(['device-peer']);
    expect(user.deletion?.retention?.deviceBanKeys).toBeUndefined();
    expect(sealedAuditIds(state).has('audit-ban')).toBe(true);
  });

  it('counts a ban made after the closure from its own date, and keeps one whose device an active account still uses', async () => {
    const { state, retention } = fixture();
    state.deviceBans[0].createdAt = CLOSED + 10;
    await retention.run({ now: due, trigger: 'TIMER' });
    await retention.run({ now: due + 9, trigger: 'TIMER' });
    expect(state.deviceBans).toHaveLength(2);
    // The ban's own audit entry stays readable while the ban is in force.
    expect(sealedAuditIds(state).has('audit-ban')).toBe(false);
    state.users.find(u => u.id === 'peer')!.deviceId = 'device-u';
    const summary = await retention.run({ now: due + 10, trigger: 'TIMER' });
    expect(state.deviceBans).toHaveLength(2);
    expect(summary.categories['security-device-bans']).toMatchObject({ deferredItems: 1, dueItems: 0 });
    delete state.users.find(u => u.id === 'peer')!.deviceId;
    await retention.run({ now: due + 11, trigger: 'TIMER' });
    expect(state.deviceBans.map(ban => ban.deviceId)).toEqual(['device-peer']);
    expect(sealedAuditIds(state).has('audit-ban')).toBe(true);
  });

  it('keeps a ban two closed accounts share until the later closure is a year old, and counts it once', async () => {
    const { state, retention, closeAccount } = fixture({ enabled: false });
    const second = closeAccount('u2', REQUESTED + 100 * DAY, { deviceId: 'device-u' });
    const early = await retention.run({ now: due, trigger: 'TIMER' });
    expect(early.categories['security-device-bans']).toMatchObject({ dueItems: 0, deferredItems: 0 });
    const late = await retention.preview(second + SECURITY_MS);
    expect(late.categories['security-device-bans']).toMatchObject({ dueItems: 1, dueAccounts: 1 });
    expect(state.deviceBans).toHaveLength(2);
  });

  it('removes a shared ban once and clears it from every closed account', async () => {
    const { state, retention, closeAccount } = fixture();
    const second = closeAccount('u2', REQUESTED + 100 * DAY, { deviceId: 'device-u' });
    await retention.run({ now: second + SECURITY_MS - 1, trigger: 'TIMER' });
    expect(state.deviceBans).toHaveLength(2);
    const summary = await retention.run({ now: second + SECURITY_MS, trigger: 'TIMER' });
    expect(summary.categories['security-device-bans'].purgedItems).toBe(1);
    expect(state.deviceBans.map(ban => ban.deviceId)).toEqual(['device-peer']);
    for (const id of ['u', 'u2']) expect(state.users.find(u => u.id === id)?.deletion?.retention?.deviceBanKeys).toBeUndefined();
  });

  it('seals audit entries without changing them', async () => {
    const { state, retention } = fixture();
    const before = JSON.stringify(state.auditLogs.filter(log => log.id.startsWith('audit-')));
    await retention.run({ now: due, trigger: 'TIMER' });
    const sealed = sealedAuditIds(state);
    expect(sealed.has('audit-old-u')).toBe(true);
    expect(sealed.has('audit-ban')).toBe(true);
    expect(sealed.has('audit-peer')).toBe(false);
    expect(JSON.stringify(state.auditLogs.filter(log => log.id.startsWith('audit-')))).toBe(before);
  });

  it('removes leftover upload folders once no ticket or report of the account remains', async () => {
    const { state, retention, io } = fixture();
    await retention.run({ now: due, trigger: 'TIMER' });
    await retention.run({ now: due + 1, trigger: 'TIMER' });
    expect(io.leftovers.get('u')).toBe(2);
    state.tickets.find(t => t.id === 'tk-open-u')!.status = 'RESOLVED';
    state.moderationReports.find(r => r.id === 'rep-open-by-u')!.status = 'DISMISSED';
    await retention.run({ now: due + 2, trigger: 'TIMER' });
    await retention.run({ now: due + 3, trigger: 'TIMER' });
    expect(ids(state.tickets)).toEqual(['tk-peer']);
    expect(io.leftovers.has('u')).toBe(false);
  });
});

describe('5 years: transaction and financial records', () => {
  const due = CLOSED + FINANCIAL_MS;

  it('keeps them one millisecond before the deadline', async () => {
    const { state, retention } = fixture();
    await retention.run({ now: due - 1, trigger: 'TIMER' });
    expect(state.walletTransactions.find(t => t.id === 't-u')?.description).toBe('Paid Name peer');
    expect(state.withdrawalRequests[0]).toMatchObject({ adminNote: 'paid to account', orderRef: 'ref-1' });
    expect(state.orders.find(o => o.id === 'o-buy')).toMatchObject({ createRequestId: 'req-1', disputeReason: 'buyer text' });
    expect(ids(state.couponGrants)).toEqual(['cg-peer', 'cg-u']);
  });

  it('strips free text and evidence at the deadline while every amount and the ledger stay the same', async () => {
    const { state, retention, io } = fixture();
    expect(verifyLedgerInvariants(state).balanced).toBe(true);
    const amounts = money(state), other = peerRows(state), ledger = JSON.stringify(state.assetLedgerEntries);
    await retention.run({ now: due, trigger: 'TIMER' });
    expect(money(state)).toBe(amounts);
    expect(peerRows(state)).toBe(other);
    expect(verifyLedgerInvariants(state).balanced).toBe(true);
    expect(state.walletTransactions.find(t => t.id === 't-u')?.description).toBe(RETENTION_PLACEHOLDER);
    expect(JSON.stringify(state.assetLedgerEntries)).toBe(ledger);
    expect(state.rechargeOrders[0]).not.toHaveProperty('riskReason');
    expect(state.withdrawalRequests[0]).not.toHaveProperty('adminNote');
    expect(state.withdrawalRequests[0].orderRef).toBeUndefined();
    expect(state.withdrawalRequests[0].orderRefFingerprint).toBe(fingerprints('ref-1')[0]);
    const bought = state.orders.find(o => o.id === 'o-buy')!, sold = state.orders.find(o => o.id === 'o-sell')!;
    expect(bought).not.toHaveProperty('createRequestId');
    expect(bought).not.toHaveProperty('createRequestSignature');
    // The closed account wrote the dispute on the order it bought, and the proof on the order it served.
    expect(bought).not.toHaveProperty('disputeReason');
    expect(bought.disputeAttachments).toEqual([]);
    expect(bought.completionProof?.id).toBe('proof-peer');
    expect(sold.disputeReason).toBe('peer text');
    expect(sold.disputeAttachments).toHaveLength(1);
    expect(sold).not.toHaveProperty('completionProof');
    expect(io.deleted.filter(key => key.startsWith('order-proof:')).sort()).toEqual(['order-proof:att-buyer', 'order-proof:proof-u']);
    // The grant row stays so the template's issued count does not shrink; it no longer points to the account.
    expect(ids(state.couponGrants)).toEqual(['cg-peer', 'cg-u']);
    expect(state.couponGrants.find(c => c.id === 'cg-u')).toMatchObject({ status: 'USED', templateId: 'tpl' });
    expect(state.couponGrants.find(c => c.id === 'cg-u')).not.toHaveProperty('userId');
    // Placeholder rows and the account shell stay.
    expect(state.users.some(u => u.id === 'u')).toBe(true);
  });

  it('measures a record written after closure from its own date', async () => {
    const { state, retention } = fixture();
    state.walletTransactions.push({ id: 't-late', userId: 'u', type: 'REFUND', amount: 0, timestamp: CLOSED + 100, description: 'late notice' });
    await retention.run({ now: due, trigger: 'TIMER' });
    expect(state.walletTransactions.find(t => t.id === 't-late')?.description).toBe('late notice');
    await retention.run({ now: due + 100, trigger: 'TIMER' });
    expect(state.walletTransactions.find(t => t.id === 't-late')?.description).toBe(RETENTION_PLACEHOLDER);
  });
});

describe('holds', () => {
  const now = CLOSED + FINANCIAL_MS;
  const cases: [string, (state: PersistedState) => void, (state: PersistedState) => void][] = [
    ['OPEN_DISPUTE', s => { s.orders.find(o => o.id === 'o-sell')!.status = 'DISPUTED'; }, s => { s.orders.find(o => o.id === 'o-sell')!.status = 'COMPLETED'; }],
    ['OUTSTANDING_DEBT', s => { s.debtObligations = [{ id: 'd', userId: 'u', originRefundEntryId: 'e', rechargeOrderId: 'r-u', originLotId: 'l',
      principalAmount: 5, repaidAmount: 0, remainingAmount: 5, status: 'OPEN', createdAt: 1 }]; }, s => { s.debtObligations = []; }],
    ['UNPAID_WITHDRAWAL', s => { s.withdrawalRequests[0].status = 'APPROVED'; }, s => { s.withdrawalRequests[0].status = 'PAID'; }],
    ['OPEN_RISK_EVENT', s => { s.riskEvents.find(r => r.id === 'risk-u')!.status = 'OPEN'; }, s => { s.riskEvents.find(r => r.id === 'risk-u')!.status = 'RESOLVED'; }],
    ['HELD_FUNDS', s => { s.diamondWallets.u.frozenBalance = 5; }, s => { s.diamondWallets.u.frozenBalance = 0; }],
    ['OPEN_REPORT', s => { s.moderationReports.find(r => r.id === 'rep-about-u')!.status = 'PENDING'; },
      s => { s.moderationReports.find(r => r.id === 'rep-about-u')!.status = 'RESOLVED'; }],
  ];

  it.each(cases)('%s keeps every class of the account and records the reason, then resumes', async (reason, block, unblock) => {
    const { state, retention, io } = fixture();
    block(state);
    const before = JSON.stringify({ ...state, users: undefined, auditLogs: undefined });
    const held = await retention.run({ now, trigger: 'TIMER' });
    expect(JSON.stringify({ ...state, users: undefined, auditLogs: undefined })).toBe(before);
    expect(io.profile.get('u')).toBe(3);
    expect(io.deleted).toEqual([]);
    expect(held).toMatchObject({ accountsHeld: 1, accountsPurged: 0, holds: { [reason]: 1 } });
    const user = state.users.find(u => u.id === 'u')!;
    expect(user.deletion?.retention?.hold).toEqual({ reasons: [reason], since: now });
    expect(retention.holds()).toEqual([{ userId: 'u', reasons: [reason], since: now, retain: null }]);
    expect(state.auditLogs.filter(log => log.action === 'ACCOUNT_RETENTION_HELD')).toHaveLength(1);

    await retention.run({ now: now + 1, trigger: 'TIMER' });
    expect(user.deletion?.retention?.hold?.since).toBe(now);
    expect(state.auditLogs.filter(log => log.action === 'ACCOUNT_RETENTION_HELD')).toHaveLength(1);

    unblock(state);
    const resumed = await retention.run({ now: now + 2, trigger: 'TIMER' });
    expect(resumed).toMatchObject({ accountsHeld: 0, accountsPurged: 1 });
    expect(user.deletion?.retention?.hold).toBeUndefined();
    expect(state.walletTransactions.find(t => t.id === 't-u')?.description).toBe(RETENTION_PLACEHOLDER);
  });

  it('keeps an account an administrator marked, without copying the note anywhere', async () => {
    const { state, retention } = fixture();
    retention.setRetain('u', { reasonCode: 'LEGAL', note: 'case 42 for Jane' }, 'admin', 5);
    const before = JSON.stringify({ ...state, users: undefined, auditLogs: undefined });
    const summary = await retention.run({ now, trigger: 'TIMER' });
    expect(JSON.stringify({ ...state, users: undefined, auditLogs: undefined })).toBe(before);
    expect(summary.holds).toEqual({ ADMIN_RETAIN: 1 });
    expect(JSON.stringify(summary)).not.toContain('case 42');
    expect(JSON.stringify(state.auditLogs)).not.toContain('case 42');
    expect(retention.holds()[0].retain).toMatchObject({ reasonCode: 'LEGAL', setBy: 'admin', setAt: 5 });
    retention.clearRetain('u', 'admin', 6);
    expect((await retention.run({ now: now + 1, trigger: 'TIMER' })).accountsPurged).toBe(1);
  });

  it('refuses a retain mark for an account that is not being deleted', () => {
    const { retention } = fixture();
    expect(() => retention.setRetain('peer', { reasonCode: 'LEGAL' }, 'admin', 5)).toThrow('RETENTION_ACCOUNT_NOT_FOUND');
    expect(() => retention.clearRetain('missing', 'admin', 5)).toThrow('RETENTION_ACCOUNT_NOT_FOUND');
  });
});

describe('repeat and interrupted runs', () => {
  const now = CLOSED + FINANCIAL_MS;

  it('changes nothing on a second run', async () => {
    const { state, retention, io } = fixture();
    await retention.run({ now, trigger: 'TIMER' });
    const before = JSON.stringify(state), deleted = io.deleted.length;
    const again = await retention.run({ now: now + 1, trigger: 'TIMER' });
    expect(JSON.stringify(state)).toBe(before);
    expect(io.deleted).toHaveLength(deleted);
    expect(again.accountsPurged).toBe(0);
    expect(Object.values(again.categories).every(category => category.purgedItems === 0)).toBe(true);
  });

  it('keeps rows whose files could not be removed and finishes them on the next run', async () => {
    const { state, retention, io } = fixture();
    io.fail(true);
    const failed = await retention.run({ now, trigger: 'TIMER' });
    expect(failed.accountsFailed).toBe(1);
    expect(ids(state.tickets)).toContain('tk-u');
    expect(state.orders.find(o => o.id === 'o-sell')?.completionProof?.id).toBe('proof-u');
    expect(io.profile.get('u')).toBe(3);
    // Classes without files were still handled.
    expect(state.walletTransactions.find(t => t.id === 't-u')?.description).toBe(RETENTION_PLACEHOLDER);
    io.fail(false);
    const retried = await retention.run({ now: now + 1, trigger: 'TIMER' });
    expect(retried.accountsFailed).toBe(0);
    expect(ids(state.tickets)).not.toContain('tk-u');
    expect(io.profile.has('u')).toBe(false);
  });

  it('rolls the account back when saving fails, and completes after the fault clears', async () => {
    let broken = true;
    const { state, retention } = fixture({ persist: () => { if (broken) throw Error('disk failure'); } });
    const before = canon(state);
    const failed = await retention.run({ now, trigger: 'TIMER' });
    expect(failed.accountsFailed).toBe(1);
    expect(canon(state)).toBe(before);
    broken = false;
    expect((await retention.run({ now: now + 1, trigger: 'TIMER' })).accountsPurged).toBe(1);
    expect(verifyLedgerInvariants(state).balanced).toBe(true);
  });

  it('stops removing files as soon as an administrator marks the account to be kept', async () => {
    const { state, retention, io } = fixture();
    const purge = io.files.purgeProfileFiles;
    // The mark arrives while the first class of files is being removed.
    io.files.purgeProfileFiles = async (id, retained) => { await purge(id, retained); retention.setRetain('u', { reasonCode: 'LEGAL' }, 'admin', 5); };
    const summary = await retention.run({ now, trigger: 'TIMER' });
    expect(summary).toMatchObject({ accountsHeld: 1, accountsPurged: 0, holds: { ADMIN_RETAIN: 1 } });
    expect(io.deleted).toEqual([]);
    expect(ids(state.tickets)).toContain('tk-u');
    expect(state.orders.find(o => o.id === 'o-sell')?.completionProof?.id).toBe('proof-u');
  });

  it('rejects a second run while one is in progress', async () => {
    const { retention } = fixture();
    const first = retention.run({ now, trigger: 'TIMER' });
    await expect(retention.run({ now, trigger: 'TIMER' })).rejects.toThrow('RETENTION_RUN_IN_PROGRESS');
    await first;
  });
});

describe('one account at fault does not stop the run', () => {
  const now = CLOSED + FINANCIAL_MS;

  it('skips the account, counts the failure, handles the others and still records the summary', async () => {
    const { state, retention, io, runs, closeAccount } = fixture();
    closeAccount('u2', REQUESTED);
    state.sessions.second = { token: 'second', userId: 'u2', expiresAt: 9 };
    io.brokenCount.add('u');
    const summary = await retention.run({ now, trigger: 'TIMER' });
    expect(summary).toMatchObject({ accountsScanned: 2, accountsFailed: 1, accountsPurged: 1 });
    expect(runs).toEqual([summary]);
    expect(state.sessions).toEqual({ stale: { token: 'stale', userId: 'u', expiresAt: 9 } });
    // The failed account is not half counted.
    expect(summary.categories['profile-sessions']).toMatchObject({ dueItems: 1, purgedItems: 1 });
    const preview = await retention.preview(now + 1);
    expect(preview).toMatchObject({ accountsScanned: 2, accountsFailed: 1 });
    io.brokenCount.clear();
    expect(await retention.run({ now: now + 2, trigger: 'TIMER' })).toMatchObject({ accountsFailed: 0, accountsPurged: 1 });
  });

  it('skips an account whose data is damaged and carries on', async () => {
    const { state, retention, closeAccount } = fixture();
    closeAccount('u2', REQUESTED);
    state.sessions.second = { token: 'second', userId: 'u2', expiresAt: 9 };
    (state.tickets.find(t => t.id === 'tk-u') as { responses: unknown }).responses = null;
    const summary = await retention.run({ now, trigger: 'TIMER' });
    expect(summary).toMatchObject({ accountsFailed: 1, accountsPurged: 1 });
    expect(state.sessions.second).toBeUndefined();
    expect(state.sessions.stale).toBeDefined();
  });

  it('returns the summary even when it cannot be stored', async () => {
    const { retention } = fixture({ recordRun: () => { throw Error('disk full'); } });
    expect(await retention.run({ now, trigger: 'TIMER' })).toMatchObject({ accountsScanned: 1, accountsPurged: 1 });
  });
});

describe('dates that cannot be trusted', () => {
  const now = CLOSED + 2000 * DAY;
  type Deletion = NonNullable<PersistedState['users'][number]['deletion']>;
  const broken: [string, (deletion: Deletion) => void][] = [
    ['closure date is negative', d => { d.anonymizedAt = -5; }],
    ['closure date is zero', d => { d.anonymizedAt = 0; }],
    ['closure date is true', d => { d.anonymizedAt = true as never; }],
    ['closure date is null', d => { d.anonymizedAt = null as never; }],
    ['closure date is a number in text', d => { d.anonymizedAt = String(CLOSED) as never; }],
    ['closure date is a date in text', d => { d.anonymizedAt = '2020-01-01' as never; }],
    ['closure date is a fraction', d => { d.anonymizedAt = CLOSED + 0.5; }],
    ['closure date is in the future', d => { d.anonymizedAt = now + 1; }],
    ['request date is missing', d => { delete (d as Partial<Deletion>).requestedAt; }],
    ['request date is null', d => { d.requestedAt = null as never; }],
    ['request date is text', d => { d.requestedAt = 'x' as never; }],
    ['request date is in the future', d => { d.requestedAt = now + 1; }],
    ['request date is after the closure date', d => { d.requestedAt = CLOSED + 1; }],
  ];

  it.each(broken)('removes nothing when the %s, and lists the account for a manual check', async (_name, damage) => {
    const { state, retention, io } = fixture();
    damage(state.users.find(u => u.id === 'u')!.deletion!);
    const before = JSON.stringify({ ...state, users: undefined, auditLogs: undefined });
    const profile = JSON.stringify(state.users.map(({ deletion: _deletion, ...rest }) => rest));
    const summary = await retention.run({ now, trigger: 'TIMER' });
    expect(JSON.stringify({ ...state, users: undefined, auditLogs: undefined })).toBe(before);
    expect(JSON.stringify(state.users.map(({ deletion: _deletion, ...rest }) => rest))).toBe(profile);
    expect(sealedAuditIds(state).size).toBe(0);
    expect(io.deleted).toEqual([]);
    expect(io.profile.get('u')).toBe(3);
    expect(summary).toMatchObject({ accountsScanned: 1, accountsInvalidDates: 1, accountsHeld: 1, accountsPurged: 0, holds: { INVALID_DATES: 1 } });
    expect(Object.values(summary.categories).every(category => category.dueItems === 0 && category.purgedItems === 0)).toBe(true);
  });

  it.each([['NaN', NaN], ['text', '2020-01-01'], ['in the future', now + DAY], ['negative', -1]])(
    'keeps a record whose own date is %s and counts it for a manual check', async (_name, value) => {
      const { state, retention } = fixture();
      state.walletTransactions.find(t => t.id === 't-u')!.timestamp = value as never;
      state.tickets.find(t => t.id === 'tk-u')!.createdAt = value as never;
      const summary = await retention.run({ now, trigger: 'TIMER' });
      expect(state.walletTransactions.find(t => t.id === 't-u')?.description).toBe('Paid Name peer');
      expect(ids(state.tickets)).toContain('tk-u');
      expect(summary.categories['finance-wallet-transactions'].reviewItems).toBe(1);
      expect(summary.categories['support-tickets'].reviewItems).toBe(2);
      // The rest of the account is handled as usual.
      expect(state.rechargeOrders[0]).not.toHaveProperty('riskReason');
    });

  it('only counts when the clock moved back or leapt ahead, until an administrator previews', async () => {
    const { state, retention } = fixture({ clock: true });
    const due = REQUESTED + PROFILE_MS;
    expect(await retention.run({ now: due - 1, trigger: 'TIMER' })).toMatchObject({ mode: 'PURGE', clockGuard: null });
    expect(await retention.run({ now: due - 2, trigger: 'TIMER' })).toMatchObject({ mode: 'DRY_RUN', clockGuard: 'BACKWARD' });
    const jumped = await retention.run({ now: due + 31 * DAY, trigger: 'TIMER' });
    expect(jumped).toMatchObject({ mode: 'DRY_RUN', clockGuard: 'JUMP', accountsPurged: 0 });
    expect(jumped.categories['profile-sessions'].dueItems).toBe(2);
    expect(state.sessions.stale).toBeDefined();
    // Still blocked the next day: the reference is the last trusted run, not the blocked one.
    expect((await retention.run({ now: due + 32 * DAY, trigger: 'TIMER' })).clockGuard).toBe('JUMP');
    expect((await retention.preview(due + 32 * DAY)).clockGuard).toBeNull();
    expect(await retention.run({ now: due + 33 * DAY, trigger: 'TIMER' })).toMatchObject({ mode: 'PURGE', clockGuard: null, accountsPurged: 1 });
    expect(state.sessions).toEqual({});
  });
});

describe('records shared with another account', () => {
  const due = CLOSED + SECURITY_MS;

  it('keeps a risk event of an order between two closed accounts until the later closure is a year old', async () => {
    const { state, retention, closeAccount } = fixture();
    const second = closeAccount('x2', REQUESTED + 200 * DAY);
    state.orders.push({ id: 'o-x', userId: 'x2', companionId: 'c-u', serviceName: 'svc', quantity: 1, unitPrice: 10, totalPrice: 10,
      status: 'COMPLETED', settlementDone: true, fundingStatus: 'SPENT', createdAt: 10, completedAt: 20 });
    state.riskEvents.push({ id: 'risk-both', type: 'ORDER_DISPUTE', relatedEntityId: 'o-x', severity: 'LOW', status: 'RESOLVED',
      description: 'd', createdAt: 7, resolvedAt: 8 });
    await retention.run({ now: due, trigger: 'TIMER' });
    await retention.run({ now: second + SECURITY_MS - 1, trigger: 'TIMER' });
    expect(ids(state.riskEvents)).toContain('risk-both');
    await retention.run({ now: second + SECURITY_MS, trigger: 'TIMER' });
    expect(ids(state.riskEvents)).not.toContain('risk-both');
    expect(ids(state.riskEvents)).toEqual(['risk-peer', 'risk-shared']);
  });

  it('seals only audit entries that belong to the account', async () => {
    const { state, retention } = fixture();
    const entry = (id: string, extra: object) => state.auditLogs.push({ id, actorUserId: 'admin', action: 'ORDER_DISPUTE_RESOLVE',
      targetType: 'order', targetId: 'o-buy', metadata: {}, timestamp: 4, prevHash: 'x', hash: 'y', ...extra });
    entry('audit-order-shared', {});
    entry('audit-own-recharge', { action: 'RECHARGE_REVIEW', targetType: 'recharge', targetId: 'r-u' });
    entry('audit-by-u', { actorUserId: 'u', action: 'TICKET_CREATE', targetType: 'ticket', targetId: 'tk-peer' });
    entry('audit-other-order', { targetId: 'o-unrelated' });
    const summary = await retention.run({ now: due, trigger: 'TIMER' });
    const sealed = sealedAuditIds(state);
    expect(['audit-old-u', 'audit-own-recharge', 'audit-by-u'].every(id => sealed.has(id))).toBe(true);
    // The live counterparty's order history stays readable; unrelated entries are never hidden.
    expect(['audit-order-shared', 'audit-other-order', 'audit-peer'].some(id => sealed.has(id))).toBe(false);
    expect(summary.categories['security-audit-logs'].deferredItems).toBe(1);
  });

  it('removes the copy of the dispute text in the risk event together with the dispute', async () => {
    const { state, retention } = fixture();
    const shared = state.riskEvents.find(r => r.id === 'risk-shared')!;
    shared.description = 'Service dispute: buyer text';
    state.riskEvents.push({ id: 'risk-sold', type: 'ORDER_DISPUTE', relatedEntityId: 'o-sell', severity: 'LOW', status: 'RESOLVED',
      description: 'Service dispute: peer text', createdAt: 7, resolvedAt: 8 });
    await retention.run({ now: CLOSED + FINANCIAL_MS - 1, trigger: 'TIMER' });
    expect(shared.description).toBe('Service dispute: buyer text');
    await retention.run({ now: CLOSED + FINANCIAL_MS, trigger: 'TIMER' });
    expect(shared).toMatchObject({ id: 'risk-shared', description: RETENTION_PLACEHOLDER, status: 'RESOLVED', relatedEntityId: 'o-buy' });
    // What the other party wrote stays.
    expect(state.riskEvents.find(r => r.id === 'risk-sold')?.description).toBe('Service dispute: peer text');
  });

  it('does not delete a file outside the account folder, and leaves the record for a manual check', async () => {
    const { state, retention, io } = fixture();
    const foreign = 'uploads/peer/tickets/' + 'd'.repeat(32) + '.png';
    state.tickets.find(t => t.id === 'tk-u')!.attachments = [{ id: 'f1', key: foreign, mime: 'image/png' }];
    state.moderationReports.find(r => r.id === 'rep-by-u')!.attachments = [{ id: 'a1', key: 'uploads/peer/reports/' + 'e'.repeat(32) + '.png', mime: 'image/png' }];
    const summary = await retention.run({ now: due, trigger: 'TIMER' });
    expect(io.deleted).toEqual([]);
    expect(ids(state.tickets)).toContain('tk-u');
    expect(ids(state.moderationReports)).toContain('rep-by-u');
    expect(summary.categories['support-tickets']).toMatchObject({ purgedItems: 0, reviewItems: 2 });
    expect(summary.categories['security-moderation']).toMatchObject({ purgedItems: 1, reviewItems: 2 });
  });
});

describe('30 days: what was left behind', () => {
  const due = REQUESTED + PROFILE_MS;

  it('removes the likes the account gave, so the counts follow', async () => {
    const { state, retention } = fixture();
    state.communityPosts.push({ id: 'p-peer', clientId: 'c1', userId: 'peer', content: 'post', gameId: null, timestamp: 1, imageMimes: [],
      likedBy: ['u', 'peer'], comments: [{ id: 'cm-peer', clientId: 'c2', userId: 'peer', content: 'comment', timestamp: 1, likedBy: ['u'] }] });
    await retention.run({ now: due - 1, trigger: 'TIMER' });
    expect(state.communityPosts[0].likedBy).toEqual(['u', 'peer']);
    const summary = await retention.run({ now: due, trigger: 'TIMER' });
    expect(state.communityPosts[0].likedBy).toEqual(['peer']);
    expect(state.communityPosts[0].comments[0].likedBy).toEqual([]);
    expect(state.communityPosts[0]).toMatchObject({ content: 'post', userId: 'peer' });
    expect(summary.categories['social-likes'].purgedItems).toBe(2);
  });

  it('clears the profile of a dissolved agency the account owned, and leaves a running agency alone', async () => {
    const { state, retention } = fixture();
    state.agencies!.push({ id: 'ag-gone', publicId: '654321', ownerId: 'u', region: 'ar', status: 'DISSOLVED',
      profile: { name: 'My Guild', intro: 'about me', coverKey: 'uploads/u/agency_cover/cover.png' },
      profileChanges: [{ id: 'chg', name: 'Older Guild Name' }], pendingCover: { key: 'uploads/u/agency_cover/next.png', submittedBy: 'u', membershipId: 'm' },
      createdAt: 1, version: 3 } as never);
    const running = JSON.stringify(state.agencies![0]);
    await retention.run({ now: due - 1, trigger: 'TIMER' });
    expect(state.agencies![1].profile.name).toBe('My Guild');
    const summary = await retention.run({ now: due, trigger: 'TIMER' });
    const gone = state.agencies![1];
    expect(gone).toMatchObject({ id: 'ag-gone', publicId: '654321', ownerId: 'u', status: 'DISSOLVED', version: 3, profile: { name: 'Deleted account', intro: '' } });
    expect(JSON.stringify(gone)).not.toMatch(/My Guild|about me|Older Guild Name|agency_cover/);
    expect(JSON.stringify(state.agencies![0])).toBe(running);
    expect(summary.categories['agency-dissolved'].purgedItems).toBe(1);
    expect((await retention.run({ now: due + 1, trigger: 'TIMER' })).categories['agency-dissolved'].dueItems).toBe(0);
  });
});

describe('what the summary tells the owner', () => {
  it('lists the items of a held account apart from the items that are due', async () => {
    const { state, retention } = fixture({ enabled: false });
    state.orders.find(o => o.id === 'o-sell')!.status = 'DISPUTED';
    const summary = await retention.run({ now: CLOSED + FINANCIAL_MS, trigger: 'TIMER' });
    expect(summary.categories['profile-sessions']).toMatchObject({ dueItems: 0, dueAccounts: 0, heldItems: 2 });
    expect(Object.values(summary.categories).every(category => category.dueItems === 0)).toBe(true);
  });

  it('turns a coupon that was never used into one that cannot be used, and keeps the issued count', async () => {
    const { state, retention } = fixture();
    state.couponGrants.push({ id: 'cg-open', templateId: 'tpl', userId: 'u', status: 'ACTIVE', issuedAt: 3, expiresAt: 9, orderId: 'o-buy' } as never);
    const issued = state.couponGrants.filter(c => c.templateId === 'tpl').length;
    await retention.run({ now: CLOSED + FINANCIAL_MS, trigger: 'TIMER' });
    expect(state.couponGrants.filter(c => c.templateId === 'tpl')).toHaveLength(issued);
    expect(state.couponGrants.find(c => c.id === 'cg-open')).toMatchObject({ status: 'EXPIRED' });
    expect(Object.keys(state.couponGrants.find(c => c.id === 'cg-open')!).sort()).toEqual(['expiresAt', 'id', 'issuedAt', 'status', 'templateId']);
    expect(JSON.stringify(state.couponGrants.filter(c => c.id !== 'cg-peer'))).not.toContain('"u"');
    expect((await retention.run({ now: CLOSED + FINANCIAL_MS + 1, trigger: 'TIMER' })).categories['finance-coupons'].dueItems).toBe(0);
  });
});

it('uses separate request and effective closure anchors, defers open transfers and keeps keyed duplicate protection', async () => {
  const { state, retention } = fixture();
  state.savedPayoutAccounts = [{ id: 'u', userId: 'u', envelope: 'opaque' }];
  const w = state.withdrawalRequests[0];
  w.accountSnapshot = 'opaque-snapshot';
  const run = (now: number) => retention.run({ now, trigger: 'TIMER' });
  await run(REQUESTED + PROFILE_MS - 1);
  expect(state.savedPayoutAccounts).toHaveLength(1);
  await run(REQUESTED + PROFILE_MS);
  expect(state.savedPayoutAccounts).toHaveLength(0);
  await run(CLOSED + FINANCIAL_MS - 1);
  expect(w.accountSnapshot).toBeDefined();
  w.status = 'IN_TRANSIT';
  await run(CLOSED + FINANCIAL_MS);
  expect(w.orderRef).toBe('ref-1');
  expect(w.accountSnapshot).toBeDefined();
  w.status = 'PAID';
  await run(CLOSED + FINANCIAL_MS + 1);
  expect(w.accountSnapshot).toBeUndefined();
  expect(w.orderRef).toBeUndefined();
  expect(w.orderRefFingerprint).toBe(fingerprints('ref-1')[0]);
  const after = { ...w };
  await run(CLOSED + FINANCIAL_MS + 2);
  expect(w).toEqual(after);
});
