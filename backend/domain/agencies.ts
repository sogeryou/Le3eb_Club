import { closeLeave, openLeave, type LeaveRow, type CooldownChange } from './agencyLeave.js';
import { randomInt, randomUUID } from 'node:crypto';
import {
  AgencyAdminConfigSchema, AgencyLeaveStatusSchema, AgencyLeaveMethodSchema, AGENCY_ERROR_CODES as E, type AgencyApplicationStatus, type AgencyDecision, type AgencyErrorCode,
  type AgencyProfileChangeStatus, type AgencyInvitationStatus, type AgencyLeaveMethod, type AgencyProfileInput,
} from '../../shared/agency.js';
import type { Region } from '../../shared/regions.js';
import type { PersistedState, UserEntity, PlayerIdempotencyRecordEntity } from './types.js';

export type ProfileChangeRow = {
  changeId: string; agencyId: string; submittedBy: string; membershipId: string;
  submittedAt: number; version: number; baseVersion: number; status: AgencyProfileChangeStatus;
  profile: AgencyProfileInput; previousProfile: AgencyProfileInput;
  decision?: AgencyDecision; reviewerId?: string;
};

export type AgencyRow = {
  id: string; publicId: string; ownerId: string; region: Region; status: 'ACTIVE' | 'DISSOLVED';
  profileChanges?: ProfileChangeRow[];
  pendingCover?: { key: string; submittedBy: string; membershipId: string };
  profile: AgencyProfileInput; createdAt: number; version: number;
};
export type MembershipRow = {
  id: string; agencyId: string; userId: string; joinedAt: number;
  leaveRequests?: LeaveRow[];
  leftAt?: number; leaveMethod?: AgencyLeaveMethod; cooldownUntil?: number;
};
export type AgencyApplicationRow = {
  id: string; userId: string; region: Region; type: 'CREATE_AGENCY' | 'JOIN_AGENCY';
  agencyId?: string; profile?: AgencyProfileInput; version: number; status: AgencyApplicationStatus;
  submittedAt: number; expiresAt?: number; decision?: AgencyDecision; reviewerId?: string;
  history?: Array<{ profile: AgencyProfileInput; version: number; submittedAt: number; decision: AgencyDecision; reviewerId: string }>;
};
export type InvitationRow = {
  id: string; agencyId: string; userId: string; senderId: string; sentAt: number; expiresAt: number;
  version: number; status: AgencyInvitationStatus; closureReason?: string; respondedAt?: number;
};
export type AgencyState = {
  agencies: AgencyRow[];
  agencyMemberships: MembershipRow[];
  agencyApplications: AgencyApplicationRow[];
  agencyInvitations: InvitationRow[];
  agencyCooldowns: CooldownChange[];
  agencyWrites: PlayerIdempotencyRecordEntity[];
};

export class AgencyError extends Error {
  constructor(readonly code: AgencyErrorCode, readonly status = 409, readonly details?: Record<string, unknown>) {
    super(code);
  }
}

/** Platform provisioning is the default. Existing installations may retain their application workflow during migration. */
export const selfServiceAgencies = process.env.AGENCY_CREATION_POLICY === 'self-service';

export function agencyAccess(state: AgencyState, user: { id: string; role: string }) {
  if (selfServiceAgencies) return 'LEGACY' as const;
  if (user.role === 'ADMIN') return undefined;
  if (state.agencies.some(a => a.status === 'ACTIVE' && a.ownerId === user.id)) return 'OWNER' as const;
  return user.role === 'PLAYER' ? 'PLAYER' as const : undefined;
}

export function activeMembership(state: AgencyState, userId: string) {
  return state.agencyMemberships.find(m => m.userId === userId && m.leftAt == null);
}

export function available(user: UserEntity | undefined): user is UserEntity {
  return !!user && !user.deletion && (!user.accountStatus || user.accountStatus === 'ACTIVE');
}

// Resolve the current relationship on every request, including evidence reads and idempotent retries.
export function playerMembership(state: AgencyState, getUser: (id: string) => UserEntity | undefined, id: string) {
  const member = activeMembership(state, id);
  if (!member) return;
  const agency = state.agencies.find(a => a.id === member.agencyId && a.status === 'ACTIVE');
  if (!agency) return;
  const owner = getUser(agency.ownerId);
  const applicant = getUser(id);
  if (!available(owner) || !available(applicant) || owner.region !== agency.region || applicant.region !== agency.region ||
    activeMembership(state, owner.id)?.agencyId !== agency.id) return;
  return { membershipId: member.id, agencyId: agency.id, ownerId: owner.id };
}

export function validateAgencyState(state: Pick<PersistedState, 'agencies' | 'agencyMemberships' | 'agencyCooldowns'>) {
  for (const config of state.agencyCooldowns ?? []) {
    if (!AgencyAdminConfigSchema.shape.leaveCooldownDays.safeParse(config.leaveCooldownDays).success) throw Error('AGENCY_COOLDOWN_INVALID');
  }
  const requests = new Set<string>();
  const agencies = state.agencies ?? [];
  const active = new Map<string, string>();
  const seen = new Set<string>();
  const ids = new Set(agencies.filter(a => a.status === 'ACTIVE').map(a => a.id));
  for (const member of state.agencyMemberships ?? []) {
    if (!member.id || seen.has(member.id)) throw Error('AGENCY_MEMBERSHIP_ID_INVALID');
    seen.add(member.id);
    for (const [i, row] of (member.leaveRequests ?? []).entries()) {
      if (!row.id || requests.has(row.id) || !AgencyLeaveStatusSchema.safeParse(row.status).success ||
          !Number.isInteger(row.version) || row.version < 1 || !Number.isFinite(row.submittedAt) ||
          (openLeave(row) && (i !== 0 || member.leftAt != null)) ||
          (row.status === 'WAITING_PLATFORM' && !row.escalation) ||
          (row.status === 'APPROVED' && (member.leftAt == null || row.platformDecision?.action !== 'APPROVE'))) {
        throw Error('AGENCY_LEAVE_REQUEST_INVALID');
      }
      requests.add(row.id);
    }
    if ((member.leftAt != null) !== (member.leaveMethod != null) ||
        (member.leaveMethod != null && !AgencyLeaveMethodSchema.safeParse(member.leaveMethod).success)) {
      throw Error('AGENCY_LEAVE_METHOD_INVALID');
    }
    if (member.leftAt != null) continue;
    if (!ids.has(member.agencyId) || active.has(member.userId)) throw Error('AGENCY_MEMBERSHIP_INVALID');
    active.set(member.userId, member.agencyId);
  }
  const publicIds = new Set<string>();
  const agencyIds = new Set<string>();
  for (const a of agencies) {
    if (!a.id || agencyIds.has(a.id) || !/^\d{6}$/.test(a.publicId) || publicIds.has(a.publicId)) throw Error('AGENCY_ID_INVALID');
    if (a.status === 'ACTIVE' && active.get(a.ownerId) !== a.id) throw Error('AGENCY_OWNER_INVALID');
    publicIds.add(a.publicId);
    agencyIds.add(a.id);
  }
}

export function allocatePublicId(state: AgencyState) {
  const used = new Set(state.agencies.map(a => a.publicId));
  const start = randomInt(900000);
  for (let i = 0; i < 900000; i++) {
    const id = String(100000 + (start + i) % 900000);
    if (!used.has(id)) return id;
  }
  throw Error('Agency ID pool exhausted');
}

export function cooldownUntil(state: AgencyState, userId: string, now: number) {
  return state.agencyMemberships.find(m => m.userId === userId && (m.cooldownUntil ?? 0) > now)?.cooldownUntil ?? null;
}

export function creationPending(state: AgencyState, userId: string, exceptId?: string) {
  return state.agencyApplications.some(r => r.userId === userId && r.type === 'CREATE_AGENCY' &&
    r.status === 'PENDING_REVIEW' && r.id !== exceptId);
}

export function requireEligible(state: AgencyState, user: UserEntity | undefined, now: number, region?: Region, exceptId?: string) {
  if (!available(user)) throw new AgencyError(E.FORBIDDEN, 403);
  if (!user.region) throw new AgencyError(E.REGION_UNPLACED);
  if (region && user.region !== region) throw new AgencyError(E.REGION_MISMATCH);
  if (activeMembership(state, user.id)) throw new AgencyError(E.ALREADY_MEMBER);
  const until = cooldownUntil(state, user.id, now);
  if (until) throw new AgencyError(E.COOLDOWN_ACTIVE, 409, { cooldownUntil: until });
  if (creationPending(state, user.id, exceptId)) throw new AgencyError(E.CREATION_PENDING);
  return user.region;
}

export function joinPending(row: AgencyApplicationRow, now: number) {
  return row.status === 'PENDING_REVIEW' && row.type === 'JOIN_AGENCY' && row.expiresAt! > now;
}

export function invitePending(row: InvitationRow, now: number) {
  return row.status === 'PENDING' && row.expiresAt > now;
}

// Both membership-creating paths run synchronously against a single writable snapshot.
export function admit(state: AgencyState, agency: AgencyRow, user: UserEntity, now: number, creationId?: string) {
  if (agency.status !== 'ACTIVE') throw new AgencyError(E.DISSOLVED);
  requireEligible(state, user, now, agency.region, creationId);
  const member = { id: randomUUID(), userId: user.id, agencyId: agency.id, joinedAt: now };
  state.agencyMemberships.push(member);
  for (const row of state.agencyApplications) {
    if (row.userId === user.id && joinPending(row, now)) {
      row.status = 'WITHDRAWN';
      row.version++;
    }
  }
  for (const row of state.agencyInvitations) {
    if (row.userId === user.id && invitePending(row, now)) {
      row.status = 'INVALID';
      row.respondedAt = now;
      row.version++;
    }
  }
  return member;
}

export function removeMember(state: AgencyState, agency: AgencyRow, membershipId: string, now: number) {
  const member = state.agencyMemberships.find(m => m.id === membershipId && m.agencyId === agency.id && m.leftAt == null);
  if (!member) throw new AgencyError(E.MEMBER_GONE);
  if (member.userId === agency.ownerId) throw new AgencyError(E.OWNER_CANNOT_REMOVE_SELF);
  closeLeave(member, now);
  member.leftAt = now;
  member.leaveMethod = 'OWNER_REMOVED';
  return member;
}
