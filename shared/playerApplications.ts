import { z } from 'zod';
import { cleanPlayStyle, gameFields, playStyleLength, playStyleLimit, type GameField } from './gameOptions.js';
import { RegionSchema, type Region } from './regions.js';
import { serviceUnits, type ServiceUnit } from './serviceUnits.js';

/**
 * Companion Multi-Game Application, Policy, Service & Shared Review Decision Contract.
 *
 * Source of truth:
 * - Player Center PRD v1.0 (§5.1–5.4, §5.7–5.8, §5.11–5.12)
 * - Agency Center PRD v1.2 (§5.3.2)
 * - Joint Integration Spec v1.0 (§1.1, §3–5, §8 J01–J05 & J08)
 *
 * Owner decisions (Card 0):
 * - Voice greeting is OPTIONAL. The recording itself is described in `voiceGreeting.ts`.
 * - Agency owner and Platform admin share the exact same `applicationId`, `version`,
 *   and decision endpoint (`POST /api/player/applications/:applicationId/decision`).
 * - Private verification screenshots never use permanent public URLs; every access is
 *   re-authorized via `/api/player/applications/:applicationId/evidence/:attachmentId`.
 */

export const PLAYER_IDEMPOTENCY_HEADER = 'Idempotency-Key' as const;

export const PLAYER_INTRO_MIN = 10;
export const PLAYER_INTRO_MAX = 500;
export const PLAYER_COVER_INTRO_MIN = 1;
export const PLAYER_COVER_INTRO_MAX = 100;
export const PLAYER_SERVICE_NAME_MIN = 1;
export const PLAYER_SERVICE_NAME_MAX = 80;
export const PLAYER_SERVICE_DESC_MIN = 1;
export const PLAYER_SERVICE_DESC_MAX = 300;
export const PLAYER_GAME_ACCOUNT_ID_MAX = 64;
export const PLAYER_REJECTION_REASON_MIN = 1;
export const PLAYER_REJECTION_REASON_MAX = 300;
/** Short enough for the companion's notification row to show the whole reason. */
export const PLAYER_VOICE_REMOVAL_REASON_MAX = 80;
export const PLAYER_VOICE_MIN_SECONDS = 5;
export const PLAYER_VOICE_MAX_SECONDS = 30;
export const PLAYER_DEFAULT_MAX_SERVICES_PER_GAME = 1;
export const PLAYER_MAX_SCREENSHOTS_PER_APPLICATION = 4;
export const PLAYER_PLAY_STYLE_MAX = playStyleLimit;

export const PLAYER_IMAGE_MIMES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type PlayerImageMime = (typeof PLAYER_IMAGE_MIMES)[number];
export const PLAYER_IMAGE_MAX_BYTES = 5 * 1024 * 1024;

/**
 * Image upload purposes reserved for companion applications (signed-upload contract).
 * The voice greeting uses its own purpose, `player_voice` (see `voiceGreeting.ts`).
 */
export const PLAYER_UPLOAD_PURPOSES = ['player_cover', 'player_game_screenshot'] as const;
export type PlayerUploadPurpose = (typeof PLAYER_UPLOAD_PURPOSES)[number];
export const PlayerUploadPurposeSchema = z.enum(PLAYER_UPLOAD_PURPOSES);

/** Joint Spec §3.1 canonical application types. */
export const PLAYER_APPLICATION_TYPES = ['FIRST_PLAYER', 'ADD_GAME', 'EDIT_GAME_PROFILE'] as const;
export type PlayerApplicationType = (typeof PLAYER_APPLICATION_TYPES)[number];
export const PlayerApplicationTypeSchema = z.enum(PLAYER_APPLICATION_TYPES);

/** Player Center PRD §5.4 + Joint Spec §5.1 application lifecycle statuses. */
export const PLAYER_APPLICATION_STATUSES = [
  'DRAFT',
  'PENDING_REVIEW',
  'APPROVED',
  'REJECTED',
  'WITHDRAWN',
] as const;
export type PlayerApplicationStatus = (typeof PLAYER_APPLICATION_STATUSES)[number];
export const PlayerApplicationStatusSchema = z.enum(PLAYER_APPLICATION_STATUSES);

/** Active queue statuses (excludes DRAFT; matches AgencyPlayerApplication queue items). */
export const PLAYER_SUBMITTED_APPLICATION_STATUSES = [
  'PENDING_REVIEW',
  'APPROVED',
  'REJECTED',
  'WITHDRAWN',
] as const;
export type PlayerSubmittedApplicationStatus = (typeof PLAYER_SUBMITTED_APPLICATION_STATUSES)[number];
export const PlayerSubmittedApplicationStatusSchema = z.enum(PLAYER_SUBMITTED_APPLICATION_STATUSES);

/** Player Center PRD §5.5.1 work status; first approval defaults to OFFLINE (PC-49). */
export const PLAYER_WORK_STATUSES = ['ONLINE', 'BUSY', 'OFFLINE'] as const;
export type PlayerWorkStatus = (typeof PLAYER_WORK_STATUSES)[number];
export const PlayerWorkStatusSchema = z.enum(PLAYER_WORK_STATUSES);

/** Player Center PRD §5.1 Me entry states. */
export const PLAYER_ELIGIBILITY_STATUSES = [
  'NOT_APPLIED',
  'DRAFT',
  'FIRST_PENDING',
  'FIRST_REJECTED',
  'APPROVED',
  'SUSPENDED',
] as const;
export type PlayerEligibilityStatus = (typeof PLAYER_ELIGIBILITY_STATUSES)[number];
export const PlayerEligibilityStatusSchema = z.enum(PLAYER_ELIGIBILITY_STATUSES);

/** Per-game qualification status for an approved player. */
export const PLAYER_GAME_STATUSES = ['PENDING_REVIEW', 'APPROVED', 'REJECTED', 'REMOVED'] as const;
export type PlayerGameStatus = (typeof PLAYER_GAME_STATUSES)[number];
export const PlayerGameStatusSchema = z.enum(PLAYER_GAME_STATUSES);

export const PLAYER_REVIEW_SOURCES = ['OWNER', 'PLATFORM'] as const;
export type PlayerReviewSource = (typeof PLAYER_REVIEW_SOURCES)[number];
export const PlayerReviewSourceSchema = z.enum(PLAYER_REVIEW_SOURCES);

export const PLAYER_REVIEW_ACTIONS = ['APPROVE', 'REJECT'] as const;
export type PlayerReviewAction = (typeof PLAYER_REVIEW_ACTIONS)[number];
export const PlayerReviewActionSchema = z.enum(PLAYER_REVIEW_ACTIONS);

export const PLAYER_APPLICATION_VIEWER_SCOPES = ['APPLICANT', 'AGENCY_OWNER', 'PLATFORM_ADMIN'] as const;
export type PlayerApplicationViewerScope = (typeof PLAYER_APPLICATION_VIEWER_SCOPES)[number];
export const PlayerApplicationViewerScopeSchema = z.enum(PLAYER_APPLICATION_VIEWER_SCOPES);

export const PLAYER_APPLICATION_ACTIONS = ['EDIT_DRAFT', 'WITHDRAW', 'RESUBMIT', 'APPROVE', 'REJECT'] as const;
export type PlayerApplicationAction = (typeof PLAYER_APPLICATION_ACTIONS)[number];
export const PlayerApplicationActionSchema = z.enum(PLAYER_APPLICATION_ACTIONS);

export const PLAYER_CENTER_ACTIONS = [
  'START_FIRST_APPLICATION',
  'CONTINUE_DRAFT',
  'WITHDRAW_FIRST_APPLICATION',
  'RESUBMIT_FIRST_APPLICATION',
  'ADD_GAME',
  'SET_ONLINE',
  'SET_BUSY',
  'SET_OFFLINE',
] as const;
export type PlayerCenterAction = (typeof PLAYER_CENTER_ACTIONS)[number];
export const PlayerCenterActionSchema = z.enum(PLAYER_CENTER_ACTIONS);

export const PLAYER_APPLICATION_FIELDS = [
  'gameId',
  'gameAccountId',
  'rank',
  'server',
  'role',
  'platform',
  'style',
  'introduction',
  'screenshot',
  'coverImage',
  'coverIntro',
  'voiceGreeting',
  'services',
  'serviceName',
  'serviceDescription',
  'unit',
  'unitPrice',
  'rulesAccepted',
  'reason',
  'workStatus',
] as const;
export type PlayerApplicationField = (typeof PLAYER_APPLICATION_FIELDS)[number];
export const PlayerApplicationFieldSchema = z.enum(PLAYER_APPLICATION_FIELDS);

export const PLAYER_APPLICATION_ERROR_CODES = {
  // 403 Forbidden (J02, J03, J08)
  SELF_REVIEW_FORBIDDEN: 'PLAYER_SELF_REVIEW_FORBIDDEN',
  REVIEW_PERMISSION_LOST: 'PLAYER_REVIEW_PERMISSION_LOST',
  EVIDENCE_FORBIDDEN: 'PLAYER_EVIDENCE_FORBIDDEN',
  SUSPENDED: 'PLAYER_SUSPENDED',
  // 404 Not Found
  APPLICATION_NOT_FOUND: 'PLAYER_APPLICATION_NOT_FOUND',
  DRAFT_NOT_FOUND: 'PLAYER_DRAFT_NOT_FOUND',
  GAME_NOT_FOUND: 'PLAYER_GAME_NOT_FOUND',
  SERVICE_NOT_FOUND: 'PLAYER_SERVICE_NOT_FOUND',
  // 409 State / Concurrency Conflicts (J02, J04, J05)
  VERSION_CONFLICT: 'PLAYER_APPLICATION_VERSION_CONFLICT',
  ALREADY_DECIDED: 'PLAYER_APPLICATION_ALREADY_DECIDED',
  NOT_PENDING: 'PLAYER_APPLICATION_NOT_PENDING',
  FIRST_APPLICATION_PENDING: 'PLAYER_FIRST_APPLICATION_PENDING',
  APPLICATION_REQUIRED: 'PLAYER_APPLICATION_REQUIRED',
  GAME_ALREADY_APPROVED: 'PLAYER_GAME_ALREADY_APPROVED',
  GAME_APPLICATION_PENDING: 'PLAYER_GAME_APPLICATION_PENDING',
  SERVICE_LIMIT_REACHED: 'PLAYER_SERVICE_LIMIT_REACHED',
  LAST_SERVICE_REQUIRED: 'PLAYER_LAST_SERVICE_REQUIRED',
  POLICY_VERSION_STALE: 'PLAYER_POLICY_VERSION_STALE',
  WORK_STATUS_BLOCKED: 'PLAYER_WORK_STATUS_BLOCKED',
  IDEMPOTENCY_CONFLICT: 'IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_BODY',
  // 422 Validation
  VALIDATION_FAILED: 'PLAYER_VALIDATION_FAILED',
  REASON_REQUIRED: 'PLAYER_REASON_REQUIRED',
  ATTACHMENT_INVALID: 'PLAYER_ATTACHMENT_INVALID',
  IDEMPOTENCY_KEY_REQUIRED: 'IDEMPOTENCY_KEY_REQUIRED',
} as const;
export type PlayerApplicationErrorCode =
  (typeof PLAYER_APPLICATION_ERROR_CODES)[keyof typeof PLAYER_APPLICATION_ERROR_CODES];

export const PLAYER_APPLICATION_NOTIFICATION_PREFIX = 'PLAYER_APPLICATION_' as const;
export const PLAYER_APPLICATION_NOTIFICATION_KINDS = [
  'PLAYER_APPLICATION_SUBMITTED',
  'PLAYER_APPLICATION_APPROVED',
  'PLAYER_APPLICATION_REJECTED',
] as const;
export type PlayerApplicationNotificationKind = (typeof PLAYER_APPLICATION_NOTIFICATION_KINDS)[number];
export const PlayerApplicationNotificationKindSchema = z.enum(PLAYER_APPLICATION_NOTIFICATION_KINDS);

export const isPlayerApplicationNotificationKind = (kind: string | null | undefined): boolean =>
  typeof kind === 'string' && kind.startsWith(PLAYER_APPLICATION_NOTIFICATION_PREFIX);

/**
 * Dedupe key for player application notifications (Player PRD §5.11.3 & Joint Spec §7.3).
 * Ensures the same `(applicationId, version, status)` never emits duplicate notifications.
 */
export function playerApplicationNotificationDedupeKey(
  applicationId: string,
  version: number,
  status: PlayerSubmittedApplicationStatus,
): string {
  return `player_app:${applicationId}:v${version}:${status}`;
}

export const PlayerPositiveVersionSchema = z.number().int().positive();
export const PlayerEpochMsSchema = z.number().int().nonnegative();
export const PlayerIdempotencyKeySchema = z.string().trim().min(8).max(128).regex(/^[A-Za-z0-9_.:-]+$/);

export const PlayerApplicantSummarySchema = z.object({
  userId: z.string().min(1),
  nickname: z.string().min(1),
  avatarUrl: z.string().nullable(),
});
export type PlayerApplicantSummary = z.infer<typeof PlayerApplicantSummarySchema>;

export const PlayerApplicationDecisionRecordSchema = z.object({
  action: PlayerReviewActionSchema,
  source: PlayerReviewSourceSchema,
  reason: z.string().trim().min(PLAYER_REJECTION_REASON_MIN).max(PLAYER_REJECTION_REASON_MAX).optional(),
  decidedAt: PlayerEpochMsSchema,
}).superRefine((value, ctx) => {
  if (value.action === 'REJECT' && !value.reason) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['reason'],
      message: 'Rejection reason is required',
    });
  }
});
export type PlayerApplicationDecisionRecord = z.infer<typeof PlayerApplicationDecisionRecordSchema>;

/**
 * Optional voice greeting of one game profile.
 * `audioKey` is the storage key from `POST /api/uploads/signed` with purpose `player_voice`; a
 * submitted greeting must carry one. `durationSec` is what the client measured; on submit the
 * server replaces it with the duration it reads from the stored file. Rows saved before recordings
 * existed carry a duration only and are treated as having no greeting.
 */
export const PlayerVoiceGreetingSchema = z.object({
  durationSec: z.number().min(PLAYER_VOICE_MIN_SECONDS).max(PLAYER_VOICE_MAX_SECONDS),
  audioKey: z.string().trim().min(1).max(200).optional(),
  sourceGameId: z.string().min(1).nullable().optional(),
});
export type PlayerVoiceGreeting = z.infer<typeof PlayerVoiceGreetingSchema>;

/** What a viewer of an application gets: where to play it, never the storage key. */
export const PlayerVoiceGreetingViewSchema = z.object({
  durationSec: z.number(),
  accessPath: z.string().regex(/^\/api\/player\/applications\/[^/]+\/voice$/),
  /** True for a platform reviewer while this recording is the public one of the game: it can be taken down. */
  removable: z.boolean().optional(),
});
export type PlayerVoiceGreetingView = z.infer<typeof PlayerVoiceGreetingViewSchema>;

export const PlayerServiceItemInputSchema = z.object({
  name: z.string().trim().min(PLAYER_SERVICE_NAME_MIN).max(PLAYER_SERVICE_NAME_MAX),
  description: z.string().trim().min(PLAYER_SERVICE_DESC_MIN).max(PLAYER_SERVICE_DESC_MAX),
  unit: z.enum(serviceUnits),
  unitPrice: z.number().positive(),
});
export type PlayerServiceItemInput = z.infer<typeof PlayerServiceItemInputSchema>;

export const PlayerServiceItemSchema = PlayerServiceItemInputSchema.extend({
  serviceId: z.string().min(1),
  playerId: z.string().min(1),
  gameId: z.string().min(1),
  listed: z.boolean(),
  deletedAt: PlayerEpochMsSchema.nullable(),
  createdAt: PlayerEpochMsSchema,
  updatedAt: PlayerEpochMsSchema,
});
export type PlayerServiceItem = z.infer<typeof PlayerServiceItemSchema>;

export const PlayerServiceCreateInputSchema = PlayerServiceItemInputSchema.extend({
  policyVersion: z.string().trim().min(1).max(64),
}).strict();
export type PlayerServiceCreateInput = z.infer<typeof PlayerServiceCreateInputSchema>;

export const PlayerServiceCreateResponseSchema = z.object({
  service: PlayerServiceItemSchema,
  usedServiceCount: z.number().int().nonnegative(),
  maxServicesPerGame: z.number().int().positive(),
  remainingServiceSlots: z.number().int().nonnegative(),
});
export type PlayerServiceCreateResponse = z.infer<typeof PlayerServiceCreateResponseSchema>;

export const PlayerServicePatchInputSchema = z.object({
  name: z.string().trim().min(PLAYER_SERVICE_NAME_MIN).max(PLAYER_SERVICE_NAME_MAX).optional(),
  description: z.string().trim().min(PLAYER_SERVICE_DESC_MIN).max(PLAYER_SERVICE_DESC_MAX).optional(),
  unit: z.enum(serviceUnits).optional(),
  unitPrice: z.number().positive().optional(),
  listed: z.boolean().optional(),
  policyVersion: z.string().trim().min(1).max(64).optional(),
}).strict().refine(
  value =>
    value.name !== undefined ||
    value.description !== undefined ||
    value.unit !== undefined ||
    value.unitPrice !== undefined ||
    value.listed !== undefined,
  { message: 'At least one service field must be provided' },
);
export type PlayerServicePatchInput = z.infer<typeof PlayerServicePatchInputSchema>;

export const PlayerGameFieldPolicySchema = z.object({
  field: z.enum(gameFields),
  visible: z.boolean(),
  required: z.boolean(),
  options: z.array(z.string()).optional(),
});
export type PlayerGameFieldPolicy = z.infer<typeof PlayerGameFieldPolicySchema>;

export const PlayerUnitPriceRangeSchema = z.object({
  unit: z.enum(serviceUnits),
  minCoins: z.number().positive(),
  maxCoins: z.number().positive(),
  enabled: z.boolean(),
}).refine(value => value.minCoins <= value.maxCoins, {
  message: 'minCoins must be less than or equal to maxCoins',
  path: ['maxCoins'],
});
export type PlayerUnitPriceRange = z.infer<typeof PlayerUnitPriceRangeSchema>;

/** Response for `GET /api/player/games/:gameId/policy` (Joint Spec §4, J05). */
export const PlayerGamePolicySchema = z.object({
  gameId: z.string().min(1),
  gameName: z.string().min(1),
  region: RegionSchema,
  policyVersion: z.string().min(1),
  enabled: z.boolean(),
  fields: z.array(PlayerGameFieldPolicySchema),
  screenshotRequired: z.boolean(),
  /** False by default: the greeting is optional (owner decision). */
  voiceGreetingRequired: z.boolean(),
  allowedUnits: z.array(z.enum(serviceUnits)),
  priceRanges: z.array(PlayerUnitPriceRangeSchema),
  maxServicesPerGame: z.number().int().positive(),
  usedServiceCount: z.number().int().nonnegative(),
  remainingServiceSlots: z.number().int().nonnegative(),
});
export type PlayerGamePolicy = z.infer<typeof PlayerGamePolicySchema>;

export const PlayerGameDetailsInputSchema = z.object({
  gameAccountId: z.string().trim().max(PLAYER_GAME_ACCOUNT_ID_MAX).nullable().optional(),
  rank: z.string().trim().max(64).nullable().optional(),
  role: z.string().trim().max(64).nullable().optional(),
  server: z.string().trim().max(64).nullable().optional(),
  platform: z.string().trim().max(64).nullable().optional(),
  style: z.string()
    .refine(val => playStyleLength(cleanPlayStyle(val)) <= PLAYER_PLAY_STYLE_MAX, {
      message: `Play style must be at most ${PLAYER_PLAY_STYLE_MAX} characters`,
    })
    .nullable()
    .optional(),
  introduction: z.string().trim().min(PLAYER_INTRO_MIN).max(PLAYER_INTRO_MAX),
  /** Storage keys from `POST /api/uploads/signed` with purpose `player_game_screenshot`. */
  screenshotKeys: z.array(z.string().trim().min(1)).max(PLAYER_MAX_SCREENSHOTS_PER_APPLICATION).optional(),
});
export type PlayerGameDetailsInput = z.infer<typeof PlayerGameDetailsInputSchema>;

export const PlayerPresentationInputSchema = z.object({
  /** Storage key from `POST /api/uploads/signed` with purpose `player_cover`. */
  coverImageKey: z.string().trim().min(1).nullable().optional(),
  /** Independent copy from another approved game of the same user (PC-38). */
  reusedCoverFromGameId: z.string().trim().min(1).nullable().optional(),
  coverIntro: z.string().trim().min(PLAYER_COVER_INTRO_MIN).max(PLAYER_COVER_INTRO_MAX),
  /** Optional. Null or absent means no greeting. */
  voiceGreeting: PlayerVoiceGreetingSchema.nullable().optional(),
});
export type PlayerPresentationInput = z.infer<typeof PlayerPresentationInputSchema>;

/** `PUT /api/player/drafts/:draftId` request payload (Joint Spec §4). */
export const PlayerDraftSaveInputSchema = z.object({
  type: PlayerApplicationTypeSchema,
  gameId: z.string().trim().min(1),
  step: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  expectedVersion: PlayerPositiveVersionSchema.optional(),
  gameDetails: PlayerGameDetailsInputSchema.partial().optional(),
  presentation: PlayerPresentationInputSchema.partial().optional(),
  services: z.array(PlayerServiceItemInputSchema.partial()).optional(),
});
export type PlayerDraftSaveInput = z.infer<typeof PlayerDraftSaveInputSchema>;

export const PlayerDraftResponseSchema = z.object({
  draftId: z.string().min(1),
  version: PlayerPositiveVersionSchema,
  type: PlayerApplicationTypeSchema,
  gameId: z.string().min(1),
  step: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  status: z.literal('DRAFT'),
  savedAt: PlayerEpochMsSchema,
});
export type PlayerDraftResponse = z.infer<typeof PlayerDraftResponseSchema>;

export const PlayerDraftDetailSchema = PlayerDraftResponseSchema.extend({
  form: PlayerDraftSaveInputSchema,
});
export type PlayerDraftDetail = z.infer<typeof PlayerDraftDetailSchema>;

/**
 * `POST /api/player/applications` request payload (Joint Spec §4).
 * - `FIRST_PLAYER` and `ADD_GAME` require at least 1 service item.
 * - `EDIT_GAME_PROFILE` updates profile fields only and MUST NOT overwrite later price changes (Joint Spec §3.1).
 */
export const PlayerApplicationSubmitInputSchema = z.object({
  type: PlayerApplicationTypeSchema,
  gameId: z.string().trim().min(1),
  draftId: z.string().trim().min(1).optional(),
  draftVersion: PlayerPositiveVersionSchema.optional(),
  policyVersion: z.string().trim().min(1).max(64),
  rulesVersion: z.string().trim().min(1).max(64),
  rulesAccepted: z.literal(true),
  gameDetails: PlayerGameDetailsInputSchema,
  presentation: PlayerPresentationInputSchema,
  services: z.array(PlayerServiceItemInputSchema).optional(),
}).superRefine((value, ctx) => {
  if ((value.type === 'FIRST_PLAYER' || value.type === 'ADD_GAME') && (!value.services || value.services.length < 1)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['services'],
      message: 'At least one service item is required for FIRST_PLAYER and ADD_GAME applications',
    });
  }
  if (value.type === 'EDIT_GAME_PROFILE' && value.services && value.services.length > 0) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['services'],
      message: 'EDIT_GAME_PROFILE must not submit or overwrite service pricing',
    });
  }
});
export type PlayerApplicationSubmitInput = z.infer<typeof PlayerApplicationSubmitInputSchema>;

export const PlayerApplicationSubmitResponseSchema = z.object({
  applicationId: z.string().min(1),
  version: PlayerPositiveVersionSchema,
  type: PlayerApplicationTypeSchema,
  status: z.literal('PENDING_REVIEW'),
  gameId: z.string().min(1),
  submittedAt: PlayerEpochMsSchema,
});
export type PlayerApplicationSubmitResponse = z.infer<typeof PlayerApplicationSubmitResponseSchema>;

/** `POST /api/player/applications/:applicationId/withdraw` (Joint Spec §4 & §5.1 J04). */
export const PlayerApplicationWithdrawInputSchema = z.object({
  expectedVersion: PlayerPositiveVersionSchema,
});
export type PlayerApplicationWithdrawInput = z.infer<typeof PlayerApplicationWithdrawInputSchema>;

export const PlayerApplicationWithdrawResponseSchema = z.object({
  applicationId: z.string().min(1),
  version: PlayerPositiveVersionSchema,
  status: z.literal('WITHDRAWN'),
  draftId: z.string().min(1),
});
export type PlayerApplicationWithdrawResponse = z.infer<typeof PlayerApplicationWithdrawResponseSchema>;

/**
 * Shared review decision input for `POST /api/player/applications/:applicationId/decision`.
 * Used identically by Agency Owners and Platform Admins (Joint Spec §4 & §5.1, J02–J04).
 * The server derives `source` ('OWNER' | 'PLATFORM') strictly from the authenticated session
 * and current active agency membership; clients never pass `source`.
 */
export const PlayerApplicationDecisionInputSchema = z.object({
  action: PlayerReviewActionSchema,
  expectedVersion: PlayerPositiveVersionSchema,
  reason: z.string().trim().max(PLAYER_REJECTION_REASON_MAX).optional(),
}).superRefine((value, ctx) => {
  if (value.action === 'REJECT' && (!value.reason || value.reason.length < PLAYER_REJECTION_REASON_MIN)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['reason'],
      message: 'Rejection reason is required when rejecting an application',
    });
  }
});
export type PlayerApplicationDecisionInput = z.infer<typeof PlayerApplicationDecisionInputSchema>;

/** Platform takedown of one approved voice greeting. The reason is shown to the companion. */
export const PlayerVoiceRemovalInputSchema = z.object({
  reason: z.string().trim().min(1).max(PLAYER_VOICE_REMOVAL_REASON_MAX),
}).strict();
export type PlayerVoiceRemovalInput = z.infer<typeof PlayerVoiceRemovalInputSchema>;
/** `removed` is false when the recording was already off the game (taken down before, or replaced). */
export type PlayerVoiceRemovalResponse = { applicationId: string; gameId: string; removed: boolean };

/**
 * Shared review decision response (Joint Spec §5.1).
 * On `FIRST_PLAYER` approval: `workStatus: 'OFFLINE'`, `listed: true` (PC-49 / J01).
 */
export const PlayerApplicationDecisionResponseSchema = z.object({
  applicationId: z.string().min(1),
  type: PlayerApplicationTypeSchema,
  version: PlayerPositiveVersionSchema,
  status: z.enum(['APPROVED', 'REJECTED']),
  source: PlayerReviewSourceSchema,
  reason: z.string().trim().min(PLAYER_REJECTION_REASON_MIN).max(PLAYER_REJECTION_REASON_MAX).nullable().optional(),
  decidedAt: PlayerEpochMsSchema,
  gameId: z.string().min(1),
  playerId: z.string().min(1).optional(),
  workStatus: PlayerWorkStatusSchema.optional(),
  listed: z.boolean().optional(),
});
export type PlayerApplicationDecisionResponse = z.infer<typeof PlayerApplicationDecisionResponseSchema>;

/**
 * Private verification screenshot reference (PC-35, J08).
 * NEVER carries a permanent public CDN/S3 URL; `accessPath` points to an auth-gated
 * backend route that re-verifies ownership/agency-owner/admin permission on every fetch.
 */
export const PlayerEvidenceAttachmentViewSchema = z.object({
  attachmentId: z.string().min(1),
  mime: z.enum(PLAYER_IMAGE_MIMES),
  accessPath: z.string().regex(/^\/api\/player\/applications\/[^/]+\/evidence\/[^/]+$/),
});
export type PlayerEvidenceAttachmentView = z.infer<typeof PlayerEvidenceAttachmentViewSchema>;

/**
 * Full application detail returned by `GET /api/player/applications/:applicationId` (Joint Spec §4, J03, J08).
 * Bound to `membershipId` and `agencyId` at submission time so leaving or changing agencies
 * never transfers old private verification materials to a new agency (J03).
 */
export const PlayerApplicationDetailSchema = z.object({
  applicationId: z.string().min(1),
  version: PlayerPositiveVersionSchema,
  type: PlayerApplicationTypeSchema,
  status: PlayerSubmittedApplicationStatusSchema,
  gameId: z.string().min(1),
  gameName: z.string().min(1),
  region: RegionSchema,
  applicant: PlayerApplicantSummarySchema,
  /** Membership active when the application was submitted (J03 permission scope). */
  membershipId: z.string().min(1).nullable(),
  agencyId: z.string().min(1).nullable(),
  viewerScope: PlayerApplicationViewerScopeSchema,
  gameDetails: z.object({
    gameAccountId: z.string().nullable().optional(),
    rank: z.string().nullable().optional(),
    role: z.string().nullable().optional(),
    server: z.string().nullable().optional(),
    platform: z.string().nullable().optional(),
    style: z.string().nullable().optional(),
    introduction: z.string(),
    evidenceAttachments: z.array(PlayerEvidenceAttachmentViewSchema),
  }),
  presentation: z.object({
    coverUrl: z.string().nullable(),
    coverIntro: z.string(),
    /** Null when there is no recording, or the viewer may no longer play it. */
    voiceGreeting: PlayerVoiceGreetingViewSchema.nullable().optional(),
  }),
  services: z.array(PlayerServiceItemInputSchema),
  submittedAt: PlayerEpochMsSchema,
  decision: PlayerApplicationDecisionRecordSchema.nullable().optional(),
  allowedActions: z.array(PlayerApplicationActionSchema),
});
export type PlayerApplicationDetail = z.infer<typeof PlayerApplicationDetailSchema>;

/**
 * `GET /api/player/me/center` entry response (Joint Spec §4, Player PRD §5.1).
 * Clients render actions from `allowedActions` and `blockedReason`, never inferring
 * booking eligibility from role names.
 */
export const PlayerCenterEntrySchema = z.object({
  eligibilityStatus: PlayerEligibilityStatusSchema,
  playerId: z.string().min(1).nullable(),
  region: RegionSchema.nullable(),
  workStatus: PlayerWorkStatusSchema.nullable(),
  approvedGameCount: z.number().int().nonnegative(),
  listedServiceCount: z.number().int().nonnegative(),
  firstApplication: z.object({
    applicationId: z.string().min(1),
    version: PlayerPositiveVersionSchema,
    status: PlayerApplicationStatusSchema,
    gameId: z.string().min(1),
    gameName: z.string().min(1),
    submittedAt: PlayerEpochMsSchema.nullable(),
    decision: PlayerApplicationDecisionRecordSchema.nullable().optional(),
  }).nullable(),
  allowedActions: z.array(PlayerCenterActionSchema),
  blockedReason: z.string().nullable(),
});
export type PlayerCenterEntry = z.infer<typeof PlayerCenterEntrySchema>;

/** `PATCH /api/player/me/work-status` request payload (Player PRD §5.5.1). */
export const PlayerWorkStatusUpdateInputSchema = z.object({
  workStatus: PlayerWorkStatusSchema,
});
export type PlayerWorkStatusUpdateInput = z.infer<typeof PlayerWorkStatusUpdateInputSchema>;

/** Per-game summary inside Game Services (Card 1–3 contract). */
export const PlayerGameSummarySchema = z.object({
  playerGameId: z.string().min(1),
  playerId: z.string().min(1),
  gameId: z.string().min(1),
  gameName: z.string().min(1),
  status: PlayerGameStatusSchema,
  approvedProfileVersion: z.number().int().nonnegative(),
  pendingApplicationId: z.string().min(1).nullable(),
  pendingApplicationVersion: PlayerPositiveVersionSchema.nullable(),
  latestRejectionReason: z.string().nullable(),
  coverUrl: z.string().nullable(),
  coverIntro: z.string(),
  services: z.array(PlayerServiceItemSchema),
  maxServicesPerGame: z.number().int().positive(),
});
export type PlayerGameSummary = z.infer<typeof PlayerGameSummarySchema>;

// Applicant-only editing. Old approved profiles may predate the current input limits.
export const PlayerGameEditSchema = z.object({
  gameId: z.string().min(1),
  approvedProfileVersion: PlayerPositiveVersionSchema,
  gameDetails: z.object({
    gameAccountId: z.string().nullable(),
    rank: z.string().nullable(),
    role: z.string().nullable(),
    server: z.string().nullable(),
    platform: z.string().nullable(),
    style: z.string().nullable(),
    introduction: z.string(),
    screenshotKeys: z.array(z.string()),
  }),
  presentation: z.object({
    coverImageKey: z.string().nullable(),
    coverIntro: z.string(),
    voiceGreeting: PlayerVoiceGreetingSchema.nullable(),
  }),
});
export type PlayerGameEdit = z.infer<typeof PlayerGameEditSchema>;

/** Encode the entire storage key as one path segment. Returns private image bytes. */
export type PlayerPrivateImage = { mime: PlayerImageMime; bytes: Uint8Array };
export const playerPrivateImagePath = (key: string) => '/api/player/me/images/' + encodeURIComponent(key);

/** Canonical route table for Companion Multi-Game Applications & Services (Joint Spec §4). */
export const PLAYER_APPLICATION_API_ROUTES = {
  center: { method: 'GET', path: '/api/player/me/center', requiresIdempotencyKey: false },
  updateWorkStatus: { method: 'PATCH', path: '/api/player/me/work-status', requiresIdempotencyKey: true },
  gamePolicy: { method: 'GET', path: '/api/player/games/:gameId/policy', requiresIdempotencyKey: false },
  getGameEdit: { method: 'GET', path: '/api/player/me/games/:gameId/edit', requiresIdempotencyKey: false },
  getPrivateImage: { method: 'GET', path: '/api/player/me/images/:key', requiresIdempotencyKey: false },
  /** The applicant's own recording (draft, pending or approved). */
  getOwnVoice: { method: 'GET', path: '/api/player/me/voice/:key', requiresIdempotencyKey: false },
  /** An approved greeting; no sign-in. */
  getVoice: { method: 'GET', path: '/api/player/voice/:key', requiresIdempotencyKey: false },
  /** The recording of one application: the applicant, or whoever may review it while it is pending. */
  getApplicationVoice: { method: 'GET', path: '/api/player/applications/:applicationId/voice', requiresIdempotencyKey: false },
  /** Returns PlayerDraftDetail, including a restored draft after rejection or withdrawal. */
  getGameDraft: { method: 'GET', path: '/api/player/me/drafts/:type/:gameId', requiresIdempotencyKey: false },
  getDraft: { method: 'GET', path: '/api/player/drafts/:draftId', requiresIdempotencyKey: false },
  getCover: { method: 'GET', path: '/api/player/covers/:key', requiresIdempotencyKey: false },
  saveDraft: { method: 'PUT', path: '/api/player/drafts/:draftId', requiresIdempotencyKey: true },
  submitApplication: { method: 'POST', path: '/api/player/applications', requiresIdempotencyKey: true },
  getApplication: { method: 'GET', path: '/api/player/applications/:applicationId', requiresIdempotencyKey: false },
  getEvidence: {
    method: 'GET',
    path: '/api/player/applications/:applicationId/evidence/:attachmentId',
    requiresIdempotencyKey: false,
  },
  withdrawApplication: {
    method: 'POST',
    path: '/api/player/applications/:applicationId/withdraw',
    requiresIdempotencyKey: true,
  },
  /** Shared between Agency Owner and Platform Admin (J02–J04). */
  decideApplication: {
    method: 'POST',
    path: '/api/player/applications/:applicationId/decision',
    requiresIdempotencyKey: true,
  },
  createService: { method: 'POST', path: '/api/player/games/:gameId/services', requiresIdempotencyKey: true },
  updateService: { method: 'PATCH', path: '/api/player/services/:serviceId', requiresIdempotencyKey: true },
  deleteService: { method: 'DELETE', path: '/api/player/services/:serviceId', requiresIdempotencyKey: true },
  adminListApplications: { method: 'GET', path: '/api/admin/player/applications', requiresIdempotencyKey: false },
  /** Platform only: take the approved recording of this application off its game. */
  adminRemoveVoice: {
    method: 'POST',
    path: '/api/admin/player/applications/:applicationId/voice/removal',
    requiresIdempotencyKey: true,
  },
} as const;

export type PlayerContractDeps = {
  region: Region;
  serviceUnit: ServiceUnit;
  gameField: GameField;
};
