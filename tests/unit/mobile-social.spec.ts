import { describe, expect, it } from 'vitest';
import { chatAllowed, relation, relationError, reportStatusKey, reportTargetKey, rowAction } from '../../mobile/src/lib/social';
import { mobileMessages } from '../../shared/mobileMessages';
import type { RelationshipSnapshot } from '../../shared/social';

const p = (id: string) => ({ id, name: id, avatarUrl: null });
const snapshot: RelationshipSnapshot = { following: [p('a'), p('b')], followers: [p('b'), p('c')], friends: [p('b')], blocked: [p('d')] };

describe('follow and block', () => {
  it('reads how the user stands with an account', () => {
    expect(relation(snapshot, 'a')).toEqual({ following: true, followsMe: false, blocked: false });
    expect(relation(snapshot, 'c')).toEqual({ following: false, followsMe: true, blocked: false });
    expect(relation(snapshot, 'd')).toEqual({ following: false, followsMe: false, blocked: true });
    expect(relation(undefined, 'a')).toEqual({ following: false, followsMe: false, blocked: false });
  });
  it('offers one action per list row and never a block', () => {
    expect(rowAction('following', snapshot, 'a')).toEqual({ action: 'unfollow', label: 'mobile.unfollow' });
    expect(rowAction('friends', snapshot, 'b')?.action).toBe('unfollow');
    expect(rowAction('followers', snapshot, 'b')?.action).toBe('unfollow');
    expect(rowAction('followers', snapshot, 'c')).toEqual({ action: 'follow', label: 'mobile.followBack' });
    expect(rowAction('blocked', snapshot, 'd')).toEqual({ action: 'unblock', label: 'mobile.unblock' });
  });
  it('explains a refused change', () => {
    expect(relationError(new Error('RELATIONSHIP_UNAVAILABLE'))).toBe('mobile.accountBlocked');
    expect(relationError(new Error('API_NETWORK'))).toBe('mobile.error');
  });
});

describe('my reports', () => {
  it('has a label for every status and target in each language', () => {
    for (const locale of ['en', 'ar', 'tr'] as const) {
      for (const status of ['PENDING', 'RESOLVED', 'DISMISSED'] as const) expect(mobileMessages[locale][reportStatusKey(status)]).toBeTruthy();
      for (const type of ['USER', 'ORDER', 'COMPANION', 'COMMUNITY_POST', 'COMMUNITY_COMMENT'] as const) expect(mobileMessages[locale][reportTargetKey(type)]).toBeTruthy();
    }
  });
  it('hides chat only when the profile says it is closed', () => {
    expect(chatAllowed({ canChat: false })).toBe(false);
    expect(chatAllowed({ canChat: true })).toBe(true);
    expect(chatAllowed(undefined)).toBe(true);
    expect(chatAllowed({})).toBe(true);
  });
});
