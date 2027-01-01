export type LedgerAccount =
  | 'COIN_AVAILABLE' | 'COIN_FROZEN'
  | 'PURCHASED_AVAILABLE'
  | 'GIFTED_AVAILABLE'
  | 'COIN_FROZEN_PURCHASED'
  | 'COIN_FROZEN_GIFTED'
  | 'RECOVERABLE_DEBT'
  | 'DIAMOND_AVAILABLE'
  | 'DIAMOND_FROZEN';

export const LEDGER_ACCOUNTS: readonly LedgerAccount[] = [
  'COIN_AVAILABLE', 'COIN_FROZEN',
  'RECOVERABLE_DEBT',
  'DIAMOND_AVAILABLE',
  'DIAMOND_FROZEN',
] as const;

export type LedgerCategory =
  | 'RECHARGE'
  | 'DEBT_REPAY'
  | 'ORDER_HOLD'
  | 'ORDER_RELEASE'
  | 'ORDER_PAY'
  | 'ORDER_INCOME'
  | 'GIFT_SEND'
  | 'GIFT_INCOME'
  | 'REWARD_GRANT'
  | 'REWARD_CLAWBACK'
  | 'REFUND_CLAWBACK'
  | 'STORE_REFUND_NOTICE'
  | 'REFUND_INCOME_HOLD'
  | 'WITHDRAW_HOLD'
  | 'WITHDRAW_RELEASE'
  | 'WITHDRAW_SETTLE'
  | 'ADMIN_ADJUST'
  | 'REGION_CLEAR'
  | 'ACCOUNT_FORFEIT'
  | 'OPENING_MIGRATION';

export type LedgerEntryCategory = LedgerCategory | 'EXCHANGE';
export const LEDGER_CATEGORIES: readonly LedgerEntryCategory[] = [
  'RECHARGE',
  'DEBT_REPAY',
  'ORDER_HOLD',
  'ORDER_RELEASE',
  'ORDER_PAY',
  'ORDER_INCOME',
  'GIFT_SEND',
  'GIFT_INCOME',
  'REWARD_GRANT',
  'REWARD_CLAWBACK',
  'REFUND_CLAWBACK',
  'STORE_REFUND_NOTICE',
  'EXCHANGE',
  'REFUND_INCOME_HOLD',
  'WITHDRAW_HOLD',
  'WITHDRAW_RELEASE',
  'WITHDRAW_SETTLE',
  'ADMIN_ADJUST',
  'REGION_CLEAR',
  'ACCOUNT_FORFEIT',
  'OPENING_MIGRATION',
] as const;

export type LedgerReferenceType =
  | 'EXCHANGE'
  | 'RECHARGE'
  | 'ORDER'
  | 'GIFT'
  | 'REWARD'
  | 'REFUND'
  | 'DEBT'
  | 'WITHDRAWAL'
  | 'REGION_REQUEST'
  | 'ACCOUNT_DELETION'
  | 'ADMIN_ACTION'
  | 'MIGRATION';

export type LedgerDeltas = {
  COIN_AVAILABLE?: number; COIN_FROZEN?: number;
  PURCHASED_AVAILABLE?: number;
  GIFTED_AVAILABLE?: number;
  COIN_FROZEN_PURCHASED?: number;
  COIN_FROZEN_GIFTED?: number;
  RECOVERABLE_DEBT?: number;
  DIAMOND_AVAILABLE?: number;
  DIAMOND_FROZEN?: number;
};

export type LedgerBalanceSnapshot = {
  availableCoins?: number; frozenCoins?: number;
  purchasedAvailable?: number;
  giftedAvailable?: number;
  frozenPurchased?: number;
  frozenGifted?: number;
  recoverableDebt: number;
  diamondAvailable: number;
  diamondFrozen: number;
  purchasedCoins?: number;
  totalCoins: number;
};

export type AssetLedgerEntry = {
  id: string;
  seq: number;
  txGroupId: string;
  idempotencyKey: string;
  userId: string;
  category: LedgerEntryCategory;
  balanceEffect: 'POSTED' | 'NONE';
  currency: 'COIN' | 'DIAMOND';
  deltas: LedgerDeltas;
  snapshotsAfter: LedgerBalanceSnapshot;
  referenceType: LedgerReferenceType;
  referenceId: string;
  reversalOfEntryId?: string;
  description: string;
  actorId?: string;
  timestamp: number;
};

export type AssetLotSourceType =
  | 'EXCHANGE'
  | 'RECHARGE'
  | 'REWARD_GRANT'
  | 'VOUCHER'
  | 'ADMIN_COIN' | 'REGION_TRANSFER'
  | 'ADMIN_PURCHASED'
  | 'ADMIN_GIFTED'
  | 'ADMIN_DIAMOND'
  | 'ORDER_INCOME'
  | 'GIFT_INCOME'
  | 'OPENING_MIGRATION';

export type AssetLot = {
  id: string;
  seq: number;
  userId: string;
  assetType: 'COIN' | 'DIAMOND';
  bucket: 'COIN' | 'PURCHASED' | 'GIFTED' | 'DIAMOND';
  sourceType: AssetLotSourceType;
  sourceRefId: string;
  originLedgerEntryId: string;
  initialAmount: number;
  remainingAmount: number;
  heldAmount: number;
  createdAt: number;
  refundedAt?: number;
};

export type AssetAllocationEdgeType =
  | 'EXCHANGE'
  | 'HOLD'
  | 'HOLD_RELEASE'
  | 'SPEND_ORDER'
  | 'SPEND_GIFT'
  | 'MINT_DIAMOND'
  | 'REWARD_LINK'
  | 'WITHDRAW_HOLD'
  | 'WITHDRAW_RELEASE'
  | 'WITHDRAW_SETTLE'
  | 'REFUND_RECLAIM'
  | 'REFUND_EXPOSURE'
  | 'DEBT_REPAY'
  | 'REWARD_CLAWBACK'
  | 'REGION_CLEAR'
  | 'ACCOUNT_FORFEIT'
  | 'ADMIN_DEDUCT';

export type AssetAllocationTargetType =
  | 'EXCHANGE'
  | 'ORDER'
  | 'GIFT'
  | 'REWARD'
  | 'WITHDRAWAL'
  | 'DEBT'
  | 'REFUND'
  | 'REGION_TRANSFER'
  | 'ACCOUNT_DELETION'
  | 'ADMIN_ADJUST';

export type AssetAllocationEdge = {
  id: string;
  seq: number;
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
};

export type DebtObligationStatus = 'OPEN' | 'PARTIALLY_REPAID' | 'SETTLED';

export type DebtObligation = {
  id: string;
  userId: string;
  originRefundEntryId: string;
  rechargeOrderId: string;
  originLotId: string;
  principalAmount: number;
  repaidAmount: number;
  remainingAmount: number;
  status: DebtObligationStatus;
  createdAt: number;
  settledAt?: number;
};

export type LedgerInvariantViolation = {
  invariant: string;
  entityId: string;
  expected: unknown;
  actual: unknown;
};

export type LedgerInvariantReport = {
  balanced: boolean;
  checkedUsers: number;
  checkedEntries: number;
  checkedLots: number;
  checkedDebts: number;
  violations: LedgerInvariantViolation[];
};
