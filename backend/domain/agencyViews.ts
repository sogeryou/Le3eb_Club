import { selfServiceAgencies } from './agencies.js';
import { cooldownDays, deadline, effectiveLeave, independentLeaveReviewer, openLeave, type LeaveRow } from './agencyLeave.js';
import {
  AGENCY_ERROR_CODES as E, type AgencyLeaveRequest,
  type AgencyProfileChange, type AgencyEntry, type AgencyInvitation, type AgencyMember, type AgencyMyApplication,
  type AgencyProfileInput, type AgencySummary, type AgencySearchResult, type AgencyCreateApplication,
} from '../../shared/agency.js';
import { ownsApplication } from './playerApplications.js';
import type { AppContext } from '../app/context.js';
import {
  activeMembership, AgencyError, available, cooldownUntil, creationPending, invitePending, joinPending,
  type AgencyApplicationRow, type AgencyRow, type AgencyState, type InvitationRow, type MembershipRow, type ProfileChangeRow,
} from './agencies.js';

export const publicProfile = (p: AgencyProfileInput) => ({
  name: p.name, intro: p.intro, coverUrl: p.coverKey ? '/api/agencies/covers/' + encodeURIComponent(p.coverKey) : null,
});

export function profileChangeView(row: ProfileChangeRow, reviewer?: string): AgencyProfileChange {
  return {
    changeId: row.changeId, agencyId: row.agencyId, version: row.version, status: row.status,
    submittedAt: row.submittedAt, decision: row.decision ?? null, profile: publicProfile(row.profile),
    previousProfile: publicProfile(row.previousProfile),
    allowedActions: reviewer && reviewer !== row.submittedBy && row.status === 'PENDING_REVIEW' ? ['APPROVE', 'REJECT'] : [],
  };
}

export function agencyViews(ctx: AppContext, state: AgencyState, viewer: string, now: number) {
  const user = ctx.getUserById(viewer)!;
  const current = activeMembership(state, viewer);
  const cooldown = cooldownUntil(state, viewer, now);
  const eligible = !!user.region && !current && !cooldown && !creationPending(state, viewer);
  const person = (userId: string) => {
    const u = ctx.getUserById(userId);
    return { userId, nickname: u && !u.deletion ? u.username : 'Deleted user', avatarUrl: u && !u.deletion ? u.avatarUrl ?? null : null };
  };
  const platformRole = (id: string) => ctx.companions.some(c => c.userId === id && c.status === 'APPROVED') ?
    'PLAYER' as const : 'USER' as const;
  const getAgency = (id: string) => {
    const agency = state.agencies.find(a => a.id === id);
    if (!agency) throw new AgencyError(E.NOT_FOUND, 404);
    return agency;
  };
  const members = (id: string) => state.agencyMemberships.filter(m => m.agencyId === id && m.leftAt == null);
  const member = (m: MembershipRow): AgencyMember => ({
    ...person(m.userId), membershipId: m.id, joinedAt: m.joinedAt,
    isOwner: getAgency(m.agencyId).ownerId === m.userId, platformRole: platformRole(m.userId),
  });
  const summary = (a: AgencyRow): AgencySummary => ({
    ...publicProfile(a.profile), id: a.id, publicId: a.publicId, status: a.status,
    region: a.region, owner: person(a.ownerId), memberCount: members(a.id).length,
  });
  const searchResult = (a: AgencyRow): AgencySearchResult => {
    const joinRequestPending = state.agencyApplications.some(r =>
      r.agencyId === a.id && r.userId === viewer && joinPending(r, now));
    return { ...summary(a), joinRequestPending, allowedActions: eligible && !joinRequestPending ? ['APPLY_JOIN'] : [] };
  };
  const creation = (r: AgencyApplicationRow): AgencyCreateApplication => ({
    type: 'CREATE_AGENCY', applicationId: r.id, submittedAt: r.submittedAt, region: r.region,
    version: r.version, status: r.status, profile: publicProfile(r.profile!), decision: r.decision ?? null,
    allowedActions: viewer !== r.userId ? [] : r.status === 'PENDING_REVIEW' ? ['WITHDRAW'] :
      selfServiceAgencies && r.status === 'REJECTED' && eligible ? ['RESUBMIT'] : [],
  });
  const application = (r: AgencyApplicationRow): AgencyMyApplication => {
    if (r.type === 'CREATE_AGENCY') return creation(r);
    const pending = joinPending(r, now);
    return {
      applicationId: r.id, submittedAt: r.submittedAt, type: r.type, version: r.version, expiresAt: r.expiresAt,
      status: r.status === 'PENDING_REVIEW' && !pending ? 'EXPIRED' : r.status,
      agency: summary(getAgency(r.agencyId!)), applicant: { ...person(r.userId), platformRole: platformRole(r.userId) },
      decision: r.decision ?? null, allowedActions: r.userId === viewer && pending ? ['WITHDRAW'] : [],
    };
  };
  const invitation = (r: InvitationRow): AgencyInvitation => {
    const a = getAgency(r.agencyId);
    const valid = invitePending(r, now);
    const canAccept = eligible && user.region === a.region && a.status === 'ACTIVE' && available(ctx.getUserById(a.ownerId));
    return {
      invitationId: r.id, version: r.version, agency: summary(a), invitee: person(r.userId),
      sentAt: r.sentAt, expiresAt: r.expiresAt, respondedAt: r.respondedAt ?? null,
      status: r.status === 'PENDING' && !valid ? 'EXPIRED' : r.status,
      allowedActions: !valid ? [] : r.userId === viewer ? canAccept ? ['ACCEPT', 'DECLINE'] : ['DECLINE'] :
        viewer === a.ownerId ? ['REVOKE'] : [],
    };
  };
  const leave = (m: MembershipRow, original: LeaveRow, scope: 'member' | 'owner' | 'platform'): AgencyLeaveRequest => {
    const row = effectiveLeave(original, now);
    const agency = getAgency(m.agencyId);
    const allowedActions: AgencyLeaveRequest['allowedActions'] = [];
    if (m.leftAt == null && agency.status === 'ACTIVE' && agency.ownerId !== m.userId) {
      if (scope === 'member' && m.userId === viewer && openLeave(row)) {
        allowedActions.push('WITHDRAW');
        if (row.status === 'OWNER_REJECTED') allowedActions.push('APPEAL');
      } else if (m.userId !== viewer && ((scope === 'owner' && row.status === 'WAITING_OWNER') ||
        (scope === 'platform' && row.status === 'WAITING_PLATFORM' && independentLeaveReviewer(row, agency.ownerId, viewer)))) {
        allowedActions.push('APPROVE', 'REJECT');
      }
    }
    return {
      requestId: row.id, version: row.version, status: row.status, agencyId: agency.id, agencyName: agency.profile.name,
      membershipId: m.id, member: { ...person(m.userId), platformRole: platformRole(m.userId) },
      reasonCode: row.reasonCode, note: row.note, submittedAt: row.submittedAt, ownerDeadlineAt: deadline(row),
      escalation: row.escalation ?? null, escalatedAt: row.escalatedAt, appealNote: row.appealNote,
      ownerDecision: row.ownerDecision, platformDecision: row.platformDecision,
      leftAt: row.status === 'APPROVED' ? m.leftAt : undefined, allowedActions,
    };
  };
  const entry = (): AgencyEntry => {
    const a = current && getAgency(current.agencyId);
    const term = current ?? (cooldown ? state.agencyMemberships.find(m => m.userId === viewer && m.cooldownUntil === cooldown) : undefined);
    const latestLeave = term?.leaveRequests?.[0];
    const edit = a?.profileChanges?.[0];
    const latest = state.agencyApplications.find(r => r.userId === viewer);
    const invitations = state.agencyInvitations.filter(r => r.userId === viewer && invitePending(r, now));
    return {
      role: !a ? 'NONE' : a.ownerId === viewer ? 'OWNER' : 'MEMBER',
      region: user.region ?? null, cooldownUntil: cooldown, leaveCooldownDays: cooldownDays(state),
      allowedActions: eligible ? (selfServiceAgencies ? ['CREATE_AGENCY', 'APPLY_JOIN', 'ACCEPT_INVITATION'] : ['APPLY_JOIN', 'ACCEPT_INVITATION']) :
        a && a.ownerId !== viewer && (!latestLeave || !openLeave(latestLeave)) ? ['REQUEST_LEAVE'] : [],
      agency: a ? summary(a) : null, membership: current ? {
        membershipId: current.id, agencyId: current.agencyId, joinedAt: current.joinedAt,
      } : null,
      latestApplication: latest ? application(latest) : null, leaveRequest: term && latestLeave ? leave(term, latestLeave, 'member') : null,
      pendingInvitations: { count: invitations.length, latest: invitations.length ? invitation(invitations[0]) : null },
      owner: a?.ownerId === viewer ? {
        playerCount: members(a.id).filter(m => platformRole(m.userId) === 'PLAYER').length,
        pending: {
          joinRequests: state.agencyApplications.filter(r => r.agencyId === a.id && joinPending(r, now)).length,
          playerApplications: ctx.playerApplications.filter(r => r.agencyId === a.id && r.status === 'PENDING_REVIEW' &&
            ownsApplication(ctx, viewer, r)).length,
          leaveRequests: members(a.id).filter(m => m.leaveRequests?.[0] &&
            effectiveLeave(m.leaveRequests[0], now).status === 'WAITING_OWNER').length,
        },
        profileChange: edit && edit.status !== 'APPROVED' && edit.submittedBy === viewer &&
          ctx.playerMembership?.(viewer)?.membershipId === edit.membershipId ? profileChangeView(edit) : null,
      } : null,
    };
  };
  return { entry, platformRole, summary, leave, application, creation, invitation, member, members, person, getAgency, searchResult };
}
