import { createHash } from 'node:crypto';
import { agencyNotificationDedupeKey, type AgencyNotificationKind } from '../../shared/agency.js';
import { playerApplicationNotificationDedupeKey } from '../../shared/playerApplications.js';
import type { AppContext } from '../app/context.js';
import type { StoredSystemNotification as Notice } from '../routes/ops.js';
import { available, invitePending, joinPending, type AgencyState, type MembershipRow } from './agencies.js';
import { effectiveLeave } from './agencyLeave.js';
import { reviewSource, type ApplicationRow } from './playerApplications.js';

type Send = (recipient: string | undefined, kind: AgencyNotificationKind, id: string, version: number, agencyId?: string) => void;
type PlayerSend = (row: ApplicationRow, recipient?: string) => void;

// Run only after the domain snapshot committed. Never put a form, reason or media URL in a notice.
function deliver(ctx: AppContext, build: (send: Send, player: PlayerSend) => void) {
  const list = ctx.systemNotifications;
  if (!list) return;
  const length = list.length;
  try {
    const ids = new Set(list.map(n => n.id));
    const append = (recipientId: string, key: string, data: Pick<Notice, 'kind' | 'agency' | 'playerApplication'>) => {
      const id = 'sn_' + createHash('sha256').update(JSON.stringify([recipientId, key])).digest('hex');
      if (ids.has(id) || !available(ctx.getUserById(recipientId))) return;
      ids.add(id);
      list.push({ id, recipientId, timestamp: Date.now(), ...data });
    };
    build((recipient, kind, entityId, version, agencyId) => {
      if (!recipient) return;
      const dedupeKey = agencyNotificationDedupeKey(kind, entityId, version);
      append(recipient, dedupeKey, { kind, agency: { kind, agencyId, entityId, version, dedupeKey } });
    }, (row, recipient) => {
      const { id: applicationId, agencyId, version, status } = row;
      const dedupeKey = playerApplicationNotificationDedupeKey(applicationId, version, status);
      const playerApplication = { applicationId, agencyId, version, dedupeKey };
      if (status === 'PENDING_REVIEW') {
        const candidates = recipient ? [recipient] : ctx.users.filter(u => u.role === 'ADMIN').map(u => u.id);
        const owner = ctx.playerMembership?.(row.userId)?.ownerId;
        if (!recipient && owner) candidates.push(owner);
        for (const id of candidates) {
          if (reviewSource(ctx, id, row)) append(id, dedupeKey, { kind: 'PLAYER_APPLICATION_SUBMITTED', playerApplication });
        }
      } else if (status === 'APPROVED' || status === 'REJECTED') {
        append(row.userId, dedupeKey, { kind: `PLAYER_APPLICATION_${status}`, playerApplication });
      }
    });
    if (list.length !== length) ctx.persistState();
  } catch {
    list.length = length;
    console.warn('agency_notification_delivery_failed');
  }
}

export function notifyPlayer(ctx: AppContext, id: string) {
  deliver(ctx, (_, player) => {
    const row = ctx.playerApplications.find(r => r.id === id);
    if (row) player(row);
  });
}

function notifyLeave(send: Send, m: MembershipRow, owner?: string) {
  const row = m.leaveRequests?.[0];
  if (!row) return;
  const { id, status, escalation, version } = row;
  if (status === 'WAITING_OWNER') return send(owner, 'AGENCY_LEAVE_REQUEST_RECEIVED', id, version, m.agencyId);
  if (status === 'WITHDRAWN') return;
  const kind = status === 'APPROVED' ? 'AGENCY_LEAVE_PLATFORM_APPROVED' :
    status === 'PLATFORM_REJECTED' ? 'AGENCY_LEAVE_PLATFORM_REJECTED' :
    status === 'OWNER_REJECTED' ? 'AGENCY_LEAVE_OWNER_REJECTED' :
    escalation === 'OWNER_APPROVED' ? 'AGENCY_LEAVE_OWNER_APPROVED' :
    escalation === 'APPEAL' ? 'AGENCY_LEAVE_ESCALATED_APPEAL' : 'AGENCY_LEAVE_ESCALATED_TIMEOUT';
  send(m.userId, kind, id, version, m.agencyId);
  if (row.platformDecision || escalation === 'APPEAL' || escalation === 'OWNER_TIMEOUT') {
    send(owner, kind, id, version, m.agencyId);
  }
}

export function notifyTimeouts(ctx: AppContext, members: MembershipRow[]) {
  deliver(ctx, send => {
    for (const m of members) notifyLeave(send, m, ctx.playerMembership?.(m.userId)?.ownerId);
  });
}

export function notifyAgency(ctx: AppContext, before: AgencyState, state: AgencyState, now: number) {
  deliver(ctx, (send, player) => {
    const transferred = new Set<string>();
    const owners = new Map<string, string>();
    const ownerOf = (agencyId: string) => {
      const id = owners.get(agencyId);
      if (id && ctx.playerMembership?.(id)?.agencyId === agencyId) return id;
    };
    const oldAgencies = new Map(before.agencies.map(a => [a.id, a]));
    for (const a of state.agencies) {
      if (a.status === 'ACTIVE') owners.set(a.id, a.ownerId);
      const old = oldAgencies.get(a.id);
      if (!old) continue;
      if (a.ownerId !== old.ownerId) {
        transferred.add(a.id);
        for (const id of [old.ownerId, a.ownerId]) send(id, 'AGENCY_OWNER_TRANSFERRED', a.id, a.version, a.id);
        for (const r of ctx.playerApplications) {
          if (r.agencyId === a.id && r.status === 'PENDING_REVIEW') player(r, a.ownerId);
        }
      }
      if (old.status !== a.status && a.status === 'DISSOLVED') {
        for (const m of before.agencyMemberships) {
          if (m.agencyId === a.id && m.leftAt == null) send(m.userId, 'AGENCY_DISSOLVED', a.id, a.version, a.id);
        }
      }
      const pending = old.profileChanges?.find(p => p.status === 'PENDING_REVIEW');
      if (!pending) continue;
      for (const r of a.profileChanges ?? []) {
        if (pending.changeId !== r.changeId) continue;
        if (r.status === 'APPROVED' || r.status === 'REJECTED') {
          send(r.submittedBy, `AGENCY_PROFILE_CHANGE_${r.status}`, r.changeId, r.version, a.id);
        }
      }
    }
    const apps = new Map(before.agencyApplications.map(r => [r.id, r.version]));
    for (const r of state.agencyApplications) {
      const changed = apps.get(r.id) !== r.version;
      if (r.agencyId && joinPending(r, now) && (changed || transferred.has(r.agencyId))) {
        send(ownerOf(r.agencyId), 'AGENCY_JOIN_REQUEST_RECEIVED', r.id, r.version, r.agencyId);
      } else if (changed && (r.status === 'APPROVED' || r.status === 'REJECTED')) {
        send(r.userId, r.type === 'CREATE_AGENCY' ? `AGENCY_CREATE_${r.status}` : `AGENCY_JOIN_${r.status}`, r.id, r.version, r.agencyId);
      }
    }
    const invites = new Map(before.agencyInvitations.map(r => [r.id, r.version]));
    for (const r of state.agencyInvitations) {
      if (invites.get(r.id) === r.version) continue;
      if (invitePending(r, now)) send(r.userId, 'AGENCY_INVITATION_RECEIVED', r.id, r.version, r.agencyId);
      if (r.status === 'ACCEPTED' || r.status === 'DECLINED') {
        send(ownerOf(r.agencyId), `AGENCY_INVITATION_${r.status}`, r.id, r.version, r.agencyId);
      }
    }
    const terms = new Map(before.agencyMemberships.map(m => [m.id, m]));
    for (const m of state.agencyMemberships) {
      const old = terms.get(m.id);
      if (m.leaveMethod === 'OWNER_REMOVED' && old?.leftAt == null) send(m.userId, 'AGENCY_MEMBER_REMOVED', m.id, 1, m.agencyId);
      const row = m.leaveRequests?.[0], prior = old?.leaveRequests?.[0];
      if (!row) continue;
      if (prior?.id !== row.id || row.version !== prior.version ||
          (transferred.has(m.agencyId) && effectiveLeave(row, now).status === 'WAITING_OWNER')) {
        notifyLeave(send, m, ownerOf(m.agencyId));
      }
    }
  });
}

export function notificationVisible(ctx: AppContext, state: AgencyState, n: Notice, now = Date.now()) {
  const { recipientId: id, agency: a, playerApplication: p } = n;
  if (n.kind === 'PLAYER_APPLICATION_SUBMITTED') {
    const row = ctx.playerApplications.find(r => r.id === p?.applicationId);
    return !!row && available(ctx.getUserById(row.userId)) && row.status === 'PENDING_REVIEW' && row.version === p?.version && !!reviewSource(ctx, id, row);
  }
  if (n.kind === 'AGENCY_INVITATION_RECEIVED') return state.agencyInvitations.some(r =>
    r.id === a?.entityId && r.version === a.version && r.userId === id && invitePending(r, now) &&
    ctx.playerMembership?.(r.senderId)?.ownerId === r.senderId && ctx.playerMembership?.(r.senderId)?.agencyId === r.agencyId);
  if (n.kind !== 'AGENCY_JOIN_REQUEST_RECEIVED' && n.kind !== 'AGENCY_LEAVE_REQUEST_RECEIVED') return true;
  const current = ctx.playerMembership?.(id);
  if (!a || current?.ownerId !== id || current.agencyId !== a.agencyId) return false;
  if (n.kind === 'AGENCY_JOIN_REQUEST_RECEIVED') return state.agencyApplications.some(r =>
    r.id === a.entityId && r.agencyId === a.agencyId && r.version === a.version && joinPending(r, now));
  return state.agencyMemberships.some(m => {
    const r = m.leaveRequests?.[0];
    return m.agencyId === a.agencyId && m.leftAt == null && r?.id === a.entityId &&
      r.version === a.version && effectiveLeave(r, now).status === 'WAITING_OWNER';
  });
}
