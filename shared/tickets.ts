import type { AgencyNotificationKind, AgencyNotificationPayload } from './agency.js';
import type { PlayerApplicationNotificationKind } from './playerApplications.js';
import type { ModerationTakedownReasonCode, ModerationTargetType } from './moderation.js';
export const TICKET_ATTACHMENT_LIMIT = 3;
export const TICKET_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const TICKET_SUBJECT_MAX = 200;
export const TICKET_BODY_MAX = 5000;

export const TICKET_IMAGE_MIMES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type TicketImageMime = (typeof TICKET_IMAGE_MIMES)[number];

export const TICKET_CATEGORIES = [
  'RECHARGE',
  'WITHDRAWAL',
  'ORDER',
  'REGISTRATION',
  'PRIVATE_MESSAGE',
  'GIFTING',
  'LAG',
] as const;
export type TicketCategory = (typeof TICKET_CATEGORIES)[number];

export type TicketStatus = 'OPEN' | 'ASSIGNED' | 'RESOLVED';

export type TicketAttachmentView = {
  id: string;
  mime: TicketImageMime;
  name?: string;
  url: string;
};

export type TicketResponseView = {
  id: string;
  authorId: string;
  authorRole: 'USER' | 'ADMIN';
  body: string;
  createdAt: number;
  attachments: TicketAttachmentView[];
};

export type SupportTicketView = {
  id: string;
  userId: string;
  subject: string;
  body: string;
  status: TicketStatus;
  assignee?: string;
  createdAt: number;
  updatedAt: number;
  resolvedAt?: number;
  attachments: TicketAttachmentView[];
  responses: TicketResponseView[];
};

export type TicketNotificationKind = 'TICKET_REPLY' | 'TICKET_RESOLVED';
/** Content moderation results sent to the author (owner rule, 2026-12-12). */
export type ContentNotificationKind = 'CONTENT_REMOVED' | 'APPEAL_APPROVED' | 'APPEAL_REJECTED';
/** An approved voice greeting taken down by the platform; `preview` carries the game and the reason. */
export type PlayerVoiceNotificationKind = 'PLAYER_VOICE_REMOVED';
export type SystemNotificationKind = 'WITHDRAWAL_FAILED' | 'INCOME_RECOVERED' | 'INCOME_RELEASED' | TicketNotificationKind | ContentNotificationKind | PlayerVoiceNotificationKind;
export type SystemFeedKind = SystemNotificationKind |
  AgencyNotificationKind | PlayerApplicationNotificationKind;

export type PlayerApplicationNotificationPayload = {
  applicationId: string; version: number; agencyId?: string; dedupeKey: string;
};
export const ORDER_NOTIFICATION_EVENTS = [
  'CREATED', 'ACCEPTED', 'BUYER_READY', 'COMPANION_READY', 'IN_SERVICE', 'AWAITING_COMPLETION', 'COMPLETION_REMINDER', 'COMPLETED', 'CANCELLED', 'DISPUTED',
] as const;
export type OrderNotificationEvent = typeof ORDER_NOTIFICATION_EVENTS[number];

export type SystemNotificationContent = {
  targetType: ModerationTargetType;
  targetId: string;
  postId: string;
  reasonCode?: ModerationTakedownReasonCode;
  /** First characters of the author's own content, when it still exists. */
  excerpt?: string;
};

/** One notification center (System tab) for support tickets and moderation results. */
export type SystemNotification<K extends SystemFeedKind = SystemNotificationKind> = {
  id: string;
  kind: K;
  agency?: AgencyNotificationPayload;
  playerApplication?: PlayerApplicationNotificationPayload;
  /** Set for ticket notifications. */
  ticketId?: string;
  ticketSubject?: string;
  preview?: string;
  /** Set for content moderation notifications. */
  content?: SystemNotificationContent;
  timestamp: number;
  read: boolean;
};

/** Full GET /api/notifications/system item, including agency and player events. */
export type SystemFeedItem = SystemNotification<SystemFeedKind>;

/** Order rows are opt-in with includeOrders=true. Legacy clients only understand the other kinds. */
export type InboxNotification = SystemFeedItem | {
  id: string; kind: 'ORDER_CHANGED'; orderId: string; orderEvent: OrderNotificationEvent; timestamp: number; read: boolean;
};
