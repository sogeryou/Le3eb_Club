import { describe, expect, it } from 'vitest';
import { validateAgencyState, type AgencyRow, type MembershipRow, joinPending, invitePending } from '../../backend/domain/agencies.js';

const agency: AgencyRow = {
  id: 'first', publicId: '123456', ownerId: 'owner', region: 'ar', status: 'ACTIVE',
  profile: { name: 'Team', intro: '' }, createdAt: 1, version: 1,
};
const owner: MembershipRow = { id: 'term', userId: 'owner', agencyId: 'first', joinedAt: 1 };
const check = (members: MembershipRow[], agencies = [agency]) =>
  validateAgencyState({ agencies, agencyMemberships: members });

describe('Agency snapshot constraints', () => {
  it('accepts older snapshots and ended terms, rejects orphaned or overlapping memberships', () => {
    validateAgencyState({});
    check([owner, { ...owner, id: 'past', leftAt: 2, leaveMethod: 'OWNER_REMOVED' }]);
    expect(() => check([])).toThrow('AGENCY_OWNER_INVALID');
    expect(() => check([owner, { ...owner, id: 'duplicate' }])).toThrow('AGENCY_MEMBERSHIP_INVALID');
    expect(() => check([owner, { ...owner, leftAt: 1 }])).toThrow('AGENCY_MEMBERSHIP_ID_INVALID');
    expect(() => check([{ ...owner, agencyId: 'missing' }])).toThrow('AGENCY_MEMBERSHIP_INVALID');
  });
  it('reserves six-digit identifiers even after dissolution', () => {
    expect(() => check([owner], [{ ...agency, publicId: '12345' }])).toThrow('AGENCY_ID_INVALID');
    expect(() => check([owner], [agency, { ...agency, id: 'past', status: 'DISSOLVED' }])).toThrow('AGENCY_ID_INVALID');
  });
  it('expires join requests and invitations at the exact deadline', () => {
    const common = { id: 'id', agencyId: 'first', userId: 'buyer', version: 1, expiresAt: 100 };
    for (const now of [99, 100]) {
      expect(joinPending({ ...common, type: 'JOIN_AGENCY', status: 'PENDING_REVIEW', submittedAt: 1, region: 'ar' }, now)).toBe(now < 100);
      expect(invitePending({ ...common, status: 'PENDING', sentAt: 1, senderId: 'owner' }, now)).toBe(now < 100);
    }
  });
});
