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

export type SystemNotificationKind = 'TICKET_REPLY' | 'TICKET_RESOLVED';

export type SystemNotification = {
  id: string;
  kind: SystemNotificationKind;
  ticketId: string;
  ticketSubject: string;
  preview?: string;
  timestamp: number;
  read: boolean;
};
