import { refundIncome, type IncomeReview } from './refundIncome.js';
import { refundConversion } from './refundConversion.js';
import { coinSplit, purchasedDebt } from './coinBuckets.js';
import { appendLifecycleAudit } from './lifecycleAudit.js';
import { randomUUID, createHash } from 'node:crypto';
import type {
  AssetAllocationEdge,
  AssetAllocationEdgeType,
  AssetAllocationTargetType,
  AssetLedgerEntry,
  AssetLot,
  AssetLotSourceType,
  DebtObligation,
  LedgerAccount,
  LedgerBalanceSnapshot,
  LedgerEntryCategory,
  LedgerDeltas,
  LedgerInvariantReport,
  LedgerInvariantViolation,
  LedgerReferenceType,
} from '../../shared/assetLedger.js';
import type { RechargeOrder, Wallet, WalletTransaction } from '../../shared/types.js';
import type { PersistedState } from './types.js';

export type LedgerStateSlice = Pick<
  PersistedState,
  | 'users'
  | 'companions'
  | 'orders'
  | 'rechargeOrders'
  | 'withdrawalRequests'
  | 'wallets'
  | 'diamondWallets'
  | 'walletTransactions'
  | 'auditLogs'
  | 'riskEvents'
  | 'assetLedgerEntries'
  | 'assetLots'
  | 'assetAllocationEdges'
  | 'financeReviews'
  | 'debtObligations'
>;

type Accounts = {
  availableCoins: number;

  frozenCoins: number;

  recoverableDebt: number;
  diamondAvailable: number;
  diamondFrozen: number;
};

const TERMINAL_OUTFLOW_EDGE_TYPES = new Set<AssetAllocationEdgeType>([
  'EXCHANGE',
  'SPEND_ORDER',
  'SPEND_GIFT',
  'WITHDRAW_SETTLE',
  'REFUND_RECLAIM',
  'DEBT_REPAY',
  'REWARD_CLAWBACK',
  'REGION_CLEAR',
  'ACCOUNT_FORFEIT',
  'ADMIN_DEDUCT',
]);

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value as Record<string, unknown>)) {
      deepFreeze((value as Record<string, unknown>)[key]);
    }
  }
  return value;
}

export function ensureLedgerCollections(state: LedgerStateSlice): {
  entries: AssetLedgerEntry[];
  lots: AssetLot[];
  edges: AssetAllocationEdge[];
  debts: DebtObligation[];
} {
  if (!Array.isArray(state.assetLedgerEntries)) state.assetLedgerEntries = [];
  if (!Array.isArray(state.assetLots)) state.assetLots = [];
  if (!Array.isArray(state.assetAllocationEdges)) state.assetAllocationEdges = [];
  if (!Array.isArray(state.debtObligations)) state.debtObligations = [];
  return {
    entries: state.assetLedgerEntries,
    lots: state.assetLots,
    edges: state.assetAllocationEdges,
    debts: state.debtObligations,
  };
}

// Keep committed row identities outside the serializable state. Advance only after atomic rename.
const prefixes = new WeakMap<LedgerStateSlice, { entries: AssetLedgerEntry[]; edges: AssetAllocationEdge[] }>();
export function protectLedger(state: LedgerStateSlice) {
  const { entries, edges } = ensureLedgerCollections(state);
  const previous = prefixes.get(state);
  if (previous && (previous.entries.some((row, i) => entries[i] !== row) ||
      previous.edges.some((row, i) => edges[i] !== row))) throw Error('LEDGER_APPEND_ONLY');
  for (let i = previous?.entries.length ?? 0; i < entries.length; i++) deepFreeze(entries[i]);
  for (let i = previous?.edges.length ?? 0; i < edges.length; i++) deepFreeze(edges[i]);
  return () => prefixes.set(state, { entries: entries.slice(), edges: edges.slice() });
}

export function assertPositiveSafeInt(value: unknown, code = 'LEDGER_AMOUNT_INVALID'): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) {
    throw new Error(code);
  }
  return value;
}

export function assertNonNegativeSafeInt(value: unknown, code = 'LEDGER_AMOUNT_INVALID'): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new Error(code);
  }
  return value;
}

export function readUserAccounts(state: Pick<LedgerStateSlice, 'wallets' | 'diamondWallets' | 'orders'>, userId: string): Accounts {
  const wallet = state.wallets[userId];
  const diamondWallet = state.diamondWallets[userId];
  const recoverableDebt = wallet?.recoverableDebt ?? Math.max(0, -(wallet?.balance ?? 0));
  const availableCoins = wallet?.availableCoins ?? (wallet?.balance ?? 0) + recoverableDebt;
  const frozenCoins = wallet?.frozenCoins ?? state.orders.reduce((sum, order) =>
    order.userId === userId && order.fundingStatus === 'HELD' ? sum + order.totalPrice : sum, 0);

  const diamondAvailable = diamondWallet?.balance ?? 0;
  const diamondFrozen = diamondWallet?.frozenBalance ?? 0;
  return {
    availableCoins,
    frozenCoins,
    recoverableDebt,
    diamondAvailable,
    diamondFrozen,
  };
}

export function toBalanceSnapshot(accounts: Accounts): LedgerBalanceSnapshot {
  return { ...accounts, totalCoins: accounts.availableCoins - accounts.recoverableDebt };

}

function applyAccountsToWallets(
  state: Pick<LedgerStateSlice, 'wallets' | 'diamondWallets'>,
  userId: string,
  accounts: Accounts,
  now: number,
  touchCoin: boolean,
  touchDiamond: boolean,
) {
  if (touchCoin || state.wallets[userId]) {
    const totalCoins = accounts.availableCoins - accounts.recoverableDebt;

    const next: Wallet = {
      userId,
      balance: totalCoins,
      availableCoins: accounts.availableCoins,
      recoverableDebt: accounts.recoverableDebt,
      frozenCoins: accounts.frozenCoins,
      lastUpdated: now,
    };

    state.wallets[userId] = next;
  }
  if (touchDiamond || state.diamondWallets[userId]) {
    const prevD = state.diamondWallets[userId];
    const nextD: { userId: string; balance: number; frozenBalance?: number; lastUpdated: number } = {
      ...(prevD ?? {}),
      userId,
      balance: accounts.diamondAvailable,
      lastUpdated: now,
    };
    if (accounts.diamondFrozen > 0) nextD.frozenBalance = accounts.diamondFrozen;
    else delete nextD.frozenBalance;
    state.diamondWallets[userId] = nextD;
  }
}

function applyDeltasToAccounts(base: Accounts, deltas: LedgerDeltas): Accounts {
  const next: Accounts = {
    availableCoins: base.availableCoins + (deltas.COIN_AVAILABLE ?? 0),
    frozenCoins: base.frozenCoins + (deltas.COIN_FROZEN ?? 0),
    recoverableDebt: base.recoverableDebt + (deltas.RECOVERABLE_DEBT ?? 0),
    diamondAvailable: base.diamondAvailable + (deltas.DIAMOND_AVAILABLE ?? 0),
    diamondFrozen: base.diamondFrozen + (deltas.DIAMOND_FROZEN ?? 0),
  };
  for (const [k, v] of Object.entries(next)) {
    if (!Number.isSafeInteger(v) || v < 0) {
      throw new Error(`LEDGER_NEGATIVE_ACCOUNT:${k}`);
    }
  }
  return next;
}

/**
 * Hamilton / Largest Remainder Method with exact integer remainders.
 * Guarantees every derivedAmount is a non-negative integer and sum(derivedAmount) === totalDiamonds.
 */
export function allocateProportionalDiamonds(
  sources: Array<{ amount: number; seq: number }>,
  totalDiamonds: number,
): number[] {
  assertNonNegativeSafeInt(totalDiamonds);
  if (sources.length === 0) return [];
  const totalCoins = sources.reduce((sum, item) => sum + BigInt(assertNonNegativeSafeInt(item.amount)), 0n);
  if (!totalCoins || !totalDiamonds) return sources.map(() => 0);
  const items = sources.map((source, index) => {
    const product = BigInt(totalDiamonds) * BigInt(source.amount);
    const floor = Number(product / totalCoins);
    const remainder = product % totalCoins;
    return { index, seq: source.seq, floor, remainder };
  });

  const allocated = items.reduce((sum, item) => sum + item.floor, 0);
  const remaining = totalDiamonds - allocated;

  const ranked = [...items].sort((a, b) => {
    const cmp = Number(b.remainder - a.remainder);
    if (cmp !== 0) return cmp;
    if (a.seq !== b.seq) return a.seq - b.seq;
    return a.index - b.index;
  });

  const result = items.map(item => item.floor);
  for (let i = 0; i < remaining; i += 1) {
    result[ranked[i].index] += 1;
  }
  return result;
}

function compareLotsFifo(a: AssetLot, b: AssetLot): number {
  if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
  if (a.seq !== b.seq) return a.seq - b.seq;
  return a.id.localeCompare(b.id);
}

function compareDebtsFifo(a: DebtObligation, b: DebtObligation): number {
  // Stable sort preserves creation order when several refunds share one millisecond.
  return a.createdAt - b.createdAt;
}

function isCoinDelta(deltas: LedgerDeltas): boolean {
  return (
    deltas.COIN_AVAILABLE !== undefined ||
    deltas.COIN_FROZEN !== undefined ||
    deltas.RECOVERABLE_DEBT !== undefined
  );
}

function isDiamondDelta(deltas: LedgerDeltas): boolean {
  return deltas.DIAMOND_AVAILABLE !== undefined || deltas.DIAMOND_FROZEN !== undefined;
}

function pruneZeroDeltas(deltas: LedgerDeltas): LedgerDeltas {
  const out: LedgerDeltas = {};
  for (const [key, value] of Object.entries(deltas) as Array<[LedgerAccount, number | undefined]>) {
    if (value !== undefined && value !== 0) out[key] = value;
  }
  return out;
}

/**
 * Verifies INV-1 through INV-7 (append-only monotonic seq, unique idempotencyKey,
 * balance === sum of POSTED deltas, mutual exclusion, compatibility identities,
 * frozen === HELD orders, Lot conservation, DebtObligation conservation).
 * Note: SHA-256 hash chain is intentionally omitted per approved Card 1 design.
 */
export function verifyLedgerInvariants(state: LedgerStateSlice, filterUserId?: string): LedgerInvariantReport {
  const { entries, lots, edges, debts } = ensureLedgerCollections(state);
  const violations: LedgerInvariantViolation[] = [];

  // INV-7: Global seq continuity & idempotency uniqueness
  const seenIdempotencyKeys = new Set<string>();
  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    const expectedSeq = i + 1;
    if (entry.seq !== expectedSeq) {
      violations.push({
        invariant: 'INV-7:SEQ_GAP',
        entityId: entry.id,
        expected: expectedSeq,
        actual: entry.seq,
      });
    }
    if (!entry.idempotencyKey || seenIdempotencyKeys.has(entry.idempotencyKey)) {
      violations.push({
        invariant: 'INV-7:IDEMPOTENCY_DUPLICATE',
        entityId: entry.id,
        expected: 'unique idempotencyKey',
        actual: entry.idempotencyKey,
      });
    } else {
      seenIdempotencyKeys.add(entry.idempotencyKey);
    }
  }

  let prevLotSeq = 0;
  for (const lot of lots) {
    if (!Number.isSafeInteger(lot.seq) || lot.seq !== prevLotSeq + 1) {
      violations.push({
        invariant: 'INV-7:LOT_SEQ_MONOTONIC',
        entityId: lot.id,
        expected: `> ${prevLotSeq}`,
        actual: lot.seq,
      });
    }
    prevLotSeq = lot.seq;
  }

  let prevEdgeSeq = 0;
  for (const edge of edges) {
    if (!Number.isSafeInteger(edge.seq) || edge.seq !== prevEdgeSeq + 1) {
      violations.push({
        invariant: 'INV-7:EDGE_SEQ_MONOTONIC',
        entityId: edge.id,
        expected: `> ${prevEdgeSeq}`,
        actual: edge.seq,
      });
    }
    prevEdgeSeq = edge.seq;
  }

  // Gather target userIds
  const userIds = new Set<string>();
  if (filterUserId) {
    userIds.add(filterUserId);
  } else {
    for (const id of Object.keys(state.wallets)) userIds.add(id);
    for (const id of Object.keys(state.diamondWallets)) userIds.add(id);
    for (const entry of entries) userIds.add(entry.userId);
    for (const lot of lots) userIds.add(lot.userId);
    for (const debt of debts) userIds.add(debt.userId);
    for (const order of state.orders) {
      if (order.fundingStatus === 'HELD') userIds.add(order.userId);
    }
  }

  // Aggregate POSTED deltas per user
  const deltaSums = new Map<string, Accounts>();
  const zeroAccounts = (): Accounts => ({
    availableCoins: 0,
    frozenCoins: 0,
    recoverableDebt: 0,
    diamondAvailable: 0,
    diamondFrozen: 0,
  });

  for (const entry of entries) {
    if (filterUserId && entry.userId !== filterUserId) continue;
    if (entry.balanceEffect !== 'POSTED') {
      if (entry.balanceEffect !== 'NONE' || Object.keys(entry.deltas).length) {
        violations.push({ invariant: 'INV-1:NON_POSTING_DELTA', entityId: entry.id, expected: {}, actual: entry.deltas });
      }
      continue;
    }
    let sum = deltaSums.get(entry.userId);
    if (!sum) {
      sum = zeroAccounts();
      deltaSums.set(entry.userId, sum);
    }
    const delta = unifiedDeltas(entry.deltas);
    if (!entry.snapshotsAfter || Object.values(entry.deltas).some(v => !Number.isSafeInteger(v))) {
      violations.push({ invariant: 'INV-1:INVALID_ENTRY', entityId: entry.id, expected: 'integer deltas and snapshot', actual: entry.deltas });
      continue;
    }
    sum.availableCoins += delta.COIN_AVAILABLE ?? 0;
    sum.frozenCoins += delta.COIN_FROZEN ?? 0;

    sum.recoverableDebt += entry.deltas.RECOVERABLE_DEBT ?? 0;
    sum.diamondAvailable += entry.deltas.DIAMOND_AVAILABLE ?? 0;
    sum.diamondFrozen += entry.deltas.DIAMOND_FROZEN ?? 0;
    const snapshot = toBalanceSnapshot(sum);
    if (Object.entries(snapshot).some(([k,v]) => !Number.isSafeInteger(v) ||
        unifiedSnapshot(entry.snapshotsAfter)[k as keyof ReturnType<typeof unifiedSnapshot>] !== v)) {
      violations.push({ invariant: 'INV-1:SNAPSHOT_MISMATCH', entityId: entry.id, expected: snapshot, actual: entry.snapshotsAfter });
    }
  }

  // Terminal outflow per lot
  const entryIds = new Set(entries.map(e => e.id));
  const lotIds = new Set(lots.map(l => l.id));
  const lotOutflow = new Map<string, number>();
  const debtRepaidByEdge = new Map<string, number>();
  for (const edge of edges) {
    if (!entryIds.has(edge.ledgerEntryId) || !lotIds.has(edge.fromLotId) ||
        (edge.toLotId && !lotIds.has(edge.toLotId)) || !Number.isSafeInteger(edge.amount) || edge.amount <= 0) {
      violations.push({ invariant: 'INV-5:INVALID_EDGE', entityId: edge.id, expected: 'valid references and amount', actual: edge.amount });
    }
    if (TERMINAL_OUTFLOW_EDGE_TYPES.has(edge.edgeType)) {
      lotOutflow.set(edge.fromLotId, (lotOutflow.get(edge.fromLotId) ?? 0) + edge.amount);
    }
    if (edge.edgeType === 'DEBT_REPAY' && edge.targetType === 'DEBT') {
      debtRepaidByEdge.set(edge.targetId, (debtRepaidByEdge.get(edge.targetId) ?? 0) + edge.amount);
    }
  }

  // INV-5: Lot conservation
  const scopedLots = filterUserId ? lots.filter(l => l.userId === filterUserId) : lots;
  const lotSumsByUser = new Map<
    string,
    { coinRem: number; diamondRem: number; coinHeld: number; diamondHeld: number }
  >();
  for (const lot of scopedLots) {
    const outflow = lotOutflow.get(lot.id) ?? 0;
    const accounted = lot.remainingAmount + lot.heldAmount + outflow;
    if (
      !entryIds.has(lot.originLedgerEntryId) ||
      !Number.isSafeInteger(lot.initialAmount) ||
      lot.initialAmount <= 0 ||
      !Number.isSafeInteger(lot.remainingAmount) ||
      lot.remainingAmount < 0 ||
      !Number.isSafeInteger(lot.heldAmount) ||
      lot.heldAmount < 0 ||
      accounted !== lot.initialAmount
    ) {
      violations.push({
        invariant: 'INV-5:LOT_CONSERVATION',
        entityId: lot.id,
        expected: lot.initialAmount,
        actual: { remaining: lot.remainingAmount, held: lot.heldAmount, outflow, accounted },
      });
    }
    let agg = lotSumsByUser.get(lot.userId);
    if (!agg) {
      agg = { coinRem: 0, diamondRem: 0, coinHeld: 0, diamondHeld: 0 };
      lotSumsByUser.set(lot.userId, agg);
    }
    if (lot.assetType === 'COIN') {
      agg.coinRem += lot.remainingAmount;
      agg.coinHeld += lot.heldAmount;

    } else if (lot.bucket === 'DIAMOND') {
      agg.diamondRem += lot.remainingAmount;
      agg.diamondHeld += lot.heldAmount;
    }
  }

  // INV-6: Debt conservation
  const scopedDebts = filterUserId ? debts.filter(d => d.userId === filterUserId) : debts;
  const debtRemByUser = new Map<string, number>();
  for (const debt of scopedDebts) {
    const edgeRepaid = debtRepaidByEdge.get(debt.id) ?? 0;
    const expectedRemaining = debt.principalAmount - edgeRepaid;
    const expectedStatus = expectedRemaining === 0 ? 'SETTLED' : edgeRepaid > 0 ? 'PARTIALLY_REPAID' : 'OPEN';
    if (
      !entryIds.has(debt.originRefundEntryId) || !Number.isSafeInteger(debt.principalAmount) || debt.principalAmount <= 0 ||
      debt.repaidAmount !== edgeRepaid ||
      debt.remainingAmount !== expectedRemaining ||
      debt.remainingAmount < 0 ||
      debt.status !== expectedStatus
    ) {
      violations.push({
        invariant: 'INV-6:DEBT_CONSERVATION',
        entityId: debt.id,
        expected: { repaidAmount: edgeRepaid, remainingAmount: expectedRemaining, status: expectedStatus },
        actual: { repaidAmount: debt.repaidAmount, remainingAmount: debt.remainingAmount, status: debt.status },
      });
    }
    debtRemByUser.set(debt.userId, (debtRemByUser.get(debt.userId) ?? 0) + debt.remainingAmount);
  }

  // INV-1, INV-2, INV-3, INV-4, INV-5 (user totals), INV-6 (user totals)
  for (const uid of userIds) {
    const stored = readUserAccounts(state, uid);
    const summed = deltaSums.get(uid) ?? zeroAccounts();

    // INV-1: Balance === Sum(POSTED deltas)
    const keys: Array<keyof Accounts> = [
      'availableCoins',
      'frozenCoins',
      'recoverableDebt',
      'diamondAvailable',
      'diamondFrozen',
    ];
    for (const k of keys) {
      if (!Number.isSafeInteger(stored[k]) || stored[k] < 0 || stored[k] !== summed[k]) {
        violations.push({
          invariant: `INV-1:BALANCE_MISMATCH:${k}`,
          entityId: uid,
          expected: summed[k],
          actual: stored[k],
        });
      }
    }

    // INV-2: Mutual exclusion between availableCoins and recoverableDebt
    if (stored.availableCoins > 0 && stored.recoverableDebt > 0) {
      violations.push({
        invariant: 'INV-2:DEBT_MUTUAL_EXCLUSION',
        entityId: uid,
        expected: 'availableCoins === 0 || recoverableDebt === 0',
        actual: { availableCoins: stored.availableCoins, recoverableDebt: stored.recoverableDebt },
      });
    }

    // INV-3: Legacy compatibility identities
    const wallet = state.wallets[uid];
    if (wallet) {
      const expectedTotal = stored.availableCoins - stored.recoverableDebt;

      if (!Number.isSafeInteger(expectedTotal) || wallet.balance !== expectedTotal) {
        violations.push({
          invariant: 'INV-3:WALLET_BALANCE_IDENTITY',
          entityId: uid,
          expected: expectedTotal,
          actual: wallet.balance,
        });
      }

    }

    // INV-4: Frozen accounts === HELD orders
    let heldCoins = 0;

    for (const order of state.orders) {
      if (order.userId === uid && order.fundingStatus === 'HELD') {
        heldCoins += order.totalPrice;

      }
    }
    if (stored.frozenCoins !== heldCoins) {
      violations.push({
        invariant: 'INV-4:HELD_ORDERS_MISMATCH',
        entityId: uid,
        expected: heldCoins, actual: stored.frozenCoins,
      });
    }

    // INV-5: User lot totals === available/frozen accounts
    const lotAgg = lotSumsByUser.get(uid) ?? {
      coinRem: 0,
      diamondRem: 0,
      coinHeld: 0,
      diamondHeld: 0,
    };
    if (
      lotAgg.coinRem !== stored.availableCoins ||
      lotAgg.diamondRem !== stored.diamondAvailable ||
      lotAgg.coinHeld !== stored.frozenCoins ||
      lotAgg.diamondHeld !== stored.diamondFrozen
    ) {
      violations.push({
        invariant: 'INV-5:USER_LOT_SUM_MISMATCH',
        entityId: uid,
        expected: {
          coinRem: stored.availableCoins,
          diamondRem: stored.diamondAvailable,
          coinHeld: stored.frozenCoins,
          diamondHeld: stored.diamondFrozen,
        },
        actual: lotAgg,
      });
    }

    // INV-6: User debt sum === recoverableDebt
    const userDebtRem = debtRemByUser.get(uid) ?? 0;
    if (userDebtRem !== stored.recoverableDebt) {
      violations.push({
        invariant: 'INV-6:USER_DEBT_SUM_MISMATCH',
        entityId: uid,
        expected: stored.recoverableDebt,
        actual: userDebtRem,
      });
    }
  }

  return {
    balanced: violations.length === 0,
    checkedUsers: userIds.size,
    checkedEntries: filterUserId ? entries.filter(e => e.userId === filterUserId).length : entries.length,
    checkedLots: scopedLots.length,
    checkedDebts: scopedDebts.length,
    violations,
  };
}

/**
 * Deterministic, idempotent v14 -> v15 opening ledger migration.
 * Never fabricates historical provenance; creates deterministic OPENING_MIGRATION
 * entries, opening lots, held-order edges, and opening debts so v15 starts balanced
 * under INV-1..INV-7 while preserving legacy walletTransactions untouched.
 */
export function migrateStateToV15(state: LedgerStateSlice, now = Date.now()): { migratedUsers: number } {
  const { entries, lots, edges, debts } = ensureLedgerCollections(state);

  const userIds = new Set<string>();
  for (const id of Object.keys(state.wallets)) userIds.add(id);
  for (const id of Object.keys(state.diamondWallets)) userIds.add(id);
  for (const order of state.orders) {
    if (order.fundingStatus === 'HELD') userIds.add(order.userId);
  }

  const sortedUsers = [...userIds].sort((a, b) => a.localeCompare(b));
  let migratedUsers = 0;

  let nextEntrySeq = entries.length > 0 ? entries[entries.length - 1].seq + 1 : 1;
  let nextLotSeq = lots.length > 0 ? lots[lots.length - 1].seq + 1 : 1;
  let nextEdgeSeq = edges.length > 0 ? edges[edges.length - 1].seq + 1 : 1;

  for (const uid of sortedUsers) {
    // Skip users that already have ledger entries (idempotency)
    if (entries.some(e => e.userId === uid)) continue;

    const wallet = state.wallets[uid];
    const diamondWallet = state.diamondWallets[uid];
    const split = coinSplit(wallet);
    const purchasedAvailable = Math.max(0, split.purchased);
    const recoverableDebt = purchasedDebt(split);
    const giftedAvailable = split.gifted;
    const heldOrders = state.orders
      .filter(o => o.userId === uid && o.fundingStatus === 'HELD')
      .sort((a, b) => (a.createdAt - b.createdAt) || a.id.localeCompare(b.id));
    let frozenPurchased = 0;
    let frozenGifted = 0;
    for (const o of heldOrders) {
      frozenPurchased += o.coinSplit?.purchased ?? o.totalPrice;
      frozenGifted += o.coinSplit?.gifted ?? 0;
    }
    const diamondAvailable = assertNonNegativeSafeInt(diamondWallet?.balance ?? 0);
    const diamondFrozen = assertNonNegativeSafeInt(diamondWallet?.frozenBalance ?? 0);
    for (const value of [purchasedAvailable, recoverableDebt, wallet?.giftedBalance ?? 0, frozenPurchased, frozenGifted]) {
      assertNonNegativeSafeInt(value);
    }

    const accounts = {
      purchasedAvailable,
      giftedAvailable,
      frozenPurchased,
      frozenGifted,
      recoverableDebt,
      diamondAvailable,
      diamondFrozen,
    };

    if (diamondFrozen) throw Error('LEDGER_UNKNOWN_LEGACY_DIAMOND_HOLD');
    const ts = wallet?.lastUpdated ?? diamondWallet?.lastUpdated ?? heldOrders[0]?.createdAt ?? now;
    if (wallet || frozenPurchased || frozenGifted) state.wallets[uid] = {
      ...wallet, userId: uid, balance: purchasedAvailable + giftedAvailable - recoverableDebt, purchasedAvailable,
      frozenPurchased, frozenGifted, recoverableDebt, lastUpdated: ts };

    const hasNonZero =
      purchasedAvailable > 0 ||
      giftedAvailable > 0 ||
      frozenPurchased > 0 ||
      frozenGifted > 0 ||
      recoverableDebt > 0 ||
      diamondAvailable > 0 ||
      diamondFrozen > 0;

    if (!hasNonZero) continue;

    const txGroupId = `txg_mig_v15_${uid}`;
    const entryId = `led_mig_v15_${uid}`;
    const deltas = pruneZeroDeltas({
      PURCHASED_AVAILABLE: purchasedAvailable,
      GIFTED_AVAILABLE: giftedAvailable,
      COIN_FROZEN_PURCHASED: frozenPurchased,
      COIN_FROZEN_GIFTED: frozenGifted,
      RECOVERABLE_DEBT: recoverableDebt,
      DIAMOND_AVAILABLE: diamondAvailable,
      DIAMOND_FROZEN: diamondFrozen,
    });

    const entry: AssetLedgerEntry = deepFreeze({
      id: entryId,
      seq: nextEntrySeq++,
      txGroupId,
      idempotencyKey: `migration:v15:opening:${uid}`,
      userId: uid,
      category: 'OPENING_MIGRATION',
      balanceEffect: 'POSTED',
      currency: isCoinDelta(unifiedDeltas(deltas)) ? 'COIN' : 'DIAMOND',
      deltas,
      snapshotsAfter: { ...accounts, purchasedCoins: purchasedAvailable - recoverableDebt, totalCoins: purchasedAvailable + giftedAvailable - recoverableDebt },
      referenceType: 'MIGRATION',
      referenceId: 'v15_opening',
      description: 'Opening balance migration from schema v14 to v15',
      actorId: 'system',
      timestamp: ts,
    });
    entries.push(entry);

    if (purchasedAvailable > 0) {
      lots.push({
        id: `lot_mig_v15_p_${uid}`,
        seq: nextLotSeq++,
        userId: uid,
        assetType: 'COIN',
        bucket: 'PURCHASED',
        sourceType: 'OPENING_MIGRATION',
        sourceRefId: 'v15_opening',
        originLedgerEntryId: entryId,
        initialAmount: purchasedAvailable,
        remainingAmount: purchasedAvailable,
        heldAmount: 0,
        createdAt: ts,
      });
    }

    if (giftedAvailable > 0) {
      lots.push({
        id: `lot_mig_v15_g_${uid}`,
        seq: nextLotSeq++,
        userId: uid,
        assetType: 'COIN',
        bucket: 'GIFTED',
        sourceType: 'OPENING_MIGRATION',
        sourceRefId: 'v15_opening',
        originLedgerEntryId: entryId,
        initialAmount: giftedAvailable,
        remainingAmount: giftedAvailable,
        heldAmount: 0,
        createdAt: ts,
      });
    }

    if (diamondAvailable > 0) {
      lots.push({
        id: `lot_mig_v15_d_${uid}`,
        seq: nextLotSeq++,
        userId: uid,
        assetType: 'DIAMOND',
        bucket: 'DIAMOND',
        sourceType: 'OPENING_MIGRATION',
        sourceRefId: 'v15_opening',
        originLedgerEntryId: entryId,
        initialAmount: diamondAvailable,
        remainingAmount: diamondAvailable,
        heldAmount: 0,
        createdAt: ts,
      });
    }

    for (const order of heldOrders) {
      const p = order.coinSplit?.purchased ?? order.totalPrice;
      const g = order.coinSplit?.gifted ?? 0;
      if (p > 0) {
        const lotId = `lot_mig_v15_hp_${order.id}`;
        lots.push({
          id: lotId,
          seq: nextLotSeq++,
          userId: uid,
          assetType: 'COIN',
          bucket: 'PURCHASED',
          sourceType: 'OPENING_MIGRATION',
          sourceRefId: order.id,
          originLedgerEntryId: entryId,
          initialAmount: p,
          remainingAmount: 0,
          heldAmount: p,
          createdAt: order.createdAt || ts,
        });
        edges.push(
          deepFreeze({
            id: `edge_mig_v15_hp_${order.id}`,
            seq: nextEdgeSeq++,
            txGroupId,
            ledgerEntryId: entryId,
            edgeType: 'HOLD',
            fromLotId: lotId,
            targetType: 'ORDER',
            targetId: order.id,
            amount: p,
            createdAt: order.createdAt || ts,
          }),
        );
      }
      if (g > 0) {
        const lotId = `lot_mig_v15_hg_${order.id}`;
        lots.push({
          id: lotId,
          seq: nextLotSeq++,
          userId: uid,
          assetType: 'COIN',
          bucket: 'GIFTED',
          sourceType: 'OPENING_MIGRATION',
          sourceRefId: order.id,
          originLedgerEntryId: entryId,
          initialAmount: g,
          remainingAmount: 0,
          heldAmount: g,
          createdAt: order.createdAt || ts,
        });
        edges.push(
          deepFreeze({
            id: `edge_mig_v15_hg_${order.id}`,
            seq: nextEdgeSeq++,
            txGroupId,
            ledgerEntryId: entryId,
            edgeType: 'HOLD',
            fromLotId: lotId,
            targetType: 'ORDER',
            targetId: order.id,
            amount: g,
            createdAt: order.createdAt || ts,
          }),
        );
      }
    }

    if (recoverableDebt > 0) {
      const refundedOrders = state.rechargeOrders.filter(r => r.userId === uid && r.status === 'REFUNDED');
      const rechargeOrderId = refundedOrders.length === 1 ? refundedOrders[0].id : 'LEGACY_DEBT';
      debts.push({
        id: `debt_mig_v15_${uid}`,
        userId: uid,
        originRefundEntryId: entryId,
        rechargeOrderId,
        originLotId: 'LEGACY_LOT',
        principalAmount: recoverableDebt,
        repaidAmount: 0,
        remainingAmount: recoverableDebt,
        status: 'OPEN',
        createdAt: ts,
      });
    }

    migratedUsers += 1;
  }

  return { migratedUsers };
}

/** Fold legacy entries on read. Never rewrite their deltas, snapshots or lot provenance. */
export function unifiedDeltas(d: LedgerDeltas): LedgerDeltas {
  const { PURCHASED_AVAILABLE, GIFTED_AVAILABLE, COIN_FROZEN_PURCHASED, COIN_FROZEN_GIFTED, ...rest } = d;
  if ((rest.COIN_AVAILABLE !== undefined && (PURCHASED_AVAILABLE !== undefined || GIFTED_AVAILABLE !== undefined)) ||
      (rest.COIN_FROZEN !== undefined && (COIN_FROZEN_PURCHASED !== undefined || COIN_FROZEN_GIFTED !== undefined)))
    throw Error('LEDGER_MIXED_ACCOUNT_FORMAT');
  if (PURCHASED_AVAILABLE !== undefined || GIFTED_AVAILABLE !== undefined)
    rest.COIN_AVAILABLE = (PURCHASED_AVAILABLE ?? 0) + (GIFTED_AVAILABLE ?? 0);
  if (COIN_FROZEN_PURCHASED !== undefined || COIN_FROZEN_GIFTED !== undefined)
    rest.COIN_FROZEN = (COIN_FROZEN_PURCHASED ?? 0) + (COIN_FROZEN_GIFTED ?? 0);
  return pruneZeroDeltas(rest);
}
export function unifiedSnapshot(s: LedgerBalanceSnapshot) {
  return { availableCoins: s.availableCoins ?? (s.purchasedAvailable ?? 0) + (s.giftedAvailable ?? 0),
    frozenCoins: s.frozenCoins ?? (s.frozenPurchased ?? 0) + (s.frozenGifted ?? 0),
    recoverableDebt: s.recoverableDebt, totalCoins: s.totalCoins,
    diamondAvailable: s.diamondAvailable, diamondFrozen: s.diamondFrozen };
}

export function migrateStateToV16(state: LedgerStateSlice, now = Date.now()) {
  const result = migrateStateToV15(state, now);
  unifyCoins(state);
  return result;
}

export function unifyCoins(state: LedgerStateSlice) {
  let sequence = 0;
  // Deterministic IDs keep the dry-run and applied snapshot byte-identical.
  const ledger = createAssetLedgerService(state, () => {}, () =>
    createHash('sha256').update('v16:' + sequence++).digest('hex'));
  for (const [id, wallet] of Object.entries(state.wallets)) {
    if (wallet.availableCoins !== undefined) continue;
    const gifted = assertNonNegativeSafeInt(wallet.giftedBalance ?? 0);
    const debt = assertNonNegativeSafeInt(wallet.recoverableDebt ?? Math.max(0, gifted - wallet.balance));
    const purchased = assertNonNegativeSafeInt(wallet.purchasedAvailable ?? Math.max(0, wallet.balance - gifted));
    const availableCoins = assertNonNegativeSafeInt(purchased + gifted);
    const frozenCoins = assertNonNegativeSafeInt(assertNonNegativeSafeInt(wallet.frozenPurchased ?? 0)
      + assertNonNegativeSafeInt(wallet.frozenGifted ?? 0));
    if (!Number.isSafeInteger(wallet.balance) || availableCoins - debt !== wallet.balance ||
        (wallet.frozenCoins !== undefined && wallet.frozenCoins !== frozenCoins)) throw Error('COIN_MIGRATION_CONFLICT:' + id);
    state.wallets[id] = { ...wallet, availableCoins, frozenCoins, recoverableDebt: debt };
    if (debt && availableCoins) {
      ledger.repayOpeningDebt(id, Math.max(wallet.lastUpdated, state.assetLedgerEntries?.at(-1)?.timestamp ?? 0));
      // Preserve the pre-cutover fields for reconciliation. Only v16 projections drive spending.
      state.wallets[id] = { ...wallet, ...state.wallets[id] };
    }
    const after = readUserAccounts(state, id);
    if (after.availableCoins - after.recoverableDebt !== wallet.balance || after.frozenCoins !== frozenCoins ||
        state.wallets[id].balance !== wallet.balance) throw Error('COIN_MIGRATION_IMBALANCE:' + id);
  }
}

export type AtomicHooks = {
  persist?: boolean;
  beforePersist?: () => void;
  rollbackExternal?: () => void;
};

export function createAssetLedgerService(state: LedgerStateSlice, persistState: () => void, nextId: () => string = randomUUID) {
  ensureLedgerCollections(state);

  const nextEntrySeq = () => {
    const arr = state.assetLedgerEntries!;
    return arr.length > 0 ? arr[arr.length - 1].seq + 1 : 1;
  };
  const nextLotSeq = () => {
    const arr = state.assetLots!;
    return arr.length > 0 ? arr[arr.length - 1].seq + 1 : 1;
  };
  const nextEdgeSeq = () => {
    const arr = state.assetAllocationEdges!;
    return arr.length > 0 ? arr[arr.length - 1].seq + 1 : 1;
  };

  function applyIncomeHold(review: IncomeReview, trigger: AssetLedgerEntry, txGroupId: string, saveRecipient: (id: string) => void) {
    const { purchaseId, lot, amount, paid, pending, manual, frozen, uncertain } = review;
    const hold = uncertain ? 0 : amount - paid - pending - manual - frozen;
    const timestamp = trigger.timestamp;
    if (hold > 0) {
      const userId = lot.userId;
      saveRecipient(userId);
      if (hold > lot.remainingAmount) throw Error('REFUND_SOURCE_UNAVAILABLE');
      lot.remainingAmount -= hold;
      lot.heldAmount += hold;
      const { entry } = postEntry({ txGroupId, idempotencyKey: JSON.stringify(['income-hold', trigger.id, lot.id, purchaseId]),
        userId, category: 'REFUND_INCOME_HOLD', balanceEffect: 'POSTED', currency: 'DIAMOND',
        deltas: { DIAMOND_AVAILABLE: -hold, DIAMOND_FROZEN: hold }, referenceType: 'REFUND', referenceId: purchaseId,
        description: 'Income pending refund review', timestamp });
      appendEdge({ txGroupId, ledgerEntryId: entry.id, edgeType: 'HOLD', fromLotId: lot.id,
        targetType: 'REFUND', targetId: purchaseId, amount: hold, createdAt: timestamp });
    }
    appendLifecycleAudit(state, trigger.actorId ?? 'system', 'REFUND_INCOME_REVIEW', 'recharge', purchaseId,
      { lotId: lot.id, amount, pending, paid, manual, uncertain, hold }, timestamp);
  }

  function runAtomic<T>(
    touchedUsers: string[],
    fn: (txGroupId: string) => T,
    hooks?: AtomicHooks,
  ): T {
    const { entries, lots, edges, debts } = ensureLedgerCollections(state);
    const entryLen = entries.length;
    const lotLen = lots.length;
    const edgeLen = edges.length;
    const debtLen = debts.length;
    const txLen = state.walletTransactions.length;
    const auditLen = state.auditLogs.length;
    const riskLen = state.riskEvents.length;

    const savedWallets = new Map<string, Wallet | undefined>();
    const savedDiamonds = new Map<string, { userId: string; balance: number; frozenBalance?: number; lastUpdated: number } | undefined>();
    for (const uid of touchedUsers) {
      savedWallets.set(uid, state.wallets[uid] ? { ...state.wallets[uid] } : undefined);
      savedDiamonds.set(uid, state.diamondWallets[uid] ? { ...state.diamondWallets[uid] } : undefined);
    }

    const savedLots = lots.map(l => ({ ...l }));
    const savedDebts = debts.map(d => ({ ...d }));
    const txGroupId = `txg_${nextId()}`;

    try {
      const result = fn(txGroupId);
      // Include recipient wallets in the same rollback boundary as the buyer.
      const changes = entries.slice(entryLen).filter(e => ['REFUND_CLAWBACK','ORDER_INCOME','GIFT_INCOME','WITHDRAW_RELEASE'].includes(e.category));
      if (changes.length) {
        const affected = new Set(edges.slice(edgeLen).filter(e => e.edgeType === 'WITHDRAW_RELEASE').map(e => e.fromLotId));
        for (const review of refundIncome(state)) {
          const { purchaseId, lot } = review;
          const trigger = changes.find(e => e.category === 'REFUND_CLAWBACK' ? e.referenceId === purchaseId :
            e.id === lot.originLedgerEntryId || (e.category === 'WITHDRAW_RELEASE' && affected.has(lot.id)));
          if (!trigger) continue;
          applyIncomeHold(review, trigger, txGroupId, userId => {
            if (savedDiamonds.has(userId)) return;
            savedDiamonds.set(userId, state.diamondWallets[userId] ? { ...state.diamondWallets[userId] } : undefined);
            savedWallets.set(userId, state.wallets[userId] ? { ...state.wallets[userId] } : undefined);
            touchedUsers.push(userId);
          });
        }
      }
      // Verify strict invariants for every touched user before persisting
      for (const uid of new Set(touchedUsers)) {
        const check = verifyLedgerInvariants(state, uid);
        if (!check.balanced) {
          throw new Error(`LEDGER_INVARIANT_VIOLATION:${JSON.stringify(check.violations)}`);
        }
      }
      hooks?.beforePersist?.();
      if (hooks?.persist !== false) {
        persistState();
      }
      return result;
    } catch (error) {
      entries.length = entryLen;
      edges.length = edgeLen;
      lots.length = lotLen;
      for (let i = 0; i < lotLen; i += 1) lots[i] = savedLots[i];
      debts.length = debtLen;
      for (let i = 0; i < debtLen; i += 1) debts[i] = savedDebts[i];
      state.walletTransactions.splice(0, state.walletTransactions.length - txLen);
      state.auditLogs.splice(0, state.auditLogs.length - auditLen);
      state.riskEvents.splice(0, state.riskEvents.length - riskLen);
      for (const [uid, prev] of savedWallets.entries()) {
        if (prev) state.wallets[uid] = prev;
        else delete state.wallets[uid];
      }
      for (const [uid, prev] of savedDiamonds.entries()) {
        if (prev) state.diamondWallets[uid] = prev;
        else delete state.diamondWallets[uid];
      }
      hooks?.rollbackExternal?.();
      throw error;
    }
  }

  function findIdempotentEntry(
    idempotencyKey: string,
    expected: { userId: string; category: LedgerEntryCategory; referenceId: string; deltas?: LedgerDeltas },
  ): AssetLedgerEntry | null {
    const existing = ensureLedgerCollections(state).entries.find(e => e.idempotencyKey === idempotencyKey);
    if (!existing) return null;
    const sameUser = existing.userId === expected.userId;
    const sameCat = existing.category === expected.category;
    const sameRef = existing.referenceId === expected.referenceId;
    const sameDeltas = expected.deltas
      ? JSON.stringify(unifiedDeltas(existing.deltas)) === JSON.stringify(pruneZeroDeltas(expected.deltas))
      : true;
    if (!sameUser || !sameCat || !sameRef || !sameDeltas) {
      throw new Error('LEDGER_IDEMPOTENCY_CONFLICT');
    }
    return existing.deltas.GIFTED_AVAILABLE !== undefined || existing.deltas.PURCHASED_AVAILABLE !== undefined ||
      existing.deltas.COIN_FROZEN_GIFTED !== undefined || existing.deltas.COIN_FROZEN_PURCHASED !== undefined
      ? { ...existing, deltas: unifiedDeltas(existing.deltas) } : existing;
  }

  function postEntry(params: {
    txGroupId: string;
    idempotencyKey: string;
    userId: string;
    category: LedgerEntryCategory;
    balanceEffect: 'POSTED' | 'NONE';
    currency: 'COIN' | 'DIAMOND';
    deltas: LedgerDeltas;
    referenceType: LedgerReferenceType;
    referenceId: string;
    reversalOfEntryId?: string;
    description: string;
    actorId?: string;
    timestamp: number;
  }): { entry: AssetLedgerEntry; accountsAfter: Accounts } {
    const { entries } = ensureLedgerCollections(state);
    if (entries.some(e => e.idempotencyKey === params.idempotencyKey)) {
      throw new Error('LEDGER_IDEMPOTENCY_CONFLICT');
    }
    const cleanDeltas = params.balanceEffect === 'POSTED' ? pruneZeroDeltas(params.deltas) : {};
    const before = readUserAccounts(state, params.userId);
    const after = params.balanceEffect === 'POSTED' ? applyDeltasToAccounts(before, cleanDeltas) : before;
    if (params.balanceEffect === 'POSTED') {
      applyAccountsToWallets(
        state,
        params.userId,
        after,
        params.timestamp,
        isCoinDelta(cleanDeltas),
        isDiamondDelta(cleanDeltas),
      );
    }
    const entry: AssetLedgerEntry = deepFreeze({
      id: `led_${nextId()}`,
      seq: nextEntrySeq(),
      txGroupId: params.txGroupId,
      idempotencyKey: params.idempotencyKey,
      userId: params.userId,
      category: params.category,
      balanceEffect: params.balanceEffect,
      currency: params.currency,
      deltas: cleanDeltas,
      snapshotsAfter: toBalanceSnapshot(after),
      referenceType: params.referenceType,
      referenceId: params.referenceId,
      ...(params.reversalOfEntryId ? { reversalOfEntryId: params.reversalOfEntryId } : {}),
      description: params.description,
      ...(params.actorId ? { actorId: params.actorId } : {}),
      timestamp: params.timestamp,
    });
    entries.push(entry);
    return { entry, accountsAfter: after };
  }

  function createLot(params: {
    userId: string;
    assetType: 'COIN' | 'DIAMOND';
    bucket: 'COIN' | 'DIAMOND';
    sourceType: AssetLotSourceType;
    sourceRefId: string;
    originLedgerEntryId: string;
    initialAmount: number;
    createdAt: number;
  }): AssetLot {
    const lot: AssetLot = {
      id: `lot_${randomUUID()}`,
      seq: nextLotSeq(),
      userId: params.userId,
      assetType: params.assetType,
      bucket: params.bucket,
      sourceType: params.sourceType,
      sourceRefId: params.sourceRefId,
      originLedgerEntryId: params.originLedgerEntryId,
      initialAmount: params.initialAmount,
      remainingAmount: params.initialAmount,
      heldAmount: 0,
      createdAt: params.createdAt,
    };
    state.assetLots!.push(lot);
    return lot;
  }

  function appendEdge(params: {
    txGroupId: string;
    ledgerEntryId: string;
    edgeType: AssetAllocationEdgeType;
    fromLotId: string;
    toLotId?: string;
    targetType: AssetAllocationTargetType;
    targetId: string;
    amount: number;
    derivedAmount?: number;
    policyId?: string;
    createdAt: number;
  }): AssetAllocationEdge {
    const edge: AssetAllocationEdge = deepFreeze({
      id: `edge_${nextId()}`,
      seq: nextEdgeSeq(),
      txGroupId: params.txGroupId,
      ledgerEntryId: params.ledgerEntryId,
      edgeType: params.edgeType,
      fromLotId: params.fromLotId,
      ...(params.toLotId ? { toLotId: params.toLotId } : {}),
      targetType: params.targetType,
      targetId: params.targetId,
      amount: params.amount,
      ...(params.derivedAmount !== undefined ? { derivedAmount: params.derivedAmount } : {}),
      ...(params.policyId ? { policyId: params.policyId } : {}),
      createdAt: params.createdAt,
    });
    state.assetAllocationEdges!.push(edge);
    return edge;
  }

  function allocateFromBucketFifo(
    userId: string,
    bucket: 'COIN' | 'DIAMOND',
    amount: number,
    mode: 'CONSUME' | 'HOLD',
    preferLotId?: string,
  ): Array<{ lot: AssetLot; amount: number }> {
    if (amount === 0) return [];
    const candidates = state.assetLots!
      .filter(l => l.userId === userId && l.assetType === bucket && l.remainingAmount > 0)
      .sort((a, b) => {
        if (preferLotId) {
          if (a.id === preferLotId && b.id !== preferLotId) return -1;
          if (b.id === preferLotId && a.id !== preferLotId) return 1;
        }
        return compareLotsFifo(a, b);
      });
    let remaining = amount;
    const allocations: Array<{ lot: AssetLot; amount: number }> = [];
    for (const lot of candidates) {
      if (remaining <= 0) break;
      const take = Math.min(lot.remainingAmount, remaining);
      lot.remainingAmount -= take;
      if (mode === 'HOLD') lot.heldAmount += take;
      allocations.push({ lot, amount: take });
      remaining -= take;
    }
    if (remaining !== 0) {
      throw new Error(`LEDGER_LOT_INSUFFICIENT:${bucket}`);
    }
    return allocations;
  }

  function autoRepayDebtInternal(params: {
    txGroupId: string;
    userId: string;
    sourceRefId: string;
    sourceLabel: string;
    idempotencyKeyPrefix: string;
    actorId?: string;
    timestamp: number;
    preferLotId?: string;
  }): {
    repayEntry: AssetLedgerEntry | null;
    repaidTotal: number;
    remainingDebtAfter: number;
    repaymentDetails: Array<{ debtId: string; lotId: string; amount: number }>;
  } {
    const accounts = readUserAccounts(state, params.userId);
    const repayTotal = Math.min(accounts.availableCoins, accounts.recoverableDebt);
    if (repayTotal <= 0) {
      return {
        repayEntry: null,
        repaidTotal: 0,
        remainingDebtAfter: accounts.recoverableDebt,
        repaymentDetails: [],
      };
    }

    const openDebts = state.debtObligations!
      .filter(d => d.userId === params.userId && d.remainingAmount > 0)
      .sort(compareDebtsFifo);

    const lotAllocations = allocateFromBucketFifo(
      params.userId,
      'COIN',
      repayTotal,
      'CONSUME',
      params.preferLotId,
    );

    const primaryDebtId = openDebts[0]?.id ?? params.sourceRefId;
    const { entry: repayEntry, accountsAfter } = postEntry({
      txGroupId: params.txGroupId,
      idempotencyKey: `${params.idempotencyKeyPrefix}:debt_repay`,
      userId: params.userId,
      category: 'DEBT_REPAY',
      balanceEffect: 'POSTED',
      currency: 'COIN',
      deltas: {
        COIN_AVAILABLE: -repayTotal,
        RECOVERABLE_DEBT: -repayTotal,
      },
      referenceType: 'DEBT',
      referenceId: primaryDebtId,
      description: `Auto-repay recoverable debt from ${params.sourceLabel}`,
      actorId: params.actorId,
      timestamp: params.timestamp,
    });

    const repaymentDetails: Array<{ debtId: string; lotId: string; amount: number }> = [];
    let lotIdx = 0;
    let lotAvail = lotAllocations[0]?.amount ?? 0;

    for (const debt of openDebts) {
      let debtNeed = debt.remainingAmount;
      while (debtNeed > 0 && lotIdx < lotAllocations.length) {
        const take = Math.min(debtNeed, lotAvail);
        if (take > 0) {
          const lot = lotAllocations[lotIdx].lot;
          appendEdge({
            txGroupId: params.txGroupId,
            ledgerEntryId: repayEntry.id,
            edgeType: 'DEBT_REPAY',
            fromLotId: lot.id,
            targetType: 'DEBT',
            targetId: debt.id,
            amount: take,
            createdAt: params.timestamp,
          });
          debt.repaidAmount += take;
          debt.remainingAmount -= take;
          debt.status = debt.remainingAmount === 0 ? 'SETTLED' : 'PARTIALLY_REPAID';
          if (debt.remainingAmount === 0) debt.settledAt = params.timestamp;
          repaymentDetails.push({ debtId: debt.id, lotId: lot.id, amount: take });
          debtNeed -= take;
          lotAvail -= take;
        }
        if (lotAvail === 0) {
          lotIdx += 1;
          lotAvail = lotAllocations[lotIdx]?.amount ?? 0;
        }
      }
      if (lotIdx >= lotAllocations.length) break;
    }

    const snap = toBalanceSnapshot(accountsAfter);
    state.walletTransactions.unshift({
      id: `tx_repay_${nextId().slice(0, 12)}`,
      userId: params.userId,
      type: 'DEBT_REPAY',
      currency: 'COIN',
      amount: -repayTotal,
      balanceAfter: snap.totalCoins,
      repaidDebtAmount: repayTotal,
      remainingDebtAfter: snap.recoverableDebt,
      referenceId: params.sourceRefId,
      timestamp: params.timestamp,
      description: `Auto-repay recoverable debt (${repayTotal})`,
    });

    return {
      repayEntry,
      repaidTotal: repayTotal,
      remainingDebtAfter: snap.recoverableDebt,
      repaymentDetails,
    };
  }

  function activeHoldAllocationsForOrder(orderId: string): Array<{ lot: AssetLot; amount: number; seq: number }> {
    const byLot = new Map<string, { amount: number; firstSeq: number }>();
    for (const edge of state.assetAllocationEdges!) {
      if (edge.targetType !== 'ORDER' || edge.targetId !== orderId) continue;
      const cur = byLot.get(edge.fromLotId) ?? { amount: 0, firstSeq: edge.seq };
      if (edge.edgeType === 'HOLD') {
        cur.amount += edge.amount;
        cur.firstSeq = Math.min(cur.firstSeq, edge.seq);
      } else if (edge.edgeType === 'HOLD_RELEASE' || edge.edgeType === 'SPEND_ORDER') {
        cur.amount -= edge.amount;
      }
      byLot.set(edge.fromLotId, cur);
    }
    const result: Array<{ lot: AssetLot; amount: number; seq: number }> = [];
    for (const [lotId, info] of byLot.entries()) {
      if (info.amount <= 0) continue;
      const lot = state.assetLots!.find(l => l.id === lotId);
      if (!lot) throw new Error(`LEDGER_LOT_NOT_FOUND:${lotId}`);
      result.push({ lot, amount: info.amount, seq: info.firstSeq });
    }
    return result.sort((a, b) => a.seq - b.seq);
  }

  function recordRecharge(params: {
    userId: string;
    amount: number;
    rechargeOrderId: string;
    description: string;
    idempotencyKey?: string;
    actorId?: string;
    timestamp?: number;
  }, hooks?: AtomicHooks) {
    const amount = assertPositiveSafeInt(params.amount);
    const now = params.timestamp ?? Date.now();
    const idempotencyKey = params.idempotencyKey ?? `recharge:${params.rechargeOrderId}`;
    const existing = findIdempotentEntry(idempotencyKey, {
      userId: params.userId,
      category: 'RECHARGE',
      referenceId: params.rechargeOrderId,
      deltas: { COIN_AVAILABLE: amount },
    });
    if (existing) {
      const lot = state.assetLots!.find(l => l.originLedgerEntryId === existing.id) ?? null;
      const tx = state.walletTransactions.find(t => t.userId === params.userId && t.type === 'RECHARGE' && t.referenceId === params.rechargeOrderId) ?? null;
      return { idempotentReplay: true, entry: existing, lot, repayEntry: null, repaidDebt: 0, transaction: tx };
    }

    return runAtomic([params.userId], txGroupId => {
      const { entry, accountsAfter: afterRecharge } = postEntry({
        txGroupId,
        idempotencyKey,
        userId: params.userId,
        category: 'RECHARGE',
        balanceEffect: 'POSTED',
        currency: 'COIN',
        deltas: { COIN_AVAILABLE: amount },
        referenceType: 'RECHARGE',
        referenceId: params.rechargeOrderId,
        description: params.description,
        actorId: params.actorId,
        timestamp: now,
      });

      const lot = createLot({
        userId: params.userId,
        assetType: 'COIN',
        bucket: 'COIN',
        sourceType: 'RECHARGE',
        sourceRefId: params.rechargeOrderId,
        originLedgerEntryId: entry.id,
        initialAmount: amount,
        createdAt: now,
      });

      const snapBeforeRepay = toBalanceSnapshot(afterRecharge);
      const rechargeTx: WalletTransaction = {
        id: `tx_${randomUUID().slice(0, 12)}`,
        userId: params.userId,
        type: 'RECHARGE',
        currency: 'COIN',
        amount,
        balanceAfter: snapBeforeRepay.totalCoins,
        referenceId: params.rechargeOrderId,
        timestamp: now,
        description: params.description,
      };
      state.walletTransactions.unshift(rechargeTx);

      const repay = autoRepayDebtInternal({
        txGroupId,
        userId: params.userId,
        sourceRefId: params.rechargeOrderId,
        sourceLabel: `recharge ${params.rechargeOrderId}`,
        idempotencyKeyPrefix: idempotencyKey,
        actorId: params.actorId,
        timestamp: now,
        preferLotId: lot.id,
      });

      if (repay.repaidTotal > 0) {
        rechargeTx.repaidDebtAmount = repay.repaidTotal;
        rechargeTx.remainingDebtAfter = repay.remainingDebtAfter;
      }

      return {
        idempotentReplay: false,
        entry,
        lot,
        repayEntry: repay.repayEntry,
        repaidDebt: repay.repaidTotal,
        remainingDebtAfter: repay.remainingDebtAfter,
        transaction: rechargeTx,
      };
    }, hooks);
  }

  function recordOrderHold(params: {
    userId: string;
    orderId: string;
    amount: number;
    idempotencyKey?: string;
    timestamp?: number;
  }, hooks?: AtomicHooks) {
    const amount = assertPositiveSafeInt(params.amount);
    const now = params.timestamp ?? Date.now();
    const idempotencyKey = params.idempotencyKey ?? `order:hold:${params.orderId}`;
    const existing = findIdempotentEntry(idempotencyKey, {
      userId: params.userId,
      category: 'ORDER_HOLD',
      referenceId: params.orderId,
    });
    if (existing) {
      if ((existing.deltas.COIN_FROZEN ?? 0) !== amount) {
        throw Error('LEDGER_IDEMPOTENCY_CONFLICT');
      }
      return {
        idempotentReplay: true,
        entry: existing,
      };
    }

    return runAtomic([params.userId], txGroupId => {
      const before = readUserAccounts(state, params.userId);
      if (before.recoverableDebt > 0) throw new Error('WALLET_DEBT_BLOCKED');
      if (before.availableCoins < amount) throw new Error('WALLET_INSUFFICIENT_BALANCE');

      const fromCoins = amount;
      const coinAllocs = allocateFromBucketFifo(params.userId, 'COIN', fromCoins, 'HOLD');

      const { entry, accountsAfter } = postEntry({
        txGroupId,
        idempotencyKey,
        userId: params.userId,
        category: 'ORDER_HOLD',
        balanceEffect: 'POSTED',
        currency: 'COIN',
        deltas: {
          COIN_AVAILABLE: -fromCoins,
          COIN_FROZEN: fromCoins,
        },
        referenceType: 'ORDER',
        referenceId: params.orderId,
        description: 'Order funds held',
        timestamp: now,
      });

      for (const alloc of coinAllocs) {
        appendEdge({
          txGroupId,
          ledgerEntryId: entry.id,
          edgeType: 'HOLD',
          fromLotId: alloc.lot.id,
          targetType: 'ORDER',
          targetId: params.orderId,
          amount: alloc.amount,
          createdAt: now,
        });
      }

      const snap = toBalanceSnapshot(accountsAfter);
      state.walletTransactions.unshift({
        id: randomUUID(),
        userId: params.userId,
        type: 'ORDER_HOLD',
        currency: 'COIN',
        amount: -amount,
        balanceAfter: snap.totalCoins,
        referenceId: params.orderId,
        timestamp: now,
        description: 'Order funds held',
      });

      return {
        idempotentReplay: false,
        entry,
      };
    }, hooks);
  }

  function recordOrderRelease(params: {
    userId: string;
    orderId: string;
    idempotencyKey?: string;
    actorId?: string;
    timestamp?: number;
  }, hooks?: AtomicHooks) {
    const now = params.timestamp ?? Date.now();
    const idempotencyKey = params.idempotencyKey ?? `order:release:${params.orderId}`;
    const existing = findIdempotentEntry(idempotencyKey, {
      userId: params.userId,
      category: 'ORDER_RELEASE',
      referenceId: params.orderId,
    });
    if (existing) {
      return { idempotentReplay: true, entry: existing, repaidDebt: 0 };
    }

    return runAtomic([params.userId], txGroupId => {
      const heldAllocs = activeHoldAllocationsForOrder(params.orderId);
      let releasedCoins = 0;

      for (const item of heldAllocs) {
        if (item.lot.assetType === 'COIN') releasedCoins += item.amount;

      }
      const totalRelease = releasedCoins;
      if (totalRelease <= 0) {
        throw new Error('LEDGER_NO_HELD_FUNDS');
      }

      for (const item of heldAllocs) {
        item.lot.heldAmount -= item.amount;
        item.lot.remainingAmount += item.amount;
      }

      const { entry, accountsAfter } = postEntry({
        txGroupId,
        idempotencyKey,
        userId: params.userId,
        category: 'ORDER_RELEASE',
        balanceEffect: 'POSTED',
        currency: 'COIN',
        deltas: {
          COIN_FROZEN: -releasedCoins,
          COIN_AVAILABLE: releasedCoins,
        },
        referenceType: 'ORDER',
        referenceId: params.orderId,
        description: 'Order funds released',
        actorId: params.actorId,
        timestamp: now,
      });

      for (const item of heldAllocs) {
        appendEdge({
          txGroupId,
          ledgerEntryId: entry.id,
          edgeType: 'HOLD_RELEASE',
          fromLotId: item.lot.id,
          targetType: 'ORDER',
          targetId: params.orderId,
          amount: item.amount,
          createdAt: now,
        });
      }

      const snap = toBalanceSnapshot(accountsAfter);
      state.walletTransactions.unshift({
        id: randomUUID(),
        userId: params.userId,
        type: 'ORDER_RELEASE',
        currency: 'COIN',
        amount: totalRelease,
        balanceAfter: snap.totalCoins,
        referenceId: params.orderId,
        timestamp: now,
        description: 'Order funds released',
      });

      // INV-2: Released coins immediately auto-repay any open recoverable debt
      const repay = autoRepayDebtInternal({
        txGroupId,
        userId: params.userId,
        sourceRefId: params.orderId,
        sourceLabel: `cancelled order ${params.orderId}`,
        idempotencyKeyPrefix: idempotencyKey,
        actorId: params.actorId,
        timestamp: now,
      });

      return {
        idempotentReplay: false,
        entry,
        repayEntry: repay.repayEntry,
        repaidDebt: repay.repaidTotal,
        remainingDebtAfter: repay.remainingDebtAfter,
      };
    }, hooks);
  }

  function recordOrderComplete(params: {
    buyerUserId: string;
    companionUserId: string;
    orderId: string;
    totalPrice: number;
    settlementDiamonds: number;
    held: boolean;
    policyId?: string;
    idempotencyKey?: string;
    actorId?: string;
    timestamp?: number;
  }, hooks?: AtomicHooks) {
    const totalPrice = assertPositiveSafeInt(params.totalPrice);
    const settlementDiamonds = assertNonNegativeSafeInt(params.settlementDiamonds);
    const now = params.timestamp ?? Date.now();
    const idempotencyKey = params.idempotencyKey ?? `order:complete:${params.orderId}`;
    const existing = findIdempotentEntry(idempotencyKey, {
      userId: params.buyerUserId,
      category: 'ORDER_PAY',
      referenceId: params.orderId,
    });
    if (existing) {
      const incomeEntry = state.assetLedgerEntries!.find(e => e.txGroupId === existing.txGroupId && e.category === 'ORDER_INCOME') ?? null;
      const spent = -(existing.deltas[params.held ? 'COIN_FROZEN' : 'COIN_AVAILABLE'] ?? 0);

      if (spent !== totalPrice || (incomeEntry?.deltas.DIAMOND_AVAILABLE ?? 0) !== settlementDiamonds ||
          (incomeEntry && incomeEntry.userId !== params.companionUserId)) throw Error('LEDGER_IDEMPOTENCY_CONFLICT');
      const diamondLot = state.assetLots!.find(l => l.originLedgerEntryId === incomeEntry?.id) ?? null;
      return { idempotentReplay: true, payEntry: existing, incomeEntry, diamondLot };
    }

    return runAtomic([params.buyerUserId, params.companionUserId], txGroupId => {
      let spentCoins = 0;

      let spendAllocations: Array<{ lot: AssetLot; amount: number; seq: number }>;

      if (params.held) {
        const heldAllocs = activeHoldAllocationsForOrder(params.orderId);
        for (const item of heldAllocs) {
          item.lot.heldAmount -= item.amount;
          if (item.lot.assetType === 'COIN') spentCoins += item.amount;

        }
        if (spentCoins !== totalPrice) {
          throw new Error('LEDGER_HELD_AMOUNT_MISMATCH');
        }
        spendAllocations = heldAllocs;
      } else {
        const before = readUserAccounts(state, params.buyerUserId);
        if (before.recoverableDebt > 0) throw new Error('WALLET_DEBT_BLOCKED');
        if (before.availableCoins < totalPrice) throw new Error('WALLET_INSUFFICIENT_BALANCE');
        spentCoins = totalPrice;

        const coinAllocs = allocateFromBucketFifo(params.buyerUserId, 'COIN', spentCoins, 'CONSUME');
        spendAllocations = coinAllocs.map((a, idx) => ({ lot: a.lot, amount: a.amount, seq: idx + 1 }));
      }

      const payDeltas: LedgerDeltas = params.held
        ? { COIN_FROZEN: -spentCoins }
        : { COIN_AVAILABLE: -spentCoins };

      const { entry: payEntry, accountsAfter: buyerAfter } = postEntry({
        txGroupId,
        idempotencyKey,
        userId: params.buyerUserId,
        category: 'ORDER_PAY',
        balanceEffect: 'POSTED',
        currency: 'COIN',
        deltas: payDeltas,
        referenceType: 'ORDER',
        referenceId: params.orderId,
        description: 'Order payment',
        actorId: params.actorId,
        timestamp: now,
      });

      const spendEdges: AssetAllocationEdge[] = [];
      for (const alloc of spendAllocations) {
        spendEdges.push(
          appendEdge({
            txGroupId,
            ledgerEntryId: payEntry.id,
            edgeType: 'SPEND_ORDER',
            fromLotId: alloc.lot.id,
            targetType: 'ORDER',
            targetId: params.orderId,
            amount: alloc.amount,
            createdAt: now,
          }),
        );
      }

      const buyerSnap = toBalanceSnapshot(buyerAfter);
      state.walletTransactions.unshift({
        id: randomUUID(),
        userId: params.buyerUserId,
        type: 'ORDER_PAY',
        currency: 'COIN',
        amount: -totalPrice,
        ...(params.held ? { balanceSource: 'frozen' as const } : {}),
        balanceAfter: buyerSnap.totalCoins,
        referenceId: params.orderId,
        timestamp: now,
        description: 'Order payment',
      });

      let incomeEntry: AssetLedgerEntry | null = null;
      let diamondLot: AssetLot | null = null;
      if (settlementDiamonds > 0) {
        const posted = postEntry({
          txGroupId,
          idempotencyKey: `${idempotencyKey}:income`,
          userId: params.companionUserId,
          category: 'ORDER_INCOME',
          balanceEffect: 'POSTED',
          currency: 'DIAMOND',
          deltas: { DIAMOND_AVAILABLE: settlementDiamonds },
          referenceType: 'ORDER',
          referenceId: params.orderId,
          description: 'Order income',
          actorId: params.actorId,
          timestamp: now,
        });
        incomeEntry = posted.entry;
        diamondLot = createLot({
          userId: params.companionUserId,
          assetType: 'DIAMOND',
          bucket: 'DIAMOND',
          sourceType: 'ORDER_INCOME',
          sourceRefId: params.orderId,
          originLedgerEntryId: incomeEntry.id,
          initialAmount: settlementDiamonds,
          createdAt: now,
        });

        const derivedAmounts = allocateProportionalDiamonds(
          spendEdges.map(e => ({ amount: e.amount, seq: e.seq })),
          settlementDiamonds,
        );
        for (let i = 0; i < spendEdges.length; i += 1) {
          appendEdge({
            txGroupId,
            ledgerEntryId: incomeEntry.id,
            edgeType: 'MINT_DIAMOND',
            fromLotId: spendEdges[i].fromLotId,
            toLotId: diamondLot.id,
            targetType: 'ORDER',
            targetId: params.orderId,
            amount: spendEdges[i].amount,
            derivedAmount: derivedAmounts[i],
            policyId: params.policyId,
            createdAt: now,
          });
        }

        state.walletTransactions.unshift({
          id: randomUUID(),
          userId: params.companionUserId,
          type: 'INCOME',
          currency: 'DIAMOND',
          amount: settlementDiamonds,
          balanceAfter: posted.accountsAfter.diamondAvailable,
          referenceId: params.orderId,
          timestamp: now,
          description: 'Order income',
        });
      }

      return {
        idempotentReplay: false,
        payEntry,
        incomeEntry,
        diamondLot,
      };
    }, hooks);
  }

  function recordGiftSend(params: {
    receipt?: Omit<import('../../shared/gifts.js').GiftReceipt, 'payment'>;
    requestId?: string;
    senderUserId: string;
    recipientUserId: string;
    giftId: string;
    coinAmount: number;
    diamondAmount: number;
    policyId?: string;
    description?: string;
    idempotencyKey?: string;
    timestamp?: number;
  }, hooks?: AtomicHooks) {
    const coinAmount = assertPositiveSafeInt(params.coinAmount);
    const diamondAmount = assertNonNegativeSafeInt(params.diamondAmount);
    const now = params.timestamp ?? Date.now();
    const idempotencyKey = params.idempotencyKey ?? `gift:send:${params.giftId}`;
    const existing = findIdempotentEntry(idempotencyKey, {
      userId: params.senderUserId,
      category: 'GIFT_SEND',
      referenceId: params.giftId,
    });
    if (existing) {
      const incomeEntry = state.assetLedgerEntries!.find(e => e.txGroupId === existing.txGroupId && e.category === 'GIFT_INCOME') ?? null;
      if (-(existing.deltas.COIN_AVAILABLE ?? 0) !== coinAmount ||
          (incomeEntry?.deltas.DIAMOND_AVAILABLE ?? 0) !== diamondAmount ||
          (incomeEntry && incomeEntry.userId !== params.recipientUserId)) throw Error('LEDGER_IDEMPOTENCY_CONFLICT');
      const diamondLot = state.assetLots!.find(l => l.originLedgerEntryId === incomeEntry?.id) ?? null;
      return { idempotentReplay: true, sendEntry: existing, incomeEntry, diamondLot };
    }

    return runAtomic([params.senderUserId, params.recipientUserId], txGroupId => {
      const before = readUserAccounts(state, params.senderUserId);
      if (before.recoverableDebt > 0) throw new Error('WALLET_DEBT_BLOCKED');
      if (before.availableCoins < coinAmount) throw new Error('WALLET_INSUFFICIENT_BALANCE');

      const fromCoins = coinAmount;
      const coinAllocs = allocateFromBucketFifo(params.senderUserId, 'COIN', fromCoins, 'CONSUME');

      const { entry: sendEntry, accountsAfter: senderAfter } = postEntry({
        txGroupId,
        idempotencyKey,
        userId: params.senderUserId,
        category: 'GIFT_SEND',
        balanceEffect: 'POSTED',
        currency: 'COIN',
        deltas: {
          COIN_AVAILABLE: -fromCoins,
        },
        referenceType: 'GIFT',
        referenceId: params.giftId,
        description: params.description ?? `Gift sent ${params.giftId}`,
        actorId: params.senderUserId,
        timestamp: now,
      });

      const spendEdges: AssetAllocationEdge[] = [];
      for (const alloc of coinAllocs) {
        spendEdges.push(
          appendEdge({
            txGroupId,
            ledgerEntryId: sendEntry.id,
            edgeType: 'SPEND_GIFT',
            fromLotId: alloc.lot.id,
            targetType: 'GIFT',
            targetId: params.giftId,
            amount: alloc.amount,
            createdAt: now,
          }),
        );
      }

      const senderSnap = toBalanceSnapshot(senderAfter);
      state.walletTransactions.unshift({
        id: randomUUID(),
        userId: params.senderUserId,
        type: 'GIFT_PAY',
        ...(params.receipt && params.requestId ? { gift: { ...params.receipt,
          payment: { requestId: params.requestId, coins: coinAmount } } } : {}),
        currency: 'COIN',
        amount: -coinAmount,
        balanceAfter: senderSnap.totalCoins,
        referenceId: params.giftId,
        timestamp: now,
        description: params.description ?? `Gift sent ${params.giftId}`,
      });

      let incomeEntry: AssetLedgerEntry | null = null;
      let diamondLot: AssetLot | null = null;
      if (diamondAmount > 0) {
        const posted = postEntry({
          txGroupId,
          idempotencyKey: `${idempotencyKey}:income`,
          userId: params.recipientUserId,
          category: 'GIFT_INCOME',
          balanceEffect: 'POSTED',
          currency: 'DIAMOND',
          deltas: { DIAMOND_AVAILABLE: diamondAmount },
          referenceType: 'GIFT',
          referenceId: params.giftId,
          description: `Gift income ${params.giftId}`,
          actorId: params.senderUserId,
          timestamp: now,
        });
        incomeEntry = posted.entry;
        diamondLot = createLot({
          userId: params.recipientUserId,
          assetType: 'DIAMOND',
          bucket: 'DIAMOND',
          sourceType: 'GIFT_INCOME',
          sourceRefId: params.giftId,
          originLedgerEntryId: incomeEntry.id,
          initialAmount: diamondAmount,
          createdAt: now,
        });
        const derivedAmounts = allocateProportionalDiamonds(
          spendEdges.map(e => ({ amount: e.amount, seq: e.seq })),
          diamondAmount,
        );
        for (let i = 0; i < spendEdges.length; i += 1) {
          appendEdge({
            txGroupId,
            ledgerEntryId: incomeEntry.id,
            edgeType: 'MINT_DIAMOND',
            fromLotId: spendEdges[i].fromLotId,
            toLotId: diamondLot.id,
            targetType: 'GIFT',
            targetId: params.giftId,
            amount: spendEdges[i].amount,
            derivedAmount: derivedAmounts[i],
            policyId: params.policyId,
            createdAt: now,
          });
        }
        state.walletTransactions.unshift({
          id: randomUUID(),
          userId: params.recipientUserId,
          type: 'INCOME',
          currency: 'DIAMOND',
          amount: diamondAmount,
          balanceAfter: posted.accountsAfter.diamondAvailable,
          referenceId: params.giftId,
          timestamp: now,
          description: `Gift income ${params.giftId}`,
          ...(params.receipt ? { gift: params.receipt } : {}),
        });
      }

      return { idempotentReplay: false, sendEntry, incomeEntry, diamondLot };
    }, hooks);
  }

  function recordRewardGrant(params: {
    userId: string;
    amount: number;
    rewardId: string;
    sourceType?: 'REWARD_GRANT' | 'VOUCHER';
    linkedRechargeOrderId?: string;
    description: string;
    idempotencyKey?: string;
    actorId?: string;
    timestamp?: number;
  }, hooks?: AtomicHooks) {
    const amount = assertPositiveSafeInt(params.amount);
    const now = params.timestamp ?? Date.now();
    const idempotencyKey = params.idempotencyKey ?? `reward:grant:${params.rewardId}`;
    const existing = findIdempotentEntry(idempotencyKey, {
      userId: params.userId,
      category: 'REWARD_GRANT',
      referenceId: params.rewardId,
      deltas: { COIN_AVAILABLE: amount },
    });
    if (existing) {
      const lot = state.assetLots!.find(l => l.originLedgerEntryId === existing.id) ?? null;
      return { idempotentReplay: true, entry: existing, lot };
    }

    return runAtomic([params.userId], txGroupId => {
      const { entry, accountsAfter } = postEntry({
        txGroupId,
        idempotencyKey,
        userId: params.userId,
        category: 'REWARD_GRANT',
        balanceEffect: 'POSTED',
        currency: 'COIN',
        deltas: { COIN_AVAILABLE: amount },
        referenceType: 'REWARD',
        referenceId: params.rewardId,
        description: params.description,
        actorId: params.actorId,
        timestamp: now,
      });

      const rewardLot = createLot({
        userId: params.userId,
        assetType: 'COIN',
        bucket: 'COIN',
        sourceType: params.sourceType ?? 'REWARD_GRANT',
        sourceRefId: params.rewardId,
        originLedgerEntryId: entry.id,
        initialAmount: amount,
        createdAt: now,
      });

      if (params.linkedRechargeOrderId) {
        const rechargeLot = state.assetLots!.find(
          l => l.userId === params.userId && l.sourceType === 'RECHARGE' && l.sourceRefId === params.linkedRechargeOrderId,
        );
        if (rechargeLot) {
          appendEdge({
            txGroupId,
            ledgerEntryId: entry.id,
            edgeType: 'REWARD_LINK',
            fromLotId: rechargeLot.id,
            toLotId: rewardLot.id,
            targetType: 'REWARD',
            targetId: params.rewardId,
            amount,
            createdAt: now,
          });
        }
      }

      const snap = toBalanceSnapshot(accountsAfter);
      state.walletTransactions.unshift({
        id: `tx_rw_${randomUUID().slice(0, 12)}`,
        userId: params.userId,
        type: 'REWARD_GRANT',
        currency: 'COIN',
        amount,
        balanceAfter: snap.totalCoins,
        referenceId: params.rewardId,
        timestamp: now,
        description: params.description,
      });
      autoRepayDebtInternal({ txGroupId, userId: params.userId, sourceRefId: params.rewardId,
        sourceLabel: 'reward', idempotencyKeyPrefix: idempotencyKey, timestamp: now, preferLotId: rewardLot.id });

      return { idempotentReplay: false, entry, lot: rewardLot };
    }, hooks);
  }

  function recordRewardClawback(params: {
    userId: string;
    lotId: string;
    amount?: number;
    reason: string;
    idempotencyKey?: string;
    actorId?: string;
    timestamp?: number;
  }, hooks?: AtomicHooks) {
    const now = params.timestamp ?? Date.now();
    const idempotencyKey = params.idempotencyKey ?? `reward:clawback:${params.lotId}:${now}`;
    const existing = findIdempotentEntry(idempotencyKey, {
      userId: params.userId,
      category: 'REWARD_CLAWBACK',
      referenceId: params.lotId,
    });
    if (existing) {
      return { idempotentReplay: true, entry: existing, clawedBack: Math.abs(existing.deltas.COIN_AVAILABLE ?? 0) };
    }

    return runAtomic([params.userId], txGroupId => {
      const lot = state.assetLots!.find(l => l.id === params.lotId && l.userId === params.userId && l.sourceType === 'REWARD_GRANT');
      if (!lot) throw new Error('LEDGER_LOT_NOT_FOUND');
      const requested = params.amount !== undefined ? assertPositiveSafeInt(params.amount) : lot.remainingAmount;
      const take = Math.min(lot.remainingAmount, requested);
      if (take <= 0) throw new Error('LEDGER_NO_REMAINING_REWARD');

      lot.remainingAmount -= take;
      const { entry, accountsAfter } = postEntry({
        txGroupId,
        idempotencyKey,
        userId: params.userId,
        category: 'REWARD_CLAWBACK',
        balanceEffect: 'POSTED',
        currency: 'COIN',
        deltas: { COIN_AVAILABLE: -take },
        referenceType: 'REWARD',
        referenceId: params.lotId,
        description: params.reason,
        actorId: params.actorId,
        timestamp: now,
      });

      appendEdge({
        txGroupId,
        ledgerEntryId: entry.id,
        edgeType: 'REWARD_CLAWBACK',
        fromLotId: lot.id,
        targetType: 'REWARD',
        targetId: lot.sourceRefId,
        amount: take,
        createdAt: now,
      });

      const snap = toBalanceSnapshot(accountsAfter);
      state.walletTransactions.unshift({
        id: `tx_rcb_${randomUUID().slice(0, 12)}`,
        userId: params.userId,
        type: 'ADMIN_ADJUST',
        currency: 'COIN',
        amount: -take,
        balanceAfter: snap.totalCoins,
        referenceId: lot.sourceRefId,
        timestamp: now,
        description: params.reason,
      });

      return { idempotentReplay: false, entry, clawedBack: take };
    }, hooks);
  }

  function recordRefundClawback(params: {
    userId: string;
    rechargeOrderId: string;
    amount: number;
    recovery?: 'STORE' | 'CHARGEBACK';
    description: string;
    idempotencyKey?: string;
    actorId?: string;
    timestamp?: number;
  }, hooks?: AtomicHooks) {
    const amount = params.recovery ? assertNonNegativeSafeInt(params.amount) : assertPositiveSafeInt(params.amount);
    const now = params.timestamp ?? Date.now();
    const idempotencyKey = params.idempotencyKey ?? `refund:clawback:${params.rechargeOrderId}`;
    const existing = findIdempotentEntry(idempotencyKey, {
      userId: params.userId,
      category: 'REFUND_CLAWBACK',
      referenceId: params.rechargeOrderId,
    });
    if (existing) {
      if ((existing.deltas.RECOVERABLE_DEBT ?? 0) - (existing.deltas.COIN_AVAILABLE ?? 0) !== amount) {
        throw Error('LEDGER_IDEMPOTENCY_CONFLICT');
      }
      const debt = state.debtObligations!.find(d => d.originRefundEntryId === existing.id) ?? null;
      return {
        idempotentReplay: true,
        entry: existing,
        reclaimed: Math.abs(existing.deltas.COIN_AVAILABLE ?? 0),
        reclaimedFromOriginLot: 0,
        reclaimedFromOtherLots: 0,
        debtCreated: existing.deltas.RECOVERABLE_DEBT ?? 0,
        debtObligation: debt,
      };
    }

    if (
      state.assetLedgerEntries!.some(
        e => e.category === 'REFUND_CLAWBACK' && e.referenceId === params.rechargeOrderId,
      )
    ) {
      throw new Error('LEDGER_REFUND_ALREADY_CLAWED_BACK');
    }

    return runAtomic([params.userId], txGroupId => {
      const before = readUserAccounts(state, params.userId);
      const originLot = state.assetLots!.find(
        l => l.userId === params.userId && l.sourceType === 'RECHARGE' && l.sourceRefId === params.rechargeOrderId,
      );

      const purchase = state.rechargeOrders.find(r => r.id === params.rechargeOrderId);
      // Even internal callers cannot supply a raw source-region amount after a transfer.
      const needsQuote = params.recovery || state.auditLogs.some(a => a.action === 'REGION_TRANSFER' && a.targetId === params.userId);
      const conversion = needsQuote && purchase ? refundConversion(state, purchase, now) : undefined;
      const expected = needsQuote ? conversion?.amount : purchase?.coins ?? originLot?.initialAmount ?? amount;
      if (expected !== amount || (purchase && (purchase.userId !== params.userId || purchase.status !== 'SUCCESS' ||
          purchase.storeRefundEvents?.length)) || (originLot && originLot.initialAmount !== (purchase?.coins ?? amount))) {
        throw Error('LEDGER_REFUND_MISMATCH');
      }
      const reclaimed = Math.min(before.availableCoins, amount);
      const newDebt = amount - reclaimed;

      const reclaimedAllocs =
        reclaimed > 0
          ? allocateFromBucketFifo(params.userId, 'COIN', reclaimed, 'CONSUME', originLot?.id)
          : [];

      let reclaimedFromOriginLot = 0;
      let reclaimedFromOtherLots = 0;
      for (const alloc of reclaimedAllocs) {
        if (originLot && alloc.lot.id === originLot.id) reclaimedFromOriginLot += alloc.amount;
        else reclaimedFromOtherLots += alloc.amount;
      }

      if (originLot) originLot.refundedAt = now;

      const { entry, accountsAfter } = postEntry({
        txGroupId,
        idempotencyKey,
        userId: params.userId,
        category: 'REFUND_CLAWBACK',
        balanceEffect: 'POSTED',
        currency: 'COIN',
        deltas: {
          ...(reclaimed > 0 ? { COIN_AVAILABLE: -reclaimed } : {}),
          ...(newDebt > 0 ? { RECOVERABLE_DEBT: newDebt } : {}),
        },
        referenceType: 'REFUND',
        referenceId: params.rechargeOrderId,
        description: params.description,
        actorId: params.actorId,
        timestamp: now,
      });

      for (const alloc of reclaimedAllocs) {
        appendEdge({
          txGroupId,
          ledgerEntryId: entry.id,
          edgeType: 'REFUND_RECLAIM',
          fromLotId: alloc.lot.id,
          targetType: 'REFUND',
          targetId: params.rechargeOrderId,
          amount: alloc.amount,
          createdAt: now,
        });
      }

      let debtObligation: DebtObligation | null = null;
      if (newDebt > 0) {
        debtObligation = {
          id: `debt_${randomUUID()}`,
          userId: params.userId,
          originRefundEntryId: entry.id,
          rechargeOrderId: params.rechargeOrderId,
          originLotId: originLot?.id ?? 'LEGACY_LOT',
          principalAmount: newDebt,
          repaidAmount: 0,
          remainingAmount: newDebt,
          status: 'OPEN',
          createdAt: now,
        };
        state.debtObligations!.push(debtObligation);
        if (originLot) {
          appendEdge({
            txGroupId,
            ledgerEntryId: entry.id,
            edgeType: 'REFUND_EXPOSURE',
            fromLotId: originLot.id,
            targetType: 'DEBT',
            targetId: debtObligation.id,
            amount: newDebt,
            createdAt: now,
          });
        }
      }

      const snap = toBalanceSnapshot(accountsAfter);
      appendLifecycleAudit(state, params.actorId ?? 'system', params.recovery === 'STORE' ? 'STORE_REFUND_RECOVERED' : 'RECHARGE_CHARGEBACK', 'recharge', params.rechargeOrderId, {
        ...(conversion ? { conversion } : {}),
        ...(purchase?.transactionId ? { transactionId: purchase.transactionId } : {}), balanceAfter: snap.totalCoins,
        recoverableDebt: snap.recoverableDebt, ledgerEntryId: entry.id, ...(debtObligation ? { debtId: debtObligation.id } : {}),
      }, now);
      if (debtObligation) state.riskEvents.unshift({
        id: 'risk_' + randomUUID(), type: 'NEGATIVE_BALANCE', relatedEntityId: params.rechargeOrderId,
        severity: 'HIGH', status: 'OPEN', createdAt: now,
        description: `Refund debt: ${snap.recoverableDebt}`,
      });
      state.walletTransactions.unshift({
        id: `tx_cb_${randomUUID().slice(0, 12)}`,
        userId: params.userId,
        type: 'REFUND',
        currency: 'COIN',
        amount: -amount,
        balanceAfter: snap.totalCoins,
        ...(newDebt > 0 ? { remainingDebtAfter: snap.recoverableDebt } : {}),
        referenceId: params.rechargeOrderId,
        timestamp: now,
        description: params.description,
      });

      return {
        idempotentReplay: false,
        entry,
        reclaimed,
        reclaimedFromOriginLot,
        reclaimedFromOtherLots,
        debtCreated: newDebt,
        debtObligation,
      };
    }, hooks);
  }

  function recordStoreRefundNotice(params: {
    userId: string;
    rechargeOrderId: string;
    channel: 'GOOGLE_PAY' | 'APPLE_PAY';
    eventId: string;
    coins: number;
    actorId?: string;
    timestamp?: number;
  }, hooks?: AtomicHooks) {
    const now = params.timestamp ?? Date.now();
    const idempotencyKey = `store_refund:${params.channel}:${params.rechargeOrderId}`;
    const existing = findIdempotentEntry(idempotencyKey, {
      userId: params.userId,
      category: 'STORE_REFUND_NOTICE',
      referenceId: params.rechargeOrderId,
    });
    if (existing) {
      return { idempotentReplay: true, entry: existing };
    }

    return runAtomic([params.userId], txGroupId => {
      const { entry } = postEntry({
        txGroupId,
        idempotencyKey,
        userId: params.userId,
        category: 'STORE_REFUND_NOTICE',
        balanceEffect: 'NONE',
        currency: 'COIN',
        deltas: {},
        referenceType: 'REFUND',
        referenceId: params.rechargeOrderId,
        description: `Already executed store refund (${params.channel}, ${params.coins} coins); no balance movement`,
        actorId: params.actorId,
        timestamp: now,
      });
      return { idempotentReplay: false, entry };
    }, hooks);
  }

  function readExchange(userId: string, exchangeId: string) {
    const expected = { userId, category: 'EXCHANGE' as const, referenceId: exchangeId };
    const prefix = 'exchange:' + exchangeId;
    const debit = findIdempotentEntry(prefix + ':diamond', expected);
    const credit = findIdempotentEntry(prefix + ':coin', expected);
    if (!debit && !credit) return null;
    const diamonds = -(debit?.deltas.DIAMOND_AVAILABLE ?? 0);
    const coins = credit?.deltas.COIN_AVAILABLE ?? 0;
    if (!debit || !credit || debit.txGroupId !== credit.txGroupId || diamonds <= 0 || coins <= 0) {
      throw Error('LEDGER_IDEMPOTENCY_CONFLICT');
    }
    const repay = state.assetLedgerEntries!.find(e => e.txGroupId === credit.txGroupId && e.category === 'DEBT_REPAY');
    return { exchangeId, diamonds, coins, repaidDebt: -(repay?.deltas.RECOVERABLE_DEBT ?? 0) };
  }

  function recordExchange(params: {
    userId: string; exchangeId: string; diamonds: number; coins: number; policyId: string; timestamp?: number;
  }) {
    const { userId, exchangeId, policyId } = params;
    const diamonds = assertPositiveSafeInt(params.diamonds);
    const coins = assertPositiveSafeInt(params.coins);
    const timestamp = params.timestamp ?? Date.now();
    const prefix = 'exchange:' + exchangeId;
    const expected = { userId, category: 'EXCHANGE' as const, referenceId: exchangeId };
    const prior = readExchange(userId, exchangeId);
    if (prior) {
      if (prior.diamonds !== diamonds || prior.coins !== coins) throw Error('LEDGER_IDEMPOTENCY_CONFLICT');
      return prior;
    }
    return runAtomic([userId], txGroupId => {
      const before = readUserAccounts(state, userId);
      if (before.diamondAvailable < diamonds) throw Error('WALLET_INSUFFICIENT_DIAMONDS');
      if (!Number.isSafeInteger(before.availableCoins + coins)) throw Error('LEDGER_AMOUNT_INVALID');
      const common = { ...expected, txGroupId, timestamp, actorId: userId, description: 'Diamond exchange',
        referenceType: 'EXCHANGE' as const, balanceEffect: 'POSTED' as const };
      const allocs = allocateFromBucketFifo(userId, 'DIAMOND', diamonds, 'CONSUME');
      const spent = postEntry({ ...common, idempotencyKey: prefix + ':diamond', currency: 'DIAMOND',
        deltas: { DIAMOND_AVAILABLE: -diamonds } });
      const issued = postEntry({ ...common, idempotencyKey: prefix + ':coin', currency: 'COIN',
        deltas: { COIN_AVAILABLE: coins } });
      const lot = createLot({ userId, assetType: 'COIN', bucket: 'COIN', sourceType: 'EXCHANGE',
        sourceRefId: exchangeId, originLedgerEntryId: issued.entry.id, initialAmount: coins, createdAt: timestamp });
      for (const alloc of allocs) appendEdge({ txGroupId, ledgerEntryId: spent.entry.id, edgeType: 'EXCHANGE',
        fromLotId: alloc.lot.id, targetType: 'EXCHANGE', targetId: exchangeId, amount: alloc.amount, createdAt: timestamp });
      for (const entry of [spent.entry, issued.entry]) state.walletTransactions.unshift({
        id: randomUUID(), userId, timestamp, referenceId: exchangeId, type: 'EXCHANGE', currency: entry.currency,
        amount: entry.currency === 'COIN' ? coins : -diamonds, description: common.description,
        balanceAfter: entry.currency === 'COIN' ? entry.snapshotsAfter.totalCoins : entry.snapshotsAfter.diamondAvailable,
      });
      const { repaidTotal: repaidDebt } = autoRepayDebtInternal({ userId, txGroupId, sourceRefId: exchangeId,
        sourceLabel: 'diamond exchange', idempotencyKeyPrefix: prefix, timestamp, preferLotId: lot.id });
      appendLifecycleAudit(state, userId, 'DIAMOND_EXCHANGE', 'finance', exchangeId,
        { diamonds, coins, repaidDebt, policyId, txGroupId }, timestamp);
      return { exchangeId, diamonds, coins, repaidDebt };
    });
  }

  function recordWithdrawalHold(params: {
    userId: string;
    withdrawalId: string;
    diamondAmount: number;
    idempotencyKey?: string;
    timestamp?: number;
  }, hooks?: AtomicHooks) {
    const diamondAmount = assertPositiveSafeInt(params.diamondAmount);
    const now = params.timestamp ?? Date.now();
    const idempotencyKey = params.idempotencyKey ?? `withdraw:hold:${params.withdrawalId}`;
    const existing = findIdempotentEntry(idempotencyKey, {
      userId: params.userId,
      category: 'WITHDRAW_HOLD',
      referenceId: params.withdrawalId,
      deltas: { DIAMOND_AVAILABLE: -diamondAmount, DIAMOND_FROZEN: diamondAmount },
    });
    if (existing) return { idempotentReplay: true, entry: existing };

    return runAtomic([params.userId], txGroupId => {
      const before = readUserAccounts(state, params.userId);
      if (before.diamondAvailable < diamondAmount) throw new Error('WALLET_INSUFFICIENT_DIAMONDS');
      const allocs = allocateFromBucketFifo(params.userId, 'DIAMOND', diamondAmount, 'HOLD');
      const { entry } = postEntry({
        txGroupId,
        idempotencyKey,
        userId: params.userId,
        category: 'WITHDRAW_HOLD',
        balanceEffect: 'POSTED',
        currency: 'DIAMOND',
        deltas: { DIAMOND_AVAILABLE: -diamondAmount, DIAMOND_FROZEN: diamondAmount },
        referenceType: 'WITHDRAWAL',
        referenceId: params.withdrawalId,
        description: `Withdrawal hold ${params.withdrawalId}`,
        timestamp: now,
      });
      for (const alloc of allocs) {
        appendEdge({
          txGroupId,
          ledgerEntryId: entry.id,
          edgeType: 'WITHDRAW_HOLD',
          fromLotId: alloc.lot.id,
          targetType: 'WITHDRAWAL',
          targetId: params.withdrawalId,
          amount: alloc.amount,
          createdAt: now,
        });
      }
      return { idempotentReplay: false, entry };
    }, hooks);
  }

  function recordWithdrawalRelease(params: {
    userId: string;
    withdrawalId: string;
    idempotencyKey?: string;
    actorId?: string;
    timestamp?: number;
  }, hooks?: AtomicHooks) {
    const now = params.timestamp ?? Date.now();
    const idempotencyKey = params.idempotencyKey ?? `withdraw:release:${params.withdrawalId}`;
    const existing = findIdempotentEntry(idempotencyKey, {
      userId: params.userId,
      category: 'WITHDRAW_RELEASE',
      referenceId: params.withdrawalId,
    });
    if (existing) return { idempotentReplay: true, entry: existing };

    return runAtomic([params.userId], txGroupId => {
      const byLot = new Map<string, number>();
      for (const edge of state.assetAllocationEdges!) {
        if (edge.targetType !== 'WITHDRAWAL' || edge.targetId !== params.withdrawalId) continue;
        const cur = byLot.get(edge.fromLotId) ?? 0;
        if (edge.edgeType === 'WITHDRAW_HOLD') byLot.set(edge.fromLotId, cur + edge.amount);
        else if (edge.edgeType === 'WITHDRAW_RELEASE' || edge.edgeType === 'WITHDRAW_SETTLE') {
          byLot.set(edge.fromLotId, cur - edge.amount);
        }
      }
      let total = 0;
      const allocs: Array<{ lot: AssetLot; amount: number }> = [];
      for (const [lotId, amt] of byLot.entries()) {
        if (amt <= 0) continue;
        const lot = state.assetLots!.find(l => l.id === lotId);
        if (!lot) throw new Error(`LEDGER_LOT_NOT_FOUND:${lotId}`);
        lot.heldAmount -= amt;
        lot.remainingAmount += amt;
        allocs.push({ lot, amount: amt });
        total += amt;
      }
      if (total <= 0) throw new Error('LEDGER_NO_HELD_DIAMONDS');
      const { entry } = postEntry({
        txGroupId,
        idempotencyKey,
        userId: params.userId,
        category: 'WITHDRAW_RELEASE',
        balanceEffect: 'POSTED',
        currency: 'DIAMOND',
        deltas: { DIAMOND_FROZEN: -total, DIAMOND_AVAILABLE: total },
        referenceType: 'WITHDRAWAL',
        referenceId: params.withdrawalId,
        description: `Withdrawal rejected release ${params.withdrawalId}`,
        actorId: params.actorId,
        timestamp: now,
      });
      for (const alloc of allocs) {
        appendEdge({
          txGroupId,
          ledgerEntryId: entry.id,
          edgeType: 'WITHDRAW_RELEASE',
          fromLotId: alloc.lot.id,
          targetType: 'WITHDRAWAL',
          targetId: params.withdrawalId,
          amount: alloc.amount,
          createdAt: now,
        });
      }
      return { idempotentReplay: false, entry };
    }, hooks);
  }

  function recordWithdrawalSettle(params: {
    userId: string;
    withdrawalId: string;
    diamondAmount: number;
    fromFrozen?: boolean;
    description?: string;
    idempotencyKey?: string;
    actorId?: string;
    timestamp?: number;
  }, hooks?: AtomicHooks) {
    const diamondAmount = assertPositiveSafeInt(params.diamondAmount);
    const now = params.timestamp ?? Date.now();
    const idempotencyKey = params.idempotencyKey ?? `withdraw:settle:${params.withdrawalId}`;
    const existing = findIdempotentEntry(idempotencyKey, {
      userId: params.userId,
      category: 'WITHDRAW_SETTLE',
      referenceId: params.withdrawalId,
    });
    if (existing) return { idempotentReplay: true, entry: existing };

    return runAtomic([params.userId], txGroupId => {
      let allocs: Array<{ lot: AssetLot; amount: number }> = [];
      if (params.fromFrozen) {
        const byLot = new Map<string, number>();
        for (const edge of state.assetAllocationEdges!) {
          if (edge.targetType !== 'WITHDRAWAL' || edge.targetId !== params.withdrawalId) continue;
          const cur = byLot.get(edge.fromLotId) ?? 0;
          if (edge.edgeType === 'WITHDRAW_HOLD') byLot.set(edge.fromLotId, cur + edge.amount);
          else if (edge.edgeType === 'WITHDRAW_RELEASE' || edge.edgeType === 'WITHDRAW_SETTLE') {
            byLot.set(edge.fromLotId, cur - edge.amount);
          }
        }
        let total = 0;
        for (const [lotId, amt] of byLot.entries()) {
          if (amt <= 0) continue;
          const lot = state.assetLots!.find(l => l.id === lotId);
          if (!lot) throw new Error(`LEDGER_LOT_NOT_FOUND:${lotId}`);
          lot.heldAmount -= amt;
          allocs.push({ lot, amount: amt });
          total += amt;
        }
        if (total !== diamondAmount) throw new Error('LEDGER_HELD_DIAMOND_MISMATCH');
      } else {
        const before = readUserAccounts(state, params.userId);
        if (before.diamondAvailable < diamondAmount) throw new Error('WALLET_INSUFFICIENT_DIAMONDS');
        allocs = allocateFromBucketFifo(params.userId, 'DIAMOND', diamondAmount, 'CONSUME');
      }

      const { entry, accountsAfter } = postEntry({
        txGroupId,
        idempotencyKey,
        userId: params.userId,
        category: 'WITHDRAW_SETTLE',
        balanceEffect: 'POSTED',
        currency: 'DIAMOND',
        deltas: params.fromFrozen ? { DIAMOND_FROZEN: -diamondAmount } : { DIAMOND_AVAILABLE: -diamondAmount },
        referenceType: 'WITHDRAWAL',
        referenceId: params.withdrawalId,
        description: params.description ?? `Withdrawal approved ${params.withdrawalId}`,
        actorId: params.actorId,
        timestamp: now,
      });

      for (const alloc of allocs) {
        appendEdge({
          txGroupId,
          ledgerEntryId: entry.id,
          edgeType: 'WITHDRAW_SETTLE',
          fromLotId: alloc.lot.id,
          targetType: 'WITHDRAWAL',
          targetId: params.withdrawalId,
          amount: alloc.amount,
          createdAt: now,
        });
      }

      state.walletTransactions.unshift({
        id: `tx_wd_${randomUUID().slice(0, 12)}`,
        userId: params.userId,
        type: 'WITHDRAW',
        currency: 'DIAMOND',
        amount: -diamondAmount,
        balanceAfter: accountsAfter.diamondAvailable,
        referenceId: params.withdrawalId,
        timestamp: now,
        description: params.description ?? `提现通过 ${params.withdrawalId}`,
      });

      return { idempotentReplay: false, entry };
    }, hooks);
  }

  // Both postings and the decision share one rollback boundary and one durable write.
  function recordIncomeDecision(input: { id: string; lotId: string; purchaseId: string; userId: string;
    amount: number; recover: boolean; actorId: string; timestamp: number }, hooks: AtomicHooks) {
    const { id, lotId, purchaseId, userId, amount, recover, actorId, timestamp } = input;
    return runAtomic([userId], txGroupId => {
      const item = refundIncome(state).find(r => r.purchaseId === purchaseId && r.lot.id === lotId);
      if (!item || item.lot.userId !== userId || item.frozen !== amount || item.lot.heldAmount < amount ||
        (recover && (item.uncertain || item.pending || !amount))) throw Error('INCOME_UNAVAILABLE');
      if (!amount) return;
      item.lot.heldAmount -= amount;
      if (!recover) item.lot.remainingAmount += amount;
      const { entry } = postEntry({ txGroupId, idempotencyKey: 'income-decision:' + id,
        userId, category: 'ADMIN_ADJUST', balanceEffect: 'POSTED', currency: 'DIAMOND',
        deltas: { DIAMOND_AVAILABLE: recover ? 0 : amount, DIAMOND_FROZEN: -amount },
        referenceType: 'ADMIN_ACTION', referenceId: id, actorId, timestamp,
        description: recover ? 'Disputed income recovered' : 'Disputed income released' });
      appendEdge({ txGroupId, ledgerEntryId: entry.id, edgeType: recover ? 'ADMIN_DEDUCT' : 'HOLD_RELEASE',
        fromLotId: lotId, targetType: 'REFUND', targetId: purchaseId, amount, createdAt: timestamp });
    }, hooks);
  }

  function recordTradeRefund(input: {
    id: string; buyer: string; recipient: string; lotId: string; coins: number; diamonds: number; actorId: string;
  }, hooks: AtomicHooks) {
    const { id, buyer, recipient, lotId, coins, diamonds, actorId } = input;
    return runAtomic([buyer, recipient], () => {
      if (diamonds) {
        const lot = state.assetLots!.find(l => l.id === lotId && l.userId === recipient && l.assetType === 'DIAMOND');
        if (!lot || lot.remainingAmount < diamonds) throw Error('REFUND_SOURCE_UNAVAILABLE');
        recordAdminAdjust({ userId: recipient, diamondDelta: -diamonds, referenceId: id,
          actorId, idempotencyKey: id + ':reverse', reason: 'Income reversal', preferredDiamondLot: lotId }, { persist: false });
      }
      recordAdminAdjust({ userId: buyer, coinDelta: coins, referenceId: id,
        actorId, reason: 'Transaction refund' }, { persist: false });
    }, hooks);
  }

  function recordAdminAdjust(params: {
    preferredDiamondLot?: string;
    userId: string;
    coinDelta?: number;

    diamondDelta?: number;
    reason: string;
    referenceId?: string;
    idempotencyKey?: string;
    actorId?: string;
    timestamp?: number;
  }, hooks?: AtomicHooks) {
    const coinDelta = params.coinDelta ?? 0;
    const diamondDelta = params.diamondDelta ?? 0;
    if (!Number.isSafeInteger(coinDelta) || !Number.isSafeInteger(diamondDelta)) {
      throw new Error('LEDGER_AMOUNT_INVALID');
    }
    if (coinDelta === 0 && diamondDelta === 0) {
      throw new Error('LEDGER_AMOUNT_INVALID');
    }
    const now = params.timestamp ?? Date.now();

    const refId = params.referenceId ?? params.idempotencyKey ?? `adm_${randomUUID()}`;
    const idempotencyKey = params.idempotencyKey ?? `admin:adjust:${refId}`;
    const priorCoin = findIdempotentEntry(idempotencyKey + ':coin', {
      userId: params.userId, category: 'ADMIN_ADJUST', referenceId: refId,
    });
    const priorDiamond = findIdempotentEntry(idempotencyKey + ':diamond', {
      userId: params.userId, category: 'ADMIN_ADJUST', referenceId: refId,
    });
    if (priorCoin || priorDiamond) {
      const posted = priorCoin?.deltas;
      if ((posted?.COIN_AVAILABLE ?? 0) !== coinDelta ||
          (priorDiamond?.deltas.DIAMOND_AVAILABLE ?? 0) !== diamondDelta) throw Error('LEDGER_IDEMPOTENCY_CONFLICT');
      const repayEntry = state.assetLedgerEntries!.find(e => e.category === 'DEBT_REPAY' && e.txGroupId === priorCoin?.txGroupId) ?? null;
      return { coinEntry: priorCoin, diamondEntry: priorDiamond, repayEntry, repaidDebt: Math.abs(repayEntry?.deltas.RECOVERABLE_DEBT ?? 0) };
    }

    return runAtomic([params.userId], txGroupId => {
      const before = readUserAccounts(state, params.userId);
      // Pre-validate both coin & diamond before mutating either
      if (coinDelta < 0) {
        const deduct = -coinDelta;
        if (before.recoverableDebt > 0 || before.availableCoins < deduct) {
          throw new Error('金币余额不足');
        }
      }
      if (diamondDelta < 0 && before.diamondAvailable < -diamondDelta) {
        throw new Error('钻石余额不足');
      }

      let coinEntry: AssetLedgerEntry | null = null;
      let diamondEntry: AssetLedgerEntry | null = null;
      let repayEntry: AssetLedgerEntry | null = null;
      let repaidDebt = 0;

      if (coinDelta > 0) {
        const deltas: LedgerDeltas =
          { COIN_AVAILABLE: coinDelta };
        const posted = postEntry({
          txGroupId,
          idempotencyKey: `${idempotencyKey}:coin`,
          userId: params.userId,
          category: 'ADMIN_ADJUST',
          balanceEffect: 'POSTED',
          currency: 'COIN',
          deltas,
          referenceType: 'ADMIN_ACTION',
          referenceId: refId,
          description: params.reason,
          actorId: params.actorId,
          timestamp: now,
        });
        coinEntry = posted.entry;
        const lot = createLot({
          userId: params.userId,
          assetType: 'COIN',
          bucket: 'COIN', sourceType: 'ADMIN_COIN',
          sourceRefId: refId,
          originLedgerEntryId: coinEntry.id,
          initialAmount: coinDelta,
          createdAt: now,
        });
        const snap = toBalanceSnapshot(posted.accountsAfter);
        const adjustTx: WalletTransaction = {
          id: `tx_${randomUUID().slice(0, 12)}`,
          userId: params.userId,
          type: 'ADMIN_ADJUST',
          currency: 'COIN',
          amount: coinDelta,
          balanceAfter: snap.totalCoins,
          referenceId: refId,
          timestamp: now,
          description: params.reason,
        };
        state.walletTransactions.unshift(adjustTx);

        if (before.recoverableDebt > 0) {
          const repay = autoRepayDebtInternal({
            txGroupId,
            userId: params.userId,
            sourceRefId: refId,
            sourceLabel: `admin adjustment ${refId}`,
            idempotencyKeyPrefix: `${idempotencyKey}:coin`,
            actorId: params.actorId,
            timestamp: now,
            preferLotId: lot.id,
          });
          repayEntry = repay.repayEntry;
          repaidDebt = repay.repaidTotal;
          if (repaidDebt > 0) {
            adjustTx.repaidDebtAmount = repaidDebt;
            adjustTx.remainingDebtAfter = repay.remainingDebtAfter;
          }
        }
      } else if (coinDelta < 0) {
        const deduct = -coinDelta;
        const fromCoins = deduct;
        const coinAllocs = allocateFromBucketFifo(params.userId, 'COIN', fromCoins, 'CONSUME');

        const posted = postEntry({
          txGroupId,
          idempotencyKey: `${idempotencyKey}:coin`,
          userId: params.userId,
          category: 'ADMIN_ADJUST',
          balanceEffect: 'POSTED',
          currency: 'COIN',
          deltas: {
            ...(fromCoins > 0 ? { COIN_AVAILABLE: -fromCoins } : {}),
          },
          referenceType: 'ADMIN_ACTION',
          referenceId: refId,
          description: params.reason,
          actorId: params.actorId,
          timestamp: now,
        });
        coinEntry = posted.entry;
        for (const alloc of coinAllocs) {
          appendEdge({
            txGroupId,
            ledgerEntryId: coinEntry.id,
            edgeType: 'ADMIN_DEDUCT',
            fromLotId: alloc.lot.id,
            targetType: 'ADMIN_ADJUST',
            targetId: refId,
            amount: alloc.amount,
            createdAt: now,
          });
        }
        const snap = toBalanceSnapshot(posted.accountsAfter);
        state.walletTransactions.unshift({
          id: `tx_${randomUUID().slice(0, 12)}`,
          userId: params.userId,
          type: 'ADMIN_ADJUST',
          currency: 'COIN',
          amount: coinDelta,
          balanceAfter: snap.totalCoins,
          referenceId: refId,
          timestamp: now,
          description: params.reason,
        });
      }

      if (diamondDelta > 0) {
        const posted = postEntry({
          txGroupId,
          idempotencyKey: `${idempotencyKey}:diamond`,
          userId: params.userId,
          category: 'ADMIN_ADJUST',
          balanceEffect: 'POSTED',
          currency: 'DIAMOND',
          deltas: { DIAMOND_AVAILABLE: diamondDelta },
          referenceType: 'ADMIN_ACTION',
          referenceId: refId,
          description: params.reason,
          actorId: params.actorId,
          timestamp: now,
        });
        diamondEntry = posted.entry;
        createLot({
          userId: params.userId,
          assetType: 'DIAMOND',
          bucket: 'DIAMOND',
          sourceType: 'ADMIN_DIAMOND',
          sourceRefId: refId,
          originLedgerEntryId: diamondEntry.id,
          initialAmount: diamondDelta,
          createdAt: now,
        });
        state.walletTransactions.unshift({
          id: `tx_d_${randomUUID().slice(0, 12)}`,
          userId: params.userId,
          type: 'ADMIN_ADJUST',
          currency: 'DIAMOND',
          amount: diamondDelta,
          balanceAfter: posted.accountsAfter.diamondAvailable,
          referenceId: refId,
          timestamp: now,
          description: params.reason,
        });
      } else if (diamondDelta < 0) {
        const deduct = -diamondDelta;
        const allocs = allocateFromBucketFifo(params.userId, 'DIAMOND', deduct, 'CONSUME', params.preferredDiamondLot);
        const posted = postEntry({
          txGroupId,
          idempotencyKey: `${idempotencyKey}:diamond`,
          userId: params.userId,
          category: 'ADMIN_ADJUST',
          balanceEffect: 'POSTED',
          currency: 'DIAMOND',
          deltas: { DIAMOND_AVAILABLE: diamondDelta },
          referenceType: 'ADMIN_ACTION',
          referenceId: refId,
          description: params.reason,
          actorId: params.actorId,
          timestamp: now,
        });
        diamondEntry = posted.entry;
        for (const alloc of allocs) {
          appendEdge({
            txGroupId,
            ledgerEntryId: diamondEntry.id,
            edgeType: 'ADMIN_DEDUCT',
            fromLotId: alloc.lot.id,
            targetType: 'ADMIN_ADJUST',
            targetId: refId,
            amount: alloc.amount,
            createdAt: now,
          });
        }
        state.walletTransactions.unshift({
          id: `tx_d_${randomUUID().slice(0, 12)}`,
          userId: params.userId,
          type: 'ADMIN_ADJUST',
          currency: 'DIAMOND',
          amount: diamondDelta,
          balanceAfter: posted.accountsAfter.diamondAvailable,
          referenceId: refId,
          timestamp: now,
          description: params.reason,
        });
      }

      return { coinEntry, diamondEntry, repayEntry, repaidDebt };
    }, hooks);
  }

  function recordRegionClear(params: {
    userId: string;
    regionRequestId: string;
    targetCoins: number;
    actorId?: string;
    idempotencyKey?: string;
    timestamp?: number;
  }, hooks?: AtomicHooks) {
    const now = params.timestamp ?? Date.now();
    const idempotencyKey = params.idempotencyKey ?? `region:clear:${params.regionRequestId}`;

    return runAtomic([params.userId], txGroupId => {
      const before = readUserAccounts(state, params.userId);
      const entriesCreated: AssetLedgerEntry[] = [];

      const delta = assertNonNegativeSafeInt(params.targetCoins) - before.availableCoins;
      if (delta) {
        const allocs = delta < 0 ? allocateFromBucketFifo(params.userId, 'COIN', -delta, 'CONSUME') : [];
        const description = 'Region transfer';
        const { entry } = postEntry({ txGroupId, idempotencyKey: idempotencyKey + ':coin',
          userId: params.userId, category: 'REGION_CLEAR', balanceEffect: 'POSTED', currency: 'COIN',
          deltas: { COIN_AVAILABLE: delta }, referenceType: 'REGION_REQUEST', referenceId: params.regionRequestId,
          description, actorId: params.actorId, timestamp: now });
        entriesCreated.push(entry);
        if (delta > 0) createLot({ userId: params.userId, assetType: 'COIN', bucket: 'COIN',
          sourceType: 'REGION_TRANSFER', sourceRefId: params.regionRequestId, originLedgerEntryId: entry.id,
          initialAmount: delta, createdAt: now });
        for (const alloc of allocs) appendEdge({ txGroupId, ledgerEntryId: entry.id, edgeType: 'REGION_CLEAR',
          fromLotId: alloc.lot.id, targetType: 'REGION_TRANSFER', targetId: params.regionRequestId,
          amount: alloc.amount, createdAt: now });
        state.walletTransactions.unshift({ id: randomUUID(), userId: params.userId, type: 'REGION_CLEAR',
          currency: 'COIN', amount: delta, balanceAfter: params.targetCoins, referenceId: params.regionRequestId,
          timestamp: now, description });
      }

      if (before.diamondAvailable > 0) {
        const dAmount = before.diamondAvailable;
        const allocs = allocateFromBucketFifo(params.userId, 'DIAMOND', dAmount, 'CONSUME');
        const posted = postEntry({
          txGroupId,
          idempotencyKey: `${idempotencyKey}:diamond`,
          userId: params.userId,
          category: 'REGION_CLEAR',
          balanceEffect: 'POSTED',
          currency: 'DIAMOND',
          deltas: { DIAMOND_AVAILABLE: -dAmount },
          referenceType: 'REGION_REQUEST',
          referenceId: params.regionRequestId,
          description: 'Region transfer · diamonds cleared',
          actorId: params.actorId,
          timestamp: now,
        });
        entriesCreated.push(posted.entry);
        for (const alloc of allocs) {
          appendEdge({
            txGroupId,
            ledgerEntryId: posted.entry.id,
            edgeType: 'REGION_CLEAR',
            fromLotId: alloc.lot.id,
            targetType: 'REGION_TRANSFER',
            targetId: params.regionRequestId,
            amount: alloc.amount,
            createdAt: now,
          });
        }
        state.walletTransactions.unshift({
          id: randomUUID(),
          userId: params.userId,
          type: 'REGION_CLEAR',
          currency: 'DIAMOND',
          amount: -dAmount,
          balanceAfter: 0,
          referenceId: params.regionRequestId,
          timestamp: now,
          description: 'Region transfer · diamonds cleared',
        });
      }

      return { entries: entriesCreated };
    }, hooks);
  }

  function recordAccountForfeit(params: {
    userId: string;
    requestId: string;
    timestamp?: number;
  }, hooks?: AtomicHooks) {
    const now = params.timestamp ?? Date.now();
    const idempotencyKey = `account:forfeit:${params.requestId}`;

    return runAtomic([params.userId], txGroupId => {
      const before = readUserAccounts(state, params.userId);
      if (before.recoverableDebt > 0) throw new Error('DELETION_BLOCKED_BY_DEBT');

      if (before.frozenCoins || before.diamondFrozen) {
        throw new Error('DELETION_HELD_FUNDS');
      }

      const entriesCreated: AssetLedgerEntry[] = [];
      const totalCoins = before.availableCoins;
      if (totalCoins > 0) {
        const coinAllocs = allocateFromBucketFifo(params.userId, 'COIN', before.availableCoins, 'CONSUME');

        const posted = postEntry({
          txGroupId,
          idempotencyKey: `${idempotencyKey}:coin`,
          userId: params.userId,
          category: 'ACCOUNT_FORFEIT',
          balanceEffect: 'POSTED',
          currency: 'COIN',
          deltas: {
            ...(before.availableCoins > 0 ? { COIN_AVAILABLE: -before.availableCoins } : {}),
          },
          referenceType: 'ACCOUNT_DELETION',
          referenceId: params.requestId,
          description: 'Account closure forfeiture',
          actorId: params.userId,
          timestamp: now,
        });
        entriesCreated.push(posted.entry);
        for (const alloc of coinAllocs) {
          appendEdge({
            txGroupId,
            ledgerEntryId: posted.entry.id,
            edgeType: 'ACCOUNT_FORFEIT',
            fromLotId: alloc.lot.id,
            targetType: 'ACCOUNT_DELETION',
            targetId: params.requestId,
            amount: alloc.amount,
            createdAt: now,
          });
        }
        state.walletTransactions.unshift({
          id: `forfeit_${params.requestId}_COIN`,
          userId: params.userId,
          type: 'ACCOUNT_FORFEIT',
          currency: 'COIN',
          amount: -totalCoins,
          balanceAfter: 0,
          referenceId: params.requestId,
          timestamp: now,
          description: 'Account closure forfeiture',
        });
      }

      if (before.diamondAvailable > 0) {
        const dAmount = before.diamondAvailable;
        const allocs = allocateFromBucketFifo(params.userId, 'DIAMOND', dAmount, 'CONSUME');
        const posted = postEntry({
          txGroupId,
          idempotencyKey: `${idempotencyKey}:diamond`,
          userId: params.userId,
          category: 'ACCOUNT_FORFEIT',
          balanceEffect: 'POSTED',
          currency: 'DIAMOND',
          deltas: { DIAMOND_AVAILABLE: -dAmount },
          referenceType: 'ACCOUNT_DELETION',
          referenceId: params.requestId,
          description: 'Account closure forfeiture',
          actorId: params.userId,
          timestamp: now,
        });
        entriesCreated.push(posted.entry);
        for (const alloc of allocs) {
          appendEdge({
            txGroupId,
            ledgerEntryId: posted.entry.id,
            edgeType: 'ACCOUNT_FORFEIT',
            fromLotId: alloc.lot.id,
            targetType: 'ACCOUNT_DELETION',
            targetId: params.requestId,
            amount: alloc.amount,
            createdAt: now,
          });
        }
        state.walletTransactions.unshift({
          id: `forfeit_${params.requestId}_DIAMOND`,
          userId: params.userId,
          type: 'ACCOUNT_FORFEIT',
          currency: 'DIAMOND',
          amount: -dAmount,
          balanceAfter: 0,
          referenceId: params.requestId,
          timestamp: now,
          description: 'Account closure forfeiture',
        });
      }

      return { entries: entriesCreated };
    }, hooks);
  }

  return {
    repayOpeningDebt(userId: string, timestamp: number) {
      return runAtomic([userId], txGroupId => autoRepayDebtInternal({ userId, txGroupId,
        sourceLabel: 'opening balance', sourceRefId: 'v16', idempotencyKeyPrefix: 'migration:v16:' + userId,
        timestamp, actorId: 'system' }), { persist: false });
    },
    recordRecharge,
    recordOrderHold,
    recordOrderRelease,
    recordOrderComplete,
    recordGiftSend,
    recordRewardGrant,
    recordRewardClawback,
    recordRefundClawback,
    recordStoreRefundNotice,
    readExchange,
    recordExchange,
    recordWithdrawalHold,
    recordWithdrawalRelease,
    recordWithdrawalSettle,
    recordAdminAdjust,
    recordIncomeDecision,
    recordTradeRefund,
    recordRegionClear,
    recordAccountForfeit,
    readUserAccounts: (userId: string) => readUserAccounts(state, userId),
    verifyInvariants: (userId?: string) => verifyLedgerInvariants(state, userId),
  };
}

export type AssetLedgerService = ReturnType<typeof createAssetLedgerService>;

export type RefundTraceResult = {
  lookup: {
    input: string;
    matchedBy: 'RECHARGE_ORDER_ID' | 'TRANSACTION_ID' | 'REFUND_LEDGER_ENTRY_ID' | 'STORE_REFUND_EVENT_ID';
  };
  recharge: {
    rechargeOrderId: string;
    userId: string;
    username: string | null;
    transactionId: string | null;
    paymentMethod: RechargeOrder['paymentMethod'];
    amountUsd: number;
    coins: number;
    status: RechargeOrder['status'];
    originLotId: string | null;
    timestamp: number;
  };
  refundSummary: {
    mode: 'CLAWBACK' | 'MANUAL_REVIEW' | 'STORE_REFUND_ONLY' | 'NOT_REFUNDED';
    refundLedgerEntryId: string | null;
    storeRefundEvents: NonNullable<RechargeOrder['storeRefundEvents']>;
    reclaimedFromOriginLot: number;
    reclaimedFromOtherLots: number;
    debtCreated: number;
    debtRepaid: number;
    debtRemaining: number;
    debtObligations: Array<{
      id: string;
      principalAmount: number;
      repaidAmount: number;
      remainingAmount: number;
      status: DebtObligation['status'];
      createdAt: number;
      settledAt?: number;
    }>;
  };
  downstream: {
    heldOrders: Array<{
      orderId: string;
      status: string;
      orderTotalCoins: number;
      heldByOriginLotCoins: number;
      companionId: string;
      companionUserId: string | null;
    }>;
    orders: Array<{
      orderId: string;
      status: string;
      orderTotalCoins: number;
      fundedByOriginLotCoins: number;
      companionId: string;
      companionUserId: string | null;
      derivedDiamonds: number;
      diamondLotId: string | null;
      companionWithdrawals: Array<{
        withdrawalId: string;
        status: string;
        totalWithdrawalDiamonds: number;
        linkedMaxAffectedDiamonds: number;
      }>;
    }>;
    gifts: Array<{
      giftId: string;
      fundedByOriginLotCoins: number;
      recipientUserId: string | null;
      derivedDiamonds: number;
      diamondLotId: string | null;
      recipientWithdrawals: Array<{
        withdrawalId: string;
        status: string;
        totalWithdrawalDiamonds: number;
        linkedMaxAffectedDiamonds: number;
      }>;
    }>;
    linkedRewards: Array<{
      rewardLotId: string;
      rewardGrantRefId: string;
      initialCoins: number;
      remainingCoins: number;
      spentBreakdown: Array<{ targetType: AssetAllocationTargetType; targetId: string; edgeType: AssetAllocationEdgeType; amount: number }>;
    }>;
    otherOutflows: Array<{
      edgeId: string;
      edgeType: AssetAllocationEdgeType;
      targetType: AssetAllocationTargetType;
      targetId: string;
      amount: number;
      createdAt: number;
    }>;
  };
  graph: {
    nodes: Array<{ id: string; kind: string; label: string; amount: number }>;
    edges: Array<{ id: string; from: string; to: string; edgeType: AssetAllocationEdgeType; amount: number; derivedAmount?: number }>;
  };
  invariantCheck: {
    balanced: boolean;
    originInitialCoins: number;
    accountedCoins: number;
    breakdown: {
      remaining: number;
      held: number;
      spentOrders: number;
      spentGifts: number;
      reclaimed: number;
      debtRepaid: number;
      regionCleared: number;
      forfeited: number;
      adminDeducted: number;
    };
  };
};

export function buildRefundTrace(state: LedgerStateSlice, lookupInput: string): RefundTraceResult | null {
  const { entries, lots, edges, debts } = ensureLedgerCollections(state);
  const needle = lookupInput.trim();
  if (!needle) return null;

  let order: RechargeOrder | undefined;
  let matchedBy: RefundTraceResult['lookup']['matchedBy'] | null = null;

  order = state.rechargeOrders.find(r => r.id === needle);
  if (order) {
    matchedBy = 'RECHARGE_ORDER_ID';
  }
  if (!order) {
    order =
      state.rechargeOrders.find(r => r.transactionId === needle && (r.status === 'REFUNDED' || r.status === 'SUCCESS')) ??
      state.rechargeOrders.find(r => r.transactionId === needle);
    if (order) matchedBy = 'TRANSACTION_ID';
  }
  if (!order) {
    const entry = entries.find(
      e => e.id === needle && (e.category === 'REFUND_CLAWBACK' || e.category === 'STORE_REFUND_NOTICE'),
    );
    if (entry) {
      order = state.rechargeOrders.find(r => r.id === entry.referenceId);
      if (order) matchedBy = 'REFUND_LEDGER_ENTRY_ID';
    }
  }
  if (!order) {
    order = state.rechargeOrders.find(r =>
      (r.storeRefundEvents ?? []).some(ev => ev.eventId === needle || ev.ledgerId === needle),
    );
    if (order) matchedBy = 'STORE_REFUND_EVENT_ID';
  }
  if (!order || !matchedBy) return null;

  const user = state.users.find(u => u.id === order.userId);
  const originLot = lots.find(
    l => l.userId === order.userId && l.sourceType === 'RECHARGE' && l.sourceRefId === order.id,
  );

  const refundEntry = entries.find(e => e.category === 'REFUND_CLAWBACK' && e.referenceId === order.id) ?? null;
  const storeRefundEvents = order.storeRefundEvents ?? [];

  const mode: RefundTraceResult['refundSummary']['mode'] = refundEntry
    ? 'CLAWBACK'
    : state.auditLogs.some(a => a.action === 'REFUND_REVIEW_REQUIRED' && a.targetId === order.id) ? 'MANUAL_REVIEW'
    : storeRefundEvents.length > 0
      ? 'STORE_REFUND_ONLY'
      : 'NOT_REFUNDED';

  const reclaimEdges = refundEntry
    ? edges.filter(e => e.ledgerEntryId === refundEntry.id && e.edgeType === 'REFUND_RECLAIM')
    : [];
  let reclaimedFromOriginLot = 0;
  let reclaimedFromOtherLots = 0;
  for (const edge of reclaimEdges) {
    if (originLot && edge.fromLotId === originLot.id) reclaimedFromOriginLot += edge.amount;
    else reclaimedFromOtherLots += edge.amount;
  }

  const orderDebts = debts.filter(d => d.rechargeOrderId === order.id);
  const debtCreated = orderDebts.reduce((s, d) => s + d.principalAmount, 0);
  const debtRepaid = orderDebts.reduce((s, d) => s + d.repaidAmount, 0);
  const debtRemaining = orderDebts.reduce((s, d) => s + d.remainingAmount, 0);

  const originOutEdges = originLot ? edges.filter(e => e.fromLotId === originLot.id) : [];

  const nodesMap = new Map<string, { id: string; kind: string; label: string; amount: number }>();
  const graphEdges: RefundTraceResult['graph']['edges'] = [];
  const addNode = (id: string, kind: string, label: string, amount: number) => {
    if (!nodesMap.has(id)) nodesMap.set(id, { id, kind, label, amount });
  };

  addNode(order.id, 'RECHARGE', `充值单 ${order.id}`, order.coins);
  if (originLot) {
    addNode(originLot.id, 'COIN_LOT', `充值批次 ${originLot.id}`, originLot.initialAmount);
  }

  // Helper to collect withdrawals connected to a diamondLot
  const withdrawalsForDiamondLot = (diamondLotId: string | null, derivedDiamonds: number) => {
    if (!diamondLotId) return [];
    const wdEdges = edges.filter(
      e => e.fromLotId === diamondLotId && e.targetType === 'WITHDRAWAL',
    );
    const byWd = new Map<string, number>();
    for (const we of wdEdges) {
      // A settlement replaces its hold. A released hold is no longer exposure.
      if (we.edgeType === 'WITHDRAW_RELEASE') byWd.delete(we.targetId);
      else byWd.set(we.targetId, we.amount);
    }
    const result: Array<{
      withdrawalId: string;
      status: string;
      totalWithdrawalDiamonds: number;
      linkedMaxAffectedDiamonds: number;
    }> = [];
    for (const [wdId, takenFromLot] of byWd.entries()) {
      const wd = state.withdrawalRequests.find(w => w.id === wdId);
      const linkedMax = Math.min(takenFromLot, derivedDiamonds);
      result.push({
        withdrawalId: wdId,
        status: wd?.status ?? 'UNKNOWN',
        totalWithdrawalDiamonds: wd?.diamondAmount ?? takenFromLot,
        linkedMaxAffectedDiamonds: linkedMax,
      });
      addNode(wdId, 'WITHDRAWAL', `提现单 ${wdId}`, wd?.diamondAmount ?? takenFromLot);
      graphEdges.push({
        id: `wd_link_${diamondLotId}_${wdId}`,
        from: diamondLotId,
        to: wdId,
        edgeType: 'WITHDRAW_SETTLE',
        amount: linkedMax,
      });
    }
    return result;
  };

  // Active held orders funded by originLot
  const heldByOrder = new Map<string, number>();
  for (const edge of originOutEdges) {
    if (edge.targetType !== 'ORDER') continue;
    if (edge.edgeType === 'HOLD') heldByOrder.set(edge.targetId, (heldByOrder.get(edge.targetId) ?? 0) + edge.amount);
    else if (edge.edgeType === 'HOLD_RELEASE' || edge.edgeType === 'SPEND_ORDER') {
      heldByOrder.set(edge.targetId, (heldByOrder.get(edge.targetId) ?? 0) - edge.amount);
    }
  }
  const heldOrders: RefundTraceResult['downstream']['heldOrders'] = [];
  for (const [orderId, heldAmt] of heldByOrder.entries()) {
    if (heldAmt <= 0) continue;
    const ord = state.orders.find(o => o.id === orderId);
    const comp = ord ? state.companions.find(c => c.id === ord.companionId) : undefined;
    heldOrders.push({
      orderId,
      status: ord?.status ?? 'HELD',
      orderTotalCoins: ord?.totalPrice ?? heldAmt,
      heldByOriginLotCoins: heldAmt,
      companionId: ord?.companionId ?? '',
      companionUserId: comp?.userId ?? null,
    });
    addNode(orderId, 'HELD_ORDER', `冻结订单 ${orderId}`, ord?.totalPrice ?? heldAmt);
    if (originLot) {
      graphEdges.push({ id: `hold_${originLot.id}_${orderId}`, from: originLot.id, to: orderId, edgeType: 'HOLD', amount: heldAmt });
    }
  }

  // Completed orders funded by originLot
  const spentOrderMap = new Map<string, number>();
  for (const edge of originOutEdges) {
    if (edge.edgeType === 'SPEND_ORDER') {
      spentOrderMap.set(edge.targetId, (spentOrderMap.get(edge.targetId) ?? 0) + edge.amount);
      addNode(edge.targetId, 'ORDER', `消费订单 ${edge.targetId}`, edge.amount);
      graphEdges.push({ id: edge.id, from: edge.fromLotId, to: edge.targetId, edgeType: edge.edgeType, amount: edge.amount });
    }
  }
  const downstreamOrders: RefundTraceResult['downstream']['orders'] = [];
  for (const [orderId, fundedCoins] of spentOrderMap.entries()) {
    const ord = state.orders.find(o => o.id === orderId);
    const comp = ord ? state.companions.find(c => c.id === ord.companionId) : undefined;
    const mintEdges = originOutEdges.filter(e => e.edgeType === 'MINT_DIAMOND' && e.targetType === 'ORDER' && e.targetId === orderId);
    const derivedDiamonds = mintEdges.reduce((s, e) => s + (e.derivedAmount ?? 0), 0);
    const diamondLotId = mintEdges[0]?.toLotId ?? null;
    if (diamondLotId) {
      const dLot = lots.find(l => l.id === diamondLotId);
      addNode(diamondLotId, 'DIAMOND_LOT', `陪玩钻石批次 ${diamondLotId}`, dLot?.initialAmount ?? derivedDiamonds);
      for (const me of mintEdges) {
        graphEdges.push({
          id: me.id,
          from: orderId,
          to: diamondLotId,
          edgeType: 'MINT_DIAMOND',
          amount: me.amount,
          derivedAmount: me.derivedAmount,
        });
      }
    }
    downstreamOrders.push({
      orderId,
      status: ord?.status ?? 'COMPLETED',
      orderTotalCoins: ord?.totalPrice ?? fundedCoins,
      fundedByOriginLotCoins: fundedCoins,
      companionId: ord?.companionId ?? '',
      companionUserId: comp?.userId ?? null,
      derivedDiamonds,
      diamondLotId,
      companionWithdrawals: withdrawalsForDiamondLot(diamondLotId, derivedDiamonds),
    });
  }

  // Gifts funded by originLot
  const spentGiftMap = new Map<string, number>();
  for (const edge of originOutEdges) {
    if (edge.edgeType === 'SPEND_GIFT') {
      spentGiftMap.set(edge.targetId, (spentGiftMap.get(edge.targetId) ?? 0) + edge.amount);
      addNode(edge.targetId, 'GIFT', `送礼 ${edge.targetId}`, edge.amount);
      graphEdges.push({ id: edge.id, from: edge.fromLotId, to: edge.targetId, edgeType: edge.edgeType, amount: edge.amount });
    }
  }
  const downstreamGifts: RefundTraceResult['downstream']['gifts'] = [];
  for (const [giftId, fundedCoins] of spentGiftMap.entries()) {
    const mintEdges = originOutEdges.filter(e => e.edgeType === 'MINT_DIAMOND' && e.targetType === 'GIFT' && e.targetId === giftId);
    const derivedDiamonds = mintEdges.reduce((s, e) => s + (e.derivedAmount ?? 0), 0);
    const diamondLotId = mintEdges[0]?.toLotId ?? null;
    const dLot = diamondLotId ? lots.find(l => l.id === diamondLotId) : undefined;
    if (diamondLotId) {
      addNode(diamondLotId, 'DIAMOND_LOT', `收礼钻石批次 ${diamondLotId}`, dLot?.initialAmount ?? derivedDiamonds);
      for (const me of mintEdges) {
        graphEdges.push({
          id: me.id,
          from: giftId,
          to: diamondLotId,
          edgeType: 'MINT_DIAMOND',
          amount: me.amount,
          derivedAmount: me.derivedAmount,
        });
      }
    }
    downstreamGifts.push({
      giftId,
      fundedByOriginLotCoins: fundedCoins,
      recipientUserId: dLot?.userId ?? null,
      derivedDiamonds,
      diamondLotId,
      recipientWithdrawals: withdrawalsForDiamondLot(diamondLotId, derivedDiamonds),
    });
  }

  // Linked rewards triggered by this recharge
  const rewardLinks = originOutEdges.filter(e => e.edgeType === 'REWARD_LINK' && e.toLotId);
  const linkedRewards: RefundTraceResult['downstream']['linkedRewards'] = [];
  for (const link of rewardLinks) {
    const rLot = lots.find(l => l.id === link.toLotId);
    if (!rLot) continue;
    addNode(rLot.id, 'REWARD_LOT', `关联活动奖励 ${rLot.sourceRefId}`, rLot.initialAmount);
    graphEdges.push({ id: link.id, from: link.fromLotId, to: rLot.id, edgeType: 'REWARD_LINK', amount: link.amount });
    const rewardOut = edges.filter(e => e.fromLotId === rLot.id && TERMINAL_OUTFLOW_EDGE_TYPES.has(e.edgeType));
    linkedRewards.push({
      rewardLotId: rLot.id,
      rewardGrantRefId: rLot.sourceRefId,
      initialCoins: rLot.initialAmount,
      remainingCoins: rLot.remainingAmount,
      spentBreakdown: rewardOut.map(e => ({
        targetType: e.targetType,
        targetId: e.targetId,
        edgeType: e.edgeType,
        amount: e.amount,
      })),
    });
  }

  // Other terminal outflows from originLot (reclaim, debt repay, admin deduct, forfeit, region clear)
  const breakdown = {
    remaining: originLot?.remainingAmount ?? 0,
    held: originLot?.heldAmount ?? 0,
    spentOrders: 0,
    spentGifts: 0,
    reclaimed: 0,
    debtRepaid: 0,
    regionCleared: 0,
    forfeited: 0,
    adminDeducted: 0,
  };
  const otherOutflows: RefundTraceResult['downstream']['otherOutflows'] = [];
  for (const edge of originOutEdges) {
    if (edge.edgeType === 'SPEND_ORDER') breakdown.spentOrders += edge.amount;
    else if (edge.edgeType === 'SPEND_GIFT') breakdown.spentGifts += edge.amount;
    else if (edge.edgeType === 'REFUND_RECLAIM') {
      breakdown.reclaimed += edge.amount;
      otherOutflows.push({
        edgeId: edge.id,
        edgeType: edge.edgeType,
        targetType: edge.targetType,
        targetId: edge.targetId,
        amount: edge.amount,
        createdAt: edge.createdAt,
      });
    } else if (edge.edgeType === 'DEBT_REPAY') {
      breakdown.debtRepaid += edge.amount;
      otherOutflows.push({
        edgeId: edge.id,
        edgeType: edge.edgeType,
        targetType: edge.targetType,
        targetId: edge.targetId,
        amount: edge.amount,
        createdAt: edge.createdAt,
      });
    } else if (edge.edgeType === 'REGION_CLEAR') {
      breakdown.regionCleared += edge.amount;
      otherOutflows.push({
        edgeId: edge.id,
        edgeType: edge.edgeType,
        targetType: edge.targetType,
        targetId: edge.targetId,
        amount: edge.amount,
        createdAt: edge.createdAt,
      });
    } else if (edge.edgeType === 'ACCOUNT_FORFEIT') {
      breakdown.forfeited += edge.amount;
      otherOutflows.push({
        edgeId: edge.id,
        edgeType: edge.edgeType,
        targetType: edge.targetType,
        targetId: edge.targetId,
        amount: edge.amount,
        createdAt: edge.createdAt,
      });
    } else if (edge.edgeType === 'ADMIN_DEDUCT') {
      breakdown.adminDeducted += edge.amount;
      otherOutflows.push({
        edgeId: edge.id,
        edgeType: edge.edgeType,
        targetType: edge.targetType,
        targetId: edge.targetId,
        amount: edge.amount,
        createdAt: edge.createdAt,
      });
    }
  }

  const originInitialCoins = originLot?.initialAmount ?? order.coins;
  const accountedCoins =
    breakdown.remaining +
    breakdown.held +
    breakdown.spentOrders +
    breakdown.spentGifts +
    breakdown.reclaimed +
    breakdown.debtRepaid +
    breakdown.regionCleared +
    breakdown.forfeited +
    breakdown.adminDeducted;

  return {
    lookup: { input: needle, matchedBy },
    recharge: {
      rechargeOrderId: order.id,
      userId: order.userId,
      username: user?.username ?? null,
      transactionId: order.transactionId ?? null,
      paymentMethod: order.paymentMethod,
      amountUsd: order.amount,
      coins: order.coins,
      status: order.status,
      originLotId: originLot?.id ?? null,
      timestamp: order.timestamp,
    },
    refundSummary: {
      mode,
      refundLedgerEntryId: refundEntry?.id ?? null,
      storeRefundEvents,
      reclaimedFromOriginLot,
      reclaimedFromOtherLots,
      debtCreated,
      debtRepaid,
      debtRemaining,
      debtObligations: orderDebts.map(d => ({
        id: d.id,
        principalAmount: d.principalAmount,
        repaidAmount: d.repaidAmount,
        remainingAmount: d.remainingAmount,
        status: d.status,
        createdAt: d.createdAt,
        ...(d.settledAt !== undefined ? { settledAt: d.settledAt } : {}),
      })),
    },
    downstream: {
      heldOrders,
      orders: downstreamOrders,
      gifts: downstreamGifts,
      linkedRewards,
      otherOutflows,
    },
    graph: {
      nodes: [...nodesMap.values()],
      edges: graphEdges,
    },
    invariantCheck: {
      balanced: !!originLot && accountedCoins === originInitialCoins,
      originInitialCoins,
      accountedCoins,
      breakdown,
    },
  };
}
