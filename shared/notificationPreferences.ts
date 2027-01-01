import { z } from 'zod';

/** The four switches under Settings > Notifications. A missing value means on. */
export const NOTIFICATION_CATEGORIES = ['message', 'order', 'system', 'post'] as const;
export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];
export type NotificationPreferences = Record<NotificationCategory, boolean>;
/** What is stored on the account: only the switches the person has set. */
export type StoredNotificationPreferences = Partial<NotificationPreferences>;

export const NotificationPreferencesUpdateSchema = z.object({
  message: z.boolean().optional(), order: z.boolean().optional(),
  system: z.boolean().optional(), post: z.boolean().optional(),
}).strict().refine(value => Object.values(value).some(item => item !== undefined), { message: 'Nothing to update' });

export function notificationPreferences(stored?: StoredNotificationPreferences | null): NotificationPreferences {
  return { message: stored?.message !== false, order: stored?.order !== false, system: stored?.system !== false, post: stored?.post !== false };
}

// Order steps a person can silence. A cancelled order returns coins and a dispute is with support: those always notify.
const QUIET_ORDER_EVENTS = new Set(['CREATED', 'ACCEPTED', 'BUYER_READY', 'COMPANION_READY', 'IN_SERVICE', 'AWAITING_COMPLETION', 'COMPLETION_REMINDER', 'COMPLETED']);
// System rows a person can silence: activity from other members. Everything else in the System tab is a
// decision about the account (reviews, moderation, removal) or a support reply, and always notifies.
// A kind that is not listed here always notifies.
const QUIET_SYSTEM_KINDS = new Set([
  'AGENCY_JOIN_REQUEST_RECEIVED', 'AGENCY_INVITATION_RECEIVED', 'AGENCY_INVITATION_ACCEPTED', 'AGENCY_INVITATION_DECLINED',
  'AGENCY_LEAVE_REQUEST_RECEIVED', 'PLAYER_APPLICATION_SUBMITTED',
]);

/** The switch that governs an inbox row, or undefined when the row always notifies. */
export function inboxNotificationCategory(item: { kind: string; orderEvent?: string }): NotificationCategory | undefined {
  if (item.kind === 'ORDER_CHANGED') return item.orderEvent && QUIET_ORDER_EVENTS.has(item.orderEvent) ? 'order' : undefined;
  return QUIET_SYSTEM_KINDS.has(item.kind) ? 'system' : undefined;
}

/** True when the person turned off the switch for this inbox row: no push and no unread dot; the row itself stays. */
export function inboxNotificationMuted(preferences: StoredNotificationPreferences | null | undefined, item: { kind: string; orderEvent?: string }): boolean {
  const category = inboxNotificationCategory(item);
  return !!category && preferences?.[category] === false;
}
