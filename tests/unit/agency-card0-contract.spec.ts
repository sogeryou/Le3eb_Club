import { describe, expect, it } from 'vitest';
import {
  ADMIN_AGENCY_API_ROUTES,
  AGENCY_AND_PLAYER_UPLOAD_SPECS,
  AGENCY_API_ROUTES,
  AGENCY_ATTRIBUTION_API_ROUTES,
  AGENCY_COMMISSION_DEFAULT_RATE_BPS,
  AGENCY_COVER_MAX_BYTES,
  AGENCY_COVER_MIMES,
  AGENCY_ERROR_CODES,
  AGENCY_IDEMPOTENCY_HEADER,
  AGENCY_INTRO_MAX,
  AGENCY_INVITATION_STATUSES,
  AGENCY_INVITATION_TTL_MS,
  AGENCY_JOIN_REQUEST_TTL_MS,
  AGENCY_LEAVE_COOLDOWN_DEFAULT_DAYS,
  AGENCY_LEAVE_OWNER_TIMEOUT_MS,
  AGENCY_LEAVE_REASONS,
  AGENCY_LEAVE_STATUSES,
  AGENCY_LEAVE_TRANSITIONS,
  AGENCY_NAME_MAX,
  AGENCY_NAME_MIN,
  AGENCY_NOTE_MAX,
  AGENCY_NOTIFICATION_KINDS,
  AGENCY_NOTIFICATION_PREFIX,
  AGENCY_PUBLIC_ID_PATTERN,
  AGENCY_SETTLEMENT_TIMEZONE,
  AGENCY_UPLOAD_PURPOSES,
  AgencyAdminConfigPatchInputSchema,
  AgencyAdminDissolveInputSchema,
  AgencyAdminTransferOwnerInputSchema,
  AgencyCommissionSummarySchema,
  AgencyDecisionInputSchema,
  AgencyEntrySchema,
  AgencyErrorEnvelopeSchema,
  AgencyIdempotencyKeySchema,
  AgencyInvitationRespondInputSchema,
  AgencyLeaveAppealInputSchema,
  AgencyLeaveCreateInputSchema,
  AgencyLeaveRequestSchema,
  AgencyMemberPerformanceSchema,
  AgencyMemberSchema,
  AgencyNotificationPayloadSchema,
  AgencyPeriodQuerySchema,
  AgencyPlatformLeaveDecisionInputSchema,
  AgencyPlayerApplicationSchema,
  AgencyProfileChangeSchema,
  AgencyProfileInputSchema,
  AgencySearchResultSchema,
  AgencySummarySchema,
  AgencyWeeklySettlementRecordSchema,
  OrderAgencyAttributionSnapshotSchema,
  PLAYER_APPLICATION_API_ROUTES,
  PLAYER_APPLICATION_ERROR_CODES,
  PLAYER_APPLICATION_NOTIFICATION_KINDS,
  PLAYER_APPLICATION_NOTIFICATION_PREFIX,
  PLAYER_APPLICATION_TYPES,
  PLAYER_DEFAULT_MAX_SERVICES_PER_GAME,
  PLAYER_INTRO_MAX,
  PLAYER_INTRO_MIN,
  PLAYER_UPLOAD_PURPOSES,
  PLAYER_VOICE_MAX_SECONDS,
  PLAYER_VOICE_MIN_SECONDS,
  PlayerApplicationDecisionInputSchema,
  PlayerApplicationDecisionResponseSchema,
  PlayerApplicationDetailSchema,
  PlayerApplicationSubmitInputSchema,
  PlayerApplicationWithdrawInputSchema,
  PlayerApplicationWithdrawResponseSchema,
  PlayerCenterEntrySchema,
  PlayerDraftSaveInputSchema,
  PlayerEvidenceAttachmentViewSchema,
  PlayerGamePolicySchema,
  PlayerServiceCreateInputSchema,
  PlayerServiceCreateResponseSchema,
  REGION_AGENCY_MEMBERSHIP_ACTIVE_ERROR,
  agencyNotificationDedupeKey,
  canTransitionAgencyLeaveStatus,
  isAgencyNotificationKind,
  isOrderCommissionable,
  isPlayerApplicationNotificationKind,
  isSettledInMembershipInterval,
  playerApplicationNotificationDedupeKey,
} from '../../shared/agency.js';

const NOW = Date.UTC(2026, 11, 15, 9, 0, 0);
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const samplePerson = { userId: 'U100001', nickname: 'Sara', avatarUrl: null };
const sampleAgency = {
  id: 'ag_1',
  publicId: '482913',
  region: 'ar' as const,
  status: 'ACTIVE' as const,
  name: 'Night Owls',
  coverUrl: null,
  intro: 'Riyadh squad',
  owner: samplePerson,
  memberCount: 5,
};

describe('Card 0: Agency core limits, enums & validation (REPORT.md items 1–2, 6–8, 11)', () => {
  it('fixes exit reason enum and field length bounds', () => {
    expect(AGENCY_LEAVE_REASONS).toEqual(['NO_TIME', 'JOIN_ANOTHER', 'MANAGEMENT', 'OTHER']);
    expect(AGENCY_NAME_MIN).toBe(2);
    expect(AGENCY_NAME_MAX).toBe(30);
    expect(AGENCY_INTRO_MAX).toBe(300);
    expect(AGENCY_NOTE_MAX).toBe(300);
    expect(AGENCY_COVER_MAX_BYTES).toBe(5 * 1024 * 1024);
    expect(AGENCY_COVER_MIMES).toEqual(['image/jpeg', 'image/png', 'image/webp']);
    expect(AGENCY_JOIN_REQUEST_TTL_MS).toBe(7 * DAY);
    expect(AGENCY_INVITATION_TTL_MS).toBe(7 * DAY);
    expect(AGENCY_LEAVE_OWNER_TIMEOUT_MS).toBe(72 * HOUR);
    expect(AGENCY_LEAVE_COOLDOWN_DEFAULT_DAYS).toBe(7);
  });

  it('enforces 6-digit agency publicId and region isolation on AgencySummary', () => {
    expect(AGENCY_PUBLIC_ID_PATTERN.test('000123')).toBe(true);
    expect(AGENCY_PUBLIC_ID_PATTERN.test('482913')).toBe(true);
    expect(AGENCY_PUBLIC_ID_PATTERN.test('12345')).toBe(false);
    expect(AGENCY_PUBLIC_ID_PATTERN.test('1234567')).toBe(false);
    expect(AGENCY_PUBLIC_ID_PATTERN.test('12345a')).toBe(false);

    expect(AgencySummarySchema.safeParse(sampleAgency).success).toBe(true);
    expect(AgencySummarySchema.safeParse({ ...sampleAgency, publicId: '12345' }).success).toBe(false);
    expect(AgencySummarySchema.safeParse({ ...sampleAgency, region: 'jp' }).success).toBe(false);
  });

  it('validates AgencyProfileInput trimming and length boundaries', () => {
    expect(AgencyProfileInputSchema.safeParse({ name: '  AB  ', intro: '' }).success).toBe(true);
    expect(AgencyProfileInputSchema.safeParse({ name: 'A', intro: '' }).success).toBe(false);
    expect(AgencyProfileInputSchema.safeParse({ name: '   ', intro: '' }).success).toBe(false);
    expect(AgencyProfileInputSchema.safeParse({ name: 'x'.repeat(30), intro: 'y'.repeat(300), coverKey: 'uploads/u1/agency_cover/1.jpg' }).success).toBe(true);
    expect(AgencyProfileInputSchema.safeParse({ name: 'x'.repeat(31), intro: '' }).success).toBe(false);
    expect(AgencyProfileInputSchema.safeParse({ name: 'Valid', intro: 'y'.repeat(301) }).success).toBe(false);
  });

  it('covers invitation statuses, search result multi-apply actions, profile change diff, and optional appeal note', () => {
    expect(AGENCY_INVITATION_STATUSES).toEqual(['PENDING', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'REVOKED', 'INVALID']);
    expect(AgencyInvitationRespondInputSchema.safeParse({ action: 'ACCEPT', expectedVersion: 1 }).success).toBe(true);
    expect(AgencyInvitationRespondInputSchema.safeParse({ action: 'REVOKE', expectedVersion: 1 }).success).toBe(false);

    expect(
      AgencySearchResultSchema.safeParse({ ...sampleAgency, joinRequestPending: false, allowedActions: ['APPLY_JOIN'] }).success,
    ).toBe(true);
    expect(
      AgencySearchResultSchema.safeParse({ ...sampleAgency, joinRequestPending: true, allowedActions: [] }).success,
    ).toBe(true);

    const profileChange = {
      changeId: 'chg_1',
      agencyId: 'ag_1',
      version: 1,
      status: 'REJECTED' as const,
      profile: { name: 'New Name', coverUrl: null, intro: 'Updated intro' },
      previousProfile: { name: 'Night Owls', coverUrl: null, intro: 'Riyadh squad' },
      submittedAt: NOW - HOUR,
      decision: { action: 'REJECT' as const, source: 'PLATFORM' as const, reason: 'Inappropriate title', decidedAt: NOW },
      allowedActions: [],
    };
    expect(AgencyProfileChangeSchema.safeParse(profileChange).success).toBe(true);

    // Appeal works both without note (draft UI compatibility) and with optional note
    expect(AgencyLeaveAppealInputSchema.safeParse({ expectedVersion: 2 }).success).toBe(true);
    expect(AgencyLeaveAppealInputSchema.safeParse({ expectedVersion: 2, note: 'I finished all orders.' }).success).toBe(true);
    expect(AgencyLeaveAppealInputSchema.safeParse({ expectedVersion: 2, note: 'x'.repeat(301) }).success).toBe(false);
  });

  it('defines upload purpose contract without real voice storage', () => {
    expect(AGENCY_UPLOAD_PURPOSES).toEqual(['agency_cover']);
    expect(PLAYER_UPLOAD_PURPOSES).toEqual(['player_cover', 'player_game_screenshot']);
    expect(AGENCY_AND_PLAYER_UPLOAD_SPECS.agency_cover.visibility).toBe('public');
    expect(AGENCY_AND_PLAYER_UPLOAD_SPECS.player_cover.visibility).toBe('public');
    expect(AGENCY_AND_PLAYER_UPLOAD_SPECS.player_game_screenshot.visibility).toBe('private_review_only');
    expect('voice_greeting' in AGENCY_AND_PLAYER_UPLOAD_SPECS).toBe(false);
  });
});

describe('Card 0: AgencyEntry, leave state machine & admin-only transfer/dissolution (REPORT.md items 3–5)', () => {
  it('validates AgencyEntry shape for non-member, member, and owner', () => {
    const nonMemberEntry = {
      role: 'NONE' as const,
      region: 'ar' as const,
      allowedActions: ['CREATE_AGENCY', 'APPLY_JOIN', 'ACCEPT_INVITATION'] as const,
      cooldownUntil: null,
      leaveCooldownDays: 7,
      agency: null,
      membership: null,
      latestApplication: null,
      pendingInvitations: { count: 0, latest: null },
      leaveRequest: null,
      owner: null,
    };
    expect(AgencyEntrySchema.safeParse(nonMemberEntry).success).toBe(true);

    const ownerEntry = {
      role: 'OWNER' as const,
      region: 'ar' as const,
      allowedActions: [],
      cooldownUntil: null,
      leaveCooldownDays: 7,
      agency: sampleAgency,
      membership: { membershipId: 'm_owner', agencyId: 'ag_1', joinedAt: NOW - 30 * DAY },
      latestApplication: null,
      pendingInvitations: { count: 0, latest: null },
      leaveRequest: null,
      owner: {
        playerCount: 3,
        pending: { joinRequests: 1, playerApplications: 2, leaveRequests: 1 },
        profileChange: null,
      },
    };
    expect(AgencyEntrySchema.safeParse(ownerEntry).success).toBe(true);
  });

  it('enforces the agency leave state machine and PRD rule 18 direct ruling reason requirement', () => {
    expect(AGENCY_LEAVE_STATUSES).toEqual([
      'WAITING_OWNER',
      'OWNER_REJECTED',
      'WAITING_PLATFORM',
      'PLATFORM_REJECTED',
      'APPROVED',
      'WITHDRAWN',
    ]);
    // Valid transitions
    expect(canTransitionAgencyLeaveStatus('WAITING_OWNER', 'WAITING_PLATFORM')).toBe(true);
    expect(canTransitionAgencyLeaveStatus('WAITING_OWNER', 'OWNER_REJECTED')).toBe(true);
    expect(canTransitionAgencyLeaveStatus('WAITING_OWNER', 'WITHDRAWN')).toBe(true);
    expect(canTransitionAgencyLeaveStatus('OWNER_REJECTED', 'WAITING_PLATFORM')).toBe(true);
    expect(canTransitionAgencyLeaveStatus('OWNER_REJECTED', 'WITHDRAWN')).toBe(true);
    expect(canTransitionAgencyLeaveStatus('WAITING_PLATFORM', 'APPROVED')).toBe(true);
    expect(canTransitionAgencyLeaveStatus('WAITING_PLATFORM', 'PLATFORM_REJECTED')).toBe(true);
    expect(canTransitionAgencyLeaveStatus('WAITING_PLATFORM', 'WITHDRAWN')).toBe(true);
    // Forbidden transitions: cannot jump straight from WAITING_OWNER to APPROVED, and terminal states cannot transition
    expect(canTransitionAgencyLeaveStatus('WAITING_OWNER', 'APPROVED')).toBe(false);
    expect(canTransitionAgencyLeaveStatus('OWNER_REJECTED', 'APPROVED')).toBe(false);
    for (const terminal of ['APPROVED', 'PLATFORM_REJECTED', 'WITHDRAWN'] as const) {
      expect(AGENCY_LEAVE_TRANSITIONS[terminal]).toEqual([]);
    }

    // Leave creation
    expect(AgencyLeaveCreateInputSchema.safeParse({ reasonCode: 'NO_TIME' }).success).toBe(true);
    expect(AgencyLeaveCreateInputSchema.safeParse({ reasonCode: 'INVALID' }).success).toBe(false);

    // Owner decision requires reason on REJECT, optional on APPROVE
    expect(AgencyDecisionInputSchema.safeParse({ action: 'APPROVE', expectedVersion: 1 }).success).toBe(true);
    expect(AgencyDecisionInputSchema.safeParse({ action: 'REJECT', expectedVersion: 1, reason: '   ' }).success).toBe(false);
    expect(AgencyDecisionInputSchema.safeParse({ action: 'REJECT', expectedVersion: 1, reason: 'Active dispute' }).success).toBe(true);

    // Platform final ruling (PRD rule 18): OWNER_TIMEOUT / APPEAL require reason even on APPROVE
    expect(
      AgencyPlatformLeaveDecisionInputSchema.safeParse({ action: 'APPROVE', expectedVersion: 2, escalation: 'OWNER_APPROVED' }).success,
    ).toBe(true);
    expect(
      AgencyPlatformLeaveDecisionInputSchema.safeParse({ action: 'APPROVE', expectedVersion: 2, escalation: 'OWNER_TIMEOUT' }).success,
    ).toBe(false);
    expect(
      AgencyPlatformLeaveDecisionInputSchema.safeParse({
        action: 'APPROVE',
        expectedVersion: 2,
        escalation: 'OWNER_TIMEOUT',
        reason: 'Owner unresponsive for 72h; verified no active disputes.',
      }).success,
    ).toBe(true);
    expect(
      AgencyPlatformLeaveDecisionInputSchema.safeParse({ action: 'APPROVE', expectedVersion: 3, escalation: 'APPEAL' }).success,
    ).toBe(false);
    expect(
      AgencyPlatformLeaveDecisionInputSchema.safeParse({
        action: 'REJECT',
        expectedVersion: 3,
        escalation: 'APPEAL',
        reason: 'Member has unresolved service dispute.',
      }).success,
    ).toBe(true);

    // Full leave request DTO
    const leaveRequest = {
      requestId: 'lr_1',
      version: 2,
      status: 'WAITING_PLATFORM' as const,
      agencyId: 'ag_1',
      agencyName: 'Night Owls',
      membershipId: 'm_me',
      member: { ...samplePerson, platformRole: 'PLAYER' as const },
      reasonCode: 'JOIN_ANOTHER' as const,
      note: 'Moving schedules',
      submittedAt: NOW - 80 * HOUR,
      ownerDeadlineAt: NOW - 8 * HOUR,
      escalation: 'OWNER_TIMEOUT' as const,
      escalatedAt: NOW - 8 * HOUR,
      ownerDecision: null,
      platformDecision: null,
      leftAt: null,
      allowedActions: ['WITHDRAW', 'APPROVE', 'REJECT'] as const,
    };
    expect(AgencyLeaveRequestSchema.safeParse(leaveRequest).success).toBe(true);
  });

  it('validates admin config and v1 admin-only transfer/dissolution payloads', () => {
    expect(
      AgencyAdminConfigPatchInputSchema.safeParse({ leaveCooldownDays: 14, reason: 'Policy adjustment' }).success,
    ).toBe(true);
    expect(
      AgencyAdminConfigPatchInputSchema.safeParse({ agencyCommissionRateBps: 800, reason: 'VIP agency' }).success,
    ).toBe(false); // missing agencyId
    expect(
      AgencyAdminConfigPatchInputSchema.safeParse({ agencyId: 'ag_1', agencyCommissionRateBps: 800, reason: 'VIP agency' }).success,
    ).toBe(true);
    expect(
      AgencyAdminTransferOwnerInputSchema.safeParse({
        targetMembershipId: 'm_2',
        targetUserId: 'U100002',
        expectedVersion: 1,
        reason: 'Owner handoff ticket #42',
      }).success,
    ).toBe(true);
    expect(
      AgencyAdminDissolveInputSchema.safeParse({
        expectedVersion: 1,
        reason: 'Owner requested dissolution via support',
      }).success,
    ).toBe(true);
  });
});

describe('Card 0: Error codes, routes, Idempotency-Key & notifications (REPORT.md items 9–10)', () => {
  it('preserves all 6 draft 409 error codes plus region-transfer block and error envelope', () => {
    expect(AGENCY_ERROR_CODES.ALREADY_MEMBER).toBe('AGENCY_ALREADY_MEMBER');
    expect(AGENCY_ERROR_CODES.COOLDOWN_ACTIVE).toBe('AGENCY_COOLDOWN_ACTIVE');
    expect(AGENCY_ERROR_CODES.REQUEST_ALREADY_DECIDED).toBe('AGENCY_REQUEST_ALREADY_DECIDED');
    expect(AGENCY_ERROR_CODES.INVITATION_UNAVAILABLE).toBe('AGENCY_INVITATION_UNAVAILABLE');
    expect(AGENCY_ERROR_CODES.JOIN_REQUEST_EXISTS).toBe('AGENCY_JOIN_REQUEST_EXISTS');
    expect(AGENCY_ERROR_CODES.MEMBER_GONE).toBe('AGENCY_MEMBER_GONE');
    expect(AGENCY_ERROR_CODES.REGION_TRANSFER_BLOCKED_BY_AGENCY).toBe('REGION_AGENCY_MEMBERSHIP_ACTIVE');
    expect(REGION_AGENCY_MEMBERSHIP_ACTIVE_ERROR).toBe('REGION_AGENCY_MEMBERSHIP_ACTIVE');

    expect(
      AgencyErrorEnvelopeSchema.safeParse({
        error: {
          code: AGENCY_ERROR_CODES.REASON_REQUIRED,
          message: 'Reason required',
          details: { field: 'reason' },
        },
      }).success,
    ).toBe(true);
    expect(
      AgencyErrorEnvelopeSchema.safeParse({
        error: {
          code: PLAYER_APPLICATION_ERROR_CODES.VERSION_CONFLICT,
          message: 'Application already decided',
          details: { currentVersion: 4, currentStatus: 'APPROVED' },
        },
      }).success,
    ).toBe(true);
  });

  it('requires Idempotency-Key on every mutating route and shares player decision path', () => {
    expect(AGENCY_IDEMPOTENCY_HEADER).toBe('Idempotency-Key');
    expect(AgencyIdempotencyKeySchema.safeParse('DJ-17-req-001').success).toBe(true);
    expect(AgencyIdempotencyKeySchema.safeParse('short').success).toBe(false);

    const routeGroups = [
      AGENCY_API_ROUTES,
      ADMIN_AGENCY_API_ROUTES,
      PLAYER_APPLICATION_API_ROUTES,
      AGENCY_ATTRIBUTION_API_ROUTES,
    ];
    for (const group of routeGroups) {
      for (const route of Object.values(group)) {
        if (route.method === 'GET') {
          expect(route.requiresIdempotencyKey, route.path).toBe(false);
        } else {
          expect(route.requiresIdempotencyKey, route.path).toBe(true);
        }
      }
    }

    // Owner and Platform Admin share the exact same player decision endpoint
    expect(AGENCY_API_ROUTES.decidePlayerApplication.path).toBe(PLAYER_APPLICATION_API_ROUTES.decideApplication.path);
    expect(AGENCY_API_ROUTES.decidePlayerApplication.path).toBe('/api/player/applications/:applicationId/decision');
    // Invitations in admin are strictly read-only (no admin decision route)
    expect(ADMIN_AGENCY_API_ROUTES.listInvitations.method).toBe('GET');
    expect('decideInvitation' in ADMIN_AGENCY_API_ROUTES).toBe(false);
  });

  it('validates AGENCY_ and PLAYER_APPLICATION_ notification prefixes and dedupe keys', () => {
    expect(AGENCY_NOTIFICATION_PREFIX).toBe('AGENCY_');
    expect(PLAYER_APPLICATION_NOTIFICATION_PREFIX).toBe('PLAYER_APPLICATION_');
    for (const kind of AGENCY_NOTIFICATION_KINDS) {
      expect(isAgencyNotificationKind(kind)).toBe(true);
      expect(isPlayerApplicationNotificationKind(kind)).toBe(false);
    }
    for (const kind of PLAYER_APPLICATION_NOTIFICATION_KINDS) {
      expect(isPlayerApplicationNotificationKind(kind)).toBe(true);
      expect(isAgencyNotificationKind(kind)).toBe(false);
    }
    expect(isAgencyNotificationKind('TICKET_REPLY')).toBe(false);
    expect(agencyNotificationDedupeKey('AGENCY_JOIN_APPROVED', 'app_1', 2)).toBe('agency:AGENCY_JOIN_APPROVED:app_1:v2');
    expect(playerApplicationNotificationDedupeKey('A17', 4, 'APPROVED')).toBe('player_app:A17:v4:APPROVED');

    expect(
      AgencyNotificationPayloadSchema.safeParse({
        kind: 'AGENCY_LEAVE_PLATFORM_APPROVED',
        agencyId: 'ag_1',
        agencyName: 'Night Owls',
        entityId: 'lr_1',
        version: 4,
        dedupeKey: agencyNotificationDedupeKey('AGENCY_LEAVE_PLATFORM_APPROVED', 'lr_1', 4),
      }).success,
    ).toBe(true);
  });
});

describe('Card 0: Companion Multi-Game Application & Joint Spec J01–J05, J08', () => {
  const validService = {
    name: 'Ranked Duo',
    description: 'Calm comms and macro coaching.',
    unit: 'hour' as const,
    unitPrice: 120,
  };
  const validDetails = {
    gameAccountId: 'Sara#MENA',
    rank: 'Ascendant',
    role: 'Controller',
    server: 'Middle East',
    platform: 'PC',
    style: 'Team-player',
    introduction: 'Playing Valorant since beta with chill comms.',
    screenshotKeys: ['uploads/u17/player_game_screenshot/rank.png'],
  };

  it('supports optional voice greeting and enforces type-specific service rules (FIRST_PLAYER / ADD_GAME / EDIT_GAME_PROFILE)', () => {
    expect(PLAYER_APPLICATION_TYPES).toEqual(['FIRST_PLAYER', 'ADD_GAME', 'EDIT_GAME_PROFILE']);
    expect(PLAYER_INTRO_MIN).toBe(10);
    expect(PLAYER_INTRO_MAX).toBe(500);
    expect(PLAYER_VOICE_MIN_SECONDS).toBe(5);
    expect(PLAYER_VOICE_MAX_SECONDS).toBe(30);
    expect(PLAYER_DEFAULT_MAX_SERVICES_PER_GAME).toBe(1);

    // FIRST_PLAYER without voiceGreeting passes (voice is optional in this phase)
    const firstApply = {
      type: 'FIRST_PLAYER' as const,
      gameId: 'valorant',
      policyVersion: 'pol_v1',
      rulesVersion: 'rules_v1',
      rulesAccepted: true as const,
      gameDetails: validDetails,
      presentation: { coverImageKey: 'uploads/u17/player_cover/1.jpg', coverIntro: 'Chill ranked duo' },
      services: [validService],
    };
    expect(PlayerApplicationSubmitInputSchema.safeParse(firstApply).success).toBe(true);

    // Optional voiceGreeting bounds (5–30s) when provided
    expect(
      PlayerApplicationSubmitInputSchema.safeParse({
        ...firstApply,
        presentation: { ...firstApply.presentation, voiceGreeting: { durationSec: 12 } },
      }).success,
    ).toBe(true);
    expect(
      PlayerApplicationSubmitInputSchema.safeParse({
        ...firstApply,
        presentation: { ...firstApply.presentation, voiceGreeting: { durationSec: 4 } },
      }).success,
    ).toBe(false);
    expect(
      PlayerApplicationSubmitInputSchema.safeParse({
        ...firstApply,
        presentation: { ...firstApply.presentation, voiceGreeting: { durationSec: 31 } },
      }).success,
    ).toBe(false);

    // FIRST_PLAYER / ADD_GAME require at least 1 service; EDIT_GAME_PROFILE forbids submitting services
    expect(PlayerApplicationSubmitInputSchema.safeParse({ ...firstApply, services: [] }).success).toBe(false);
    expect(PlayerApplicationSubmitInputSchema.safeParse({ ...firstApply, type: 'ADD_GAME', services: [] }).success).toBe(false);
    expect(PlayerApplicationSubmitInputSchema.safeParse({ ...firstApply, type: 'EDIT_GAME_PROFILE', services: undefined }).success).toBe(true);
    expect(PlayerApplicationSubmitInputSchema.safeParse({ ...firstApply, type: 'EDIT_GAME_PROFILE', services: [validService] }).success).toBe(false);

    // Draft allows partial fields across steps 1–4
    expect(
      PlayerDraftSaveInputSchema.safeParse({
        type: 'FIRST_PLAYER',
        gameId: 'valorant',
        step: 2,
        gameDetails: { rank: 'Ascendant' },
      }).success,
    ).toBe(true);
  });

  it('J01 & J02: models unaffiliated FIRST_PLAYER approval (OFFLINE + listed) and shared versioned decision conflict', () => {
    // J01: Unaffiliated center entry + platform approval
    const centerBefore = {
      eligibilityStatus: 'FIRST_PENDING' as const,
      playerId: null,
      region: 'ar' as const,
      workStatus: null,
      approvedGameCount: 0,
      listedServiceCount: 0,
      firstApplication: {
        applicationId: 'A17',
        version: 3,
        status: 'PENDING_REVIEW' as const,
        gameId: 'valorant',
        gameName: 'Valorant',
        submittedAt: NOW - HOUR,
        decision: null,
      },
      allowedActions: ['WITHDRAW_FIRST_APPLICATION'] as const,
      blockedReason: null,
    };
    expect(PlayerCenterEntrySchema.safeParse(centerBefore).success).toBe(true);

    // J02: Same applicationId ('A17') and version (3) used by Owner and Platform Admin
    const ownerQueueRow = {
      applicationId: 'A17',
      version: 3,
      type: 'FIRST_PLAYER' as const,
      status: 'PENDING_REVIEW' as const,
      gameId: 'valorant',
      gameName: 'Valorant',
      applicant: { userId: 'U17', nickname: 'Lina', avatarUrl: null },
      membershipId: 'M9',
      submittedAt: NOW - HOUR,
      allowedActions: ['APPROVE', 'REJECT'] as const,
    };
    expect(AgencyPlayerApplicationSchema.safeParse(ownerQueueRow).success).toBe(true);

    const ownerApprove = PlayerApplicationDecisionInputSchema.safeParse({ action: 'APPROVE', expectedVersion: 3 });
    expect(ownerApprove.success).toBe(true);

    const ownerApprovedResp = PlayerApplicationDecisionResponseSchema.safeParse({
      applicationId: 'A17',
      type: 'FIRST_PLAYER',
      version: 4,
      status: 'APPROVED',
      source: 'OWNER',
      decidedAt: NOW,
      gameId: 'valorant',
      playerId: 'P17',
      workStatus: 'OFFLINE',
      listed: true,
    });
    expect(ownerApprovedResp.success).toBe(true);

    // Platform reject requires non-empty reason and receives 409 when stale expectedVersion=3
    expect(PlayerApplicationDecisionInputSchema.safeParse({ action: 'REJECT', expectedVersion: 3 }).success).toBe(false);
    expect(PlayerApplicationDecisionInputSchema.safeParse({ action: 'REJECT', expectedVersion: 3, reason: 'Blurry screenshot' }).success).toBe(true);
  });

  it('J03, J04 & J05: models membership-bound detail, withdraw payload, and per-game service cap policy', () => {
    // J03 + J08: Detail binds membershipId & uses auth-gated evidence accessPath (no permanent public URL)
    const detail = {
      applicationId: 'A17',
      version: 3,
      type: 'FIRST_PLAYER' as const,
      status: 'PENDING_REVIEW' as const,
      gameId: 'valorant',
      gameName: 'Valorant',
      region: 'ar' as const,
      applicant: { userId: 'U17', nickname: 'Lina', avatarUrl: null },
      membershipId: 'M9',
      agencyId: 'ag_1',
      viewerScope: 'AGENCY_OWNER' as const,
      gameDetails: {
        ...validDetails,
        evidenceAttachments: [
          {
            attachmentId: 'att_1',
            mime: 'image/png' as const,
            accessPath: '/api/player/applications/A17/evidence/att_1',
          },
        ],
      },
      presentation: { coverUrl: '/api/uploads/cover/1.jpg', coverIntro: 'Chill ranked duo', voiceGreeting: null },
      services: [validService],
      submittedAt: NOW - HOUR,
      decision: null,
      allowedActions: ['APPROVE', 'REJECT'] as const,
    };
    expect(PlayerApplicationDetailSchema.safeParse(detail).success).toBe(true);
    // J08: Permanent public URLs are rejected on evidence attachments
    expect(
      PlayerEvidenceAttachmentViewSchema.safeParse({
        attachmentId: 'att_1',
        mime: 'image/png',
        accessPath: 'https://cdn.example.com/public/screenshot.png',
      }).success,
    ).toBe(false);

    // J04: Withdraw payload & response
    expect(PlayerApplicationWithdrawInputSchema.safeParse({ expectedVersion: 3 }).success).toBe(true);
    expect(
      PlayerApplicationWithdrawResponseSchema.safeParse({
        applicationId: 'A17',
        version: 4,
        status: 'WITHDRAWN',
        draftId: 'draft_u17_valorant',
      }).success,
    ).toBe(true);

    // J05: Per-game policy & service creation response
    const policy = {
      gameId: 'valorant',
      gameName: 'Valorant',
      region: 'ar' as const,
      policyVersion: 'pol_v2',
      enabled: true,
      fields: [
        { field: 'rank' as const, visible: true, required: true, options: ['Gold', 'Ascendant'] },
        { field: 'server' as const, visible: true, required: true, options: ['Middle East'] },
      ],
      screenshotRequired: true,
      voiceGreetingRequired: false,
      allowedUnits: ['hour', 'match'] as const,
      priceRanges: [
        { unit: 'hour' as const, minCoins: 50, maxCoins: 300, enabled: true },
        { unit: 'match' as const, minCoins: 20, maxCoins: 150, enabled: true },
      ],
      maxServicesPerGame: 2,
      usedServiceCount: 1,
      remainingServiceSlots: 1,
    };
    expect(PlayerGamePolicySchema.safeParse(policy).success).toBe(true);
    expect(PlayerServiceCreateInputSchema.safeParse({ ...validService, policyVersion: 'pol_v2' }).success).toBe(true);
    expect(
      PlayerServiceCreateResponseSchema.safeParse({
        service: {
          ...validService,
          serviceId: 'svc_2',
          playerId: 'P17',
          gameId: 'valorant',
          listed: true,
          deletedAt: null,
          createdAt: NOW,
          updatedAt: NOW,
        },
        usedServiceCount: 2,
        maxServicesPerGame: 2,
        remainingServiceSlots: 0,
      }).success,
    ).toBe(true);
  });

  it('J08: strictly rejects leaked customer or wallet fields on agency-scoped DTOs', () => {
    expect(
      AgencyMemberSchema.safeParse({
        ...samplePerson,
        membershipId: 'm_1',
        platformRole: 'PLAYER',
        isOwner: false,
        joinedAt: NOW - DAY,
        walletBalance: 999,
      }).success,
    ).toBe(false);

    expect(
      AgencyPlayerApplicationSchema.safeParse({
        applicationId: 'A17',
        version: 1,
        type: 'FIRST_PLAYER',
        status: 'PENDING_REVIEW',
        gameId: 'valorant',
        gameName: 'Valorant',
        applicant: samplePerson,
        submittedAt: NOW,
        allowedActions: ['APPROVE', 'REJECT'],
        customers: [],
      }).success,
    ).toBe(false);

    expect(
      AgencyMemberPerformanceSchema.safeParse({
        ...samplePerson,
        membershipId: 'm_1',
        isOwner: false,
        leftAgency: false,
        joinedAt: NOW - 10 * DAY,
        leftAt: null,
        acceptedOrders: 2,
        settledOrders: 2,
        cancelledOrders: 0,
        serviceIncomeDiamonds: 150,
        giftIncomeDiamonds: 20,
        commissionableIncomeDiamonds: 150,
        effectiveCommissionRateBps: 500,
        estimatedCommissionDiamonds: 7.5,
        customerList: ['C1'],
      }).success,
    ).toBe(false);
  });
});

describe('Card 0: Order Attribution & Weekly Commission Readiness (J06–J07, PRD §5.6)', () => {
  it('J06: attributes orders strictly by [joinedAt, leftAt) at settledAt', () => {
    // 2026-12-14 10:00:00 UTC+3 == 2026-12-14 07:00:00 UTC
    const joinedAt = Date.UTC(2026, 11, 14, 7, 0, 0);
    // 2026-12-16 10:00:00 UTC+3 == 2026-12-16 07:00:00 UTC
    const leftAt = Date.UTC(2026, 11, 16, 7, 0, 0);

    expect(isSettledInMembershipInterval(joinedAt - 1, joinedAt, leftAt)).toBe(false);
    expect(isSettledInMembershipInterval(joinedAt, joinedAt, leftAt)).toBe(true); // Order A: 14th 10:00:00
    expect(isSettledInMembershipInterval(leftAt - 1000, joinedAt, leftAt)).toBe(true); // Order B: 16th 09:59:59
    expect(isSettledInMembershipInterval(leftAt, joinedAt, leftAt)).toBe(false); // Order C: 16th 10:00:00
    expect(isSettledInMembershipInterval(leftAt + 1000, joinedAt, null)).toBe(true); // Still active member
  });

  it('validates OrderAgencyAttributionSnapshot invariants (member vs owner vs unaffiliated)', () => {
    const base = {
      orderId: 'ord_1',
      playerId: 'P1',
      playerUserId: 'U1',
      region: 'ar' as const,
      settledAt: NOW,
      settlementLedgerEntryId: 'led_1',
      agencyId: 'ag_1',
      membershipId: 'm_1',
      isOwnerOrder: false,
      netServiceDiamonds: 100,
      effectiveCommissionRateBps: AGENCY_COMMISSION_DEFAULT_RATE_BPS,
      commissionable: true,
      settlementWeekStartDate: '2026-12-14',
      timeZone: AGENCY_SETTLEMENT_TIMEZONE,
    };

    expect(OrderAgencyAttributionSnapshotSchema.safeParse(base).success).toBe(true);
    expect(isOrderCommissionable(base)).toBe(true);

    // Owner self-order is never commissionable (PRD decision 11)
    expect(
      OrderAgencyAttributionSnapshotSchema.safeParse({ ...base, isOwnerOrder: true, commissionable: false }).success,
    ).toBe(true);
    expect(
      OrderAgencyAttributionSnapshotSchema.safeParse({ ...base, isOwnerOrder: true, commissionable: true }).success,
    ).toBe(false);
    expect(isOrderCommissionable({ ...base, isOwnerOrder: true })).toBe(false);

    // Unaffiliated order must have null agencyId/membershipId and commissionable=false
    expect(
      OrderAgencyAttributionSnapshotSchema.safeParse({
        ...base,
        agencyId: null,
        membershipId: null,
        isOwnerOrder: false,
        effectiveCommissionRateBps: null,
        commissionable: false,
      }).success,
    ).toBe(true);
    expect(
      OrderAgencyAttributionSnapshotSchema.safeParse({
        ...base,
        agencyId: null,
        membershipId: 'm_stale',
        commissionable: false,
      }).success,
    ).toBe(false);
  });

  it('J07: enforces weekly floor-and-carry settlement and dissolved-agency payout block', () => {
    // Week 1 example from PRD §5.6.1: 150 * 5% = 7.50 -> paid 7, carryOut 0.50
    const week1 = {
      settlementId: 'set_ag1_2026-12-14',
      agencyId: 'ag_1',
      region: 'ar' as const,
      weekStartDate: '2026-12-14',
      agencyStatusAtSettlement: 'ACTIVE' as const,
      payeeOwnerUserId: 'U_OWNER_A',
      commissionableDiamonds: 150,
      rateBps: 500,
      calculatedDiamonds: 7.5,
      carryInDiamonds: 0,
      paidDiamonds: 7,
      carryOutDiamonds: 0.5,
      status: 'PAID' as const,
      walletLedgerEntryId: 'led_comm_1',
      settledAt: NOW,
    };
    expect(AgencyWeeklySettlementRecordSchema.safeParse(week1).success).toBe(true);

    // Dissolved agency MUST NOT pay out (PRD decision 21)
    expect(
      AgencyWeeklySettlementRecordSchema.safeParse({
        ...week1,
        agencyStatusAtSettlement: 'DISSOLVED',
        payeeOwnerUserId: null,
        paidDiamonds: 0,
        carryOutDiamonds: 0,
        status: 'SKIPPED_DISSOLVED',
        walletLedgerEntryId: null,
      }).success,
    ).toBe(true);
    expect(
      AgencyWeeklySettlementRecordSchema.safeParse({
        ...week1,
        agencyStatusAtSettlement: 'DISSOLVED',
        status: 'PAID',
      }).success,
    ).toBe(false);

    // Period query validates half-open [from, to) and Asia/Riyadh timezone
    expect(AgencyPeriodQuerySchema.safeParse({ period: 'WEEK', from: NOW - 7 * DAY, to: NOW }).success).toBe(true);
    expect(AgencyPeriodQuerySchema.safeParse({ period: 'WEEK', from: NOW, to: NOW }).success).toBe(false);

    // Commission summary enforces strict J08 schema
    expect(
      AgencyCommissionSummarySchema.safeParse({
        agencyId: 'ag_1',
        period: 'WEEK',
        from: NOW - 7 * DAY,
        to: NOW,
        asOf: NOW,
        timeZone: 'Asia/Riyadh',
        acceptedOrders: 4,
        settledOrders: 3,
        activePlayers: 2,
        teamServiceIncomeDiamonds: 190,
        teamGiftIncomeDiamonds: 20,
        commissionableIncomeDiamonds: 150,
        effectiveCommissionRateBps: 500,
        estimatedCommissionDiamonds: 7.5,
        paidCommissionDiamonds: 7,
        carryOutDiamonds: 0.5,
        settlementStatus: 'PAID',
        members: [],
        nextCursor: null,
      }).success,
    ).toBe(true);
  });
});
