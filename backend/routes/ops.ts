import { adminRegionMatches } from "../domain/regionScope.js";
import { NotificationPreferencesUpdateSchema, notificationPreferences } from '../../shared/notificationPreferences.js';
import { findModerationTarget } from "../domain/moderation.js";
import type { ModerationTakedownReasonCode, ModerationTargetType } from "../../shared/moderation.js";
import type express from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import {
  ORDER_NOTIFICATION_EVENTS,
  TICKET_ATTACHMENT_LIMIT,
  TICKET_BODY_MAX,
  TICKET_SUBJECT_MAX,
  type SupportTicketView,
  type InboxNotification,
  type OrderNotificationEvent,
  type SystemFeedItem as SystemNotification,
  type SystemFeedKind as SystemNotificationKind,
  type TicketAttachmentView,
  type TicketImageMime,
} from '../../shared/tickets.js';
import { loadEnv } from '../config/env.js';
import type { PersistedState, StoredCommunityPost } from '../domain/types.js';
import { zValidate } from '../middleware/validate.js';
import { getPaymentVerifier, verifyPaymentIdempotent } from '../payments/verifier.js';
import { manualPayoutMarkPaid } from '../payments/payout.js';
import {
  readStoredTicketAttachment,
  sanitizeAttachmentName,
  verifyStoredTicketAttachment,
} from '../storage/ticketAttachment.js';

export const COUPON_FEATURE_UNAVAILABLE = {
  status: 503,
  code: 'COUPON_FEATURE_UNAVAILABLE',
  message: 'Coupons are not available yet',
} as const;

export const COUPON_PARAMETER_UNSUPPORTED = {
  status: 400,
  code: 'COUPON_PARAMETER_UNSUPPORTED',
  message: 'Unsupported coupon parameter; use couponGrantId',
} as const;

const UNSUPPORTED_COUPON_ORDER_KEYS = ['couponCode', 'couponId'] as const;

export type UnsupportedCouponOrderKey = (typeof UNSUPPORTED_COUPON_ORDER_KEYS)[number];

export type OrderCouponParameters = {
  couponGrantId?: string;
  unsupportedAliases: Partial<Record<UnsupportedCouponOrderKey, unknown>>;
  hasUnsupportedAlias: boolean;
  hasAnyCouponParam: boolean;
};

function isNonEmptyCouponValue(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value === 'string') return value !== '';
  return true;
}

export function isCouponsEnabled(): boolean {
  return loadEnv().COUPONS_ENABLED === true;
}

export function inspectCouponOrderParameters(rawBody: unknown): OrderCouponParameters {
  if (!rawBody || typeof rawBody !== 'object') {
    return { unsupportedAliases: {}, hasUnsupportedAlias: false, hasAnyCouponParam: false };
  }
  const record = rawBody as Record<string, unknown>;
  const rawGrantId = record.couponGrantId;
  const couponGrantId = typeof rawGrantId === 'string' && rawGrantId !== '' ? rawGrantId : undefined;
  const unsupportedAliases: Partial<Record<UnsupportedCouponOrderKey, unknown>> = {};
  for (const key of UNSUPPORTED_COUPON_ORDER_KEYS) {
    if (isNonEmptyCouponValue(record[key])) {
      unsupportedAliases[key] = record[key];
    }
  }
  const hasUnsupportedAlias = Object.keys(unsupportedAliases).length > 0;
  const hasAnyCouponParam = isNonEmptyCouponValue(rawGrantId) || hasUnsupportedAlias;
  return { couponGrantId, unsupportedAliases, hasUnsupportedAlias, hasAnyCouponParam };
}

export function hasCouponOrderParameter(rawBody: unknown): boolean {
  return inspectCouponOrderParameters(rawBody).hasAnyCouponParam;
}

export type CouponTemplate = {
  id: string;
  name: string;
  type: 'FIXED' | 'PERCENT';
  value: number;
  minSpend: number;
  validityDays: number;
  maxIssue: number;
  scope: 'ALL' | 'GAME' | 'COMPANION';
  createdAt: number;
};

export type CouponGrant = {
  id: string;
  templateId: string;
  /** Absent once the retention period of a closed account has passed: the row then only counts towards the issued total. */
  userId?: string;
  status: 'ACTIVE' | 'USED' | 'EXPIRED';
  issuedAt: number;
  expiresAt: number;
  usedAt?: number;
  orderId?: string;
};

export type DeviceBan = {
  deviceId: string;
  reason: string;
  createdAt: number;
  createdBy: string;
};

export type ExposureLog = {
  id: string;
  companionId: string;
  viewerId?: string;
  eventType: 'impression' | 'click' | 'detail';
  surface?: 'home';
  position?: number;
  action?: 'profile' | 'book';
  createdAt: number;
};

export type StoredTicketAttachment = {
  id: string;
  key: string;
  mime: TicketImageMime;
  name?: string;
};

export type SupportTicketResponse = {
  id?: string;
  authorId: string;
  authorRole?: 'USER' | 'ADMIN';
  body: string;
  createdAt: number;
  attachments?: StoredTicketAttachment[];
};

export type SupportTicket = {
  id: string;
  userId: string;
  subject: string;
  body: string;
  status: 'OPEN' | 'ASSIGNED' | 'RESOLVED';
  assignee?: string;
  createdAt: number;
  updatedAt?: number;
  resolvedAt?: number;
  attachments?: StoredTicketAttachment[];
  responses: SupportTicketResponse[];
};

export type StoredSystemNotification = {
  id: string;
  recipientId: string;
  kind: InboxNotification['kind'];
  agency?: SystemNotification['agency'];
  playerApplication?: SystemNotification['playerApplication'];
  /** ORDER_CHANGED only. */
  orderId?: string;
  orderEvent?: OrderNotificationEvent;
  /** Ticket notifications only. Records written before content notifications always have them. */
  ticketId?: string;
  ticketSubject?: string;
  preview?: string;
  /** Content moderation notifications only (CONTENT_REMOVED, APPEAL_APPROVED, APPEAL_REJECTED). */
  targetType?: ModerationTargetType;
  targetId?: string;
  postId?: string;
  reasonCode?: ModerationTakedownReasonCode;
  timestamp: number;
  readAt?: number;
};

const TicketAttachmentInputSchema = z.object({
  key: z.string().min(1).max(256),
  name: z.string().max(160).optional(),
}).strict();

const TicketCreateSchema = z.object({
  subject: z.string().trim().min(1).max(TICKET_SUBJECT_MAX),
  body: z.string().trim().min(1).max(TICKET_BODY_MAX),
  attachments: z.array(TicketAttachmentInputSchema).max(TICKET_ATTACHMENT_LIMIT).optional(),
});

const TicketReplySchema = z.object({
  body: z.string().trim().max(TICKET_BODY_MAX).default(''),
  attachments: z.array(TicketAttachmentInputSchema).max(TICKET_ATTACHMENT_LIMIT).optional(),
}).refine(value => value.body.length > 0 || (value.attachments?.length ?? 0) > 0, {
  message: 'Reply text or image attachment is required',
});

const TicketAssignSchema = z.object({
  assignee: z.string().trim().min(1).max(128).optional(),
}).optional().default({});

const TicketResolveSchema = z.object({
  note: z.string().trim().max(TICKET_BODY_MAX).optional(),
  attachments: z.array(TicketAttachmentInputSchema).max(TICKET_ATTACHMENT_LIMIT).optional(),
}).optional().default({});

const CouponTemplateSchema = z.object({
  name: z.string().min(1).max(80),
  type: z.enum(['FIXED', 'PERCENT']),
  value: z.number().positive(),
  minSpend: z.number().nonnegative().default(0),
  validityDays: z.number().int().positive().max(365),
  maxIssue: z.number().int().positive().max(1_000_000),
  scope: z.enum(['ALL', 'GAME', 'COMPANION']).default('ALL'),
});

type OpsCtx = {
  sendError: (
    res: express.Response,
    status: number,
    code: string,
    message: string,
    details?: Record<string, unknown>
  ) => unknown;
  authMiddleware: express.RequestHandler;
  requireAdmin: (permission?: string) => express.RequestHandler;
  getUserById: (id: string) => { id: string; username?: string; role?: string; region?: import('../../shared/regions.js').Region; deletion?: unknown;
    notificationPreferences?: import('../../shared/notificationPreferences.js').StoredNotificationPreferences } | undefined;
  couponTemplates: CouponTemplate[];
  couponGrants: CouponGrant[];
  deviceBans: DeviceBan[];
  exposureLogs: ExposureLog[];
  tickets: SupportTicket[];
  systemNotifications: StoredSystemNotification[];
  notificationVisible?: (item: StoredSystemNotification) => boolean;
  communityPosts: StoredCommunityPost[];
  auditLogs?: unknown[];
  walletTransactions: Array<{ type: string; amount: number; timestamp: number; userId?: string }>;
  persistState: () => void;
  appendAuditLog: (
    actorUserId: string,
    action: string,
    targetType: PersistedState['auditLogs'][number]['targetType'],
    targetId: string,
    metadata?: Record<string, unknown>
  ) => void;
};

export function isDeviceBanned(deviceBans: DeviceBan[], deviceId?: string) {
  if (!deviceId) return false;
  return deviceBans.some(b => b.deviceId === deviceId);
}

function ticketUpdatedAt(ticket: SupportTicket): number {
  const lastResponse = ticket.responses.length ? ticket.responses[ticket.responses.length - 1].createdAt : 0;
  return Math.max(ticket.updatedAt ?? 0, ticket.resolvedAt ?? 0, lastResponse, ticket.createdAt);
}

function serializeTicket(ticket: SupportTicket, scope: 'user' | 'admin'): SupportTicketView {
  const basePath = scope === 'admin'
    ? `/api/admin/tickets/${encodeURIComponent(ticket.id)}/attachments`
    : `/api/tickets/${encodeURIComponent(ticket.id)}/attachments`;
  const mapAttachments = (list?: StoredTicketAttachment[]): TicketAttachmentView[] =>
    (list ?? []).map(att => ({
      id: att.id,
      mime: att.mime,
      ...(att.name ? { name: att.name } : {}),
      url: `${basePath}/${encodeURIComponent(att.id)}`,
    }));

  return {
    id: ticket.id,
    userId: ticket.userId,
    subject: ticket.subject,
    body: ticket.body,
    status: ticket.status,
    ...(ticket.assignee ? { assignee: ticket.assignee } : {}),
    createdAt: ticket.createdAt,
    updatedAt: ticketUpdatedAt(ticket),
    ...(ticket.resolvedAt ? { resolvedAt: ticket.resolvedAt } : {}),
    attachments: mapAttachments(ticket.attachments),
    responses: ticket.responses.map((response, index) => ({
      id: response.id ?? `legacy_${index}`,
      authorId: response.authorId,
      authorRole: response.authorRole ?? (response.authorId === ticket.userId ? 'USER' : 'ADMIN'),
      body: response.body,
      createdAt: response.createdAt,
      attachments: mapAttachments(response.attachments),
    })),
  };
}

type ReadableNotification = StoredSystemNotification & (
  | { kind: SystemNotificationKind }
  | { kind: 'ORDER_CHANGED'; orderId: string; orderEvent: OrderNotificationEvent }
);

// Keep incomplete historical records intact. Only readable rows can be listed or marked read.
function isReadableNotification(item: StoredSystemNotification): item is ReadableNotification {
  return item.kind !== 'ORDER_CHANGED' || (
    typeof item.orderId === 'string' && item.orderId.trim().length > 0 &&
    ORDER_NOTIFICATION_EVENTS.some(event => event === item.orderEvent)
  );
}

function serializeSystemNotification(item: ReadableNotification, excerptFor: (item: StoredSystemNotification) => string | undefined): InboxNotification {
  if (item.kind === 'ORDER_CHANGED') {
    return { id: item.id, kind: item.kind, orderId: item.orderId, orderEvent: item.orderEvent,
      timestamp: item.timestamp, read: Boolean(item.readAt) };
  }
  const excerpt = item.targetType ? excerptFor(item) : undefined;
  return {
    id: item.id,
    kind: item.kind,
    ...(item.agency ? { agency: item.agency } : {}),
    ...(item.playerApplication ? { playerApplication: item.playerApplication } : {}),
    ...(item.ticketId ? { ticketId: item.ticketId } : {}),
    ...(item.ticketSubject ? { ticketSubject: item.ticketSubject } : {}),
    ...(item.preview ? { preview: item.preview } : {}),
    ...(item.targetType && item.targetId && item.postId ? {
      content: {
        targetType: item.targetType,
        targetId: item.targetId,
        postId: item.postId,
        ...(item.reasonCode ? { reasonCode: item.reasonCode } : {}),
        ...(excerpt ? { excerpt } : {}),
      },
    } : {}),
    timestamp: item.timestamp,
    read: Boolean(item.readAt),
  };
}

function findTicketAttachment(ticket: SupportTicket, attachmentId: string): StoredTicketAttachment | undefined {
  const rootMatch = ticket.attachments?.find(item => item.id === attachmentId);
  if (rootMatch) return rootMatch;
  for (const response of ticket.responses) {
    const replyMatch = response.attachments?.find(item => item.id === attachmentId);
    if (replyMatch) return replyMatch;
  }
  return undefined;
}

export function registerOpsRoutes(app: express.Application, ctx: OpsCtx) {
  const checkDevice = (deviceId: string | undefined, res: express.Response) => {
    if (isDeviceBanned(ctx.deviceBans, deviceId)) {
      ctx.sendError(res, 403, 'DEVICE_BANNED', 'Device is banned');
      return true;
    }
    return false;
  };

  const attachmentKeyInUse = (key: string) =>
    ctx.tickets.some(ticket =>
      ticket.attachments?.some(att => att.key === key) ||
      ticket.responses.some(response => response.attachments?.some(att => att.key === key))
    );

  const verifyAttachments = async (
    ownerId: string,
    inputs: Array<{ key?: string; name?: string }> | undefined,
    res: express.Response,
  ): Promise<StoredTicketAttachment[] | null> => {
    if (!inputs?.length) return [];
    const seen = new Set<string>();
    const verified: StoredTicketAttachment[] = [];
    for (const item of inputs) {
      const key = item.key ?? '';
      if (!key || seen.has(key) || attachmentKeyInUse(key)) {
        ctx.sendError(res, 409, 'TICKET_ATTACHMENT_ALREADY_USED', 'Attachment key is already attached to a ticket');
        return null;
      }
      seen.add(key);
      const check = await verifyStoredTicketAttachment(ownerId, key);
      if (check.ok === false) {
        if (check.reason === 'forbidden') {
          ctx.sendError(res, 403, 'TICKET_ATTACHMENT_FORBIDDEN', 'Attachment does not belong to this account');
        } else if (check.reason === 'unavailable') {
          ctx.sendError(res, 503, 'TICKET_STORAGE_UNAVAILABLE', 'Ticket attachment storage is not configured');
        } else {
          ctx.sendError(res, 422, 'TICKET_ATTACHMENT_UNVERIFIED', 'Upload a valid JPEG, PNG or WebP image before attaching');
        }
        return null;
      }
      const name = sanitizeAttachmentName(item.name);
      verified.push({
        id: `ta_${crypto.randomBytes(6).toString('hex')}`,
        key,
        mime: check.mime,
        ...(name ? { name } : {}),
      });
    }
    return verified;
  };

  const serveTicketAttachment = async (ticket: SupportTicket, attachmentId: string, res: express.Response) => {
    const attachment = findTicketAttachment(ticket, attachmentId);
    if (!attachment) {
      return ctx.sendError(res, 404, 'TICKET_ATTACHMENT_NOT_FOUND', 'Ticket attachment not found');
    }
    const file = await readStoredTicketAttachment(attachment.key, attachment.mime);
    if (!file) {
      return ctx.sendError(res, 404, 'TICKET_ATTACHMENT_NOT_FOUND', 'Ticket attachment not found');
    }
    return res
      .set('Cache-Control', 'private, no-store')
      .set('X-Content-Type-Options', 'nosniff')
      .type(file.mime)
      .send(file.bytes);
  };

  const pushSystemNotification = (
    ticket: SupportTicket,
    kind: SystemNotificationKind,
    preview?: string,
    timestamp = Date.now(),
  ) => {
    const cleanPreview = preview?.trim().slice(0, 140);
    const notification: StoredSystemNotification = {
      id: `sn_${crypto.randomBytes(8).toString('hex')}`,
      recipientId: ticket.userId,
      kind,
      ticketId: ticket.id,
      ticketSubject: ticket.subject,
      ...(cleanPreview ? { preview: cleanPreview } : {}),
      timestamp,
    };
    ctx.systemNotifications.unshift(notification);
    return () => {
      const idx = ctx.systemNotifications.indexOf(notification);
      if (idx >= 0) ctx.systemNotifications.splice(idx, 1);
    };
  };

  const requireCouponsEnabled: express.RequestHandler = (_req, res, next) => {
    if (!isCouponsEnabled()) {
      ctx.sendError(
        res,
        COUPON_FEATURE_UNAVAILABLE.status,
        COUPON_FEATURE_UNAVAILABLE.code,
        COUPON_FEATURE_UNAVAILABLE.message,
      );
      return;
    }
    next();
  };

  app.get('/api/admin/coupon-templates', ctx.authMiddleware, ctx.requireAdmin('RECHARGE_MANUAL'), (_req, res) => {
    res.json(ctx.couponTemplates);
  });

  app.post(
    '/api/admin/coupon-templates',
    ctx.authMiddleware,
    ctx.requireAdmin('RECHARGE_MANUAL'),
    requireCouponsEnabled,
    zValidate(CouponTemplateSchema),
    (req, res) => {
      const body = (req as express.Request & { validatedBody: z.infer<typeof CouponTemplateSchema> }).validatedBody;
      const tpl: CouponTemplate = {
        id: `ct_${crypto.randomBytes(4).toString('hex')}`,
        name: body.name,
        type: body.type,
        value: body.value,
        minSpend: body.minSpend,
        validityDays: body.validityDays,
        maxIssue: body.maxIssue,
        scope: body.scope,
        createdAt: Date.now(),
      };
      ctx.couponTemplates.push(tpl);
      ctx.persistState();
      res.status(201).json(tpl);
    },
  );

  app.post(
    '/api/admin/coupon-grants',
    ctx.authMiddleware,
    ctx.requireAdmin('RECHARGE_MANUAL'),
    requireCouponsEnabled,
    (req, res) => {
      const templateId = String(req.body?.templateId || '');
      const userId = String(req.body?.userId || '');
      const tpl = ctx.couponTemplates.find(t => t.id === templateId);
      if (!tpl) return ctx.sendError(res, 404, 'COUPON_TEMPLATE_NOT_FOUND', 'Template not found');
      const targetUser = ctx.getUserById(userId);
      if (!targetUser) return ctx.sendError(res, 404, 'USER_NOT_FOUND', 'User not found');
      if (targetUser.deletion) return ctx.sendError(res, 409, 'DELETION_FUNDS_FROZEN', 'Account deletion freezes funds');
      const issued = ctx.couponGrants.filter(g => g.templateId === templateId).length;
      if (issued >= tpl.maxIssue) return ctx.sendError(res, 409, 'COUPON_MAX_ISSUE', 'Max issue reached');
      const grant: CouponGrant = {
        id: `cg_${crypto.randomBytes(4).toString('hex')}`,
        templateId,
        userId,
        status: 'ACTIVE',
        issuedAt: Date.now(),
        expiresAt: Date.now() + tpl.validityDays * 86400000,
      };
      ctx.couponGrants.push(grant);
      ctx.persistState();
      res.status(201).json(grant);
    },
  );

  app.get('/api/admin/device-bans', ctx.authMiddleware, ctx.requireAdmin('RISK_REVIEW'), (_req, res) => {
    res.json(ctx.deviceBans);
  });

  app.post('/api/admin/device-bans', ctx.authMiddleware, ctx.requireAdmin('RISK_REVIEW'), (req, res) => {
    const deviceId = String(req.body?.deviceId || '');
    if (!deviceId) return ctx.sendError(res, 400, 'DEVICE_ID_REQUIRED', 'deviceId required');
    if (ctx.deviceBans.some(b => b.deviceId === deviceId)) {
      return ctx.sendError(res, 409, 'DEVICE_ALREADY_BANNED', 'Already banned');
    }
    const ban: DeviceBan = {
      deviceId,
      reason: String(req.body?.reason || 'admin ban'),
      createdAt: Date.now(),
      createdBy: (req as express.Request & { authUserId?: string }).authUserId || 'admin',
    };
    ctx.deviceBans.push(ban);
    ctx.appendAuditLog(ban.createdBy, 'DEVICE_BAN', 'user', deviceId, { reason: ban.reason });
    ctx.persistState();
    res.status(201).json(ban);
  });

  // --- User Support Ticket Routes ---

  app.post('/api/tickets', ctx.authMiddleware, zValidate(TicketCreateSchema), async (req, res) => {
    const userId = (req as express.Request & { authUserId?: string }).authUserId!;
    const body = (req as express.Request & { validatedBody: z.infer<typeof TicketCreateSchema> }).validatedBody;
    const attachments = await verifyAttachments(userId, body.attachments, res);
    if (!attachments) return;
    const now = Date.now();
    const ticket: SupportTicket = {
      id: `tk_${crypto.randomBytes(6).toString('hex')}`,
      userId,
      subject: body.subject,
      body: body.body,
      status: 'OPEN',
      createdAt: now,
      updatedAt: now,
      ...(attachments.length ? { attachments } : {}),
      responses: [],
    };
    ctx.tickets.push(ticket);
    try {
      ctx.persistState();
    } catch (error) {
      ctx.tickets.pop();
      throw error;
    }
    res.set('Cache-Control', 'private, no-store').status(201).json(serializeTicket(ticket, 'user'));
  });

  app.get('/api/tickets', ctx.authMiddleware, (req, res) => {
    const userId = (req as express.Request & { authUserId?: string }).authUserId!;
    const mine = ctx.tickets
      .filter(t => t.userId === userId)
      .sort((a, b) => ticketUpdatedAt(b) - ticketUpdatedAt(a) || b.id.localeCompare(a.id))
      .map(t => serializeTicket(t, 'user'));
    res.set('Cache-Control', 'private, no-store').json(mine);
  });

  app.get('/api/tickets/:id', ctx.authMiddleware, (req, res) => {
    const userId = (req as express.Request & { authUserId?: string }).authUserId!;
    const ticket = ctx.tickets.find(t => t.id === req.params.id);
    if (!ticket) return ctx.sendError(res, 404, 'TICKET_NOT_FOUND', 'Ticket not found');
    if (ticket.userId !== userId) return ctx.sendError(res, 403, 'TICKET_FORBIDDEN', 'Forbidden');
    res.set('Cache-Control', 'private, no-store').json(serializeTicket(ticket, 'user'));
  });

  app.post('/api/tickets/:id/replies', ctx.authMiddleware, zValidate(TicketReplySchema), async (req, res) => {
    const userId = (req as express.Request & { authUserId?: string }).authUserId!;
    const ticket = ctx.tickets.find(t => t.id === req.params.id);
    if (!ticket) return ctx.sendError(res, 404, 'TICKET_NOT_FOUND', 'Ticket not found');
    if (ticket.userId !== userId) return ctx.sendError(res, 403, 'TICKET_FORBIDDEN', 'Forbidden');
    if (ticket.status === 'RESOLVED') {
      return ctx.sendError(res, 409, 'TICKET_ALREADY_RESOLVED', 'Resolved tickets cannot receive new replies');
    }
    const body = (req as express.Request & { validatedBody: z.infer<typeof TicketReplySchema> }).validatedBody;
    const attachments = await verifyAttachments(userId, body.attachments, res);
    if (!attachments) return;
    const now = Date.now();
    const prevUpdatedAt = ticket.updatedAt;
    const response: SupportTicketResponse = {
      id: `tr_${crypto.randomBytes(6).toString('hex')}`,
      authorId: userId,
      authorRole: 'USER',
      body: body.body,
      createdAt: now,
      ...(attachments.length ? { attachments } : {}),
    };
    ticket.responses.push(response);
    ticket.updatedAt = now;
    try {
      ctx.persistState();
    } catch (error) {
      ticket.responses.pop();
      ticket.updatedAt = prevUpdatedAt;
      throw error;
    }
    res.set('Cache-Control', 'private, no-store').status(201).json(serializeTicket(ticket, 'user'));
  });

  app.get('/api/tickets/:id/attachments/:attachmentId', ctx.authMiddleware, async (req, res) => {
    const userId = (req as express.Request & { authUserId?: string }).authUserId!;
    const ticket = ctx.tickets.find(t => t.id === req.params.id);
    if (!ticket) return ctx.sendError(res, 404, 'TICKET_NOT_FOUND', 'Ticket not found');
    if (ticket.userId !== userId) return ctx.sendError(res, 403, 'TICKET_FORBIDDEN', 'Forbidden');
    await serveTicketAttachment(ticket, req.params.attachmentId, res);
  });

  // --- User System Notifications ---

  // Only the author receives content notifications, so the excerpt is their own text; it is read live
  // (never copied into the notification) and disappears once the content is deleted or anonymized.
  const contentExcerpt = (item: StoredSystemNotification) => {
    if (!item.targetType || !item.targetId || !item.postId) return undefined;
    const found = findModerationTarget(ctx.communityPosts, item.targetType, item.targetId, item.postId);
    const target = found ? (found.kind === 'COMMUNITY_POST' ? found.post : found.comment) : undefined;
    if (!target || target.deletedAt || target.accountDeletedAt || target.userId !== item.recipientId) return undefined;
    const text = target.content.trim().replace(/\s+/g, ' ');
    return text ? text.slice(0, 80) : undefined;
  };

  // Settings > Notifications. Stored on the account, so every device reads the same switches.
  const preferencesPath = '/api/notifications/preferences';
  app.get(preferencesPath, ctx.authMiddleware, (req, res) => {
    const user = ctx.getUserById((req as express.Request & { authUserId?: string }).authUserId!);
    if (!user) return ctx.sendError(res, 404, 'USER_NOT_FOUND', 'User not found');
    res.set('Cache-Control', 'private, no-store').json(notificationPreferences(user.notificationPreferences));
  });
  app.put(preferencesPath, ctx.authMiddleware, (req, res) => {
    const user = ctx.getUserById((req as express.Request & { authUserId?: string }).authUserId!);
    if (!user) return ctx.sendError(res, 404, 'USER_NOT_FOUND', 'User not found');
    const input = NotificationPreferencesUpdateSchema.safeParse(req.body);
    if (!input.success) return ctx.sendError(res, 422, 'NOTIFICATION_PREFERENCES_INVALID', 'Invalid notification preferences');
    const previous = user.notificationPreferences;
    user.notificationPreferences = { ...previous, ...input.data };
    try { ctx.persistState(); } catch {
      user.notificationPreferences = previous;
      return ctx.sendError(res, 503, 'NOTIFICATION_PREFERENCES_UNAVAILABLE', 'Cannot save notification preferences');
    }
    res.set('Cache-Control', 'private, no-store').json(notificationPreferences(user.notificationPreferences));
  });

  app.get('/api/notifications/system', ctx.authMiddleware, (req, res) => {
    const userId = (req as express.Request & { authUserId?: string }).authUserId!;
    const list = ctx.systemNotifications
      .filter(item => item.recipientId === userId && (ctx.notificationVisible?.(item) ?? true)
        && (item.kind !== 'ORDER_CHANGED' || req.query.includeOrders === 'true'))
      .filter(isReadableNotification)
      .sort((a, b) => b.timestamp - a.timestamp || b.id.localeCompare(a.id))
      .map(item => serializeSystemNotification(item, contentExcerpt));
    res.set('Cache-Control', 'private, no-store').json(list);
  });

  app.put('/api/notifications/system/read', ctx.authMiddleware, (req, res) => {
    const userId = (req as express.Request & { authUserId?: string }).authUserId!;
    const id = req.body?.id;
    if (id !== undefined && (typeof id !== 'string' || !id.trim())) {
      return ctx.sendError(res, 400, 'NOTIFICATION_INVALID', 'Invalid notification');
    }
    const matching = ctx.systemNotifications.filter(item => item.recipientId === userId && (ctx.notificationVisible?.(item) ?? true)
      && isReadableNotification(item)
      && (id ? item.id === id : item.kind !== 'ORDER_CHANGED' || req.query.includeOrders === 'true'));
    if (id && matching.length === 0) {
      return ctx.sendError(res, 404, 'NOTIFICATION_NOT_FOUND', 'Notification not found');
    }
    const now = Date.now();
    const changed: Array<{ item: StoredSystemNotification; prev: number | undefined }> = [];
    for (const item of matching) {
      if (!item.readAt) {
        changed.push({ item, prev: item.readAt });
        item.readAt = now;
      }
    }
    if (changed.length > 0) {
      try {
        ctx.persistState();
      } catch (error) {
        for (const entry of changed) entry.item.readAt = entry.prev;
        throw error;
      }
    }
    res.sendStatus(204);
  });

  // --- Admin Support Ticket Routes ---

  const adminTicket = (ticket: SupportTicket) => ({
    ...serializeTicket(ticket, 'admin'),
    username: ctx.getUserById(ticket.userId)?.username ?? null,
  });

  app.get('/api/admin/tickets', ctx.authMiddleware, ctx.requireAdmin('TICKET_MANAGE'), (req, res) => {
    const status = typeof req.query.status === 'string' ? req.query.status : '';
    if (status && !['OPEN', 'ASSIGNED', 'RESOLVED'].includes(status)) {
      return ctx.sendError(res, 400, 'TICKET_STATUS_INVALID', 'Invalid status filter');
    }
    const rows = ctx.tickets
      .filter(t => adminRegionMatches(req, ctx.getUserById(t.userId)?.region) && (!status || t.status === status))
      .sort((a, b) => ticketUpdatedAt(b) - ticketUpdatedAt(a) || b.id.localeCompare(a.id))
      .map(t => adminTicket(t));
    res.set('Cache-Control', 'private, no-store').json(rows);
  });

  app.get('/api/admin/tickets/:id', ctx.authMiddleware, ctx.requireAdmin('TICKET_MANAGE'), (req, res) => {
    const ticket = ctx.tickets.find(t => t.id === req.params.id);
    if (!ticket) return ctx.sendError(res, 404, 'TICKET_NOT_FOUND', 'Ticket not found');
    res.set('Cache-Control', 'private, no-store').json(adminTicket(ticket));
  });

  app.post('/api/admin/tickets/:id/assign', ctx.authMiddleware, ctx.requireAdmin('TICKET_MANAGE'), (req, res) => {
    const parsed = TicketAssignSchema.safeParse(req.body ?? {});
    if (!parsed.success) return ctx.sendError(res, 400, 'VALIDATION_ERROR', 'Invalid assign payload');
    const ticket = ctx.tickets.find(t => t.id === req.params.id);
    if (!ticket) return ctx.sendError(res, 404, 'TICKET_NOT_FOUND', 'Ticket not found');
    if (ticket.status === 'RESOLVED') {
      return ctx.sendError(res, 409, 'TICKET_ALREADY_RESOLVED', 'Resolved tickets cannot be reassigned');
    }
    const actorId = (req as express.Request & { authUserId?: string }).authUserId || 'admin';
    const prev = { status: ticket.status, assignee: ticket.assignee, updatedAt: ticket.updatedAt };
    const auditBefore = ctx.auditLogs?.length ?? 0;
    const now = Date.now();
    ticket.status = 'ASSIGNED';
    ticket.assignee = parsed.data.assignee || actorId;
    ticket.updatedAt = now;
    try {
      ctx.appendAuditLog(actorId, 'TICKET_ASSIGN', 'ticket', ticket.id, {
        assignee: ticket.assignee,
        previousStatus: prev.status,
      });
      ctx.persistState();
    } catch (error) {
      ticket.status = prev.status;
      ticket.assignee = prev.assignee;
      ticket.updatedAt = prev.updatedAt;
      if (ctx.auditLogs && ctx.auditLogs.length > auditBefore) {
        ctx.auditLogs.splice(0, ctx.auditLogs.length - auditBefore);
      }
      throw error;
    }
    res.set('Cache-Control', 'private, no-store').json(adminTicket(ticket));
  });

  app.post('/api/admin/tickets/:id/reply', ctx.authMiddleware, ctx.requireAdmin('TICKET_MANAGE'), zValidate(TicketReplySchema), async (req, res) => {
    const ticket = ctx.tickets.find(t => t.id === req.params.id);
    if (!ticket) return ctx.sendError(res, 404, 'TICKET_NOT_FOUND', 'Ticket not found');
    if (ticket.status === 'RESOLVED') {
      return ctx.sendError(res, 409, 'TICKET_ALREADY_RESOLVED', 'Resolved tickets cannot receive new replies');
    }
    const actorId = (req as express.Request & { authUserId?: string }).authUserId || 'admin';
    const body = (req as express.Request & { validatedBody: z.infer<typeof TicketReplySchema> }).validatedBody;
    const attachments = await verifyAttachments(actorId, body.attachments, res);
    if (!attachments) return;

    const now = Date.now();
    const prev = { status: ticket.status, assignee: ticket.assignee, updatedAt: ticket.updatedAt };
    const auditBefore = ctx.auditLogs?.length ?? 0;
    const response: SupportTicketResponse = {
      id: `tr_${crypto.randomBytes(6).toString('hex')}`,
      authorId: actorId,
      authorRole: 'ADMIN',
      body: body.body,
      createdAt: now,
      ...(attachments.length ? { attachments } : {}),
    };
    if (ticket.status === 'OPEN') {
      ticket.status = 'ASSIGNED';
      ticket.assignee = ticket.assignee || actorId;
    }
    ticket.responses.push(response);
    ticket.updatedAt = now;
    const undoNotification = pushSystemNotification(ticket, 'TICKET_REPLY', body.body, now);
    try {
      ctx.appendAuditLog(actorId, 'TICKET_REPLY', 'ticket', ticket.id, {
        responseId: response.id,
        attachmentCount: attachments.length,
      });
      ctx.persistState();
    } catch (error) {
      ticket.responses.pop();
      ticket.status = prev.status;
      ticket.assignee = prev.assignee;
      ticket.updatedAt = prev.updatedAt;
      undoNotification();
      if (ctx.auditLogs && ctx.auditLogs.length > auditBefore) {
        ctx.auditLogs.splice(0, ctx.auditLogs.length - auditBefore);
      }
      throw error;
    }
    res.set('Cache-Control', 'private, no-store').status(201).json(adminTicket(ticket));
  });

  app.post('/api/admin/tickets/:id/resolve', ctx.authMiddleware, ctx.requireAdmin('TICKET_MANAGE'), async (req, res) => {
    const parsed = TicketResolveSchema.safeParse(req.body ?? {});
    if (!parsed.success) return ctx.sendError(res, 400, 'VALIDATION_ERROR', 'Invalid resolve payload');
    const ticket = ctx.tickets.find(t => t.id === req.params.id);
    if (!ticket) return ctx.sendError(res, 404, 'TICKET_NOT_FOUND', 'Ticket not found');
    if (ticket.status === 'RESOLVED') {
      return ctx.sendError(res, 409, 'TICKET_ALREADY_RESOLVED', 'Ticket is already resolved');
    }
    const actorId = (req as express.Request & { authUserId?: string }).authUserId || 'admin';
    const note = parsed.data.note?.trim() ?? '';
    const attachments = await verifyAttachments(actorId, parsed.data.attachments, res);
    if (!attachments) return;

    const now = Date.now();
    const prev = {
      status: ticket.status,
      assignee: ticket.assignee,
      resolvedAt: ticket.resolvedAt,
      updatedAt: ticket.updatedAt,
    };
    const auditBefore = ctx.auditLogs?.length ?? 0;
    const addedResponse = Boolean(note || attachments.length > 0);
    ticket.status = 'RESOLVED';
    ticket.assignee = ticket.assignee || actorId;
    ticket.resolvedAt = now;
    ticket.updatedAt = now;
    if (addedResponse) {
      ticket.responses.push({
        id: `tr_${crypto.randomBytes(6).toString('hex')}`,
        authorId: actorId,
        authorRole: 'ADMIN',
        body: note,
        createdAt: now,
        ...(attachments.length ? { attachments } : {}),
      });
    }
    const undoNotification = pushSystemNotification(ticket, 'TICKET_RESOLVED', note || undefined, now);
    try {
      ctx.appendAuditLog(actorId, 'TICKET_RESOLVE', 'ticket', ticket.id, {
        hasNote: Boolean(note),
        attachmentCount: attachments.length,
      });
      ctx.persistState();
    } catch (error) {
      if (addedResponse) ticket.responses.pop();
      ticket.status = prev.status;
      ticket.assignee = prev.assignee;
      ticket.resolvedAt = prev.resolvedAt;
      ticket.updatedAt = prev.updatedAt;
      undoNotification();
      if (ctx.auditLogs && ctx.auditLogs.length > auditBefore) {
        ctx.auditLogs.splice(0, ctx.auditLogs.length - auditBefore);
      }
      throw error;
    }
    res.set('Cache-Control', 'private, no-store').json(adminTicket(ticket));
  });

  app.get('/api/admin/tickets/:id/attachments/:attachmentId', ctx.authMiddleware, ctx.requireAdmin('TICKET_MANAGE'), async (req, res) => {
    const ticket = ctx.tickets.find(t => t.id === req.params.id);
    if (!ticket) return ctx.sendError(res, 404, 'TICKET_NOT_FOUND', 'Ticket not found');
    await serveTicketAttachment(ticket, req.params.attachmentId, res);
  });

  return { checkDevice, getPaymentVerifier, verifyPaymentIdempotent, manualPayoutMarkPaid };
}

export function aggregateDashboardMetrics(
  exposureLogs: ExposureLog[],
  walletTransactions: OpsCtx['walletTransactions'],
  users: Array<{ id: string; createdAt: number; lastLoginAt?: number }>,
  start: number,
  end: number
) {
  const inRangeExposure = exposureLogs.filter(e => e.createdAt >= start && e.createdAt <= end);
  const impressions = inRangeExposure.filter(e => e.eventType === 'impression').length;
  const clicks = inRangeExposure.filter(e => e.eventType === 'click').length;
  const visitors = new Set(inRangeExposure.map(e => e.viewerId).filter(Boolean)).size;
  const giftCoins = walletTransactions
    .filter(t => t.timestamp >= start && t.timestamp <= end && t.type === 'GIFT_PAY')
    .reduce((s, t) => s + Math.abs(t.amount), 0);
  const ctr = impressions > 0 ? clicks / impressions : 0;
  const completedClicks = inRangeExposure.filter(e => e.eventType === 'detail').length;
  const cvr = clicks > 0 ? completedClicks / clicks : 0;
  const cohort = users.filter(u => u.createdAt >= start - 7 * 86400000 && u.createdAt <= end);
  const day1 = cohort.filter(u => u.lastLoginAt && u.lastLoginAt - u.createdAt <= 86400000).length;
  const day7 = cohort.filter(u => u.lastLoginAt && u.lastLoginAt - u.createdAt <= 7 * 86400000).length;
  return {
    giftCoins,
    visitors,
    ctr: Number(ctr.toFixed(4)),
    cvr: Number(cvr.toFixed(4)),
    day1Retention: cohort.length ? Number((day1 / cohort.length).toFixed(4)) : 0,
    day7Retention: cohort.length ? Number((day7 / cohort.length).toFixed(4)) : 0,
  };
}
