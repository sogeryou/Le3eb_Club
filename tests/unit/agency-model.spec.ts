import { describe, expect, it } from 'vitest';
import {
  AGENCY_ERROR_CODES, AGENCY_FIELDS, AgencyEntrySchema, PLAYER_APPLICATION_ERROR_CODES, isAgencyNotificationKind,
  type AgencyCreateApplication, type AgencyEntry, type AgencyJoinRequest, type AgencySummary,
} from '../../shared/agency';
import { agencyAr, agencyEn, agencyTr } from '../../client/i18n/agencyMessages';
import { AgencyApiError } from '../../client/services/agencyApi';
import { classifyAgencyFailure, formatRemaining, nonMemberState, remainingParts, validAgencyName } from '../../client/original/agency/agencyModel';

const NOW = Date.UTC(2026, 11, 15, 9);
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

function entry(patch: Partial<AgencyEntry> = {}): AgencyEntry {
  return {
    role: 'NONE', region: 'ar', allowedActions: ['CREATE_AGENCY', 'APPLY_JOIN', 'ACCEPT_INVITATION'], cooldownUntil: null, leaveCooldownDays: 7,
    agency: null, membership: null, latestApplication: null, pendingInvitations: { count: 0, latest: null }, leaveRequest: null, owner: null,
    ...patch,
  };
}

const person = { userId: 'U100001', nickname: 'Sara', avatarUrl: null };
const agency: AgencySummary = { id: 'ag_1', publicId: '482913', name: 'Night Owls', coverUrl: null, intro: '', region: 'ar', status: 'ACTIVE', owner: person, memberCount: 3 };

describe('agency non-member state (PRD 5.2.1)', () => {
  it('opens creating, applying and accepting when the server allows them and no cooldown runs', () => {
    expect(nonMemberState(entry(), NOW)).toEqual({
      cooldown: false, creationPending: false, joinPending: false, invited: false,
      canCreate: true, canApply: true, canAcceptInvitation: true, blockedBy: null,
    });
  });

  it('never opens an action the server did not list', () => {
    const state = nonMemberState(entry({ allowedActions: [] }), NOW);
    expect([state.canCreate, state.canApply, state.canAcceptInvitation]).toEqual([false, false, false]);
    expect(state.blockedBy).toBeNull();
  });

  it('closes all three during the cooldown even if the server list is stale, and reopens when it ends', () => {
    const cooling = entry({ cooldownUntil: NOW + 6 * DAY, pendingInvitations: { count: 2, latest: null } });
    expect(nonMemberState(cooling, NOW)).toMatchObject({
      cooldown: true, invited: true, canCreate: false, canApply: false, canAcceptInvitation: false, blockedBy: 'COOLDOWN',
    });
    expect(nonMemberState(cooling, NOW + 6 * DAY)).toMatchObject({ cooldown: false, canCreate: true, blockedBy: null });
  });

  it('tells a pending creation from a pending join request, and ignores decided ones', () => {
    const creation: AgencyCreateApplication = {
      applicationId: 'app_1', version: 1, type: 'CREATE_AGENCY', status: 'PENDING_REVIEW', region: 'ar',
      profile: { name: 'Riyadh Legends', coverUrl: null, intro: '' }, submittedAt: NOW - HOUR, decision: null, allowedActions: ['WITHDRAW'],
    };
    expect(nonMemberState(entry({ allowedActions: [], latestApplication: creation }), NOW))
      .toMatchObject({ creationPending: true, joinPending: false, blockedBy: 'CREATION_PENDING' });

    const join: AgencyJoinRequest = {
      applicationId: 'jr_1', version: 1, type: 'JOIN_AGENCY', status: 'PENDING_REVIEW',
      agency, applicant: { ...person, platformRole: 'USER' }, submittedAt: NOW - HOUR, expiresAt: NOW + 6 * DAY, decision: null, allowedActions: ['WITHDRAW'],
    };
    for (const latestApplication of [creation, join]) expect(AgencyEntrySchema.safeParse(entry({ latestApplication })).success).toBe(true);
    expect(nonMemberState(entry({ allowedActions: ['CREATE_AGENCY', 'APPLY_JOIN'], latestApplication: join }), NOW))
      .toMatchObject({ creationPending: false, joinPending: true, canCreate: true, blockedBy: null });

    expect(nonMemberState(entry({ latestApplication: { ...creation, status: 'REJECTED', allowedActions: ['RESUBMIT'] } }), NOW))
      .toMatchObject({ creationPending: false, canCreate: true, blockedBy: null });
  });

  it('names the missing region only when the server closed creating and applying for an account without one', () => {
    expect(nonMemberState(entry({ region: null, allowedActions: [] }), NOW)).toMatchObject({ canCreate: false, canApply: false, blockedBy: 'REGION_UNPLACED' });
    // The server's list wins: a region alone neither opens nor closes anything.
    expect(nonMemberState(entry({ region: null }), NOW)).toMatchObject({ canCreate: true, canApply: true, blockedBy: null });
    expect(nonMemberState(entry({ allowedActions: [] }), NOW).blockedBy).toBeNull();
    // The cooldown is the more useful reason when both hold.
    expect(nonMemberState(entry({ region: null, allowedActions: [], cooldownUntil: NOW + DAY }), NOW).blockedBy).toBe('COOLDOWN');
  });
});

describe('agency name rule (contract: 2 to 30 characters after trimming)', () => {
  it('counts the name without its surrounding spaces', () => {
    expect(validAgencyName('')).toBe(false);
    expect(validAgencyName('   ')).toBe(false);
    expect(validAgencyName('A')).toBe(false);
    expect(validAgencyName('  A  ')).toBe(false);
    expect(validAgencyName('AB')).toBe(true);
    expect(validAgencyName(' صقور ')).toBe(true);
    expect(validAgencyName('x'.repeat(30))).toBe(true);
    expect(validAgencyName(` ${'x'.repeat(30)} `)).toBe(true);
    expect(validAgencyName('x'.repeat(31))).toBe(false);
  });
});

describe('agency remaining time', () => {
  it('rounds up to the minute and returns null once the time has passed', () => {
    expect(remainingParts(NOW + 6 * DAY + 3 * HOUR, NOW)).toEqual({ days: 6, hours: 3, minutes: 0 });
    expect(remainingParts(NOW + 1, NOW)).toEqual({ days: 0, hours: 0, minutes: 1 });
    expect(remainingParts(NOW + 59 * 60_000 + 1, NOW)).toEqual({ days: 0, hours: 1, minutes: 0 });
    expect(remainingParts(NOW, NOW)).toBeNull();
    expect(remainingParts(NOW - 1, NOW)).toBeNull();
    expect(remainingParts(Number.NaN, NOW)).toBeNull();
  });

  it('shows the two largest units with each language’s plural forms', () => {
    expect(formatRemaining(NOW + 6 * DAY + 3 * HOUR, NOW, 'en')).toBe('6 days, 3 hours');
    expect(formatRemaining(NOW + DAY + HOUR, NOW, 'en')).toBe('1 day, 1 hour');
    expect(formatRemaining(NOW + 2 * DAY, NOW, 'en')).toBe('2 days');
    expect(formatRemaining(NOW + 5 * HOUR + 20 * 60_000, NOW, 'en')).toBe('5 hours, 20 minutes');
    expect(formatRemaining(NOW + 60_000, NOW, 'en')).toBe('1 minute');
    expect(formatRemaining(NOW + 6 * DAY + 3 * HOUR, NOW, 'tr')).toBe('6 gün 3 saat');
    // Arabic: 6 takes the "few" plural, 3 hours likewise; never the English word order or forms.
    const arabic = formatRemaining(NOW + 6 * DAY + 3 * HOUR, NOW, 'ar')!;
    expect(arabic).toContain('أيام');
    expect(arabic).toContain('ساعات');
    expect(formatRemaining(NOW, NOW, 'en')).toBeNull();
  });
});

describe('agency failed-write handling (joint note 5.2)', () => {
  it('403 and 401 close the action', () => {
    for (const status of [401, 403]) {
      expect(classifyAgencyFailure(new AgencyApiError(status, 'FORBIDDEN'))).toEqual({ kind: 'forbidden', message: 'agency.error.forbidden' });
    }
  });

  it('409 re-reads, with a specific line for a known reason and the general one otherwise', () => {
    const line = (code: string) => classifyAgencyFailure(new AgencyApiError(409, code));
    expect(line(AGENCY_ERROR_CODES.MEMBER_GONE)).toEqual({ kind: 'conflict', message: 'agency.error.memberGone' });
    expect(line(AGENCY_ERROR_CODES.REQUEST_ALREADY_DECIDED).message).toBe('agency.error.alreadyDecided');
    expect(line(AGENCY_ERROR_CODES.INVITATION_UNAVAILABLE).message).toBe('agency.error.invitationUnavailable');
    expect(line(AGENCY_ERROR_CODES.INVITATION_EXISTS).message).toBe('agency.error.invitationExists');
    expect(line(AGENCY_ERROR_CODES.CREATION_PENDING).message).toBe('agency.blocked.creationPending');
    expect(line(AGENCY_ERROR_CODES.OWNER_CANNOT_LEAVE).message).toBe('agency.leave.ownerNotice');
    expect(line(AGENCY_ERROR_CODES.DISSOLVED).message).toBe('agency.error.dissolved');
    expect(line(AGENCY_ERROR_CODES.REGION_MISMATCH).message).toBe('agency.error.regionMismatch');
    expect(line(AGENCY_ERROR_CODES.REGION_UNPLACED).message).toBe('agency.blocked.regionUnplaced');
    // The shared player-application decision route answers with its own codes.
    expect(line(PLAYER_APPLICATION_ERROR_CODES.ALREADY_DECIDED).message).toBe('agency.error.alreadyDecided');
    expect(line(PLAYER_APPLICATION_ERROR_CODES.NOT_PENDING).message).toBe('agency.error.alreadyDecided');
    // A stale version, or a code this client has no line for: the general line.
    expect(line(AGENCY_ERROR_CODES.VERSION_CONFLICT)).toEqual({ kind: 'conflict', message: 'agency.error.conflict' });
    expect(line(PLAYER_APPLICATION_ERROR_CODES.VERSION_CONFLICT).message).toBe('agency.error.conflict');
    expect(line('SOMETHING_NEW')).toEqual({ kind: 'conflict', message: 'agency.error.conflict' });
    // A code named like an inherited object key is still just an unknown code.
    expect(classifyAgencyFailure(new AgencyApiError(409, 'CONFLICT', 'name'))).toEqual({ kind: 'conflict', message: 'agency.error.conflict' });
  });

  it('422 (or the older 400) with a known field points at that field', () => {
    expect(classifyAgencyFailure(new AgencyApiError(422, 'VALIDATION_FAILED', 'name'))).toEqual({ kind: 'field', field: 'name', message: 'agency.error.fieldName' });
    expect(classifyAgencyFailure(new AgencyApiError(400, 'BAD_REQUEST', 'reason'))).toEqual({ kind: 'field', field: 'reason', message: 'agency.error.fieldReason' });
  });

  it('a field of the contract that no page here shows is not a field error', () => {
    const retry = { kind: 'retry', message: 'agency.error.generic' };
    const shown = ['name', 'cover', 'intro', 'reason', 'note', 'reasonCode', 'userId', 'q'];
    for (const field of AGENCY_FIELDS) {
      const failure = classifyAgencyFailure(new AgencyApiError(422, AGENCY_ERROR_CODES.VALIDATION_FAILED, field));
      if (shown.includes(field)) expect(failure, field).toMatchObject({ kind: 'field', field });
      else expect(failure, field).toEqual(retry);
    }
    // The envelope allows any string; one outside the list, or named like an inherited key, is treated the same.
    for (const field of ['somethingElse', 'toString', 'constructor']) {
      expect(classifyAgencyFailure(new AgencyApiError(422, AGENCY_ERROR_CODES.VALIDATION_FAILED, field as never)), field).toEqual(retry);
    }
  });

  it('everything else is a plain "try again": no field, a missing backend, a network failure, a thrown non-API error', () => {
    const retry = { kind: 'retry', message: 'agency.error.generic' };
    expect(classifyAgencyFailure(new AgencyApiError(422, 'VALIDATION_FAILED'))).toEqual(retry);
    expect(classifyAgencyFailure(new AgencyApiError(404, 'NOT_FOUND'))).toEqual(retry);
    expect(classifyAgencyFailure(new AgencyApiError(500, 'INTERNAL'))).toEqual(retry);
    expect(classifyAgencyFailure(new AgencyApiError(0, 'NETWORK'))).toEqual(retry);
    expect(classifyAgencyFailure(new TypeError('boom'))).toEqual(retry);
  });
});

describe('agency copy', () => {
  it('Arabic and Turkish cover exactly the English keys with the same placeholders and no empty text', () => {
    const placeholders = (value: string) => [...value.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort();
    for (const [name, dict] of [['ar', agencyAr], ['tr', agencyTr]] as const) {
      expect(Object.keys(dict).sort(), name).toEqual(Object.keys(agencyEn).sort());
      for (const key of Object.keys(agencyEn) as (keyof typeof agencyEn)[]) {
        expect(placeholders(dict[key]), `${name} ${key}`).toEqual(placeholders(agencyEn[key]));
        expect(dict[key].trim(), `${name} ${key}`).not.toBe('');
      }
    }
  });

  it('every key lives under the agency. prefix so it cannot collide with other features', () => {
    for (const key of Object.keys(agencyEn)) expect(key.startsWith('agency.'), key).toBe(true);
  });
});

describe('agency notification kinds', () => {
  it('matches only kinds with the AGENCY_ prefix', () => {
    expect(isAgencyNotificationKind('AGENCY_JOIN_APPROVED')).toBe(true);
    expect(isAgencyNotificationKind('TICKET_REPLY')).toBe(false);
    expect(isAgencyNotificationKind('MY_AGENCY_THING')).toBe(false);
    expect(isAgencyNotificationKind(undefined)).toBe(false);
  });
});

describe('a refusal for wording', () => {
  it('is said under the agency name or introduction', () => {
    expect(classifyAgencyFailure(new AgencyApiError(422, 'CONTENT_WORDLIST_BLOCKED', 'name')))
      .toEqual({ kind: 'field', field: 'name', message: 'agency.error.wordlistName' });
    expect(classifyAgencyFailure(new AgencyApiError(422, 'CONTENT_WORDLIST_BLOCKED', 'intro')))
      .toEqual({ kind: 'field', field: 'intro', message: 'agency.error.wordlistIntro' });
    expect(classifyAgencyFailure(new AgencyApiError(422, 'CONTENT_WORDLIST_BLOCKED')).kind).toBe('retry');
  });
});
