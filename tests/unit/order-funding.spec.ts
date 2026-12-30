import { createAssetLedgerService, migrateStateToV16 } from '../../backend/domain/assetLedger.js';
import { defaultState } from '../../backend/state/jsonState.js';
import { describe, expect, it, vi } from 'vitest';
import { ACCEPT_ORDER_WINDOW_MS, createOrderFunding, frozenCoinsFor } from '../../backend/domain/orderFunding.js';
import type { OrderEntity } from '../../backend/domain/types.js';

const order: OrderEntity = {
  id: 'order-1', userId: 'buyer', companionId: 'companion', serviceName: 'PUBG Mobile',
  quantity: 3, unitPrice: 7, totalPrice: 21, settlementDiamonds: 21, status: 'CREATED',
  createdAt: 1_000, updatedAt: 1_000,
};

function fixture() {
  const state = { ...defaultState(),
    orders: [], walletTransactions: [], diamondWallets: {}, couponGrants: [], auditLogs: [],
    wallets: { buyer: { userId: 'buyer', balance: 100, lastUpdated: 1_000 } },
    riskEvents: [], createRiskEvent: vi.fn(), persistState: vi.fn(), appendAuditLog: vi.fn(),
  };
  migrateStateToV16(state);
  const ctx = { ...state, ledger: createAssetLedgerService(state, () => ctx.persistState()) };
  return { ctx, funding: createOrderFunding(ctx) };
}

describe('order coin holds', () => {
  it('releases an unaccepted order at its stored deadline once, even after reload', () => {
    const { ctx, funding } = fixture();
    const held = funding.reserve(order);
    expect(held.acceptBy).toBe(order.createdAt + ACCEPT_ORDER_WINDOW_MS);
    const restored = createOrderFunding(ctx);
    restored.expireDue(held.acceptBy! - 1);
    expect(ctx.wallets.buyer.balance).toBe(79);
    expect(frozenCoinsFor(ctx.orders, 'buyer')).toBe(21);
    restored.expireDue(held.acceptBy!);
    restored.expireDue(held.acceptBy! + 1_000);
    expect(ctx.orders[0]).toMatchObject({ status: 'CANCELLED', fundingStatus: 'RELEASED', cancellationReason: 'ACCEPT_TIMEOUT' });
    expect(ctx.wallets.buyer.balance).toBe(100);
    expect(ctx.walletTransactions.filter(entry => entry.type === 'ORDER_RELEASE')).toHaveLength(1);
  });

  it('releases the hold at the start deadline and records who did not confirm', () => {
    const { ctx, funding } = fixture();
    const held = funding.reserve(order);
    const acceptedAt = order.createdAt + 600_000;
    const startBy = acceptedAt + 900_000;
    Object.assign(held, { status: 'ACCEPTED', acceptedAt, startBy, buyerStartConfirmedAt: acceptedAt + 1_000 });
    const restored = createOrderFunding(ctx);
    restored.expireDue(startBy - 1);
    expect(frozenCoinsFor(ctx.orders, 'buyer')).toBe(21);
    restored.expireDue(startBy);
    restored.expireDue(startBy + 1_000);
    expect(ctx.orders[0]).toMatchObject({ status: 'CANCELLED', fundingStatus: 'RELEASED', cancellationReason: 'START_TIMEOUT', startTimedOutFor: 'companion' });
    expect(ctx.wallets.buyer.balance).toBe(100);
    expect(ctx.walletTransactions.filter(entry => entry.type === 'ORDER_RELEASE')).toHaveLength(1);
  });

  it('lets reported orders stay held and never credits a cancelled order predating holds', () => {
    const { ctx, funding } = fixture();
    const held = funding.reserve(order);
    Object.assign(held, { status: 'DISPUTED', startBy: held.acceptBy });
    funding.expireDue(held.acceptBy! + 1);
    const legacy = { ...order, id: 'legacy' };
    ctx.orders.push(legacy);
    funding.cancel(legacy, 'CANCELLED', held.acceptBy! + 1);
    expect(ctx.wallets.buyer.balance).toBe(79);
    expect(frozenCoinsFor(ctx.orders, 'buyer')).toBe(21);
    expect(ctx.walletTransactions.map(entry => entry.type)).toEqual(['ORDER_HOLD']);
  });

  it('rolls back the order, balance and entries if saving fails', () => {
    const { ctx, funding } = fixture();
    ctx.users.push({ id: 'buyer', email: 'buyer@example.invalid', username: 'Buyer', role: 'USER', passwordHash: '', createdAt: 1 });
    vi.mocked(ctx.persistState).mockImplementationOnce(() => { throw new Error('write failed'); });
    expect(() => funding.reserve(order)).toThrow('write failed');
    expect(ctx.orders).toHaveLength(0);
    expect(ctx.systemNotifications).toHaveLength(0);
    expect(ctx.wallets.buyer.balance).toBe(100);
    expect(ctx.walletTransactions).toHaveLength(0);

    const held = funding.reserve(order);
    held.status = 'IN_SERVICE';
    vi.mocked(ctx.persistState).mockImplementationOnce(() => { throw new Error('write failed'); });
    expect(() => funding.complete(held, 'seller')).toThrow('write failed');
    expect(ctx.orders[0]).toMatchObject({ status: 'IN_SERVICE', fundingStatus: 'HELD' });
    expect(ctx.wallets.buyer.balance).toBe(79);
    expect(ctx.diamondWallets.seller).toBeUndefined();
    expect(ctx.systemNotifications?.map(n => n.orderEvent)).toEqual(['CREATED']);
    expect(ctx.walletTransactions.map(entry => entry.type)).toEqual(['ORDER_HOLD']);
  });
});

describe('completion deadlines', () => {
  const hour = 3_600_000;
  const proof = { id: 'proof', submittedAt: 10_000, mime: 'image/png' as const };
  function pending() {
    const { ctx, funding } = fixture();
    for (const id of ['buyer', 'seller']) ctx.users.push({ id, username: id, role: 'USER', createdAt: 1, email: id + '@example.invalid', passwordHash: '' });
    ctx.companions.push({ id: 'companion', userId: 'seller', gameName: 'PUBG Mobile', intro: '', hourlyRate: 7,
      status: 'APPROVED', availability: 'ONLINE', createdAt: 1, updatedAt: 1 });
    const held = funding.reserve({ ...order, settlementDiamonds: 16 });
    held.status = 'IN_SERVICE';
    const waiting = funding.submitCompletion(held, proof);
    return { ctx, funding, waiting, deadline: proof.submittedAt + 24 * hour };
  }

  it('notifies both once, then posts exactly the same movements as manual confirmation', () => {
    const { ctx, funding, deadline, waiting } = pending();
    expect(waiting.autoConfirmAt).toBe(deadline);
    const recipients = (event: string) => ctx.systemNotifications?.filter(n => n.orderEvent === event).map(n => n.recipientId).sort();
    funding.expireDue(deadline - hour - 1);
    expect(recipients('COMPLETION_REMINDER')).toEqual([]);
    funding.expireDue(deadline - hour);
    createOrderFunding(ctx).expireDue(deadline - 1);
    expect(recipients('COMPLETION_REMINDER')).toEqual(['buyer', 'seller']);
    expect(ctx.orders[0]).toMatchObject({ status: 'AWAITING_COMPLETION', completionReminderSentAt: deadline - hour });
    funding.expireDue(deadline);
    createOrderFunding(ctx).expireDue(deadline + hour);
    expect(recipients('COMPLETED')).toEqual(['buyer', 'seller']);
    const manual = pending();
    manual.funding.complete(manual.waiting, 'seller', deadline);
    const movements = (state: typeof ctx) => state.assetLedgerEntries?.map(({ category, deltas, userId, referenceId }) =>
      ({ category, deltas, userId, referenceId }));
    expect(movements(ctx)).toEqual(movements(manual.ctx));
    expect(ctx.diamondWallets.seller.balance).toBe(16);
    expect(ctx.ledger.verifyInvariants().balanced).toBe(true);
  });

  it('rolls back notices, funds and timing markers together and retries after failed saves', () => {
    const { ctx, funding, deadline } = pending();
    for (const time of [deadline - hour, deadline]) {
      const before = JSON.stringify([ctx.orders, ctx.systemNotifications, ctx.walletTransactions, ctx.assetLedgerEntries, ctx.diamondWallets]);
      ctx.persistState.mockImplementationOnce(() => { throw Error('interrupted'); });
      expect(() => funding.expireDue(time)).toThrow('interrupted');
      expect(JSON.stringify([ctx.orders, ctx.systemNotifications, ctx.walletTransactions, ctx.assetLedgerEntries, ctx.diamondWallets])).toBe(before);
      createOrderFunding(ctx).expireDue(time);
    }
    expect(ctx.ledger.verifyInvariants().balanced).toBe(true);
    expect(ctx.walletTransactions.filter(row => row.type === 'ORDER_PAY')).toHaveLength(1);
  });

  it.each(['dispute', 'cancel', 'manual', 'auto'])('rejects stale competing actions after %s wins', winner => {
    const { ctx, funding, waiting, deadline } = pending();
    const actions = {
      dispute: () => funding.disputeService(waiting, 'check', [], deadline - 1),
      cancel: () => funding.cancel(waiting, 'ADMIN_CANCELLED', deadline - 1, 'admin'),
      manual: () => funding.complete(waiting, 'seller', deadline - 1),
      auto: () => funding.expireDue(deadline),
    };
    actions[winner as keyof typeof actions]();
    for (const action of [actions.dispute, actions.cancel, actions.manual]) expect(action).toThrow('ORDER_INVALID_TRANSITION');
    actions.auto();
    expect(ctx.orders[0]).toMatchObject({ status: winner === 'dispute' ? 'DISPUTED' : winner === 'cancel' ? 'CANCELLED' : 'COMPLETED' });
    expect(ctx.walletTransactions.filter(row => ['ORDER_PAY', 'ORDER_RELEASE'].includes(row.type))).toHaveLength(winner === 'dispute' ? 0 : 1);
    expect(ctx.ledger.verifyInvariants().balanced).toBe(true);
  });

  it('rejects re-disputing an already disputed order and stops the countdown cleanly', () => {
    const { ctx, funding, waiting, deadline } = pending();
    const disputed = funding.disputeService(waiting, 'mismatch', [], deadline - hour - 10);
    expect(() => funding.disputeService(disputed, 'again', [], deadline - hour)).toThrow('ORDER_INVALID_TRANSITION');
    funding.expireDue(deadline - hour);
    funding.expireDue(deadline);
    funding.expireDue(deadline + hour);
    expect(ctx.orders[0]).toMatchObject({ status: 'DISPUTED', fundingStatus: 'HELD' });
    expect(ctx.orders[0].settlementDone).toBeFalsy();
    expect(ctx.systemNotifications?.filter(n => n.orderEvent === 'COMPLETION_REMINDER' || n.orderEvent === 'COMPLETED')).toEqual([]);
    expect(ctx.diamondWallets.seller).toBeUndefined();
    expect(ctx.ledger.verifyInvariants().balanced).toBe(true);
  });

  it('does not pause the completion countdown while the buyer account is frozen', () => {
    const { ctx, funding, deadline } = pending();
    ctx.users.find(u => u.id === 'buyer')!.accountStatus = 'FROZEN';
    funding.expireDue(deadline - hour);
    expect(ctx.orders[0].completionReminderSentAt).toBe(deadline - hour);
    funding.expireDue(deadline);
    createOrderFunding(ctx).expireDue(deadline + hour);
    expect(ctx.orders[0]).toMatchObject({ status: 'COMPLETED', fundingStatus: 'SPENT', settlementDone: true });
    expect(ctx.diamondWallets.seller.balance).toBe(16);
    expect(ctx.wallets.buyer.balance).toBe(79);
    expect(ctx.walletTransactions.filter(row => row.type === 'ORDER_PAY')).toHaveLength(1);
    expect(ctx.ledger.verifyInvariants().balanced).toBe(true);
  });
});
