import type { LedgerStateSlice } from './assetLedger.js';
import type { AssetAllocationEdge, AssetLot } from '../../shared/assetLedger.js';

export type IncomeReview = {
  purchaseId: string; lot: AssetLot; amount: number; frozen: number;
  pending: number; paid: number; manual: number; uncertain: boolean;
};

// Reconstruct against actual payment and income entries. MINT_DIAMOND.derivedAmount
// includes largest-remainder rounding and is not the floor required for reversals.
export function refundIncome(state: LedgerStateSlice): IncomeReview[] {
  const entries = state.assetLedgerEntries ?? [];
  const refunds = new Set(entries.filter(e => e.category === 'REFUND_CLAWBACK').map(e => e.referenceId));
  const disputed = new Set([...refunds,
    ...(state.auditLogs ?? []).filter(a => a.action === 'REFUND_REVIEW_REQUIRED').map(a => a.targetId),
    ...entries.filter(e => e.category === 'STORE_REFUND_NOTICE').map(e => e.referenceId)]);
  if (!disputed.size) return [];
  const lots = new Map(state.assetLots?.map(l => [l.id, l]));
  const byId = new Map(entries.map(e => [e.id, e]));
  const groups = new Map<string, AssetAllocationEdge[]>();
  const uses = new Map<string, AssetAllocationEdge[]>();
  for (const e of state.assetAllocationEdges ?? []) {
    for (const [index, key] of [[groups, e.txGroupId], [uses, e.fromLotId]] as const) {
      const list = index.get(key) ?? [];
      list.push(e);
      index.set(key, list);
    }
  }
  const closed = new Set(state.financeReviews?.filter(r => r.status === 'APPROVED' &&
    (r.kind === 'INCOME_RECOVER' || r.kind === 'INCOME_RELEASE')).map(r => JSON.stringify([r.incomeLotId, r.purchaseId])));
  const result: IncomeReview[] = [];
  for (const lot of lots.values()) {
    if (lot.sourceType !== 'ORDER_INCOME' && lot.sourceType !== 'GIFT_INCOME') continue;
    const income = byId.get(lot.originLedgerEntryId);
    if (!income) continue;
    const group = groups.get(income.txGroupId) ?? [];
    const spend = group.filter(e => e.edgeType === (lot.sourceType === 'ORDER_INCOME' ? 'SPEND_ORDER' : 'SPEND_GIFT'));
    const mint = group.filter(e => e.edgeType === 'MINT_DIAMOND' && e.toLotId === lot.id);
    const linked = new Set<string>();
    for (const edge of [...spend, ...mint]) {
      const source = lots.get(edge.fromLotId);
      if (source?.sourceType === 'RECHARGE' && disputed.has(source.sourceRefId)) linked.add(source.sourceRefId);
    }
    if (!linked.size) continue;
    const payment = byId.get(spend[0]?.ledgerEntryId);
    const total = spend.reduce((n, e) => n + e.amount, 0);
    const trusted = payment && payment.balanceEffect === 'POSTED' && income.balanceEffect === 'POSTED' &&
      income.currency === 'DIAMOND' && payment.currency === 'COIN' && lot.assetType === 'DIAMOND' &&
      payment.category === (lot.sourceType === 'ORDER_INCOME' ? 'ORDER_PAY' : 'GIFT_SEND') &&
      payment.referenceId === lot.sourceRefId && payment.txGroupId === income.txGroupId &&
      income.category === lot.sourceType && income.userId === lot.userId && income.referenceId === lot.sourceRefId &&
      income.deltas.DIAMOND_AVAILABLE === lot.initialAmount && Number.isSafeInteger(lot.initialAmount) &&
      total > 0 && Number.isSafeInteger(total) && total === -(payment.deltas.COIN_AVAILABLE ?? 0) - (payment.deltas.COIN_FROZEN ?? 0) &&
      spend.length === mint.length && spend.every((e, i) => e.ledgerEntryId === payment.id && e.targetId === lot.sourceRefId &&
        lots.get(e.fromLotId)?.userId === payment.userId && Number.isSafeInteger(e.amount) && e.amount > 0 &&
        e.targetType === payment.referenceType && mint[i].targetType === e.targetType && mint[i].targetId === e.targetId &&
        mint[i].ledgerEntryId === income.id && mint[i].fromLotId === e.fromLotId && mint[i].amount === e.amount);
    const edges = uses.get(lot.id) ?? [];
    const sum = (type: AssetAllocationEdge['edgeType']) => edges.reduce((n,e) => n + (e.edgeType === type ? e.amount : 0), 0);
    const paid = sum('WITHDRAW_SETTLE');
    if (paid === lot.initialAmount) continue;
    const frozen = edges.filter(e => e.edgeType === 'HOLD' && e.targetType === 'REFUND' && !closed.has(JSON.stringify([lot.id, e.targetId])));
    const pending = lot.heldAmount - frozen.reduce((n, e) => n + e.amount, 0);
    const recovered = edges.filter(e => e.edgeType === 'ADMIN_DEDUCT' && e.targetType === 'REFUND').reduce((n,e) => n + e.amount, 0);
    const manual = lot.initialAmount - lot.remainingAmount - lot.heldAmount - paid - recovered;
    for (const purchaseId of linked) {
      if (closed.has(JSON.stringify([lot.id, purchaseId]))) continue;
      const coins = spend.reduce((n,e) => n + (lots.get(e.fromLotId)?.sourceType === 'RECHARGE' &&
        lots.get(e.fromLotId)?.sourceRefId === purchaseId ? e.amount : 0), 0);
      const mixed = coins !== total;
      const uncertain = pending < 0 || manual < 0 || !trusted || !refunds.has(purchaseId) || !coins ||
        (mixed && (paid > 0 || pending > 0 || manual > 0)) || sum('ADMIN_DEDUCT') > recovered;
      const amount = uncertain ? 0 : Number(BigInt(lot.initialAmount) * BigInt(coins) / BigInt(total));
      const held = frozen.filter(e => e.targetId === purchaseId).reduce((n,e) => n + e.amount, 0);
      if (uncertain || amount > paid) result.push({ purchaseId, lot, amount, frozen: held, pending, paid, manual, uncertain });
    }
  }
  return result;
}

export function incomeBlocked(state: LedgerStateSlice, userId: string) {
  return refundIncome(state).some(r => r.lot.userId === userId);
}
