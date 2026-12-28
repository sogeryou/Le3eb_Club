import { describe, expect, it, vi } from 'vitest';
import type { AppContext } from '../../backend/app/context.js';
import type { AgencyState, MembershipRow } from '../../backend/domain/agencies.js';
import { notifyAgency, notifyTimeouts, notificationVisible } from '../../backend/domain/agencyNotifications.js';
import { sweepLeaves, deadline } from '../../backend/domain/agencyLeave.js';
import { changeLeadership } from '../../backend/domain/agencyAdministration.js';

function fixture() {
  const member: MembershipRow = { id: 'term', agencyId: 'agency', userId: 'member', joinedAt: 10, leaveRequests: [{
    id: 'request', status: 'WAITING_OWNER', submittedAt: 15, version: 1, note: 'private', reasonCode: 'OTHER',
  }] };
  const state: AgencyState = {
    agencies: [{ id: 'agency', publicId: '123456', status: 'ACTIVE', ownerId: 'owner', createdAt: 1,
      version: 1, region: 'ar', profile: { name: 'Original', intro: '' } }],
    agencyMemberships: [member], agencyApplications: [], agencyInvitations: [], agencyWrites: [], agencyCooldowns: [],
  };
  const ctx = {
    systemNotifications: [], persistState: vi.fn(), getUserById: (id: string) => ({ id, region: 'ar' }),
    playerMembership: () => ({ ownerId: 'owner', agencyId: 'agency' }),
  } as unknown as AppContext;
  return { ctx, member, state };
}

describe('Card 7 notification failure and timing boundaries', () => {
  it('withdraws the owner task at the exact deadline and deduplicates timeout delivery for both parties', () => {
    const { ctx, state, member } = fixture();
    const due = deadline(member.leaveRequests![0]);
    notifyAgency(ctx, { ...state, agencyMemberships: [] }, state, due - 1);
    const task = ctx.systemNotifications[0];
    expect(notificationVisible(ctx, state, task, due - 1)).toBe(true);
    expect(notificationVisible(ctx, state, task, due)).toBe(false);
    const changed = sweepLeaves(state, ctx.persistState, due);
    notifyTimeouts(ctx, changed);
    notifyTimeouts(ctx, changed);
    const sent = ctx.systemNotifications.filter(n => n.kind === 'AGENCY_LEAVE_ESCALATED_TIMEOUT');
    expect(sent.map(n => n.recipientId).sort()).toEqual(['member', 'owner']);
    expect(sent[0].agency?.version).toBe(2);
    expect(JSON.stringify(sent)).not.toContain('private');
  });

  it('isolates notification storage errors from the committed leave transition', () => {
    const { ctx, state, member } = fixture();
    const changed = sweepLeaves(state, ctx.persistState, deadline(member.leaveRequests![0]));
    ctx.persistState = () => { throw Error('out of space'); };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      expect(() => notifyTimeouts(ctx, changed)).not.toThrow();
      expect(warn).toHaveBeenCalledWith('agency_notification_delivery_failed');
      expect(ctx.systemNotifications).toHaveLength(0);
      expect(member.leaveRequests![0].status).toBe('WAITING_PLATFORM');
    } finally { warn.mockRestore(); }
  });

  it('rejects cross-region and ended terms, and preserves an appealable rejection on handover', () => {
    const { ctx, state, member } = fixture();
    const target = { id: 'new', agencyId: 'agency', userId: 'new-owner', joinedAt: 100 };
    state.agencyMemberships.push(target);
    const input = { targetMembershipId: 'new', targetUserId: 'new-owner', reason: 'Transfer', expectedVersion: 1 };
    const transfer = () => changeLeadership(state, state.agencies[0], 'admin', 200, ctx.getUserById, input);
    state.agencies[0].region = 'tr';
    expect(transfer).toThrow('AGENCY_REGION_MISMATCH');
    state.agencies[0].region = 'ar';
    state.agencyMemberships[1].leftAt = 150;
    expect(transfer).toThrow();
    delete state.agencyMemberships[1].leftAt;
    const row = member.leaveRequests![0];
    row.status = 'OWNER_REJECTED';
    row.ownerReviewerId = 'owner';
    const before = structuredClone(row);
    transfer();
    expect(row).toEqual(before);
  });
});
