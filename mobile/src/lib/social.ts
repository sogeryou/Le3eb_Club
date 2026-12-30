import type { RelationshipAction, RelationshipSnapshot } from '../../../shared/social';
import type { MyReportView } from '../../../shared/moderation';
import type { MobileMessageKey } from '../../../shared/mobileMessages';

export type PeopleTab = 'friends' | 'following' | 'followers' | 'blocked';
export const peopleTabs: readonly PeopleTab[] = ['friends', 'following', 'followers', 'blocked'];

/** How the signed-in user stands with another account. */
export function relation(snapshot: RelationshipSnapshot | undefined, userId: string) {
  const has = (list?: { id: string }[]) => Boolean(list?.some(person => person.id === userId));
  return { following: has(snapshot?.following), followsMe: has(snapshot?.followers), blocked: has(snapshot?.blocked) };
}

/** The one action a row in a list offers. Blocking is done from a profile, never from a list. */
export function rowAction(tab: PeopleTab, snapshot: RelationshipSnapshot, userId: string): { action: RelationshipAction; label: MobileMessageKey } | undefined {
  if (tab === 'blocked') return { action: 'unblock', label: 'mobile.unblock' };
  const state = relation(snapshot, userId);
  if (state.following) return { action: 'unfollow', label: 'mobile.unfollow' };
  return tab === 'followers' ? { action: 'follow', label: 'mobile.followBack' } : undefined;
}

export const reportStatusKey = (status: MyReportView['status']): MobileMessageKey => `mobile.reportStatus.${status}`;
export const reportTargetKey = (type: MyReportView['targetType']): MobileMessageKey => `mobile.reportTarget.${type}`;
export const relationError = (failure: unknown): MobileMessageKey =>
  failure instanceof Error && /^RELATIONSHIP_/.test(failure.message) ? 'mobile.accountBlocked' : 'mobile.error';

/** The profile says whether a chat may be opened; a server that does not send the field leaves the decision to the request. */
export const chatAllowed = (profile: { canChat?: boolean } | null | undefined) => profile?.canChat !== false;
