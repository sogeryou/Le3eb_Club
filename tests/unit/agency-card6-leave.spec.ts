import { describe, expect, it, vi } from 'vitest';
import { AGENCY_LEAVE_OWNER_TIMEOUT_MS } from '../../shared/agency.js';
import { cooldownUntil, type AgencyState, type MembershipRow } from '../../backend/domain/agencies.js';
import { approveLeave, effectiveLeave, independentLeaveReviewer, sweepLeaves, type LeaveRow } from '../../backend/domain/agencyLeave.js';

function fixture() {
  const row: LeaveRow = { id: 'r', version: 1, status: 'WAITING_OWNER', submittedAt: 100, reasonCode: 'OTHER', note: '' };
  const m: MembershipRow = { id: 'm', userId: 'u', agencyId: 'a', joinedAt: 1, leaveRequests: [row] };
  const state: AgencyState = { agencyMemberships: [m], agencies: [], agencyApplications: [], agencyInvitations: [], agencyWrites: [], agencyCooldowns: [] };
  return { row, m, state };
}

describe('Card 6 leave boundaries', () => {
  const due = 100 + AGENCY_LEAVE_OWNER_TIMEOUT_MS;
  it('hands off at the exact deadline and retries failed persistence exactly once', () => {
    const { state, row, m } = fixture();
    expect(effectiveLeave(row, due - 1)).toBe(row);
    expect(effectiveLeave(row, due)).toMatchObject({ version: 2, escalation: 'OWNER_TIMEOUT', escalatedAt: due });
    expect(() => sweepLeaves(state, () => { throw Error('disk'); }, due)).toThrow('disk');
    expect(m.leaveRequests![0]).toBe(row);
    const persist = vi.fn();
    sweepLeaves(state, persist, due + 100);
    sweepLeaves(state, persist, due + 200);
    expect(persist).toHaveBeenCalledTimes(1);
    expect(m.leaveRequests![0].escalatedAt).toBe(due);
    expect(m.leftAt).toBeUndefined();
  });
  it('never escalates a rejection without appeal or an ended term', () => {
    const { state, m, row } = fixture();
    row.status = 'OWNER_REJECTED';
    expect(effectiveLeave(row, due)).toBe(row);
    row.status = 'WAITING_OWNER';
    m.leftAt = due - 1;
    const persist = vi.fn();
    sweepLeaves(state, persist, due);
    expect(persist).not.toHaveBeenCalled();
  });
  it('uses the approval instant and an exclusive cooldown boundary', () => {
    const { state, row, m } = fixture();
    const now = due + 1500;
    approveLeave(m, effectiveLeave(row, now), 90, now);
    expect(m.leaveMethod).toBe('VOLUNTARY_PLATFORM_RULING');
    const end = now + 90 * 86400000;
    expect(cooldownUntil(state, 'u', end - 1)).toBe(end);
    expect(cooldownUntil(state, 'u', end)).toBeNull();
  });
});

describe('platform leave reviewer independence', () => {
  it.each(['OWNER_APPROVED', 'APPEAL'] as const)('excludes both owners on %s after transfer', escalation => {
    const { row } = fixture();
    row.escalation = escalation;
    expect(independentLeaveReviewer(row, 'current', 'other')).toBe(false);
    row.ownerReviewerId = 'previous';
    expect(independentLeaveReviewer(row, 'current', 'previous')).toBe(false);
    expect(independentLeaveReviewer(row, 'current', 'current')).toBe(false);
    expect(independentLeaveReviewer(row, 'current', 'other')).toBe(true);
  });

  it('excludes the current owner even when nobody handled the first step', () => {
    const { row } = fixture();
    const timeout = effectiveLeave(row, row.submittedAt + AGENCY_LEAVE_OWNER_TIMEOUT_MS);
    expect(independentLeaveReviewer(timeout, 'current', 'current')).toBe(false);
    expect(independentLeaveReviewer(timeout, 'current', 'other')).toBe(true);
  });
});
