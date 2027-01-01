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
    expect(disputed.autoConfirmAt).toBeUndefined();
    expect(() => funding.disputeService(disputed, 'again', [], deadline - hour)).toThrow('ORDER_INVALID_TRANSITION');
    funding.expireDue(deadline - hour);
    funding.expireDue(deadline);
    funding.expireDue(deadline + hour);
    expect(ctx.orders[0]).toMatchObject({ status: 'DISPUTED', fundingStatus: 'HELD' });
    expect(ctx.orders[0].autoConfirmAt).toBeUndefined();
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

describe('in-service disputes', () => {
  const proof = { id: 'proof-1', submittedAt: 20_000, mime: 'image/png' as const };
  const attachment = [{ id: 'att-1', name: 'evidence.png', mime: 'image/png' as const }];

  function startedFixture() {
    const { ctx, funding } = fixture();
    for (const id of ['buyer', 'seller']) {
      ctx.users.push({ id, username: id, role: 'USER', createdAt: 1, email: id + '@example.invalid', passwordHash: '' });
    }
    ctx.companions.push({
      id: 'companion', userId: 'seller', gameName: 'PUBG Mobile', intro: '', hourlyRate: 7,
      status: 'APPROVED', availability: 'ONLINE', createdAt: 1, updatedAt: 1,
    });
    const held = funding.reserve({ ...order, settlementDiamonds: 16 });
    const accepted = funding.accept(held, 2_000);
    const inService = funding.confirmStart(funding.confirmStart(accepted, 'buyer', 3_000), 'companion', 4_000);
    return { ctx, funding, inService };
  }

  const recipients = (ctx: ReturnType<typeof startedFixture>['ctx'], event: string) =>
    ctx.systemNotifications?.filter(n => n.orderId === order.id && n.orderEvent === event).map(n => n.recipientId).sort() ?? [];

  it('disputes an IN_SERVICE order, keeps funds held, notifies both parties once, and blocks non-admin transitions', () => {
    const { ctx, funding, inService } = startedFixture();
    const disputed = funding.disputeService(inService, 'Companion went AFK', attachment, 15_000);
    expect(disputed).toMatchObject({
      status: 'DISPUTED',
      fundingStatus: 'HELD',
      disputeReason: 'Companion went AFK',
      disputeAttachments: attachment,
      serviceDisputedAt: 15_000,
      serviceEndedAt: 15_000,
    });
    expect(disputed.autoConfirmAt).toBeUndefined();
    expect(disputed.completionProof).toBeUndefined();
    expect(ctx.wallets.buyer.balance).toBe(79);
    expect(frozenCoinsFor(ctx.orders, 'buyer')).toBe(21);
    expect(ctx.diamondWallets.seller).toBeUndefined();
    expect(ctx.createRiskEvent).toHaveBeenCalledTimes(1);
    expect(recipients(ctx, 'DISPUTED')).toEqual(['buyer', 'seller']);

    expect(() => funding.disputeService(disputed, 'Duplicate', attachment, 16_000)).toThrow('ORDER_INVALID_TRANSITION');
    expect(() => funding.submitCompletion(disputed, proof)).toThrow('ORDER_INVALID_TRANSITION');
    expect(() => funding.cancel(disputed, 'COMPANION_STOPPED', 16_000)).toThrow('ORDER_INVALID_TRANSITION');
    expect(() => funding.complete(disputed, 'seller', 16_000)).toThrow('ORDER_INVALID_TRANSITION');
    funding.expireDue(15_000 + 48 * 3_600_000);

    expect(ctx.orders[0]).toMatchObject({ status: 'DISPUTED', fundingStatus: 'HELD' });
    expect(recipients(ctx, 'DISPUTED')).toEqual(['buyer', 'seller']);
    expect(recipients(ctx, 'COMPLETION_REMINDER')).toEqual([]);
    expect(recipients(ctx, 'COMPLETED')).toEqual([]);
    expect(ctx.ledger.verifyInvariants().balanced).toBe(true);
  });

  it('rejects disputing CREATED or ACCEPTED orders with zero side effects', () => {
    const { ctx, funding } = fixture();
    const held = funding.reserve(order);
    expect(() => funding.disputeService(held, 'Too early', attachment, 2_000)).toThrow('ORDER_INVALID_TRANSITION');
    const accepted = funding.accept(held, 2_000);
    expect(() => funding.disputeService(accepted, 'Still too early', attachment, 3_000)).toThrow('ORDER_INVALID_TRANSITION');
    expect(ctx.createRiskEvent).not.toHaveBeenCalled();
    expect(ctx.orders[0].status).toBe('ACCEPTED');
  });

  it('rolls back order, risk event, and notifications if persisting an IN_SERVICE dispute fails', () => {
    const { ctx, funding, inService } = startedFixture();
    ctx.createRiskEvent.mockImplementation((type, relatedEntityId, severity, description) => {
      ctx.riskEvents.unshift({ id: 'r1', type, relatedEntityId, severity, status: 'OPEN', description, createdAt: 15_000 });
    });
    const beforeNotifications = ctx.systemNotifications?.length ?? 0;
    ctx.persistState.mockImplementationOnce(() => { throw new Error('disk full'); });
    expect(() => funding.disputeService(inService, 'Interrupted', attachment, 15_000)).toThrow('disk full');
    expect(ctx.orders[0]).toMatchObject({ status: 'IN_SERVICE', fundingStatus: 'HELD' });
    expect(ctx.orders[0].serviceEndedAt).toBeUndefined();
    expect(ctx.orders[0].serviceDisputedAt).toBeUndefined();
    expect(ctx.riskEvents).toHaveLength(0);
    expect(ctx.systemNotifications).toHaveLength(beforeNotifications);
  });

  it.each(['dispute', 'proof', 'abort', 'manual', 'adminCancel'])('rejects stale IN_SERVICE actions after %s wins', winner => {
    const { ctx, funding, inService } = startedFixture();
    const actions = {
      dispute: () => funding.disputeService(inService, 'AFK', attachment, 15_000),
      proof: () => funding.submitCompletion(inService, proof),
      abort: () => funding.cancel(inService, 'COMPANION_STOPPED', 15_000),
      manual: () => funding.complete(inService, 'seller', 15_000),
      adminCancel: () => funding.cancel(inService, 'ADMIN_CANCELLED', 15_000, 'admin'),
    };
    actions[winner as keyof typeof actions]();
    for (const action of Object.values(actions)) expect(action).toThrow('ORDER_INVALID_TRANSITION');
    expect(ctx.ledger.verifyInvariants().balanced).toBe(true);
  });

  it('supports both admin rulings (full refund and full payout) from an IN_SERVICE dispute with balanced ledger and notifications', () => {
    const refund = startedFixture();
    const disputedForRefund = refund.funding.disputeService(refund.inService, 'No show', attachment, 15_000);
    const refunded = refund.funding.cancel(disputedForRefund, 'ADMIN_CANCELLED', 16_000, 'admin');
    expect(refunded).toMatchObject({ status: 'CANCELLED', fundingStatus: 'RELEASED', cancellationReason: 'ADMIN_CANCELLED', serviceEndedAt: 15_000 });
    expect(refund.ctx.wallets.buyer.balance).toBe(100);
    expect(frozenCoinsFor(refund.ctx.orders, 'buyer')).toBe(0);
    expect(refund.ctx.diamondWallets.seller).toBeUndefined();
    expect(recipients(refund.ctx, 'DISPUTED')).toEqual(['buyer', 'seller']);
    expect(recipients(refund.ctx, 'CANCELLED')).toEqual(['buyer', 'seller']);
    expect(() => refund.funding.complete(refunded, 'seller', 17_000, 'admin')).toThrow('ORDER_INVALID_TRANSITION');
    expect(refund.ctx.ledger.verifyInvariants().balanced).toBe(true);

    const payout = startedFixture();
    const disputedForPayout = payout.funding.disputeService(payout.inService, 'Claimed issue', attachment, 15_000);
    const paid = payout.funding.complete(disputedForPayout, 'seller', 16_000, 'admin');
    expect(paid).toMatchObject({ status: 'COMPLETED', fundingStatus: 'SPENT', settlementDone: true, serviceEndedAt: 15_000, completedAt: 16_000 });
    expect(payout.ctx.wallets.buyer.balance).toBe(79);
    expect(frozenCoinsFor(payout.ctx.orders, 'buyer')).toBe(0);
    expect(payout.ctx.diamondWallets.seller.balance).toBe(16);
    expect(recipients(payout.ctx, 'DISPUTED')).toEqual(['buyer', 'seller']);
    expect(recipients(payout.ctx, 'COMPLETED')).toEqual(['buyer', 'seller']);
    expect(() => payout.funding.cancel(paid, 'ADMIN_CANCELLED', 17_000, 'admin')).toThrow('ORDER_INVALID_TRANSITION');
    expect(payout.ctx.ledger.verifyInvariants().balanced).toBe(true);
  });

  it('rejects IN_SERVICE-entered dispute if order already transitioned to AWAITING_COMPLETION before commit', () => {
    const { ctx, funding, inService } = startedFixture();
    const awaiting = funding.submitCompletion(inService, proof);
    expect(() => funding.disputeService(awaiting, 'Stale IN_SERVICE dispute', attachment, 21_000, 'IN_SERVICE')).toThrow('ORDER_INVALID_TRANSITION');
    expect(ctx.orders[0]).toMatchObject({ status: 'AWAITING_COMPLETION', autoConfirmAt: proof.submittedAt + 24 * 3_600_000 });
    expect(ctx.createRiskEvent).not.toHaveBeenCalled();
    expect(recipients(ctx, 'DISPUTED')).toEqual([]);

    const fresh = funding.disputeService(awaiting, 'Fresh AWAITING_COMPLETION dispute', attachment, 22_000, 'AWAITING_COMPLETION');
    expect(fresh).toMatchObject({ status: 'DISPUTED', fundingStatus: 'HELD' });
    expect(fresh.autoConfirmAt).toBeUndefined();
    expect(recipients(ctx, 'DISPUTED')).toEqual(['buyer', 'seller']);
    expect(ctx.ledger.verifyInvariants().balanced).toBe(true);
  });
});
