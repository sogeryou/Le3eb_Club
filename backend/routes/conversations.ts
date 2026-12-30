import { chatRestriction } from '../domain/chatAccess.js';
import { awaitingGreetingReply, markGreetingReplied } from './greetings.js';
import { randomUUID } from 'node:crypto';
import type { Application, Request } from 'express';
import { z } from 'zod';
import type { AppContext } from '../app/context.js';
import type { PersistedState } from '../domain/types.js';
import { activeStatus, type ConversationOrderEvent, type DirectMessage } from '../../shared/directMessages.js';
import { startConfirmationDeadline } from '../domain/orderFunding.js';
import { giftRecipient } from '../domain/gifts.js';
import { differentRegions } from '../domain/regionScope.js';
import { orderServiceFields } from '../domain/orderView.js';

const Create = z.union([
  z.object({ companionId: z.string().min(1).max(128) }).strict(),
  z.object({ orderId: z.string().min(1).max(128) }).strict(),
  z.object({ userId: z.string().min(1).max(128) }).strict(),
]);
const Send = z.object({ content: z.string().trim().min(1).max(2000), clientId: z.string().uuid().optional() }).strict();
const Read = z.object({ through: z.number().int().nonnegative().safe() }).strict();
const Query = z.object({
  before: z.coerce.number().int().positive().safe().optional(),
  after: z.coerce.number().int().nonnegative().safe().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
}).refine(q => q.before === undefined || q.after === undefined);
const actor = (req: Request) => (req as Request & { authUserId: string }).authUserId;
const publicMessage = ({ sequence, senderId, content, createdAt, deletedAt, gift, greeting }: DirectMessage): DirectMessage => ({
  ...(gift && !deletedAt ? { gift } : {}), ...(greeting && !deletedAt ? { greeting } : {}), sequence, senderId, content: deletedAt ? '' : content, createdAt, ...(deletedAt ? { deletedAt } : {}),
});

export function ensureDirectConversation(conversations: PersistedState['conversations'], userId: string, peerId: string, now = Date.now()) {
  const existing = conversations.find(c => c.participants.includes(userId) && c.participants.includes(peerId));
  if (existing) return { conversation: existing, created: false };
  const conversation: PersistedState['conversations'][number] = {
    id: randomUUID(), participants: [userId, peerId], messages: [], readThrough: {}, createdAt: now,
  };
  conversations.push(conversation);
  return { conversation, created: true };
}

export function registerConversationRoutes(app: Application, ctx: AppContext, expireOrders: (now: number) => void, greetings: NonNullable<PersistedState['greetings']> = []) {
  const { conversations } = ctx;
  const { authMiddleware, sendError, getUserById, getBanError, persistState } = ctx;
  type Conversation = (typeof conversations)[number];
  const ordersBetween = (userId: string, peerId: string) => ctx.orders.filter(order => {
    if (order.userId !== userId && order.userId !== peerId) return false;
    const sellerId = ctx.companions.find(companion => companion.id === order.companionId)?.userId;
    return sellerId === (order.userId === userId ? peerId : userId);
  });

  const summary = (c: Conversation, userId: string, includeOrders = false) => {
    const peerId = c.participants.find(id => id !== userId)!;
    const peer = getUserById(peerId);
    const giftCompanionId = ctx.companions.find(row => row.userId === peerId &&
      giftRecipient(ctx, getUserById(userId), row))?.id;
    const last = c.messages[c.messages.length - 1];
    const order = includeOrders ? ordersBetween(userId, peerId).filter(order => activeStatus(order.status))
      .sort((a, b) => (b.updatedAt ?? b.createdAt) - (a.updatedAt ?? a.createdAt))[0] : undefined;
    return {
      id: c.id,
      deletedSenderIds: c.participants.filter(id => Boolean(getUserById(id)?.deletion?.anonymizedAt)),
      ...(awaitingGreetingReply(ctx, greetings, userId, peerId) ? { awaitingGreetingReply: true } : {}),
      ...(greetings.some(row => row.senderId === peerId && row.recipientId === userId) ? { greetedByPeer: true } : {}),
      readOnly: Boolean(peer?.deletion) || ctx.social.blocked(userId, peerId) || crossRegionReadOnly(userId, peerId),
      ...(order && activeStatus(order.status) ? { orderStatus: order.status, hasNewOrder: order.status === 'CREATED' && order.userId !== userId } : {}),
      peer: { ...(giftCompanionId ? { giftCompanionId } : {}), id: peerId, displayName: peer?.deletion ? '—' : peer?.username ?? '—', avatarUrl: peer?.deletion ? null : peer?.avatarUrl ?? null,
        ...(peer?.deletion ? { deleted: true } : {}) },
      lastMessage: last ? publicMessage(last) : null,
      updatedAt: Math.max(last?.createdAt ?? c.createdAt, order?.updatedAt ?? order?.createdAt ?? 0),
      unreadCount: c.messages.slice(c.readThrough[userId] ?? 0).filter(m => m.senderId !== userId).length,
    };
  };
  /**
   * A conversation that predates a region split stays readable for its participants,
   * but takes no new messages, including when a historical order is still active.
   */
  const crossRegionReadOnly = (userId: string, peerId: string) =>
    differentRegions(getUserById(userId), getUserById(peerId));
  const find = (id: string) => conversations.find(c => c.id === id);
  app.use('/api/conversations', (_req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    next();
  });
  app.post('/api/conversations', authMiddleware, (req, res) => {
    const userId = actor(req);
    if (getBanError(getUserById(userId), 'PRIVATE_CHAT')) return sendError(res, 403, 'CHAT_ACTION_BLOCKED', 'Chat is unavailable');
    const body = Create.safeParse(req.body);
    if (!body.success) return sendError(res, 400, 'CHAT_TARGET_REQUIRED', 'Provide one companion or order ID');
    let companion;
    let peerId: string;
    if ('orderId' in body.data) {
      const { orderId } = body.data;
      const order = ctx.orders.find(o => o.id === orderId);
      if (!order) return sendError(res, 404, 'ORDER_NOT_FOUND', 'Order not found');
      companion = ctx.companions.find(c => c.id === order.companionId);
      if (order.userId !== userId && companion?.userId !== userId) return sendError(res, 403, 'ORDER_FORBIDDEN', 'Order access denied');
      if (!companion) return sendError(res, 404, 'COMPANION_NOT_FOUND', 'Companion not found');
      peerId = order.userId === userId ? companion.userId : order.userId;
    } else if ('companionId' in body.data) {
      const { companionId } = body.data;
      companion = ctx.companions.find(c => c.id === companionId);
      if (!companion) return sendError(res, 404, 'COMPANION_NOT_FOUND', 'Companion not found');
      peerId = companion.userId;
    } else if ('userId' in body.data) {
      peerId = body.data.userId;
    } else return sendError(res, 400, 'CHAT_TARGET_REQUIRED', 'Provide one participant');
    const target = 'orderId' in body.data ? 'order' : companion ? 'companion' : 'user';
    const restriction = chatRestriction(ctx, userId, peerId, target);
    if (restriction) return sendError(res, ...restriction);
    if (companion && companion.status !== 'APPROVED') {
      const original = target === 'order' && conversations.find(c =>
        c.participants.includes(userId) && c.participants.includes(peerId));
      if (original) return res.json(summary(original, userId));
      return sendError(res, 409, 'CHAT_COMPANION_NOT_APPROVED', 'Companion is not approved');
    }
    const { conversation, created } = ensureDirectConversation(conversations, userId, peerId);
    if (!created) return res.json(summary(conversation, userId));
    try { persistState(); } catch {
      conversations.pop();
      return sendError(res, 503, 'CHAT_SAVE_FAILED', 'Could not create conversation');
    }
    return res.status(201).json(summary(conversation, userId));
  });

  app.get('/api/conversations', authMiddleware, (req, res) => {
    const userId = actor(req);
    expireOrders(Date.now());
    res.json(conversations.filter(c => c.participants.includes(userId)).map(c => summary(c, userId, true))
      .sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id)));
  });

  app.get('/api/conversations/:id/messages', authMiddleware, (req, res) => {
    const c = find(req.params.id);
    const userId = actor(req);
    if (!c) return sendError(res, 404, 'CHAT_NOT_FOUND', 'Conversation not found');
    if (!c.participants.includes(userId)) return sendError(res, 403, 'CHAT_FORBIDDEN', 'Conversation access denied');
    const q = Query.safeParse(req.query);
    if (!q.success) return sendError(res, 400, 'CHAT_PAGE_INVALID', 'Invalid pagination');
    const { before, after, limit } = q.data;
    const end = Math.min(c.messages.length, before === undefined ? c.messages.length : before - 1);
    const start = after === undefined ? Math.max(0, end - limit) : Math.min(after, c.messages.length);
    const messages = c.messages.slice(start, after === undefined ? end : start + limit);
    const serverTime = Date.now();
    expireOrders(serverTime);
    const peerId = c.participants.find(id => id !== userId)!;
    const relatedOrders = ordersBetween(userId, peerId);
    const orderEvents = relatedOrders.flatMap(order => {
      const finalKind = order.cancellationReason === 'REJECTED' ? 'DECLINED'
        : order.cancellationReason === 'COMPANION_STOPPED' ? 'STOPPED' : 'CANCELLED';
      const milestones: [ConversationOrderEvent['kind'], number | undefined][] = [
        ['PLACED', order.createdAt],
        ['ACCEPTED', order.acceptedAt],
        ['STARTED', order.startedAt],
        ['PROOF_SUBMITTED', order.completionProof?.submittedAt],
        ['DISPUTED', order.serviceDisputedAt],
        ['COMPLETED', order.completedAt],
        [finalKind, order.cancelledAt],
      ];
      return milestones.flatMap(([kind, createdAt]): ConversationOrderEvent[] =>
        Number.isFinite(createdAt) && createdAt !== undefined
          ? [{ orderId: order.id, serviceName: order.serviceName, kind, createdAt }] : []);
    });
    const orders = relatedOrders.map(order => ({
        id: order.id, userId: order.userId, companionId: order.companionId, serviceName: order.serviceName,
        quantity: order.quantity, unitPrice: order.unitPrice, totalPrice: order.totalPrice,
        ...orderServiceFields(order), viewerRole: order.userId === userId ? 'buyer' : 'companion',
        status: order.status, createdAt: order.createdAt, fundingStatus: order.fundingStatus, acceptBy: order.acceptBy,
        startBy: order.status === 'ACCEPTED' ? startConfirmationDeadline(order) : order.startBy,
        buyerStartConfirmedAt: order.buyerStartConfirmedAt, companionStartConfirmedAt: order.companionStartConfirmedAt,
        startedAt: order.startedAt, cancellationReason: order.cancellationReason,
      }));
    res.json({ conversation: summary(c, userId), messages: messages.map(publicMessage), orderEvents, hasOlder: start > 0, orders, serverTime });
  });

  app.post('/api/conversations/:id/messages', authMiddleware, (req, res) => {
    const c = find(req.params.id);
    const userId = actor(req);
    if (!c) return sendError(res, 404, 'CHAT_NOT_FOUND', 'Conversation not found');
    if (!c.participants.includes(userId)) return sendError(res, 403, 'CHAT_FORBIDDEN', 'Conversation access denied');
    if (getBanError(getUserById(userId), 'PRIVATE_CHAT')) return sendError(res, 403, 'CHAT_ACTION_BLOCKED', 'Chat is unavailable');
    if (c.participants.some(id => getUserById(id)?.deletion)) return sendError(res, 403, 'CHAT_ACTION_BLOCKED', 'Chat is unavailable');
    if (c.participants.some(peer => peer !== userId && ctx.social.blocked(userId, peer))) {
      return sendError(res, 403, 'CHAT_ACTION_BLOCKED', 'Chat is unavailable');
    }
    if (c.participants.some(peer => peer !== userId && crossRegionReadOnly(userId, peer))) {
      return sendError(res, 403, 'CHAT_REGION_READ_ONLY', 'This conversation is read-only across regions');
    }
    const peerId = c.participants.find(id => id !== userId)!;
    // After a greeting the sender waits: one line, then nothing more until the other person answers.
    if (awaitingGreetingReply(ctx, greetings, userId, peerId)) {
      return sendError(res, 403, 'CHAT_GREETING_AWAITING_REPLY', 'Wait for a reply before writing again');
    }
    const body = Send.safeParse(req.body);
    if (!body.success) return sendError(res, 400, 'CHAT_CONTENT_INVALID', 'Send 1–2000 characters of text');
    const { content, clientId } = body.data;
    const previous = clientId && c.messages.find(m => m.senderId === userId && m.clientId === clientId);
    if (previous) {
      if (previous.content !== content) return sendError(res, 409, 'CHAT_RETRY_CONFLICT', 'Retry identifier is already used');
      return res.json(publicMessage(previous));
    }
    const message = { sequence: c.messages.length + 1, senderId: userId, content, createdAt: Date.now(), clientId };
    c.messages.push(message);
    const undoReply = markGreetingReplied(greetings, userId, peerId, message.createdAt);
    try { persistState(); } catch {
      undoReply();
      c.messages.pop();
      return sendError(res, 503, 'CHAT_SAVE_FAILED', 'Could not save message');
    }
    res.status(201).json(publicMessage(message));
  });

  app.post('/api/conversations/:id/read', authMiddleware, (req, res) => {
    const c = find(req.params.id);
    const userId = actor(req);
    if (!c) return sendError(res, 404, 'CHAT_NOT_FOUND', 'Conversation not found');
    if (!c.participants.includes(userId)) return sendError(res, 403, 'CHAT_FORBIDDEN', 'Conversation access denied');
    const body = Read.safeParse(req.body);
    if (!body.success || body.data.through > c.messages.length) return sendError(res, 400, 'CHAT_CURSOR_INVALID', 'Invalid read position');
    const previous = c.readThrough[userId] ?? 0;
    if (body.data.through > previous) {
      c.readThrough[userId] = body.data.through;
      try { persistState(); } catch {
        c.readThrough[userId] = previous;
        return sendError(res, 503, 'CHAT_SAVE_FAILED', 'Could not save read position');
      }
    }
    res.json({ unreadCount: summary(c, userId).unreadCount });
  });
}
