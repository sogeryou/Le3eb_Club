import {
  AGENCY_LEAVE_COOLDOWN_DEFAULT_DAYS, AGENCY_LEAVE_OWNER_TIMEOUT_MS, canTransitionAgencyLeaveStatus,
  AGENCY_ERROR_CODES as E, type AgencyDecision, type AgencyLeaveEscalation, type AgencyLeaveReason,
  type AgencyLeaveStatus,
} from '../../shared/agency.js';
import { AgencyError, type AgencyState, type MembershipRow } from './agencies.js';

export type LeaveRow = {
  id: string; version: number; status: AgencyLeaveStatus; reasonCode: AgencyLeaveReason; note: string;
  submittedAt: number; escalation?: AgencyLeaveEscalation; escalatedAt?: number; appealNote?: string;
  ownerDecision?: AgencyDecision; ownerReviewerId?: string; platformDecision?: AgencyDecision;
  platformReviewerId?: string; withdrawnAt?: number; closureReason?: string; cooldownDays?: number;
};
export type CooldownChange = {
  id: string; userId: string; leaveCooldownDays: number; reason: string; updatedAt: number;
};
// The current owner and the recorded first reviewer may differ after a transfer.
export function independentLeaveReviewer(row: LeaveRow, ownerId: string, reviewerId: string) {
  if (reviewerId === ownerId || reviewerId === row.ownerReviewerId) return false;
  // Only a timeout can legitimately reach the platform without a first reviewer.
  return !!row.ownerReviewerId || row.escalation === 'OWNER_TIMEOUT';
}

export const cooldownDays = (s: AgencyState) => s.agencyCooldowns[0]?.leaveCooldownDays ?? AGENCY_LEAVE_COOLDOWN_DEFAULT_DAYS;
export const openLeave = (r: LeaveRow) => canTransitionAgencyLeaveStatus(r.status, 'WITHDRAWN');
export const deadline = (r: LeaveRow) => r.submittedAt + AGENCY_LEAVE_OWNER_TIMEOUT_MS;

// Read and write paths use the exact deadline, even between sweeps or after downtime.
export function effectiveLeave(row: LeaveRow, now: number): LeaveRow {
  if (row.status !== 'WAITING_OWNER' || now < deadline(row)) return row;
  return { ...row, version: row.version + 1, status: 'WAITING_PLATFORM', escalation: 'OWNER_TIMEOUT', escalatedAt: deadline(row) };
}

export function sweepLeaves(state: AgencyState, persist: () => void, now = Date.now()) {
  const changed: Array<{ member: MembershipRow; rows: LeaveRow[]; previous: LeaveRow }> = [];
  for (const m of state.agencyMemberships) {
    const rows = m.leaveRequests;
    if (m.leftAt != null || !rows?.length) continue;
    const next = effectiveLeave(rows[0], now);
    if (next === rows[0]) continue;
    changed.push({ member: m, rows, previous: rows[0] });
    rows[0] = next;
  }
  if (!changed.length) return [];
  try { persist(); } catch (error) {
    for (const { rows, previous } of changed) rows[0] = previous;
    throw error;
  }
  return changed.map(c => c.member);
}

export function closeLeave(member: MembershipRow, now: number) {
  const row = member.leaveRequests?.[0];
  if (!row || !openLeave(row)) return;
  Object.assign(row, effectiveLeave(row, now));
  row.status = 'WITHDRAWN';
  row.withdrawnAt = now;
  row.version++;
}

export function transitionLeave(row: LeaveRow, status: AgencyLeaveStatus) {
  if (!canTransitionAgencyLeaveStatus(row.status, status)) throw new AgencyError(E.REQUEST_ALREADY_DECIDED);
  row.status = status;
  row.version++;
}

export function approveLeave(member: MembershipRow, row: LeaveRow, days: number, now: number) {
  transitionLeave(row, 'APPROVED');
  row.cooldownDays = days;
  member.leftAt = now;
  member.leaveMethod = row.escalation === 'OWNER_APPROVED' ? 'VOLUNTARY_APPROVED' : 'VOLUNTARY_PLATFORM_RULING';
  member.cooldownUntil = now + days * 86400000;
}
