import { AGENCY_ERROR_CODES as E, type AgencyAdminTransferOwnerInput } from '../../shared/agency.js';
import type { AppContext } from '../app/context.js';
import { activeMembership, AgencyError, available, type AgencyRow, type AgencyState } from './agencies.js';
import { closeLeave, openLeave } from './agencyLeave.js';

export function changeLeadership(s: AgencyState, agency: AgencyRow, actor: string, now: number,
  getUser: AppContext['getUserById'], transfer?: AgencyAdminTransferOwnerInput) {
  if (agency.status !== 'ACTIVE') throw new AgencyError(E.DISSOLVED);
  if (actor === agency.ownerId || actor === transfer?.targetUserId) throw new AgencyError(E.SELF_REVIEW_FORBIDDEN, 403);
  const reason = transfer ? 'AGENCY_OWNER_TRANSFERRED' : 'AGENCY_DISSOLVED';
  const rejection = { action: 'REJECT' as const, source: 'PLATFORM' as const, reason, decidedAt: now };
  if (transfer) {
    const target = getUser(transfer.targetUserId);
    const term = activeMembership(s, transfer.targetUserId);
    if (!available(target) || !term || term.agencyId !== agency.id || term.id !== transfer.targetMembershipId ||
        target.id === agency.ownerId) throw new AgencyError(E.MEMBER_GONE);
    if (target.region !== agency.region) throw new AgencyError(E.REGION_MISMATCH);
    if (term.leaveRequests?.some(openLeave)) throw new AgencyError(E.LEAVE_REQUEST_EXISTS);
    agency.ownerId = target.id;
  } else {
    agency.status = 'DISSOLVED';
    for (const m of s.agencyMemberships) {
      if (m.agencyId !== agency.id || m.leftAt != null) continue;
      const pending = m.leaveRequests?.[0];
      if (pending && openLeave(pending)) {
        closeLeave(m, now);
        pending.closureReason = reason;
      }
      m.leftAt = now;
      m.leaveMethod = 'AGENCY_DISSOLVED';
      delete m.cooldownUntil;
    }
    for (const r of s.agencyApplications) {
      if (r.agencyId !== agency.id || r.type !== 'JOIN_AGENCY' || r.status !== 'PENDING_REVIEW') continue;
      if (r.expiresAt! <= now) r.status = 'EXPIRED';
      else {
        r.status = 'REJECTED';
        r.decision = rejection;
        r.reviewerId = actor;
      }
      r.version++;
    }
  }
  for (const r of agency.profileChanges ?? []) {
    if (r.status !== 'PENDING_REVIEW') continue;
    r.status = 'REJECTED';
    r.version++;
    r.decision = rejection;
    r.reviewerId = actor;
  }
  delete agency.pendingCover;
  for (const r of s.agencyInvitations) {
    if (r.agencyId !== agency.id || r.status !== 'PENDING') continue;
    r.version++;
    r.status = r.expiresAt <= now ? 'EXPIRED' : transfer ? 'REVOKED' : 'INVALID';
    r.closureReason = reason;
    r.respondedAt = now;
  }
  agency.version++;
}
