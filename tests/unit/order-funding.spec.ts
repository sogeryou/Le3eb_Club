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
