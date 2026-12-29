import { sameRegion } from "./regions.js";
import { randomUUID } from 'node:crypto';
import type { RelationshipAction, RelationshipSnapshot, SocialNotificationKind, SocialPerson } from '../../shared/social.js';
import type { PersistedState, UserEntity } from './types.js';

export type RelationshipEdge = { actorId: string; userId: string; type: 'FOLLOW' | 'BLOCK'; createdAt: number };
export type StoredSocialNotification = {
  id: string;
  actorId: string;
  recipientId: string;
  kind: SocialNotificationKind;
  timestamp: number;
  readAt?: number;
  postId?: string;
  commentId?: string;
};
type NotificationInput = Omit<StoredSocialNotification, 'id' | 'timestamp' | 'readAt'>;

export function createSocialState(state: PersistedState, persist: () => void) {
  const findUser = (id: string) => state.users.find(user => user.id === id);
  const isVisibleUser = (user: UserEntity | undefined) =>
    Boolean(user && !user.deletion && user.accountStatus !== 'FROZEN');

  const blocked = (a: string, b: string) => Boolean(a && b && state.relationships.some(edge =>
    edge.type === 'BLOCK' && ((edge.actorId === a && edge.userId === b) || (edge.actorId === b && edge.userId === a))));

  const person = (id: string): SocialPerson | undefined => {
    const user = findUser(id);
    if (!user || user.deletion) return;
    const companionId = state.companions.find(row => row.userId === id && row.status === 'APPROVED')?.id;
    return { id, name: user.username, avatarUrl: user.avatarUrl ?? null, ...(companionId ? { companionId } : {}) };
  };

  const available = (viewer: string, id: string) => isVisibleUser(findUser(id)) && (viewer === id || sameRegion(findUser(viewer), findUser(id)));
  const visible = (viewer: string, id: string) => !blocked(viewer, id) && available(viewer, id);
  const reportable = (viewer: string, id: string) => available(viewer, id) && (!blocked(viewer, id) ||
    state.relationships.some(edge => edge.type === 'BLOCK' && edge.actorId === viewer && edge.userId === id));
  const follows = (actor: string, other: string) => state.relationships.some(edge =>
    edge.type === 'FOLLOW' && edge.actorId === actor && edge.userId === other);

  const snapshot = (actorId: string): RelationshipSnapshot => {
    const ordered = [...state.relationships].sort((a, b) => b.createdAt - a.createdAt);
    const people = (ids: string[]) => ids.flatMap(id => person(id) ?? []);
    const outgoing = ordered.filter(edge => edge.type === 'FOLLOW' && edge.actorId === actorId && visible(actorId, edge.userId));
    const incoming = ordered.filter(edge => edge.type === 'FOLLOW' && edge.userId === actorId && visible(actorId, edge.actorId));
    const incomingAt = new Map(incoming.map(edge => [edge.actorId, edge.createdAt]));
    const friends = outgoing.filter(edge => incomingAt.has(edge.userId)).sort((a, b) =>
      Math.max(b.createdAt, incomingAt.get(b.userId)!) - Math.max(a.createdAt, incomingAt.get(a.userId)!));
    return {
      following: people(outgoing.map(edge => edge.userId)),
      followers: people(incoming.map(edge => edge.actorId)),
      friends: people(friends.map(edge => edge.userId)),
      blocked: people(ordered.filter(edge => edge.type === 'BLOCK' && edge.actorId === actorId).map(edge => edge.userId)),
    };
  };

  const addEvent = (input: NotificationInput) => {
    if (input.actorId === input.recipientId || !visible(input.recipientId, input.actorId)) return () => {};
    const previous = state.socialNotifications;
    const timestamp = Date.now();
    const mergeable = input.kind === 'FOLLOW' || input.kind === 'POST_LIKE' || input.kind === 'COMMENT_LIKE';
    if (mergeable && previous.some(event => event.kind === input.kind && event.actorId === input.actorId &&
      event.recipientId === input.recipientId && event.postId === input.postId &&
      event.commentId === input.commentId && event.timestamp > timestamp - 86_400_000)) return () => {};
    state.socialNotifications = [{ ...input, id: randomUUID(), timestamp }, ...previous];
    return () => { state.socialNotifications = previous; };
  };

  function change(actorId: string, userId: string, action: RelationshipAction) {
    const previous = state.relationships;
    const type = action === 'block' || action === 'unblock' ? 'BLOCK' : 'FOLLOW';
    const exact = (edge: RelationshipEdge) => edge.actorId === actorId && edge.userId === userId && edge.type === type;
    const already = previous.some(exact);
    const adding = action === 'follow' || action === 'block';
    if (already === adding) return;
    const kept = previous.filter(edge => !exact(edge) && !(action === 'block' && edge.type === 'FOLLOW' &&
      ((edge.actorId === actorId && edge.userId === userId) || (edge.actorId === userId && edge.userId === actorId))));
    state.relationships = adding ? [...kept, { actorId, userId, type, createdAt: Date.now() }] : kept;
    const rollbackEvent = action === 'follow' ? addEvent({ actorId, recipientId: userId, kind: 'FOLLOW' }) : () => {};
    try { persist(); }
    catch (error) { state.relationships = previous; rollbackEvent(); throw error; }
  }

  function markRead(userId: string, id?: string) {
    const previous = state.socialNotifications;
    const matches = (item: StoredSocialNotification) => item.recipientId === userId && (!id || item.id === id);
    if (!previous.some(matches)) return !id;
    const timestamp = Date.now();
    state.socialNotifications = previous.map(item => matches(item) && !item.readAt ? { ...item, readAt: timestamp } : item);
    try { persist(); }
    catch (error) { state.socialNotifications = previous; throw error; }
    return true;
  }

  return {
    blocked, visible, reportable, follows, person, snapshot, change, addEvent, markRead,
    listEvents: (id: string) => state.socialNotifications.filter(event => event.recipientId === id),
  };
}

export type SocialState = ReturnType<typeof createSocialState>;
