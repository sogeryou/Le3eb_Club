import { describe, expect, it } from 'vitest';
import { defaultState } from '../../backend/state/jsonState.js';
import { createAccountDeletion, COOLING_MS } from '../../backend/domain/accountDeletion.js';

function fixture(persist = () => {}) {
  const state = defaultState();
  state.users.push({ id: 'u', username: 'Personal Name', email: 'person@example.test', passwordHash: 'secret',
    role: 'USER', createdAt: 1, accountStatus: 'ACTIVE', googleSubject: 'subject', profileBio: 'bio',
    banModules: { POST: true } });
  state.wallets.u = { userId: 'u', balance: 100, lastUpdated: 1 };
  state.diamondWallets.u = { userId: 'u', balance: 20, lastUpdated: 1 };
  return { state, service: createAccountDeletion(state, persist) };
}

describe('account deletion lifecycle', () => {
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
    const { state, service } = fixture();
    Object.assign(state.wallets.u, { giftedBalance: 30 });
    expect(service.preview('u')).toMatchObject({ purchasedBalance: 70, giftedBalance: 30 });
    service.request('u', true, 100);
    service.executeDue(100 + COOLING_MS);
    expect(state.users[0].deletion?.forfeited).toEqual({ purchasedCoins: 70, giftedCoins: 30, diamonds: 20 });
    expect(state.wallets.u).toMatchObject({ balance: 0, giftedBalance: 0 });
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
    expect(service.preview('u').purchasedBalance).toBe(0);
    expect(state.users[0].deletion?.forfeited).toEqual({ purchasedCoins: 100, giftedCoins: 0, diamonds: 20 });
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
});
