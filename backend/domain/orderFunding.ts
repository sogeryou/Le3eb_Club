import { randomUUID } from 'node:crypto';
import type { AppContext } from '../app/context.js';
import type { CouponGrant } from '../routes/ops.js';
import type { WalletTransaction } from '../../shared/types.js';
import type { OrderEntity } from './types.js';
import { applyDelta, coinSplit, debitSplit, walletFrom, type CoinSplit } from './coinBuckets.js';

export const ACCEPT_ORDER_WINDOW_MS = 15 * 60_000;
const START_CONFIRMATION_WINDOW_MS = 15 * 60_000;
type OrderParty = 'buyer' | 'companion';

type FundingContext = Pick<AppContext, 'orders' | 'wallets' | 'diamondWallets' | 'walletTransactions' |
  'couponGrants' | 'auditLogs' | 'appendAuditLog' | 'riskEvents' | 'createRiskEvent' | 'persistState'>;

export function startConfirmationDeadline(order: OrderEntity): number {
  return order.startBy ?? (order.acceptedAt ?? order.updatedAt ?? order.createdAt) + START_CONFIRMATION_WINDOW_MS;
}

export function frozenCoinsFor(orders: OrderEntity[], userId: string): number {
  return orders.reduce((total, order) =>
    total + (order.userId === userId && order.fundingStatus === 'HELD' ? order.totalPrice : 0), 0);
}

export function createOrderFunding(ctx: FundingContext) {
  function commit(
    order: OrderEntity,
    coinDelta: CoinSplit | null,
    coinEntry: { type: WalletTransaction['type']; amount: number; frozen?: boolean; gifted?: number } | null,
    income?: { recipient: string; amount: number },
    coupon?: CouponGrant,
    adminId?: string,
  ) {
    const now = order.updatedAt ?? Date.now();
    const orderIndex = ctx.orders.findIndex(item => item.id === order.id);
    const previousOrder = ctx.orders[orderIndex];
    const previousWallet = ctx.wallets[order.userId];
    const previousIncomeWallet = income ? ctx.diamondWallets[income.recipient] : undefined;
    const couponIndex = coupon ? ctx.couponGrants.indexOf(coupon) : -1;
    const riskIndex = adminId && previousOrder?.status === 'DISPUTED' ? ctx.riskEvents.findIndex(event =>
      event.relatedEntityId === order.id && event.type === 'ORDER_DISPUTE' && event.status === 'OPEN') : -1;
    const previousRisk = ctx.riskEvents[riskIndex];
    const auditCount = ctx.auditLogs.length;
    const transactionCount = ctx.walletTransactions.length;

    const wallet = coinDelta ? walletFrom(order.userId, applyDelta(coinSplit(previousWallet), coinDelta, 1), now, previousWallet)
      : previousWallet ?? { userId: order.userId, balance: 0, lastUpdated: now };
    const memo = coinEntry?.type === 'ORDER_HOLD' ? 'Order funds held'
      : coinEntry?.type === 'ORDER_RELEASE' ? 'Order funds released' : 'Order payment';

    if (orderIndex === -1) ctx.orders.push(order);
    else ctx.orders[orderIndex] = order;
    if (coinDelta !== null) ctx.wallets[order.userId] = wallet;
    if (coupon && couponIndex !== -1) {
      ctx.couponGrants[couponIndex] = { ...coupon, status: 'USED', usedAt: now, orderId: order.id };
    }

    try {
      if (coinEntry) ctx.walletTransactions.unshift({
        id: randomUUID(), userId: order.userId, type: coinEntry.type, amount: coinEntry.amount,
        ...(coinEntry.frozen ? { balanceSource: 'frozen' as const } : {}),
        balanceAfter: wallet.balance, referenceId: order.id, timestamp: now, description: memo,
        ...(coinEntry.gifted ? { giftedAmount: coinEntry.gifted } : {}), giftedBalanceAfter: coinSplit(wallet).gifted,
      });
      if (income) {
        const balance = (previousIncomeWallet?.balance ?? 0) + income.amount;
        ctx.diamondWallets[income.recipient] = { userId: income.recipient, balance, lastUpdated: now };
        ctx.walletTransactions.unshift({
          id: randomUUID(), userId: income.recipient, type: 'INCOME', amount: income.amount,
          balanceAfter: balance, referenceId: order.id, timestamp: now, description: 'Order income',
        });
      }
      if (adminId) {
        if (previousRisk) ctx.riskEvents[riskIndex] = { ...previousRisk, status: 'RESOLVED', resolvedAt: now, resolvedBy: adminId };
        ctx.appendAuditLog(adminId, order.status === 'COMPLETED' ? 'ORDER_SETTLE_DISPUTE' : 'ORDER_FORCE_CANCEL',
          'order', order.id, { status: order.status });
      }
      ctx.persistState();
    } catch (error) {
      if (previousOrder) ctx.orders[orderIndex] = previousOrder;
      else ctx.orders.pop();
      if (coinDelta !== null) {
        if (previousWallet) ctx.wallets[order.userId] = previousWallet;
        else delete ctx.wallets[order.userId];
      }
      if (income) {
        if (previousIncomeWallet) ctx.diamondWallets[income.recipient] = previousIncomeWallet;
        else delete ctx.diamondWallets[income.recipient];
      }
      if (coupon && couponIndex !== -1) ctx.couponGrants[couponIndex] = coupon;
      if (previousRisk) ctx.riskEvents[riskIndex] = previousRisk;
      ctx.walletTransactions.splice(0, ctx.walletTransactions.length - transactionCount);
      ctx.auditLogs.splice(0, ctx.auditLogs.length - auditCount);
      throw error;
    }
    return order;
  }

  function reserve(order: OrderEntity, coupon?: CouponGrant) {
    const current = coinSplit(ctx.wallets[order.userId]);
    if (current.purchased < 0) throw new Error('WALLET_PURCHASED_DEBT_BLOCKED');
    const split = debitSplit(current, order.totalPrice);
    return commit({ ...order, fundingStatus: 'HELD', coinSplit: split, acceptBy: order.createdAt + ACCEPT_ORDER_WINDOW_MS },
      { purchased: -split.purchased, gifted: -split.gifted },
      { type: 'ORDER_HOLD', amount: -order.totalPrice, gifted: -split.gifted }, undefined, coupon);
  }

  function accept(order: OrderEntity, now: number) {
    return commit({ ...order, status: 'ACCEPTED', acceptedAt: now, startBy: now + START_CONFIRMATION_WINDOW_MS, updatedAt: now }, null, null);
  }

  function confirmStart(order: OrderEntity, party: OrderParty, now: number) {
    const field = party === 'buyer' ? 'buyerStartConfirmedAt' : 'companionStartConfirmedAt';
    if (order.status === 'IN_SERVICE' || order[field] !== undefined) return order;
    const next = { ...order, startBy: startConfirmationDeadline(order), [field]: now, updatedAt: now };
    if (next.buyerStartConfirmedAt !== undefined && next.companionStartConfirmedAt !== undefined) {
      next.status = 'IN_SERVICE';
      next.startedAt = now;
    }
    return commit(next, null, null);
  }

  function moveToReview(order: OrderEntity, description: string) {
    const riskCount = ctx.riskEvents.length;
    try {
      ctx.createRiskEvent('ORDER_DISPUTE', order.id, 'MEDIUM', description);
      return commit({ ...order, status: 'DISPUTED' }, null, null);
    } catch (error) {
      ctx.riskEvents.splice(0, ctx.riskEvents.length - riskCount);
      throw error;
    }
  }

  function reportStartIssue(order: OrderEntity, party: OrderParty, reason: string, now: number) {
    return moveToReview({ ...order, updatedAt: now, disputeReason: reason,
      startException: { reportedBy: party, reason, reportedAt: now } }, `Service start issue (${party}): ${reason}`);
  }

  function submitCompletion(order: OrderEntity, proof: NonNullable<OrderEntity['completionProof']>) {
    return commit({ ...order, status: 'AWAITING_COMPLETION', completionProof: proof, updatedAt: proof.submittedAt }, null, null);
  }

  function disputeService(order: OrderEntity, reason: string, attachments: OrderEntity['disputeAttachments'] = [], now = Date.now()) {
    return moveToReview({ ...order, disputeReason: reason, disputeAttachments: attachments, serviceDisputedAt: now, updatedAt: now }, `Service dispute: ${reason}`);
  }

  function cancel(order: OrderEntity, reason: NonNullable<OrderEntity['cancellationReason']>, now = Date.now(), adminId?: string) {
    const held = order.fundingStatus === 'HELD';
    // Return coins to the buckets that paid for the hold; legacy holds were all purchased.
    const back = order.coinSplit ?? { purchased: order.totalPrice, gifted: 0 };
    return commit({
      ...order, status: 'CANCELLED', cancelledAt: now, updatedAt: now, cancellationReason: reason,
      ...(held ? { fundingStatus: 'RELEASED' as const } : {}),
    }, held ? back : null, held ? { type: 'ORDER_RELEASE', amount: order.totalPrice, gifted: back.gifted } : null,
    undefined, undefined, adminId);
  }

  function complete(order: OrderEntity, recipient: string, now = Date.now(), adminId?: string) {
    const held = order.fundingStatus === 'HELD';
    const spend = held ? null : debitSplit(coinSplit(ctx.wallets[order.userId]), order.totalPrice);
    return commit({
      ...order, status: 'COMPLETED', completedAt: now, updatedAt: now, settlementDone: true,
      ...(held ? { fundingStatus: 'SPENT' as const } : { coinSplit: spend! }),
    }, spend && { purchased: -spend.purchased, gifted: -spend.gifted },
    { type: 'ORDER_PAY', amount: -order.totalPrice, frozen: held, gifted: held ? 0 : -spend!.gifted },
    { recipient, amount: order.settlementDiamonds ?? order.totalPrice }, undefined, adminId);
  }

  function expireDue(now = Date.now(), userId?: string) {
    for (const order of ctx.orders) {
      if (userId && order.userId !== userId) continue;
      if (order.status === 'CREATED' && order.fundingStatus === 'HELD' && order.acceptBy !== undefined && order.acceptBy <= now) {
        cancel(order, 'ACCEPT_TIMEOUT', now);
      }
      if (order.status === 'ACCEPTED' && startConfirmationDeadline(order) <= now) {
        const startTimedOutFor = order.buyerStartConfirmedAt !== undefined ? 'companion'
          : order.companionStartConfirmedAt !== undefined ? 'buyer' : 'both';
        cancel({ ...order, startTimedOutFor }, 'START_TIMEOUT', now);
      }
    }
  }

  return { reserve, accept, confirmStart, reportStartIssue, submitCompletion, disputeService, cancel, complete, expireDue };
}
