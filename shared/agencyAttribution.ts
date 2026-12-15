import { z } from 'zod';
import { RegionSchema } from './regions.js';

/**
 * Order Attribution Snapshot & Weekly Commission Readiness Contract.
 *
 * Source of truth:
 * - Agency Center PRD v1.2 (§5.5, §5.6 decisions 07–17, §10 decisions 19–21)
 * - Joint Integration Spec v1.0 (§6–7, J06–J08)
 *
 * Scope boundary (Card 0):
 * - Defines ONLY the shared contract types, Zod schemas, constants, and pure helper
 *   predicates for Cards 10–12. Does NOT alter live order creation or settlement runtime code.
 * - Commission payouts/settlement execution belong to Cards 10–12 (Phase B/C).
 */

/** All commission periods and weekly settlements run in Riyadh time (UTC+3). */
export const AGENCY_SETTLEMENT_TIMEZONE = 'Asia/Riyadh' as const;
export const AGENCY_SETTLEMENT_UTC_OFFSET_HOURS = 3;
/** Monday 00:00 starts a new settlement week; Monday 04:00 starts previous-week calculation. */
export const AGENCY_WEEKLY_SETTLEMENT_RUN_HOUR_RIYADH = 4;

/** Default initial commission rate: 5% = 500 basis points (PRD §5.6 decision 08). */
export const AGENCY_COMMISSION_DEFAULT_RATE_BPS = 500;
export const AGENCY_COMMISSION_MIN_RATE_BPS = 0;
export const AGENCY_COMMISSION_MAX_RATE_BPS = 10_000;

/** YYYY-MM-DD representing a Riyadh calendar Monday (week start). */
export const AGENCY_WEEK_START_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export const AGENCY_COMMISSION_PERIODS = ['DAY', 'WEEK', 'MONTH', 'ALL'] as const;
export type AgencyCommissionPeriod = (typeof AGENCY_COMMISSION_PERIODS)[number];
export const AgencyCommissionPeriodSchema = z.enum(AGENCY_COMMISSION_PERIODS);

export const AGENCY_COMMISSION_SORT_FIELDS = ['INCOME', 'ACCEPTED_ORDERS', 'COMMISSION', 'JOINED_AT'] as const;
export type AgencyCommissionSortField = (typeof AGENCY_COMMISSION_SORT_FIELDS)[number];
export const AgencyCommissionSortFieldSchema = z.enum(AGENCY_COMMISSION_SORT_FIELDS);

export const AGENCY_WEEKLY_SETTLEMENT_STATUSES = ['ESTIMATED', 'PAID', 'SKIPPED_DISSOLVED'] as const;
export type AgencyWeeklySettlementStatus = (typeof AGENCY_WEEKLY_SETTLEMENT_STATUSES)[number];
export const AgencyWeeklySettlementStatusSchema = z.enum(AGENCY_WEEKLY_SETTLEMENT_STATUSES);

export const AGENCY_LIFECYCLE_STATUSES = ['ACTIVE', 'DISSOLVED'] as const;
export type AgencyLifecycleStatus = (typeof AGENCY_LIFECYCLE_STATUSES)[number];
export const AgencyLifecycleStatusSchema = z.enum(AGENCY_LIFECYCLE_STATUSES);

/**
 * Immutable attribution snapshot recorded when an order settles (PRD §5.6 decision 12, Joint Spec §6.2 & §7.1).
 *
 * Key invariants:
 * - Attribution is determined by membership at `settledAt` (`[joinedAt, leftAt)`), NOT `acceptedAt`.
 * - `isOwnerOrder` is frozen at `settledAt` so a later owner transfer never alters historical
 *   commissionable base (Joint Spec §7.1).
 * - Gift income is excluded from service commission (PRD §5.6 decision 10).
 * - Owner's own service orders are excluded from commission (PRD §5.6 decision 11).
 * - Missing `settledAt` must never fall back to `updatedAt` (Player PRD §10).
 */
export const OrderAgencyAttributionSnapshotSchema = z.object({
  orderId: z.string().min(1),
  playerId: z.string().min(1),
  playerUserId: z.string().min(1),
  region: RegionSchema,
  /** Exact order settlement timestamp in epoch milliseconds. */
  settledAt: z.number().int().positive(),
  /** Dedupe key referencing the confirmed settlement ledger entry (Joint Spec §6.1). */
  settlementLedgerEntryId: z.string().min(1),
  /** Active agency at `settledAt`, or null if the player was not in an agency when settled. */
  agencyId: z.string().min(1).nullable(),
  /** Active membership interval at `settledAt`, or null if unaffiliated. */
  membershipId: z.string().min(1).nullable(),
  /** True iff `playerUserId` was the agency owner at `settledAt`. */
  isOwnerOrder: z.boolean(),
  /** Confirmed net service Diamonds for this order (excludes gifts; net after partial refunds). */
  netServiceDiamonds: z.number().nonnegative(),
  /** Effective commission rate in basis points (e.g. 500 = 5.00%) for `settlementWeekStartDate`, or null when unaffiliated. */
  effectiveCommissionRateBps: z.number().int().min(AGENCY_COMMISSION_MIN_RATE_BPS).max(AGENCY_COMMISSION_MAX_RATE_BPS).nullable(),
  /** True iff `agencyId !== null && !isOwnerOrder && netServiceDiamonds > 0`. */
  commissionable: z.boolean(),
  /** Riyadh (UTC+3) Monday date (`YYYY-MM-DD`) of the settlement week containing `settledAt`. */
  settlementWeekStartDate: z.string().regex(AGENCY_WEEK_START_DATE_PATTERN),
  timeZone: z.literal(AGENCY_SETTLEMENT_TIMEZONE),
}).superRefine((value, ctx) => {
  if (value.agencyId === null) {
    if (value.membershipId !== null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['membershipId'],
        message: 'membershipId must be null when agencyId is null',
      });
    }
    if (value.isOwnerOrder) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['isOwnerOrder'],
        message: 'isOwnerOrder must be false when agencyId is null',
      });
    }
    if (value.commissionable) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['commissionable'],
        message: 'Unaffiliated orders cannot be commissionable',
      });
    }
  } else {
    if (value.membershipId === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['membershipId'],
        message: 'membershipId is required when agencyId is set',
      });
    }
    if (value.isOwnerOrder && value.commissionable) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['commissionable'],
        message: 'Owner self-orders are excluded from commission (PRD decision 11)',
      });
    }
  }
});
export type OrderAgencyAttributionSnapshot = z.infer<typeof OrderAgencyAttributionSnapshotSchema>;

/**
 * Shared time-range query contract for `GET /api/agencies/:agencyId/commission`
 * and `GET /api/player/me/performance` (Joint Spec §7.2).
 * Intervals are half-open `[from, to)` and share one server-generated `asOf` cutoff.
 */
export const AgencyPeriodQuerySchema = z.object({
  period: AgencyCommissionPeriodSchema.default('WEEK'),
  /** Inclusive start timestamp (epoch ms). Required for historical DAY/WEEK/MONTH windows. */
  from: z.number().int().nonnegative().optional(),
  /** Exclusive end timestamp (epoch ms). Must be strictly greater than `from` when both are set. */
  to: z.number().int().positive().optional(),
  timeZone: z.literal(AGENCY_SETTLEMENT_TIMEZONE).default(AGENCY_SETTLEMENT_TIMEZONE),
}).superRefine((value, ctx) => {
  if (value.from !== undefined && value.to !== undefined && value.to <= value.from) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['to'],
      message: '`to` must be strictly greater than `from` (half-open interval [from, to))',
    });
  }
});
export type AgencyPeriodQuery = z.infer<typeof AgencyPeriodQuerySchema>;

/**
 * Per-member performance row returned inside the owner's Commission view (PRD §5.5.3, Joint Spec §7.2).
 * Strict J08 boundary: NEVER includes customer lists, customer profiles, review appeals,
 * or private wallet transactions.
 */
export const AgencyMemberPerformanceSchema = z.object({
  userId: z.string().min(1),
  nickname: z.string().min(1),
  avatarUrl: z.string().nullable(),
  membershipId: z.string().min(1),
  isOwner: z.boolean(),
  leftAgency: z.boolean(),
  joinedAt: z.number().int().nonnegative(),
  leftAt: z.number().int().nonnegative().nullable(),
  acceptedOrders: z.number().int().nonnegative(),
  settledOrders: z.number().int().nonnegative(),
  cancelledOrders: z.number().int().nonnegative(),
  serviceIncomeDiamonds: z.number().nonnegative(),
  giftIncomeDiamonds: z.number().nonnegative(),
  commissionableIncomeDiamonds: z.number().nonnegative(),
  effectiveCommissionRateBps: z.number().int().min(AGENCY_COMMISSION_MIN_RATE_BPS).max(AGENCY_COMMISSION_MAX_RATE_BPS),
  estimatedCommissionDiamonds: z.number().nonnegative(),
}).strict();
export type AgencyMemberPerformance = z.infer<typeof AgencyMemberPerformanceSchema>;

/** Weekly settlement record for idempotent payout & reconciliation (PRD §5.6 & §10, J07). */
export const AgencyWeeklySettlementRecordSchema = z.object({
  settlementId: z.string().min(1),
  agencyId: z.string().min(1),
  region: RegionSchema,
  weekStartDate: z.string().regex(AGENCY_WEEK_START_DATE_PATTERN),
  agencyStatusAtSettlement: AgencyLifecycleStatusSchema,
  /** Active owner at commission settlement time (null if dissolved — no payout, PRD decision 21). */
  payeeOwnerUserId: z.string().min(1).nullable(),
  commissionableDiamonds: z.number().nonnegative(),
  rateBps: z.number().int().min(AGENCY_COMMISSION_MIN_RATE_BPS).max(AGENCY_COMMISSION_MAX_RATE_BPS),
  /** Raw week commission (`commissionableDiamonds * rateBps / 10000`). */
  calculatedDiamonds: z.number().nonnegative(),
  carryInDiamonds: z.number().nonnegative(),
  /** Whole Diamonds credited after weekly floor rounding (PRD decision 17). */
  paidDiamonds: z.number().int().nonnegative(),
  /** Fractional remainder carried forward to next week (`>= 0 && < 1`). */
  carryOutDiamonds: z.number().nonnegative().lt(1),
  status: AgencyWeeklySettlementStatusSchema,
  /** Populated only after wallet ledger confirms credit (`status === 'PAID'`). */
  walletLedgerEntryId: z.string().min(1).nullable(),
  settledAt: z.number().int().positive().nullable(),
}).superRefine((value, ctx) => {
  if (value.agencyStatusAtSettlement === 'DISSOLVED') {
    if (value.status === 'PAID' || value.paidDiamonds > 0 || value.walletLedgerEntryId !== null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['status'],
        message: 'Dissolved agencies must not issue commission payouts (PRD decision 21)',
      });
    }
  }
  if (value.status === 'PAID' && (value.payeeOwnerUserId === null || value.walletLedgerEntryId === null)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['walletLedgerEntryId'],
      message: 'PAID settlements require both payeeOwnerUserId and walletLedgerEntryId',
    });
  }
});
export type AgencyWeeklySettlementRecord = z.infer<typeof AgencyWeeklySettlementRecordSchema>;

/** Summary payload for `GET /api/agencies/:agencyId/commission` (Joint Spec §7.2). */
export const AgencyCommissionSummarySchema = z.object({
  agencyId: z.string().min(1),
  period: AgencyCommissionPeriodSchema,
  from: z.number().int().nonnegative(),
  to: z.number().int().positive(),
  asOf: z.number().int().nonnegative(),
  timeZone: z.literal(AGENCY_SETTLEMENT_TIMEZONE),
  acceptedOrders: z.number().int().nonnegative(),
  settledOrders: z.number().int().nonnegative(),
  activePlayers: z.number().int().nonnegative(),
  teamServiceIncomeDiamonds: z.number().nonnegative(),
  teamGiftIncomeDiamonds: z.number().nonnegative(),
  commissionableIncomeDiamonds: z.number().nonnegative(),
  effectiveCommissionRateBps: z.number().int().min(AGENCY_COMMISSION_MIN_RATE_BPS).max(AGENCY_COMMISSION_MAX_RATE_BPS),
  estimatedCommissionDiamonds: z.number().nonnegative(),
  paidCommissionDiamonds: z.number().int().nonnegative(),
  carryOutDiamonds: z.number().nonnegative(),
  settlementStatus: AgencyWeeklySettlementStatusSchema.nullable(),
  members: z.array(AgencyMemberPerformanceSchema),
  nextCursor: z.string().nullable(),
}).strict();
export type AgencyCommissionSummary = z.infer<typeof AgencyCommissionSummarySchema>;

/**
 * Pure interval membership helper (Joint Spec §6.2 J06):
 * `joinedAt` is inclusive, `leftAt` is exclusive -> `[joinedAt, leftAt)`.
 */
export function isSettledInMembershipInterval(
  settledAt: number,
  joinedAt: number,
  leftAt: number | null,
): boolean {
  if (!Number.isFinite(settledAt) || !Number.isFinite(joinedAt)) return false;
  if (settledAt < joinedAt) return false;
  if (leftAt !== null && settledAt >= leftAt) return false;
  return true;
}

/**
 * Pure attribution classifier helper (PRD §5.6 decisions 10–12, Joint Spec §6.2 & §7.1).
 */
export function isOrderCommissionable(snapshot: {
  agencyId: string | null;
  isOwnerOrder: boolean;
  netServiceDiamonds: number;
}): boolean {
  return snapshot.agencyId !== null && !snapshot.isOwnerOrder && snapshot.netServiceDiamonds > 0;
}

export const AGENCY_ATTRIBUTION_API_ROUTES = {
  agencyCommission: { method: 'GET', path: '/api/agencies/:agencyId/commission', requiresIdempotencyKey: false },
  memberPerformance: {
    method: 'GET',
    path: '/api/agencies/:agencyId/commission/members/:userId',
    requiresIdempotencyKey: false,
  },
  playerPerformance: { method: 'GET', path: '/api/player/me/performance', requiresIdempotencyKey: false },
} as const;
