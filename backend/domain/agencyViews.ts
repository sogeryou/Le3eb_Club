import {
  AGENCY_ERROR_CODES as E, AGENCY_LEAVE_COOLDOWN_DEFAULT_DAYS,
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
      r.status === 'REJECTED' && eligible ? ['RESUBMIT'] : [],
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
  const entry = (): AgencyEntry => {
    const a = current && getAgency(current.agencyId);
    const edit = a?.profileChanges?.[0];
    const latest = state.agencyApplications.find(r => r.userId === viewer);
    const invitations = state.agencyInvitations.filter(r => r.userId === viewer && invitePending(r, now));
    return {
      role: !a ? 'NONE' : a.ownerId === viewer ? 'OWNER' : 'MEMBER',
      region: user.region ?? null, cooldownUntil: cooldown, leaveCooldownDays: AGENCY_LEAVE_COOLDOWN_DEFAULT_DAYS,
      allowedActions: eligible ? ['CREATE_AGENCY', 'APPLY_JOIN', 'ACCEPT_INVITATION'] : [],
      agency: a ? summary(a) : null, membership: current ? {
        membershipId: current.id, agencyId: current.agencyId, joinedAt: current.joinedAt,
      } : null,
      latestApplication: latest ? application(latest) : null, leaveRequest: null,
      pendingInvitations: { count: invitations.length, latest: invitations.length ? invitation(invitations[0]) : null },
      owner: a?.ownerId === viewer ? {
        playerCount: members(a.id).filter(m => platformRole(m.userId) === 'PLAYER').length,
        pending: {
          joinRequests: state.agencyApplications.filter(r => r.agencyId === a.id && joinPending(r, now)).length,
          playerApplications: ctx.playerApplications.filter(r => r.agencyId === a.id && r.status === 'PENDING_REVIEW' &&
            ownsApplication(ctx, viewer, r)).length,
          leaveRequests: 0,
        },
        profileChange: edit && edit.status !== 'APPROVED' && edit.submittedBy === viewer &&
          ctx.playerMembership?.(viewer)?.membershipId === edit.membershipId ? profileChangeView(edit) : null,
      } : null,
    };
  };
  return { entry, application, creation, invitation, member, members, person, getAgency, searchResult };
}
