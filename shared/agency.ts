import { z } from 'zod';
import { RegionSchema, type Region } from './regions.js';
import {
  AGENCY_COMMISSION_MAX_RATE_BPS,
  AGENCY_COMMISSION_MIN_RATE_BPS,
  AgencyLifecycleStatusSchema,
} from './agencyAttribution.js';
import {
  PLAYER_IMAGE_MAX_BYTES,
  PLAYER_IMAGE_MIMES,
  PlayerApplicationTypeSchema,
} from './playerApplications.js';

/**
 * Agency Center & Shared Integration Contract (Card 0).
 *
 * Source of truth:
 * - Agency Center PRD v1.2 (§5.1–5.8, §7, §10)
 * - Player Center PRD v1.0 (§5.1–5.4)
 * - Joint Integration Spec v1.0 (§1–8, J01–J08)
 *
 * Conventions aligned with the rest of `shared/`:
 * - Timestamps are epoch milliseconds (`number`).
 * - IDs are opaque non-empty strings; `publicId` is a unique 6-digit numeric string assigned upon creation approval.
 * - Mutable resources carry `version` (positive integer) and server-computed `allowedActions`;
 *   every state-changing request carries `expectedVersion` and `Idempotency-Key` header.
 * - Transfer of ownership and agency dissolution are admin-backend-only in v1.
 * - Active agency members (and owners) are blocked from region transfer until they leave (`REGION_AGENCY_MEMBERSHIP_ACTIVE`).
 */

// ---------------------------------------------------------------------------
// Constants & Limits
// ---------------------------------------------------------------------------

export const AGENCY_IDEMPOTENCY_HEADER = 'Idempotency-Key' as const;

export const AGENCY_NAME_MIN = 2;
export const AGENCY_NAME_MAX = 30;
export const AGENCY_INTRO_MIN = 0;
export const AGENCY_INTRO_MAX = 300;
/** Supplementary leave note, optional appeal note, and rejection/ruling reason cap. */
export const AGENCY_NOTE_MAX = 300;
export const AGENCY_REJECTION_REASON_MIN = 1;
export const AGENCY_REJECTION_REASON_MAX = AGENCY_NOTE_MAX;
export const AGENCY_SEARCH_QUERY_MAX = 64;

export const AGENCY_COVER_MIMES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type AgencyCoverMime = (typeof AGENCY_COVER_MIMES)[number];
export const AGENCY_COVER_MAX_BYTES = 5 * 1024 * 1024;

/** The agency ID users see and share: six numeric digits assigned on creation approval. */
export const AGENCY_PUBLIC_ID_PATTERN = /^\d{6}$/;

export const AGENCY_JOIN_REQUEST_TTL_DAYS = 7;
export const AGENCY_JOIN_REQUEST_TTL_MS = AGENCY_JOIN_REQUEST_TTL_DAYS * 24 * 60 * 60 * 1000;

export const AGENCY_INVITATION_TTL_DAYS = 7;
export const AGENCY_INVITATION_TTL_MS = AGENCY_INVITATION_TTL_DAYS * 24 * 60 * 60 * 1000;

/** PRD §5.4 rule 03: unanswered by owner for 72h -> auto-escalates to platform (does NOT auto-approve). */
export const AGENCY_LEAVE_OWNER_TIMEOUT_HOURS = 72;
export const AGENCY_LEAVE_OWNER_TIMEOUT_MS = AGENCY_LEAVE_OWNER_TIMEOUT_HOURS * 60 * 60 * 1000;

/** PRD §5.4 rule 01: voluntary leave default cooldown 7 days (configurable in admin). */
export const AGENCY_LEAVE_COOLDOWN_DEFAULT_DAYS = 7;
export const AGENCY_LEAVE_COOLDOWN_MIN_DAYS = 0;
export const AGENCY_LEAVE_COOLDOWN_MAX_DAYS = 90;

// ---------------------------------------------------------------------------
// Upload Purpose Contract (defined here; backend upload runtime unchanged in Card 0)
// ---------------------------------------------------------------------------

export const AGENCY_UPLOAD_PURPOSES = ['agency_cover'] as const;
export type AgencyUploadPurpose = (typeof AGENCY_UPLOAD_PURPOSES)[number];
export const AgencyUploadPurposeSchema = z.enum(AGENCY_UPLOAD_PURPOSES);

/**
 * Signed upload purpose specs for upcoming cards (Cards 2 & 4).
 * The voice greeting is not an image purpose; it has its own (`player_voice`, see `voiceGreeting.ts`).
 */
export const AGENCY_AND_PLAYER_UPLOAD_SPECS = {
  agency_cover: {
    purpose: 'agency_cover',
    mimes: AGENCY_COVER_MIMES,
    maxBytes: AGENCY_COVER_MAX_BYTES,
    visibility: 'public',
  },
  player_cover: {
    purpose: 'player_cover',
    mimes: PLAYER_IMAGE_MIMES,
    maxBytes: PLAYER_IMAGE_MAX_BYTES,
    visibility: 'public',
  },
  player_game_screenshot: {
    purpose: 'player_game_screenshot',
    mimes: PLAYER_IMAGE_MIMES,
    maxBytes: PLAYER_IMAGE_MAX_BYTES,
    /** PC-35 & J08: private verification evidence; never served via permanent public URLs. */
    visibility: 'private_review_only',
  },
} as const;

// ---------------------------------------------------------------------------
// Core Enums & Primitives
// ---------------------------------------------------------------------------

/** Agency identity. Independent from platform identity (User / Player). */
export const AGENCY_ROLES = ['NONE', 'MEMBER', 'OWNER'] as const;
export type AgencyRole = (typeof AGENCY_ROLES)[number];
export const AgencyRoleSchema = z.enum(AGENCY_ROLES);

export const AGENCY_PLATFORM_ROLES = ['USER', 'PLAYER'] as const;
export type AgencyPlatformRole = (typeof AGENCY_PLATFORM_ROLES)[number];
export const AgencyPlatformRoleSchema = z.enum(AGENCY_PLATFORM_ROLES);

export const AGENCY_REVIEW_SOURCES = ['OWNER', 'PLATFORM'] as const;
export type AgencyReviewSource = (typeof AGENCY_REVIEW_SOURCES)[number];
export const AgencyReviewSourceSchema = z.enum(AGENCY_REVIEW_SOURCES);

export const AGENCY_DECISION_ACTIONS = ['APPROVE', 'REJECT'] as const;
export type AgencyDecisionAction = (typeof AGENCY_DECISION_ACTIONS)[number];
export const AgencyDecisionActionSchema = z.enum(AGENCY_DECISION_ACTIONS);

export const AGENCY_APPLICATION_STATUSES = [
  'PENDING_REVIEW',
  'APPROVED',
  'REJECTED',
  'WITHDRAWN',
  'EXPIRED',
] as const;
export type AgencyApplicationStatus = (typeof AGENCY_APPLICATION_STATUSES)[number];
export const AgencyApplicationStatusSchema = z.enum(AGENCY_APPLICATION_STATUSES);

export const AGENCY_INVITATION_STATUSES = [
  'PENDING',
  'ACCEPTED',
  'DECLINED',
  'EXPIRED',
  'REVOKED',
  'INVALID',
] as const;
export type AgencyInvitationStatus = (typeof AGENCY_INVITATION_STATUSES)[number];
export const AgencyInvitationStatusSchema = z.enum(AGENCY_INVITATION_STATUSES);

export const AGENCY_INVITATION_ACTIONS = ['ACCEPT', 'DECLINE', 'REVOKE'] as const;
export type AgencyInvitationAction = (typeof AGENCY_INVITATION_ACTIONS)[number];
export const AgencyInvitationActionSchema = z.enum(AGENCY_INVITATION_ACTIONS);

/** Canonical exit reasons (REPORT.md item #1 resolved). */
export const AGENCY_LEAVE_REASONS = ['NO_TIME', 'JOIN_ANOTHER', 'MANAGEMENT', 'OTHER'] as const;
export type AgencyLeaveReason = (typeof AGENCY_LEAVE_REASONS)[number];
export const AgencyLeaveReasonSchema = z.enum(AGENCY_LEAVE_REASONS);

/** How a membership ended (determines whether leave cooldown applies). */
export const AGENCY_LEAVE_METHODS = [
  'VOLUNTARY_APPROVED',
  'VOLUNTARY_PLATFORM_RULING',
  'OWNER_REMOVED',
  'ACCOUNT_DELETED',
  'AGENCY_DISSOLVED',
] as const;
export type AgencyLeaveMethod = (typeof AGENCY_LEAVE_METHODS)[number];
export const AgencyLeaveMethodSchema = z.enum(AGENCY_LEAVE_METHODS);

/**
 * Exit state machine (PRD §5.4 decisions 01–06 & 18; REPORT.md item #5 resolved):
 * - WAITING_OWNER -> WAITING_PLATFORM (owner approves OR 72h timeout)
 * - WAITING_OWNER -> OWNER_REJECTED (owner rejects with reason)
 * - OWNER_REJECTED -> WAITING_PLATFORM (member appeals)
 * - WAITING_PLATFORM -> APPROVED | PLATFORM_REJECTED (platform final decision)
 * - WAITING_OWNER | OWNER_REJECTED | WAITING_PLATFORM -> WITHDRAWN (member withdraws before final approval)
 */
export const AGENCY_LEAVE_STATUSES = [
  'WAITING_OWNER',
  'OWNER_REJECTED',
  'WAITING_PLATFORM',
  'PLATFORM_REJECTED',
  'APPROVED',
  'WITHDRAWN',
] as const;
export type AgencyLeaveStatus = (typeof AGENCY_LEAVE_STATUSES)[number];
export const AgencyLeaveStatusSchema = z.enum(AGENCY_LEAVE_STATUSES);

export const AGENCY_LEAVE_ESCALATIONS = ['OWNER_APPROVED', 'OWNER_TIMEOUT', 'APPEAL'] as const;
export type AgencyLeaveEscalation = (typeof AGENCY_LEAVE_ESCALATIONS)[number];
export const AgencyLeaveEscalationSchema = z.enum(AGENCY_LEAVE_ESCALATIONS);

export const AGENCY_LEAVE_TRANSITIONS: Readonly<Record<AgencyLeaveStatus, readonly AgencyLeaveStatus[]>> = {
  WAITING_OWNER: ['WAITING_PLATFORM', 'OWNER_REJECTED', 'WITHDRAWN'],
  OWNER_REJECTED: ['WAITING_PLATFORM', 'WITHDRAWN'],
  WAITING_PLATFORM: ['APPROVED', 'PLATFORM_REJECTED', 'WITHDRAWN'],
  PLATFORM_REJECTED: [],
  APPROVED: [],
  WITHDRAWN: [],
} as const;

export function canTransitionAgencyLeaveStatus(from: AgencyLeaveStatus, to: AgencyLeaveStatus): boolean {
  return AGENCY_LEAVE_TRANSITIONS[from].includes(to);
}

export const AGENCY_PROFILE_CHANGE_STATUSES = ['PENDING_REVIEW', 'APPROVED', 'REJECTED'] as const;
export type AgencyProfileChangeStatus = (typeof AGENCY_PROFILE_CHANGE_STATUSES)[number];
export const AgencyProfileChangeStatusSchema = z.enum(AGENCY_PROFILE_CHANGE_STATUSES);

export const AGENCY_ENTRY_ACTIONS = [
  'CREATE_AGENCY',
  'APPLY_JOIN',
  'ACCEPT_INVITATION',
  'REQUEST_LEAVE',
] as const;
export type AgencyEntryAction = (typeof AGENCY_ENTRY_ACTIONS)[number];
export const AgencyEntryActionSchema = z.enum(AGENCY_ENTRY_ACTIONS);

export const AGENCY_MEMBER_FILTERS = ['ALL', 'PLAYERS', 'USERS'] as const;
export type AgencyMemberFilter = (typeof AGENCY_MEMBER_FILTERS)[number];
export const AgencyMemberFilterSchema = z.enum(AGENCY_MEMBER_FILTERS);

/** Form fields referenced in HTTP 422 `error.details.field` (REPORT.md item #9). */
export const AGENCY_FIELDS = [
  'name',
  'cover',
  'intro',
  'reason',
  'note',
  'reasonCode',
  'userId',
  'q',
  'leaveCooldownDays',
  'commissionRate',
] as const;
export type AgencyField = (typeof AGENCY_FIELDS)[number];
export const AgencyFieldSchema = z.enum(AGENCY_FIELDS);

// ---------------------------------------------------------------------------
// Error Codes & Standard Error Envelope (REPORT.md item #9 + Card 8 Region Block)
// ---------------------------------------------------------------------------

/**
 * Region transfer block code (Owner decision + Card 8):
 * Active agency members and owners MUST leave their agency before transferring regions.
 */
export const REGION_AGENCY_MEMBERSHIP_ACTIVE_ERROR = 'REGION_AGENCY_MEMBERSHIP_ACTIVE' as const;

export const AGENCY_ERROR_CODES = {
  // 403 Forbidden
  FORBIDDEN: 'AGENCY_FORBIDDEN',
  SELF_REVIEW_FORBIDDEN: 'AGENCY_SELF_REVIEW_FORBIDDEN',
  // 404 Not Found
  NOT_FOUND: 'AGENCY_NOT_FOUND',
  APPLICATION_NOT_FOUND: 'AGENCY_APPLICATION_NOT_FOUND',
  INVITATION_NOT_FOUND: 'AGENCY_INVITATION_NOT_FOUND',
  LEAVE_REQUEST_NOT_FOUND: 'AGENCY_LEAVE_REQUEST_NOT_FOUND',
  PROFILE_CHANGE_NOT_FOUND: 'AGENCY_PROFILE_CHANGE_NOT_FOUND',
  INVITEE_NOT_FOUND: 'AGENCY_INVITEE_NOT_FOUND',
  // 409 Conflicts — preserving all 6 draft frontend codes verbatim
  ALREADY_MEMBER: 'AGENCY_ALREADY_MEMBER',
  COOLDOWN_ACTIVE: 'AGENCY_COOLDOWN_ACTIVE',
  REQUEST_ALREADY_DECIDED: 'AGENCY_REQUEST_ALREADY_DECIDED',
  INVITATION_UNAVAILABLE: 'AGENCY_INVITATION_UNAVAILABLE',
  JOIN_REQUEST_EXISTS: 'AGENCY_JOIN_REQUEST_EXISTS',
  MEMBER_GONE: 'AGENCY_MEMBER_GONE',
  // Additional canonical 409 conflicts
  VERSION_CONFLICT: 'AGENCY_VERSION_CONFLICT',
  CREATION_PENDING: 'AGENCY_CREATION_PENDING',
  LEAVE_REQUEST_EXISTS: 'AGENCY_LEAVE_REQUEST_EXISTS',
  LEAVE_NOT_ESCALATED: 'AGENCY_LEAVE_NOT_ESCALATED',
  PROFILE_CHANGE_PENDING: 'AGENCY_PROFILE_CHANGE_PENDING',
  OWNER_CANNOT_LEAVE: 'AGENCY_OWNER_CANNOT_LEAVE',
  OWNER_CANNOT_REMOVE_SELF: 'AGENCY_OWNER_CANNOT_REMOVE_SELF',
  DISSOLVED: 'AGENCY_DISSOLVED',
  INVITATION_EXISTS: 'AGENCY_INVITATION_EXISTS',
  REGION_MISMATCH: 'AGENCY_REGION_MISMATCH',
  REGION_UNPLACED: 'AGENCY_REGION_UNPLACED',
  REGION_TRANSFER_BLOCKED_BY_AGENCY: REGION_AGENCY_MEMBERSHIP_ACTIVE_ERROR,
  IDEMPOTENCY_CONFLICT: 'IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_BODY',
  // 422 Validation
  VALIDATION_FAILED: 'AGENCY_VALIDATION_FAILED',
  REASON_REQUIRED: 'AGENCY_REASON_REQUIRED',
  COVER_INVALID: 'AGENCY_COVER_INVALID',
  IDEMPOTENCY_KEY_REQUIRED: 'IDEMPOTENCY_KEY_REQUIRED',
} as const;
export type AgencyErrorCode = (typeof AGENCY_ERROR_CODES)[keyof typeof AGENCY_ERROR_CODES];

export const AgencyErrorEnvelopeSchema = z.object({
  error: z.object({
    code: z.string().min(1),
    message: z.string().min(1),
    details: z.object({
      field: z.string().min(1).optional(),
      currentVersion: z.number().int().positive().optional(),
      currentStatus: z.string().min(1).optional(),
      cooldownUntil: z.number().int().positive().optional(),
    }).passthrough().optional(),
  }),
});
export type AgencyErrorEnvelope = z.infer<typeof AgencyErrorEnvelopeSchema>;

// ---------------------------------------------------------------------------
// System Notifications (Agency Center PRD §5.8 & REPORT.md item #3)
// ---------------------------------------------------------------------------

export const AGENCY_NOTIFICATION_PREFIX = 'AGENCY_' as const;

export const AGENCY_NOTIFICATION_KINDS = [
  'AGENCY_CREATE_APPROVED',
  'AGENCY_CREATE_REJECTED',
  'AGENCY_JOIN_REQUEST_RECEIVED',
  'AGENCY_JOIN_APPROVED',
  'AGENCY_JOIN_REJECTED',
  'AGENCY_INVITATION_RECEIVED',
  'AGENCY_INVITATION_ACCEPTED',
  'AGENCY_INVITATION_DECLINED',
  'AGENCY_MEMBER_REMOVED',
  'AGENCY_LEAVE_REQUEST_RECEIVED',
  'AGENCY_LEAVE_OWNER_APPROVED',
  'AGENCY_LEAVE_OWNER_REJECTED',
  'AGENCY_LEAVE_ESCALATED_TIMEOUT',
  'AGENCY_LEAVE_ESCALATED_APPEAL',
  'AGENCY_LEAVE_PLATFORM_APPROVED',
  'AGENCY_LEAVE_PLATFORM_REJECTED',
  'AGENCY_PROFILE_CHANGE_APPROVED',
  'AGENCY_PROFILE_CHANGE_REJECTED',
  'AGENCY_OWNER_TRANSFERRED',
  'AGENCY_DISSOLVED',
  'AGENCY_COMMISSION_PAID',
] as const;
export type AgencyNotificationKind = (typeof AGENCY_NOTIFICATION_KINDS)[number];
export const AgencyNotificationKindSchema = z.enum(AGENCY_NOTIFICATION_KINDS);

export const isAgencyNotificationKind = (kind: string | null | undefined): boolean =>
  typeof kind === 'string' && kind.startsWith(AGENCY_NOTIFICATION_PREFIX);

export function agencyNotificationDedupeKey(
  kind: AgencyNotificationKind,
  entityId: string,
  version: number,
): string {
  return `agency:${kind}:${entityId}:v${version}`;
}

/**
 * Notification payload metadata (PRD §5.8, J08).
 * Never carries private verification screenshots, customer details, or personal wallet ledgers.
 */
export const AgencyNotificationPayloadSchema = z.object({
  kind: AgencyNotificationKindSchema,
  agencyId: z.string().min(1).optional(),
  agencyName: z.string().min(1).optional(),
  entityId: z.string().min(1),
  version: z.number().int().positive(),
  dedupeKey: z.string().min(1),
}).strict();
export type AgencyNotificationPayload = z.infer<typeof AgencyNotificationPayloadSchema>;

// ---------------------------------------------------------------------------
// Core DTO Schemas & Types
// ---------------------------------------------------------------------------

export const AgencyPositiveVersionSchema = z.number().int().positive();
export const AgencyEpochMsSchema = z.number().int().nonnegative();
export const AgencyIdempotencyKeySchema = z.string().trim().min(8).max(128).regex(/^[A-Za-z0-9_.:-]+$/);

export const AgencyPersonSchema = z.object({
  /** The public user ID shown in the app ("ID: ..."). */
  userId: z.string().min(1),
  nickname: z.string().min(1),
  avatarUrl: z.string().nullable(),
});
export type AgencyPerson = z.infer<typeof AgencyPersonSchema>;

/** The three fields an owner submits for creation or profile-change review. */
export const AgencyProfileSchema = z.object({
  name: z.string().trim().min(AGENCY_NAME_MIN).max(AGENCY_NAME_MAX),
  coverUrl: z.string().nullable(),
  intro: z.string().trim().max(AGENCY_INTRO_MAX),
});
export type AgencyProfile = z.infer<typeof AgencyProfileSchema>;

/** Public/member summary of an agency (region-isolated, 6-digit publicId). */
export const AgencySummarySchema = AgencyProfileSchema.extend({
  id: z.string().min(1),
  publicId: z.string().regex(AGENCY_PUBLIC_ID_PATTERN),
  region: RegionSchema,
  status: AgencyLifecycleStatusSchema,
  owner: AgencyPersonSchema,
  memberCount: z.number().int().nonnegative(),
});
export type AgencySummary = z.infer<typeof AgencySummarySchema>;

export const AdminAgencySummarySchema = AgencySummarySchema.extend({ version: AgencyPositiveVersionSchema });
export type AdminAgencySummary = z.infer<typeof AdminAgencySummarySchema>;

/**
 * Search result item (PRD §5.2.3 & REPORT.md item #7).
 * Only returns same-region active agencies; multi-apply eligibility is governed by `allowedActions`.
 */
export const AgencySearchResultSchema = AgencySummarySchema.extend({
  /** The viewer already has a pending join request for this agency. */
  joinRequestPending: z.boolean(),
  allowedActions: z.array(z.literal('APPLY_JOIN')),
});
export type AgencySearchResult = z.infer<typeof AgencySearchResultSchema>;

export const AgencyMembershipSchema = z.object({
  /** One per join. Re-joining the same agency creates a new membershipId. */
  membershipId: z.string().min(1),
  agencyId: z.string().min(1),
  joinedAt: AgencyEpochMsSchema,
  leftAt: AgencyEpochMsSchema.nullable().optional(),
  leaveMethod: AgencyLeaveMethodSchema.nullable().optional(),
});
export type AgencyMembership = z.infer<typeof AgencyMembershipSchema>;

/**
 * Agency member roster row (PRD §5.2.4, §5.3.1, J08).
 * Strict boundary: identity & agency/platform tags only — never includes orders, income, wallet, or customers.
 */
export const AgencyMemberSchema = AgencyPersonSchema.extend({
  membershipId: z.string().min(1),
  platformRole: AgencyPlatformRoleSchema,
  /** An owner who is also a player shows both Owner and Player. */
  isOwner: z.boolean(),
  joinedAt: AgencyEpochMsSchema,
}).strict();
export type AgencyMember = z.infer<typeof AgencyMemberSchema>;

export const AgencyDecisionSchema = z.object({
  action: AgencyDecisionActionSchema,
  source: AgencyReviewSourceSchema,
  /** Required when rejecting, or on platform direct ruling for timeout/appeal (PRD rule 18). */
  reason: z.string().trim().min(AGENCY_REJECTION_REASON_MIN).max(AGENCY_REJECTION_REASON_MAX).optional(),
  decidedAt: AgencyEpochMsSchema,
}).superRefine((value, ctx) => {
  if (value.action === 'REJECT' && !value.reason) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['reason'],
      message: 'Rejection reason is required',
    });
  }
});
export type AgencyDecision = z.infer<typeof AgencyDecisionSchema>;

const AgencyApplicationBaseSchema = z.object({
  applicationId: z.string().min(1),
  version: AgencyPositiveVersionSchema,
  status: AgencyApplicationStatusSchema,
  submittedAt: AgencyEpochMsSchema,
  /** Join requests lapse after 7 days. */
  expiresAt: AgencyEpochMsSchema.nullable().optional(),
  decision: AgencyDecisionSchema.nullable().optional(),
});

/** Create an agency. Platform review only. A rejected application may be edited and resubmitted. */
export const AgencyCreateApplicationSchema = AgencyApplicationBaseSchema.extend({
  type: z.literal('CREATE_AGENCY'),
  region: RegionSchema,
  profile: AgencyProfileSchema,
  allowedActions: z.array(z.enum(['WITHDRAW', 'RESUBMIT'])),
});
export type AgencyCreateApplication = z.infer<typeof AgencyCreateApplicationSchema>;

export const AdminAgencyCreateApplicationSchema = AgencyCreateApplicationSchema.extend({
  canApprove: z.boolean().optional(),
  agencyId: z.string().nullable().optional(), agencyName: z.string().optional(), ownerUserId: z.string().nullable().optional(),
  applicant: AgencyPersonSchema.extend({ region: RegionSchema.nullable().optional() }),
});
export type AdminAgencyCreateApplication = z.infer<typeof AdminAgencyCreateApplicationSchema>;

/** Join an agency. Owner and platform share one queue; first valid decision wins. */
export const AgencyJoinRequestSchema = AgencyApplicationBaseSchema.extend({
  type: z.literal('JOIN_AGENCY'),
  agency: AgencySummarySchema,
  applicant: AgencyPersonSchema.extend({ platformRole: AgencyPlatformRoleSchema }),
  allowedActions: z.array(z.enum(['WITHDRAW', 'APPROVE', 'REJECT'])),
});
export type AgencyJoinRequest = z.infer<typeof AgencyJoinRequestSchema>;

export const AgencyMyApplicationSchema = z.discriminatedUnion('type', [
  AgencyCreateApplicationSchema,
  AgencyJoinRequestSchema,
]);
export type AgencyMyApplication = z.infer<typeof AgencyMyApplicationSchema>;

/** Sent by owner to a same-region user. Accepting joins directly without admin review (PRD §5.3.2). */
export const AgencyInvitationSchema = z.object({
  invitationId: z.string().min(1),
  version: AgencyPositiveVersionSchema,
  status: AgencyInvitationStatusSchema,
  agency: AgencySummarySchema,
  invitee: AgencyPersonSchema,
  sentAt: AgencyEpochMsSchema,
  /** 7 days after `sentAt`. */
  expiresAt: AgencyEpochMsSchema,
  respondedAt: AgencyEpochMsSchema.nullable().optional(),
  allowedActions: z.array(AgencyInvitationActionSchema),
});
export type AgencyInvitation = z.infer<typeof AgencyInvitationSchema>;

export const AgencyLeaveRequestSchema = z.object({
  requestId: z.string().min(1),
  version: AgencyPositiveVersionSchema,
  status: AgencyLeaveStatusSchema,
  agencyId: z.string().min(1),
  agencyName: z.string().min(1),
  /** Links the leave request to the specific membership interval. */
  membershipId: z.string().min(1),
  member: AgencyPersonSchema.extend({ platformRole: AgencyPlatformRoleSchema }),
  reasonCode: AgencyLeaveReasonSchema,
  note: z.string().max(AGENCY_NOTE_MAX),
  submittedAt: AgencyEpochMsSchema,
  /** `submittedAt` + 72h. Unanswered by then, the request escalates to the platform. */
  ownerDeadlineAt: AgencyEpochMsSchema,
  /** Why the platform has it: owner agreed, owner timed out (72h), or member appealed. */
  escalation: AgencyLeaveEscalationSchema.nullable(),
  escalatedAt: AgencyEpochMsSchema.nullable().optional(),
  appealNote: z.string().max(AGENCY_NOTE_MAX).nullable().optional(),
  ownerDecision: AgencyDecisionSchema.nullable().optional(),
  platformDecision: AgencyDecisionSchema.nullable().optional(),
  /** Set once approved: formal leave time where cooldown starts (and settlement attribution ends). */
  leftAt: AgencyEpochMsSchema.nullable().optional(),
  allowedActions: z.array(z.enum(['WITHDRAW', 'APPEAL', 'APPROVE', 'REJECT'])),
});
export type AgencyLeaveRequest = z.infer<typeof AgencyLeaveRequestSchema>;

/**
 * Member's player application row inside the owner's "Player Applications" queue
 * (`GET /api/agencies/:agencyId/player-applications`, Joint Spec §4).
 * Shares exact `applicationId` and `version` with the platform admin review queue (J02–J04).
 */
export const AgencyPlayerApplicationSchema = z.object({
  applicationId: z.string().min(1),
  version: AgencyPositiveVersionSchema,
  type: PlayerApplicationTypeSchema,
  status: AgencyApplicationStatusSchema,
  gameId: z.string().min(1),
  gameName: z.string().min(1),
  applicant: AgencyPersonSchema,
  /** Membership active when the application was submitted (J03 permission scope). */
  membershipId: z.string().min(1).nullable().optional(),
  submittedAt: AgencyEpochMsSchema,
  decision: AgencyDecisionSchema.nullable().optional(),
  allowedActions: z.array(z.enum(['APPROVE', 'REJECT'])),
}).strict();
export type AgencyPlayerApplication = z.infer<typeof AgencyPlayerApplicationSchema>;

/**
 * Owner edit of name, cover, or intro (PRD §5.3.3 & REPORT.md item #8).
 * Approved profile remains live while pending and after rejection.
 */
export const AgencyProfileChangeSchema = z.object({
  changeId: z.string().min(1),
  agencyId: z.string().min(1),
  version: AgencyPositiveVersionSchema,
  status: AgencyProfileChangeStatusSchema,
  profile: AgencyProfileSchema,
  /** Approved profile snapshot before this change, for admin side-by-side comparison. */
  previousProfile: AgencyProfileSchema.nullable().optional(),
  submittedAt: AgencyEpochMsSchema,
  decision: AgencyDecisionSchema.nullable().optional(),
  allowedActions: z.array(z.enum(['APPROVE', 'REJECT'])),
});
export type AgencyProfileChange = z.infer<typeof AgencyProfileChangeSchema>;

const adminReviewFields = {
  agencyId: z.string(), agencyName: z.string(), ownerUserId: z.string().nullable(),
  applicant: AgencyPersonSchema.extend({ region: RegionSchema.nullable() }),
};
export const AdminAgencyJoinRequestSchema = AgencyJoinRequestSchema.extend({
  ...adminReviewFields, applicant: adminReviewFields.applicant.extend({ platformRole: AgencyPlatformRoleSchema }),
});
export const AdminAgencyLeaveRequestSchema = AgencyLeaveRequestSchema.extend(adminReviewFields);
export const AdminAgencyProfileChangeSchema = AgencyProfileChangeSchema.extend(adminReviewFields);
export type AdminAgencyJoinRequest = z.infer<typeof AdminAgencyJoinRequestSchema>;
export type AdminAgencyLeaveRequest = z.infer<typeof AdminAgencyLeaveRequestSchema>;
export type AdminAgencyProfileChange = z.infer<typeof AdminAgencyProfileChangeSchema>;

export const AgencyOwnerOverviewSchema = z.object({
  playerCount: z.number().int().nonnegative(),
  pending: z.object({
    joinRequests: z.number().int().nonnegative(),
    playerApplications: z.number().int().nonnegative(),
    leaveRequests: z.number().int().nonnegative(),
  }),
  /** Latest edit while pending, or rejected and not yet superseded. */
  profileChange: AgencyProfileChangeSchema.nullable(),
});
export type AgencyOwnerOverview = z.infer<typeof AgencyOwnerOverviewSchema>;

/**
 * Entry query response for `GET /api/agencies/me` (PRD §5.7.1 & REPORT.md item #3).
 * Clients derive view permissions strictly from `allowedActions` and `cooldownUntil`.
 */
export const AgencyEntrySchema = z.object({
  role: AgencyRoleSchema,
  /** Viewer's placed region (null if unplaced; unplaced accounts cannot create/search/join). */
  region: RegionSchema.nullable(),
  allowedActions: z.array(AgencyEntryActionSchema),
  /** Set after voluntary leave: creating, applying, and accepting invitations are blocked until then. */
  cooldownUntil: AgencyEpochMsSchema.nullable(),
  /** Configured cooldown days shown before a leave request is submitted. */
  leaveCooldownDays: z.number().int().min(AGENCY_LEAVE_COOLDOWN_MIN_DAYS).max(AGENCY_LEAVE_COOLDOWN_MAX_DAYS),
  /** Viewer's agency (approved profile). Null for non-members. */
  agency: AgencySummarySchema.nullable(),
  membership: AgencyMembershipSchema.nullable(),
  /** "My Applications": most recent creation or join application regardless of status. */
  latestApplication: AgencyMyApplicationSchema.nullable(),
  pendingInvitations: z.object({
    count: z.number().int().nonnegative(),
    latest: AgencyInvitationSchema.nullable(),
  }),
  /** Leave request for the current membership, or the approved request during cooldown. */
  leaveRequest: AgencyLeaveRequestSchema.nullable(),
  /** Owner only. */
  owner: AgencyOwnerOverviewSchema.nullable(),
});
export type AgencyEntry = z.infer<typeof AgencyEntrySchema>;

export type AgencyPage<T> = { items: T[]; nextCursor: string | null };

export function createAgencyPageSchema<T extends z.ZodTypeAny>(itemSchema: T) {
  return z.object({
    items: z.array(itemSchema),
    nextCursor: z.string().nullable(),
  });
}

// ---------------------------------------------------------------------------
// Request Payload Schemas (Client & Admin Writes)
// ---------------------------------------------------------------------------

export const AgencyProfileInputSchema = z.object({
  name: z.string().trim().min(AGENCY_NAME_MIN).max(AGENCY_NAME_MAX),
  intro: z.string().trim().max(AGENCY_INTRO_MAX),
  /** Storage key returned by `POST /api/uploads/signed` (`purpose: 'agency_cover'`). Omitted keeps current cover (or none). */
  coverKey: z.string().trim().min(1).optional(),
});
export type AgencyProfileInput = z.infer<typeof AgencyProfileInputSchema>;

export const AgencyResubmitCreationInputSchema = AgencyProfileInputSchema.extend({
  expectedVersion: AgencyPositiveVersionSchema,
});
export type AgencyResubmitCreationInput = z.infer<typeof AgencyResubmitCreationInputSchema>;

export const AgencyWithdrawInputSchema = z.object({
  expectedVersion: AgencyPositiveVersionSchema,
});
export type AgencyWithdrawInput = z.infer<typeof AgencyWithdrawInputSchema>;

/** Standard review decision payload (create, join, owner leave, profile change). */
export const AgencyDecisionInputSchema = z.object({
  action: AgencyDecisionActionSchema,
  expectedVersion: AgencyPositiveVersionSchema,
  reason: z.string().trim().max(AGENCY_REJECTION_REASON_MAX).optional(),
}).superRefine((value, ctx) => {
  if (value.action === 'REJECT' && (!value.reason || value.reason.length < AGENCY_REJECTION_REASON_MIN)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['reason'],
      message: 'Rejection reason is required when rejecting',
    });
  }
});
export type AgencyDecisionInput = z.infer<typeof AgencyDecisionInputSchema>;

/**
 * Platform final decision on an escalated leave request (PRD §5.4 rule 18).
 * - Regular escalation (`OWNER_APPROVED`): reason required when rejecting.
 * - Special direct ruling (`OWNER_TIMEOUT` or `APPEAL`): reason is REQUIRED for BOTH approve and reject.
 */
export const AgencyPlatformLeaveDecisionInputSchema = z.object({
  action: AgencyDecisionActionSchema,
  expectedVersion: AgencyPositiveVersionSchema,
  escalation: AgencyLeaveEscalationSchema,
  reason: z.string().trim().max(AGENCY_REJECTION_REASON_MAX).optional(),
}).superRefine((value, ctx) => {
  const mustHaveReason =
    value.action === 'REJECT' ||
    value.escalation === 'OWNER_TIMEOUT' ||
    value.escalation === 'APPEAL';
  if (mustHaveReason && (!value.reason || value.reason.length < AGENCY_REJECTION_REASON_MIN)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['reason'],
      message: 'Reason is required for rejections and platform direct rulings on timeout/appeal',
    });
  }
});
export type AgencyPlatformLeaveDecisionInput = z.infer<typeof AgencyPlatformLeaveDecisionInputSchema>;

export const AgencyLeaveCreateInputSchema = z.object({
  reasonCode: AgencyLeaveReasonSchema,
  note: z.string().trim().max(AGENCY_NOTE_MAX).default(''),
});
export type AgencyLeaveCreateInput = z.infer<typeof AgencyLeaveCreateInputSchema>;

/**
 * Appeal after owner rejected leave (REPORT.md item #11 resolved):
 * `note` is optional so `{ expectedVersion }` works with zero frontend changes, while allowing
 * optional context up to `AGENCY_NOTE_MAX` characters.
 */
export const AgencyLeaveAppealInputSchema = z.object({
  expectedVersion: AgencyPositiveVersionSchema,
  note: z.string().trim().max(AGENCY_NOTE_MAX).optional(),
});
export type AgencyLeaveAppealInput = z.infer<typeof AgencyLeaveAppealInputSchema>;

export const AgencyInvitationCreateInputSchema = z.object({
  userId: z.string().trim().min(1).max(64),
});
export type AgencyInvitationCreateInput = z.infer<typeof AgencyInvitationCreateInputSchema>;

export const AgencyInvitationRespondInputSchema = z.object({
  action: z.enum(['ACCEPT', 'DECLINE']),
  expectedVersion: AgencyPositiveVersionSchema,
});
export type AgencyInvitationRespondInput = z.infer<typeof AgencyInvitationRespondInputSchema>;

export const AgencyInvitationRevokeInputSchema = z.object({
  expectedVersion: AgencyPositiveVersionSchema,
});
export type AgencyInvitationRevokeInput = z.infer<typeof AgencyInvitationRevokeInputSchema>;

export const AgencySearchQuerySchema = z.object({
  q: z.string().trim().min(1).max(AGENCY_SEARCH_QUERY_MAX),
  cursor: z.string().trim().min(1).optional(),
});
export type AgencySearchQuery = z.infer<typeof AgencySearchQuerySchema>;

/** Admin config payload (PRD §5.8 & §10 decision 19: rate changes take effect next Monday 00:00 Riyadh). */
export const AgencyAdminConfigSchema = z.object({
  leaveCooldownDays: z.number().int().min(AGENCY_LEAVE_COOLDOWN_MIN_DAYS).max(AGENCY_LEAVE_COOLDOWN_MAX_DAYS),
  defaultCommissionRateBps: z.number().int().min(AGENCY_COMMISSION_MIN_RATE_BPS).max(AGENCY_COMMISSION_MAX_RATE_BPS),
  nextEffectiveAt: AgencyEpochMsSchema.nullable(),
  updatedAt: AgencyEpochMsSchema,
});
export type AgencyAdminConfig = z.infer<typeof AgencyAdminConfigSchema>;

export const AgencyAdminConfigPatchInputSchema = z.object({
  leaveCooldownDays: z.number().int().min(AGENCY_LEAVE_COOLDOWN_MIN_DAYS).max(AGENCY_LEAVE_COOLDOWN_MAX_DAYS).optional(),
  defaultCommissionRateBps: z.number().int().min(AGENCY_COMMISSION_MIN_RATE_BPS).max(AGENCY_COMMISSION_MAX_RATE_BPS).optional(),
  agencyId: z.string().trim().min(1).optional(),
  agencyCommissionRateBps: z.number().int().min(AGENCY_COMMISSION_MIN_RATE_BPS).max(AGENCY_COMMISSION_MAX_RATE_BPS).nullable().optional(),
  reason: z.string().trim().min(AGENCY_REJECTION_REASON_MIN).max(AGENCY_REJECTION_REASON_MAX),
}).refine(
  value =>
    value.leaveCooldownDays !== undefined ||
    value.defaultCommissionRateBps !== undefined ||
    value.agencyCommissionRateBps !== undefined,
  { message: 'At least one configuration field must be changed' },
).superRefine((value, ctx) => {
  if (value.agencyCommissionRateBps !== undefined && !value.agencyId) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['agencyId'],
      message: 'agencyId is required when setting a per-agency commission rate',
    });
  }
});
export type AgencyAdminConfigPatchInput = z.infer<typeof AgencyAdminConfigPatchInputSchema>;

/** Admin-only v1 owner transfer payload (Owner decision: not a user/owner self-service endpoint). */
export const AgencyAdminTransferOwnerInputSchema = z.object({
  targetMembershipId: z.string().trim().min(1),
  targetUserId: z.string().trim().min(1),
  expectedVersion: AgencyPositiveVersionSchema,
  reason: z.string().trim().min(AGENCY_REJECTION_REASON_MIN).max(AGENCY_REJECTION_REASON_MAX),
});
export type AgencyAdminTransferOwnerInput = z.infer<typeof AgencyAdminTransferOwnerInputSchema>;

/** Admin-only v1 agency dissolution payload (Owner decision: not a user/owner self-service endpoint). */
export const AgencyAdminDissolveInputSchema = z.object({
  expectedVersion: AgencyPositiveVersionSchema,
  reason: z.string().trim().min(AGENCY_REJECTION_REASON_MIN).max(AGENCY_REJECTION_REASON_MAX),
});
export type AgencyAdminDissolveInput = z.infer<typeof AgencyAdminDissolveInputSchema>;

// ---------------------------------------------------------------------------
// Canonical HTTP Route Contracts (REPORT.md item #10 resolved)
// ---------------------------------------------------------------------------

export type AgencyRouteDescriptor = {
  readonly method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  readonly path: string;
  readonly requiresIdempotencyKey: boolean;
};

/**
 * User / Member / Owner Agency Center endpoints.
 * 100% path & method compatible with `client/services/agencyApi.ts` draft.
 */
export const AGENCY_API_ROUTES = {
  // Entry & non-member
  getCover: { method: 'GET', path: '/api/agencies/covers/:key', requiresIdempotencyKey: false },
  entry: { method: 'GET', path: '/api/agencies/me', requiresIdempotencyKey: false },
  search: { method: 'GET', path: '/api/agencies/search', requiresIdempotencyKey: false },
  myApplications: { method: 'GET', path: '/api/agencies/me/applications', requiresIdempotencyKey: false },
  myInvitations: { method: 'GET', path: '/api/agencies/me/invitations', requiresIdempotencyKey: false },
  submitCreation: { method: 'POST', path: '/api/agencies/applications', requiresIdempotencyKey: true },
  resubmitCreation: { method: 'PUT', path: '/api/agencies/applications/:applicationId', requiresIdempotencyKey: true },
  withdrawCreation: { method: 'POST', path: '/api/agencies/applications/:applicationId/withdraw', requiresIdempotencyKey: true },
  applyToJoin: { method: 'POST', path: '/api/agencies/:agencyId/join-requests', requiresIdempotencyKey: true },
  withdrawJoinRequest: { method: 'POST', path: '/api/agencies/join-requests/:applicationId/withdraw', requiresIdempotencyKey: true },
  respondToInvitation: { method: 'POST', path: '/api/agencies/invitations/:invitationId/respond', requiresIdempotencyKey: true },

  // Members
  members: { method: 'GET', path: '/api/agencies/:agencyId/members', requiresIdempotencyKey: false },
  removeMember: { method: 'DELETE', path: '/api/agencies/:agencyId/members/:membershipId', requiresIdempotencyKey: true },

  // Leaving
  requestLeave: { method: 'POST', path: '/api/agencies/:agencyId/leave-requests', requiresIdempotencyKey: true },
  withdrawLeave: { method: 'POST', path: '/api/agencies/leave-requests/:requestId/withdraw', requiresIdempotencyKey: true },
  appealLeave: { method: 'POST', path: '/api/agencies/leave-requests/:requestId/appeal', requiresIdempotencyKey: true },

  // Owner review queues
  joinRequests: { method: 'GET', path: '/api/agencies/:agencyId/join-requests', requiresIdempotencyKey: false },
  decideJoinRequest: { method: 'POST', path: '/api/agencies/join-requests/:applicationId/decision', requiresIdempotencyKey: true },
  playerApplications: { method: 'GET', path: '/api/agencies/:agencyId/player-applications', requiresIdempotencyKey: false },
  decidePlayerApplication: { method: 'POST', path: '/api/player/applications/:applicationId/decision', requiresIdempotencyKey: true },
  leaveRequests: { method: 'GET', path: '/api/agencies/:agencyId/leave-requests', requiresIdempotencyKey: false },
  decideLeaveRequest: { method: 'POST', path: '/api/agencies/leave-requests/:requestId/decision', requiresIdempotencyKey: true },

  // Owner invitations & profile edit
  invitations: { method: 'GET', path: '/api/agencies/:agencyId/invitations', requiresIdempotencyKey: false },
  findInvitee: { method: 'GET', path: '/api/agencies/:agencyId/invitees/:userId', requiresIdempotencyKey: false },
  invite: { method: 'POST', path: '/api/agencies/:agencyId/invitations', requiresIdempotencyKey: true },
  revokeInvitation: { method: 'POST', path: '/api/agencies/invitations/:invitationId/revoke', requiresIdempotencyKey: true },
  submitProfileChange: { method: 'POST', path: '/api/agencies/:agencyId/profile-changes', requiresIdempotencyKey: true },
} as const satisfies Record<string, AgencyRouteDescriptor>;

/**
 * Platform Admin Agency queues, read-only invitation audit, config, and v1 admin-only transfer/dissolution (PRD §5.8).
 */
export const ADMIN_AGENCY_API_ROUTES = {
  listMembers: { method: 'GET', path: '/api/admin/agencies/:agencyId/members', requiresIdempotencyKey: false },
  provision: { method: 'POST', path: '/api/admin/agencies', requiresIdempotencyKey: true },
  listAgencies: { method: 'GET', path: '/api/admin/agencies', requiresIdempotencyKey: false },
  listCreateApplications: { method: 'GET', path: '/api/admin/agencies/create-applications', requiresIdempotencyKey: false },
  decideCreateApplication: {
    method: 'POST',
    path: '/api/admin/agencies/create-applications/:applicationId/decision',
    requiresIdempotencyKey: true,
  },
  listJoinRequests: { method: 'GET', path: '/api/admin/agencies/join-requests', requiresIdempotencyKey: false },
  decideJoinRequest: {
    method: 'POST',
    path: '/api/admin/agencies/join-requests/:applicationId/decision',
    requiresIdempotencyKey: true,
  },
  listLeaveRequests: { method: 'GET', path: '/api/admin/agencies/leave-requests', requiresIdempotencyKey: false },
  decideLeaveRequest: {
    method: 'POST',
    path: '/api/admin/agencies/leave-requests/:requestId/decision',
    requiresIdempotencyKey: true,
  },
  listProfileChanges: { method: 'GET', path: '/api/admin/agencies/profile-changes', requiresIdempotencyKey: false },
  decideProfileChange: {
    method: 'POST',
    path: '/api/admin/agencies/profile-changes/:changeId/decision',
    requiresIdempotencyKey: true,
  },
  /** Read-only invitation audit query (PRD §5.8: invitations are never admin-approved). */
  listInvitations: { method: 'GET', path: '/api/admin/agencies/invitations', requiresIdempotencyKey: false },
  getConfig: { method: 'GET', path: '/api/admin/agencies/config', requiresIdempotencyKey: false },
  updateConfig: { method: 'PATCH', path: '/api/admin/agencies/config', requiresIdempotencyKey: true },
  /** Admin-only in v1 (Owner decision). */
  transferOwner: { method: 'POST', path: '/api/admin/agencies/:agencyId/transfer-owner', requiresIdempotencyKey: true },
  /** Admin-only in v1 (Owner decision). */
  dissolveAgency: { method: 'POST', path: '/api/admin/agencies/:agencyId/dissolve', requiresIdempotencyKey: true },
} as const satisfies Record<string, AgencyRouteDescriptor>;

// Re-export companion application & order attribution contracts for unified consumption.
export * from './playerApplications.js';
export * from './agencyAttribution.js';
export type { Region };
