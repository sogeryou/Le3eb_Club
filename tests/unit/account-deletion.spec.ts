import { migrateStateToV16 } from '../../backend/domain/assetLedger.js';
import { describe, expect, it } from 'vitest';
import { defaultState } from '../../backend/state/jsonState.js';
import { createAccountDeletion, COOLING_MS } from '../../backend/domain/accountDeletion.js';
import { moneyConfig, moneySnapshot } from '../../backend/policy/moneyConfig.js';

function fixture(persist = () => {}, gifted = 0) {
  const state = defaultState();
  state.users.push({ id: 'u', username: 'Personal Name', email: 'person@example.test', passwordHash: 'secret',
    role: 'USER', createdAt: 1, accountStatus: 'ACTIVE', googleSubject: 'subject', profileBio: 'bio',
    banModules: { POST: true } });
  state.wallets.u = { userId: 'u', balance: 100, lastUpdated: 1 };
  state.diamondWallets.u = { userId: 'u', balance: 20, lastUpdated: 1 };
  if (gifted) state.wallets.u.giftedBalance = gifted;
  migrateStateToV16(state);
  return { state, service: createAccountDeletion(state, persist) };
}

describe('account deletion lifecycle', () => {
  it('keeps frozen moneyPolicy references intact when refusing a live order or rolling back persistence', () => {
    const { state, service } = fixture();
    const policy = moneySnapshot(moneyConfig);
    state.orders.push({ id: 'running', userId: 'u', companionId: 'other', serviceName: 's', quantity: 1,
      unitPrice: 1, totalPrice: 1, status: 'IN_SERVICE', createdAt: 1, moneyPolicy: policy });
    expect(() => service.request('u', true)).toThrow('DELETION_PENDING_ORDER');
    expect(state.orders[0].moneyPolicy).toBe(policy);
    expect(state.users[0].deletion).toBeUndefined();
    state.orders[0].status = 'CANCELLED';
    const failing = createAccountDeletion(state, () => { throw Error('disk failure'); });
    expect(() => failing.request('u', true)).toThrow('disk failure');
    expect(state.users[0].deletion).toBeUndefined();
    expect(state.orders[0].moneyPolicy).toBe(policy);
    expect(Object.isFrozen(policy)).toBe(true);
  });
  it.each(['FROZEN', 'RISK_HOLD'] as const)('allows restricted deletion for %s and preserves restrictions after cancellation', accountStatus => {
    const { state, service } = fixture();
    state.users[0].accountStatus = accountStatus;
    service.request('u', true, 100);
    service.cancel('u', state.users[0].deletion!.requestId, 101);
    expect(state.users[0].accountStatus).toBe(accountStatus);
    expect(state.users[0].banModules).toEqual({ POST: true });
    state.users[0].role = 'ADMIN';
    expect(() => service.request('u', true)).toThrow('DELETION_ACCOUNT_RESTRICTED');
  });
  it('records and alerts a changed asset snapshot once, requiring safe manual review before execution', () => {
    const { state, service } = fixture();
    service.request('u', true, 100);
    state.wallets.u.balance += 1;
    expect(service.executeDue(100 + COOLING_MS)).toBe(0);
    expect(state.users[0].deletionReview?.phase).toBe('EXECUTION');
    expect(state.riskEvents).toHaveLength(1);
    service.executeDue(101 + COOLING_MS);
    expect(state.riskEvents).toHaveLength(1);
    expect(() => service.review('u', 'admin', service.preview('u').revision)).toThrow('DELETION_RECONCILIATION_REQUIRED');
    state.wallets.u.balance -= 1;
    service.review('u', 'admin', service.preview('u').revision);
    expect(state.users[0].deletionReview).toBeUndefined();
    expect(state.riskEvents[0].status).toBe('RESOLVED');
    expect(service.executeDue(102 + COOLING_MS)).toBe(1);
  });
  it('removes only own post/comment/review bodies at execution and retains peer discussion', () => {
    const { state, service } = fixture();
    state.communityPosts.push({ id: 'p', clientId: 'retry', userId: 'u', content: 'own post', gameId: null,
      timestamp: 1, imageMimes: [], likedBy: [], favoritedBy: ['peer'], comments: [
        { id: 'c', clientId: 'retry-c', userId: 'u', content: 'own comment', timestamp: 1 },
        { id: 'peer-c', clientId: 'peer-retry', userId: 'peer', content: 'peer comment', timestamp: 1 },
      ] });
    state.communityPosts.push({ ...state.communityPosts[0], id: 'peer-post', userId: 'peer', comments: [], favoritedBy: ['u', 'other'] });
    state.reviews.push({ id: 'r', userId: 'u', companionId: 'c', orderId: 'o', rating: 5, content: 'own review', status: 'APPROVED', createdAt: 1 });
    service.request('u', true, 100);
    service.executeDue(100 + COOLING_MS);
    expect(state.communityPosts[0]).toMatchObject({ content: '', accountDeletedAt: 100 + COOLING_MS });
    expect(state.communityPosts[0].favoritedBy).toBeUndefined();
    expect(state.communityPosts[1].favoritedBy).toEqual(['other']);
    expect(state.communityPosts[0].comments[0]).toMatchObject({ content: '', accountDeletedAt: 100 + COOLING_MS });
    expect(state.communityPosts[0].comments[1].content).toBe('peer comment');
    expect(state.reviews[0]).toMatchObject({ content: '', accountDeletedAt: 100 + COOLING_MS, rating: 5 });
  });
  it('keeps forfeiture visible in the admin newest-200 transaction stream', () => {
    const { state, service } = fixture();
    state.walletTransactions = Array.from({ length: 210 }, (_, index) => ({
      id: 'history-' + index, userId: 'u', type: 'RECHARGE', amount: 1, timestamp: 1, description: 'Historical row',
    }));
    service.request('u', true, 100);
    service.executeDue(100 + COOLING_MS);
    expect(state.walletTransactions.filter(row => row.userId === 'u').slice(0, 200)
      .filter(row => row.type === 'ACCOUNT_FORFEIT')).toHaveLength(2);
    expect(state.walletTransactions.filter(row => row.id.startsWith('history-'))).toHaveLength(210);
  });
  it('removes only the closing sender body at execution, retaining message sequence and peer text', () => {
    const { state, service } = fixture();
    state.conversations.push({ id: 'chat', participants: ['u', 'other'], readThrough: {}, createdAt: 1, messages: [
      { sequence: 1, senderId: 'u', content: 'Private body', createdAt: 1, clientId: 'retry-id' },
      { sequence: 2, senderId: 'other', content: 'Peer message', createdAt: 2 },
    ] });
    service.request('u', true, 100);
    service.cancel('u', state.users[0].deletion!.requestId, 101);
    expect(state.conversations[0].messages[0].content).toBe('Private body');
    service.request('u', true, 200);
    service.executeDue(200 + COOLING_MS);
    expect(state.conversations[0].messages[0]).toEqual({ sequence: 1, senderId: 'u', content: '', createdAt: 1, deletedAt: 200 + COOLING_MS });
    expect(state.conversations[0].messages[1].content).toBe('Peer message');
    expect(JSON.stringify(state.conversations)).not.toContain('Private body');
  });
  it('uses giftedBalance as a subset, does not change historical amounts and retries avatar cleanup', async () => {
    const { state, service } = fixture(undefined, 30);
    expect(service.preview('u')).toMatchObject({ balance: 100 });
    service.request('u', true, 100);
    service.executeDue(100 + COOLING_MS);
    expect(state.users[0].deletion?.forfeited).toEqual({ coins: 100, diamonds: 20 });
    expect(state.wallets.u).toMatchObject({ balance: 0, availableCoins: 0 });
    await expect(service.cleanupAvatars(async () => { throw Error('object storage unavailable'); })).rejects.toThrow();
    expect(state.users[0].deletion?.avatarCleanupPending).toBe(true);
    let purged = '';
    await service.cleanupAvatars(async id => { purged = id; });
    expect(purged).toBe('u');
    expect(state.users[0].deletion?.avatarCleanupPending).toBe(false);
  });
  it('requires explicit diamond abandonment, preserves balances during cooling and restores bans', () => {
    const { state, service } = fixture();
    expect(() => service.request('u', true, 100, 19)).toThrow('DELETION_BALANCE_CHANGED');
    expect(() => service.request('u', false, 100)).toThrow('DELETION_DIAMOND_CONFIRMATION');
    service.request('u', true, 100);
    expect(state.wallets.u.balance).toBe(100);
    expect(state.users[0].deletion?.executeAfter).toBe(100 + COOLING_MS);
    const id = state.users[0].deletion!.requestId;
    service.cancel('u', id, 101);
    expect(state.users[0].deletion).toBeUndefined();
    expect(state.users[0].banModules).toEqual({ POST: true });
    expect(state.users[0].authVersion).toBe(1);
  });
  it('rejects ongoing orders for buyer and seller and pending withdrawals or payment', () => {
    const { state, service } = fixture();
    state.companions.push({ id: 'c', userId: 'u', gameName: 'game', intro: '', hourlyRate: 1,
      status: 'APPROVED', availability: 'ONLINE', createdAt: 1, updatedAt: 1 });
    state.orders.push({ id: 'o', userId: 'other', companionId: 'c', serviceName: 's', quantity: 1,
      unitPrice: 1, totalPrice: 1, status: 'IN_SERVICE', createdAt: 1 });
    expect(() => service.request('u', true)).toThrow('DELETION_PENDING_ORDER');
    state.orders.length = 0;
    state.withdrawalRequests.push({ id: 'w', userId: 'u', diamondAmount: 1, feeUsd: 0, payoutUsd: 1,
      channel: 'x', status: 'PENDING', createdAt: 1 });
    expect(() => service.request('u', true)).toThrow('DELETION_PENDING_WITHDRAWAL');
    state.withdrawalRequests.length = 0;
    state.rechargeOrders.push({ id: 'r', userId: 'u', packageId: 'p', amount: 1, coins: 1,
      paymentMethod: 'APPLE_PAY', status: 'PENDING', timestamp: 1 });
    expect(() => service.request('u', true)).toThrow('DELETION_PENDING_PAYMENT');
  });
  it('forfeits once after deadline, unlinks identity, preserves historic amounts and unknown provenance', () => {
    const { state, service } = fixture();
    state.walletTransactions.push({ id: 'old', userId: 'u', type: 'RECHARGE', amount: 100, timestamp: 1, description: 'old' });
    service.request('u', true, 100);
    expect(service.executeDue(100 + COOLING_MS - 1)).toBe(0);
    expect(service.executeDue(100 + COOLING_MS)).toBe(1);
    expect(service.executeDue(100 + COOLING_MS + 1)).toBe(0);
    expect(state.users[0]).toMatchObject({ username: 'Deleted account', passwordHash: '' });
    expect(state.users[0].googleSubject).toBeUndefined();
    expect(state.users[0].email).not.toBe('person@example.test');
    expect(state.wallets.u.balance).toBe(0);
    expect(state.diamondWallets.u.balance).toBe(0);
    expect(state.walletTransactions.find(row => row.id === 'old')?.amount).toBe(100);
    expect(state.walletTransactions.filter(t => t.type === 'ACCOUNT_FORFEIT')).toHaveLength(2);
    expect(service.preview('u').balance).toBe(0);
    expect(state.users[0].deletion?.forfeited).toEqual({ coins: 100, diamonds: 20 });
  });
  it('rechecks funds before executing and never cancels after deadline', () => {
    const { state, service } = fixture();
    service.request('u', true, 100);
    const id = state.users[0].deletion!.requestId;
    state.wallets.u.frozenCoins = 1;
    expect(service.executeDue(100 + COOLING_MS)).toBe(0);
    expect(state.users[0].email).toBe('person@example.test');
    expect(() => service.cancel('u', id, 100 + COOLING_MS)).toThrow('DELETION_CANCELLATION_EXPIRED');
  });
  it('does not forfeit diamonds that differ from the explicitly confirmed amount', () => {
    const { state, service } = fixture();
    service.request('u', true, 100, 20);
    state.diamondWallets.u.balance = 21;
    expect(service.executeDue(100 + COOLING_MS)).toBe(0);
    expect(state.diamondWallets.u.balance).toBe(21);
    expect(state.users[0].deletion?.anonymizedAt).toBeUndefined();
  });
  it('rolls back request, cancellation and execution in place on persistence failure', () => {
    let fail = true;
    const { state, service } = fixture(() => { if (fail) throw Error('disk full'); });
    const users = state.users, wallets = state.wallets, user = users[0];
    expect(() => service.request('u', true, 100)).toThrow('disk full');
    expect(user.deletion).toBeUndefined();
    fail = false;
    service.request('u', true, 100);
    fail = true;
    expect(() => service.cancel('u', user.deletion!.requestId, 101)).toThrow('disk full');
    expect(user.deletion).toBeDefined();
    expect(() => service.executeDue(100 + COOLING_MS)).toThrow('disk full');
    expect(user.email).toBe('person@example.test');
    expect(state.users).toBe(users);
    expect(state.wallets).toBe(wallets);
    expect(wallets.u.balance).toBe(100);
    expect(state.walletTransactions).toHaveLength(0);
  });
  it('blocks deletion while a region change request is pending and preserves marketplace region on tombstone', () => {
    const { state, service } = fixture();
    state.users[0].region = 'tr';
    state.users[0].country = 'TR';
    state.users[0].nationality = 'TR';
    state.regionRequests = [{
      id: 'rr_pending', userId: 'u', from: 'tr', target: 'en', reason: 'Move', waiveDiamonds: false,
      acknowledgedAssetLoss: true,
      snapshot: { purchasedCoins: 70, giftedCoins: 30, diamonds: 20, activeOrders: [], unsettledOrders: [], pendingWithdrawals: [], pendingRecharges: [], revision: 'a'.repeat(64) },
      status: 'PENDING', createdAt: 50, expiresAt: 1000,
    }];
    expect(() => service.check('u', 100)).toThrow('DELETION_PENDING_REGION_CHANGE');
    expect(() => service.request('u', true, 100)).toThrow('DELETION_PENDING_REGION_CHANGE');

    // Once resolved or expired, deletion succeeds and tombstone strips PII while keeping non-PII region partition.
    state.regionRequests[0].status = 'REJECTED';
    service.request('u', true, 100);
    expect(service.executeDue(100 + COOLING_MS)).toBe(1);
    expect(state.users[0].region).toBe('tr');
    expect(state.users[0].country).toBeUndefined();
    expect(state.users[0].nationality).toBeUndefined();
  });
});

describe('agency lifecycle at account deletion', () => {
  function agencyFixture() {
    const { state, service } = fixture();
    const profile = { name: 'Live agency', intro: 'Live intro', coverKey: 'uploads/u/agency_cover/live.png' };
    state.agencies = [{ id: 'a', ownerId: 'owner', publicId: '123456', region: 'ar', status: 'ACTIVE', profile, createdAt: 1, version: 1 }];
    state.agencyMemberships = [
      { id: 'owner-term', agencyId: 'a', userId: 'owner', joinedAt: 1 },
      { id: 'old', agencyId: 'a', userId: 'u', joinedAt: 1, leftAt: 2, leaveMethod: 'OWNER_REMOVED' },
      { id: 'current', agencyId: 'a', userId: 'u', joinedAt: 3 },
    ];
    return { state, service, profile };
  }

  it('blocks a current owner at request and at execution even when cooling hides the account', () => {
    const { state, service } = agencyFixture();
    const agency = state.agencies![0];
    agency.ownerId = 'u';
    expect(() => service.request('u', true, 100)).toThrow('DELETION_AGENCY_OWNER');
    agency.ownerId = 'owner';
    service.request('u', true, 100);
    agency.ownerId = 'u';
    expect(service.executeDue(100 + COOLING_MS)).toBe(0);
    expect(state.users[0].deletionReview?.reason).toBe('DELETION_AGENCY_OWNER');
    expect(state.agencyMemberships![2].leftAt).toBeUndefined();
    expect(state.users[0].deletion?.anonymizedAt).toBeUndefined();
  });

  it('only closes current terms on execution and sanitizes pending, historical and replay data across reload', async () => {
    const { state, service, profile } = agencyFixture();
    const { validateAgencyState } = await import('../../backend/domain/agencies.js');
    const { migrateState, validateStoredCollections } = await import('../../backend/state/jsonState.js');
    const { validateSnapshot } = await import('../../scripts/pg-import.js');
    state.agencyMemberships![1].leaveRequests = [{ id: 'past', submittedAt: 1, version: 2, status: 'WITHDRAWN',
      reasonCode: 'OTHER', note: 'Private history', appealNote: 'Private appeal' }];
    state.agencyMemberships![2].leaveRequests = [{ id: 'pending', submittedAt: 4, version: 1, status: 'WAITING_OWNER',
      reasonCode: 'OTHER', note: 'Private note' }];
    const base = { userId: 'u', submittedAt: 3, version: 3, region: 'ar', status: 'PENDING_REVIEW' } as const;
    state.agencyApplications = [
      { ...base, id: 'create', type: 'CREATE_AGENCY', profile, history: [{ version: 2, submittedAt: 1, reviewerId: 'admin',
        profile: { name: 'Old name', intro: 'Secret intro', coverKey: 'secret' },
        decision: { action: 'REJECT', source: 'PLATFORM', reason: 'Update', decidedAt: 2 } }] },
      { ...base, id: 'join', type: 'JOIN_AGENCY', agencyId: 'a', expiresAt: COOLING_MS + 500 },
      { ...base, id: 'other', type: 'CREATE_AGENCY', userId: 'other', profile: { name: 'Other', intro: 'Keep' } },
    ];
    state.agencyInvitations = ['u', 'other', 'other'].map((userId, i) => ({
      id: String(i), agencyId: 'a', userId, senderId: i === 1 ? 'u' : 'owner', status: 'PENDING',
      version: 1, sentAt: 2, expiresAt: COOLING_MS + 500,
    }));
    state.agencyWrites = [{ id: 'retry', userId: 'admin', scope: 'AGENCY_CREATION_DECISION', requestKey: 'test-key',
      requestHash: 'hash', statusCode: 200, createdAt: 1,
      responseBody: { applicationId: 'create', profile, applicant: { userId: 'u', nickname: 'Private' } } }];
    const request = service.request('u', true, 100);
    expect(service.executeDue(101)).toBe(0);
    service.cancel('u', request.requestId, 102);
    expect(state.agencyMemberships!.filter(m => !m.leftAt)).toHaveLength(2);
    expect(state.agencyApplications[0].profile).toEqual(profile);
    service.request('u', true, 200);
    const now = COOLING_MS + 200;
    expect(service.executeDue(now)).toBe(1);
    expect(service.executeDue(now + 1)).toBe(0);
    expect(state.agencies![0].profile).toMatchObject({ name: 'Live agency', coverKey: 'uploads/u/agency_cover/live.png' });
    expect(state.agencyApplications.map(r => r.status)).toEqual(['WITHDRAWN', 'WITHDRAWN', 'PENDING_REVIEW']);
    expect(state.agencyApplications[2].profile?.intro).toBe('Keep');
    expect(state.agencyInvitations.map(r => r.status)).toEqual(['INVALID', 'INVALID', 'PENDING']);
    expect(JSON.stringify([state.agencyApplications, state.agencyWrites])).not.toMatch(/Live agency|live.png|Old name|Secret intro|secret|Private/);
    expect(state.agencyMemberships![2].leaveRequests![0].status).toBe('WITHDRAWN');
    expect(JSON.stringify(state.agencyMemberships)).not.toContain('Private');
    const raw = JSON.parse(JSON.stringify(state));
    validateStoredCollections(raw);
    const restored = migrateState(raw);
    validateAgencyState(restored);
    expect(restored.agencyMemberships!.filter(m => !m.leftAt).map(m => m.userId)).toEqual(['owner']);
    expect(restored.agencyMemberships![1].leaveMethod).toBe('OWNER_REMOVED');
    expect(restored.agencyMemberships![2]).toMatchObject({ leftAt: now, leaveMethod: 'ACCOUNT_DELETED' });
    expect(validateSnapshot(restored).agencyMemberships[2].leaveMethod).toBe('ACCOUNT_DELETED');
    await service.cleanupAvatars(async (_id, _posts, retained) => { expect(retained?.has(profile.coverKey)).toBe(true); });
  });
});
