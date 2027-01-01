import { randomUUID } from 'node:crypto';
import type { AppContext } from '../app/context.js';
import type { CouponGrant } from '../routes/ops.js';
import type { OrderEntity } from './types.js';

export const COMPLETION_WINDOW_MS = 24 * 60 * 60_000;
const REMINDER_WINDOW_MS = 60 * 60_000;
export const ACCEPT_ORDER_WINDOW_MS = 15 * 60_000;
const START_CONFIRMATION_WINDOW_MS = 15 * 60_000;
type OrderParty = 'buyer' | 'companion';

type FundingContext = Partial<Pick<AppContext, 'systemNotifications' | 'companions' | 'users'>> & Pick<AppContext, 'ledger' | 'orders' | 'wallets' | 'diamondWallets' | 'walletTransactions' |
  'couponGrants' | 'auditLogs' | 'appendAuditLog' | 'riskEvents' | 'createRiskEvent' | 'persistState'>;

export function startConfirmationDeadline(order: OrderEntity): number {
  return order.startBy ?? (order.acceptedAt ?? order.updatedAt ?? order.createdAt) + START_CONFIRMATION_WINDOW_MS;
}

export function frozenCoinsFor(orders: OrderEntity[], userId: string): number {
  return orders.reduce((total, order) =>
    total + (order.userId === userId && order.fundingStatus === 'HELD' ? order.totalPrice : 0), 0);
}

export function stageOrderNotifications(ctx: FundingContext, order: OrderEntity, previous?: OrderEntity) {
  const list = ctx.systemNotifications;
  if (!list) return;
  const event = previous?.status !== order.status ? order.status
    : order.completionReminderSentAt !== previous.completionReminderSentAt ? 'COMPLETION_REMINDER'
    : order.buyerStartConfirmedAt !== previous.buyerStartConfirmedAt ? 'BUYER_READY'
    : order.companionStartConfirmedAt !== previous.companionStartConfirmedAt ? 'COMPANION_READY' : undefined;
  if (!event) return;
  const companion = ctx.companions?.find(c => c.id === order.companionId)?.userId;
  const before = list.length;
  for (const recipientId of new Set([order.userId, companion])) {
    if (!recipientId || !ctx.users?.some(u => u.id === recipientId && !u.deletion)) continue;
    if (list.some(n => n.recipientId === recipientId && n.orderId === order.id && n.orderEvent === event)) continue;
    list.unshift({ id: randomUUID(), recipientId, kind: 'ORDER_CHANGED', orderId: order.id,
      orderEvent: event, timestamp: event === 'COMPLETION_REMINDER' ? order.completionReminderSentAt! : order.updatedAt ?? order.createdAt });
  }
  return () => list.splice(0, list.length - before);
}

export function createOrderFunding(ctx: FundingContext, onConfirmationFailure?: (orderId: string, code: string) => void) {
  function requireCurrent(order: OrderEntity) {
    if (!ctx.orders.includes(order) || order.settlementDone || order.status === 'COMPLETED' || order.status === 'CANCELLED') {
      throw Error('ORDER_INVALID_TRANSITION');
    }
  }

  function commit(
    order: OrderEntity,
    movement: 'ORDER_HOLD' | 'ORDER_RELEASE' | 'ORDER_PAY' | null,
    income?: { recipient: string; amount: number },
    coupon?: CouponGrant,
    adminId?: string,
  ) {
    const now = order.updatedAt ?? Date.now();
    const orderIndex = ctx.orders.findIndex(item => item.id === order.id);
    const previousOrder = ctx.orders[orderIndex];
    // Every way out of IN_SERVICE (proof, completion, stop, admin cancel) ends the service at that moment.
    if (previousOrder?.status === 'IN_SERVICE' && order.status !== 'IN_SERVICE' && order.serviceEndedAt === undefined) {
      order = { ...order, serviceEndedAt: now };
    }
    const couponIndex = coupon ? ctx.couponGrants.indexOf(coupon) : -1;
    const riskIndex = adminId && previousOrder?.status === 'DISPUTED' ? ctx.riskEvents.findIndex(event =>
      event.relatedEntityId === order.id && event.type === 'ORDER_DISPUTE' && event.status === 'OPEN') : -1;
    const previousRisk = ctx.riskEvents[riskIndex];
    const auditCount = ctx.auditLogs.length;
    const transactionCount = ctx.walletTransactions.length;

    if (orderIndex === -1) ctx.orders.push(order);
    else ctx.orders[orderIndex] = order;
    if (coupon && couponIndex !== -1) {
      ctx.couponGrants[couponIndex] = { ...coupon, status: 'USED', usedAt: now, orderId: order.id };
    }

    let undo: ReturnType<typeof stageOrderNotifications>;
    try {
      undo = stageOrderNotifications(ctx, order, previousOrder);
      if (adminId) {
        if (previousRisk) ctx.riskEvents[riskIndex] = { ...previousRisk, status: 'RESOLVED', resolvedAt: now, resolvedBy: adminId };
        ctx.appendAuditLog(adminId, order.status === 'COMPLETED' ? 'ORDER_SETTLE_DISPUTE' : 'ORDER_FORCE_CANCEL',
          'order', order.id, { status: order.status });
      }
      const details = { userId: order.userId, orderId: order.id, timestamp: now };
      if (order.totalPrice === 0) ctx.persistState();
      else if (income) {
        ctx.ledger.recordOrderComplete({ ...details, buyerUserId: order.userId, companionUserId: income.recipient,
          totalPrice: order.totalPrice, settlementDiamonds: income.amount, held: previousOrder?.fundingStatus === 'HELD', policyId: order.moneyPolicy?.policyId, actorId: adminId });
      } else if (movement === 'ORDER_HOLD') {
        ctx.ledger.recordOrderHold({ ...details, amount: order.totalPrice });
      } else if (movement === 'ORDER_RELEASE') {
        ctx.ledger.recordOrderRelease({ ...details, actorId: adminId });
      } else ctx.persistState();
    } catch (error) {
      undo?.();
      if (previousOrder) ctx.orders[orderIndex] = previousOrder;
      else ctx.orders.pop();
      if (coupon && couponIndex !== -1) ctx.couponGrants[couponIndex] = coupon;
      if (previousRisk) ctx.riskEvents[riskIndex] = previousRisk;
      ctx.walletTransactions.splice(0, ctx.walletTransactions.length - transactionCount);
      ctx.auditLogs.splice(0, ctx.auditLogs.length - auditCount);
      throw error;
    }
    return order;
  }

  function reserve(order: OrderEntity, coupon?: CouponGrant) {
    if ((ctx.wallets[order.userId]?.recoverableDebt ?? 0) > 0) throw Error('WALLET_DEBT_BLOCKED');
    return commit({ ...order, fundingStatus: 'HELD', acceptBy: order.createdAt + ACCEPT_ORDER_WINDOW_MS },
      'ORDER_HOLD', undefined, coupon);
  }

  function accept(order: OrderEntity, now: number) {
    return commit({ ...order, status: 'ACCEPTED', acceptedAt: now, startBy: now + START_CONFIRMATION_WINDOW_MS, updatedAt: now }, null);
  }

  function confirmStart(order: OrderEntity, party: OrderParty, now: number) {
    const field = party === 'buyer' ? 'buyerStartConfirmedAt' : 'companionStartConfirmedAt';
    if (order.status === 'IN_SERVICE' || order[field] !== undefined) return order;
    const next = { ...order, startBy: startConfirmationDeadline(order), [field]: now, updatedAt: now };
    if (next.buyerStartConfirmedAt !== undefined && next.companionStartConfirmedAt !== undefined) {
      next.status = 'IN_SERVICE';
      next.startedAt = now;
    }
    return commit(next, null);
  }

  function moveToReview(order: OrderEntity, description: string) {
    const riskCount = ctx.riskEvents.length;
    try {
      ctx.createRiskEvent('ORDER_DISPUTE', order.id, 'MEDIUM', description);
      return commit({ ...order, status: 'DISPUTED' }, null);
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
    requireCurrent(order);
    if (order.status !== 'IN_SERVICE') throw Error('ORDER_INVALID_TRANSITION');
    return commit({ ...order, status: 'AWAITING_COMPLETION', completionProof: proof,
      autoConfirmAt: proof.submittedAt + COMPLETION_WINDOW_MS, updatedAt: proof.submittedAt }, null);
  }

  function disputeService(
    order: OrderEntity,
    reason: string,
    attachments: OrderEntity['disputeAttachments'] = [],
    now = Date.now(),
    expectedStatus?: 'IN_SERVICE' | 'AWAITING_COMPLETION',
  ) {
    requireCurrent(order);
    if (order.status !== 'IN_SERVICE' && order.status !== 'AWAITING_COMPLETION') throw Error('ORDER_INVALID_TRANSITION');
    if (expectedStatus !== undefined && order.status !== expectedStatus) throw Error('ORDER_INVALID_TRANSITION');
    const { autoConfirmAt: _clearedAutoConfirmAt, ...rest } = order;
    return moveToReview({ ...rest, disputeReason: reason, disputeAttachments: attachments, serviceDisputedAt: now, updatedAt: now }, `Service dispute: ${reason}`);
  }

  function cancel(order: OrderEntity, reason: NonNullable<OrderEntity['cancellationReason']>, now = Date.now(), adminId?: string,
    startTimedOutFor = order.startTimedOutFor) {
    requireCurrent(order);
    if (order.status === 'DISPUTED' && !adminId) throw Error('ORDER_INVALID_TRANSITION');
    const held = order.fundingStatus === 'HELD';
    return commit({
      ...order, ...(startTimedOutFor ? { startTimedOutFor } : {}), status: 'CANCELLED', cancelledAt: now, updatedAt: now, cancellationReason: reason,
      ...(held ? { fundingStatus: 'RELEASED' as const } : {}),
    }, held ? 'ORDER_RELEASE' : null,
    undefined, undefined, adminId);
  }

  function complete(order: OrderEntity, recipient: string, now = Date.now(), adminId?: string) {
    requireCurrent(order);
    if (order.status === 'DISPUTED' && !adminId) throw Error('ORDER_INVALID_TRANSITION');
    const held = order.fundingStatus === 'HELD';
    return commit({
      ...order, status: 'COMPLETED', completedAt: now, updatedAt: now, settlementDone: true,
      ...(held ? { fundingStatus: 'SPENT' as const } : {}),
    },
    'ORDER_PAY',
    { recipient, amount: order.settlementDiamonds ?? order.totalPrice }, undefined, adminId);
  }

  // Manual confirmation and the timer must use the same eligibility and ledger path.
  function completionCheck(order: OrderEntity) {
    const recipient = ctx.companions?.find(c => c.id === order.companionId)?.userId;
    if (!recipient) return { code: 'ORDER_COMPANION_UNAVAILABLE', message: 'Companion unavailable for settlement' };
    if (order.settlementDone || (order.fundingStatus && order.fundingStatus !== 'HELD')) {
      return { code: 'ORDER_SETTLEMENT_CLOSED', message: 'Order settlement is closed' };
    }
    if (!order.fundingStatus) {
      const debt = ctx.wallets[order.userId]?.recoverableDebt ?? 0;
      if (debt > 0) return { code: 'WALLET_DEBT_BLOCKED', message: 'Spending is blocked until the refund debt is repaid',
        details: { recoverableDebt: debt, availableCoins: 0 } };
      if ((ctx.wallets[order.userId]?.balance ?? 0) < order.totalPrice) {
        return { code: 'WALLET_INSUFFICIENT_BALANCE', message: 'Insufficient balance for a legacy order' };
      }
    }
    return { recipient };
  }

  function processConfirmation(order: OrderEntity, now: number) {
    if (!order.completionProof || !Number.isSafeInteger(order.completionProof.submittedAt) ||
        order.autoConfirmAt === undefined || !Number.isSafeInteger(order.autoConfirmAt) ||
        order.autoConfirmAt < order.completionProof.submittedAt + COMPLETION_WINDOW_MS) {
      return onConfirmationFailure?.(order.id, 'ORDER_CONFIRMATION_DATA_INVALID');
    }
    if (now >= order.autoConfirmAt) {
      const check = completionCheck(order);
      if (check.code) return onConfirmationFailure?.(order.id, check.code);
      complete(order, check.recipient, now);
    } else if (now >= order.autoConfirmAt - REMINDER_WINDOW_MS && order.completionReminderSentAt === undefined) {
      commit({ ...order, completionReminderSentAt: now }, null);
    }
  }

  function refreshConfirmation(order: OrderEntity, now: number) {
    if (order.status !== 'AWAITING_COMPLETION') return;
    try { processConfirmation(order, now); }
    catch (error) {
      if (!onConfirmationFailure) throw error;
      // One failed transaction must not starve unrelated deadlines. Retry next sweep.
      onConfirmationFailure(order.id, 'ORDER_CONFIRMATION_WRITE_FAILED');
    }
  }

  function expireDue(now = Date.now(), userId?: string) {
    for (const order of ctx.orders) {
      if (userId && order.userId !== userId) continue;
      refreshConfirmation(order, now);
      if (order.status === 'CREATED' && order.fundingStatus === 'HELD' && order.acceptBy !== undefined && order.acceptBy <= now) {
        cancel(order, 'ACCEPT_TIMEOUT', now);
      }
      if (order.status === 'ACCEPTED' && startConfirmationDeadline(order) <= now) {
        const startTimedOutFor = order.buyerStartConfirmedAt !== undefined ? 'companion'
          : order.companionStartConfirmedAt !== undefined ? 'buyer' : 'both';
        cancel(order, 'START_TIMEOUT', now, undefined, startTimedOutFor);
      }
    }
  }

  function currentOrder(id: string, now: number) {
    const index = ctx.orders.findIndex(order => order.id === id);
    if (index < 0) return undefined;
    refreshConfirmation(ctx.orders[index], now);
    return ctx.orders[index];
  }

  return { currentOrder, reserve, accept, confirmStart, reportStartIssue, submitCompletion, disputeService, cancel, complete, completionCheck, expireDue };
}
