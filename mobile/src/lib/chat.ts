import type { ConversationOrderEvent, DirectMessage } from '../../../shared/directMessages';

export type TimelineEntry =
  | { type: 'message'; key: string; at: number; message: DirectMessage }
  | { type: 'event'; key: string; at: number; event: ConversationOrderEvent };

/** Adds newly fetched messages by sequence; a refetch or a retried send never duplicates one. */
export function mergeMessages(current: DirectMessage[], incoming: DirectMessage[]) {
  const bySequence = new Map(current.map(message => [message.sequence, message]));
  for (const message of incoming) bySequence.set(message.sequence, message);
  return [...bySequence.values()].sort((a, b) => a.sequence - b.sequence);
}

/**
 * Messages and order milestones in one list, oldest first. While older messages are still on the
 * server, milestones from before the first loaded message are held back so they do not float above it.
 */
export function buildTimeline(messages: DirectMessage[], events: ConversationOrderEvent[], hasOlder: boolean): TimelineEntry[] {
  const firstAt = messages[0]?.createdAt ?? 0;
  const entries: TimelineEntry[] = [
    ...messages.map(message => ({ type: 'message' as const, key: 'm' + message.sequence, at: message.createdAt, message })),
    ...events.filter(event => !hasOlder || event.createdAt >= firstAt)
      .map(event => ({ type: 'event' as const, key: 'e' + event.orderId + event.kind, at: event.createdAt, event })),
  ];
  return entries.sort((a, b) => a.at - b.at || (a.type === b.type ? a.key.localeCompare(b.key) : a.type === 'event' ? -1 : 1));
}

export const lastSequence = (messages: DirectMessage[]) => messages[messages.length - 1]?.sequence ?? 0;
