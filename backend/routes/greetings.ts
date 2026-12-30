import { randomUUID } from 'node:crypto';
import type { Application, Request } from 'express';
import { z } from 'zod';
import type { AppContext } from '../app/context.js';
import type { PersistedState } from '../domain/types.js';
import { sameRegion } from '../domain/regions.js';
import {
  GREETING_DAILY_LIMIT, GREETING_DAILY_RECEIVE_LIMIT, GREETING_TEXT_IDS, NEW_USER_LIST_LIMIT, NEW_USER_WINDOW_MS, greetingText, riyadhDay,
  type GreetingSettings, type NewUserList,
} from '../../shared/greetings.js';
import { ensureDirectConversation } from './conversations.js';

type Greetings = NonNullable<PersistedState['greetings']>;
const Send = z.object({ userId: z.string().min(1).max(200), textId: z.enum(GREETING_TEXT_IDS) }).strict();
const Settings = z.object({ allowGreetings: z.boolean() }).strict();
const actor = (req: Request) => (req as Request & { authUserId: string }).authUserId;

/**
 * True while the sender of a greeting has to wait for an answer: the conversation exists only because
 * of the greeting. People who follow each other, or who share an order, could write to each other anyway.
 */
export function awaitingGreetingReply(ctx: AppContext, greetings: Greetings, senderId: string, peerId: string) {
  if (!greetings.some(row => row.senderId === senderId && row.recipientId === peerId && !row.repliedAt)) return false;
  if (ctx.social.follows(senderId, peerId) && ctx.social.follows(peerId, senderId)) return false;
  return !ctx.orders.some(order => {
    if (order.userId !== senderId && order.userId !== peerId) return false;
    const seller = ctx.companions.find(companion => companion.id === order.companionId)?.userId;
    return seller === (order.userId === senderId ? peerId : senderId);
  });
}

/** Marks the greetings this person received from `peerId` as answered. Returns how to undo it. */
export function markGreetingReplied(greetings: Greetings, recipientId: string, peerId: string, now: number) {
  const answered = greetings.filter(row => row.senderId === peerId && row.recipientId === recipientId && !row.repliedAt);
  for (const row of answered) row.repliedAt = now;
  return () => { for (const row of answered) delete row.repliedAt; };
}

export function registerGreetingRoutes(app: Application, ctx: AppContext, greetings: Greetings, clock: () => number = Date.now) {
  const { authMiddleware, sendError, getUserById, getBanError, persistState } = ctx;
  app.use('/api/greetings', (_req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); });

  /** Only an approved companion in good standing sees the list or sends a greeting. */
  const sender = (userId: string) => {
    const user = getUserById(userId);
    if (!user || user.role === 'ADMIN' || user.deletion || (user.accountStatus && user.accountStatus !== 'ACTIVE')) return undefined;
    if (getBanError(user, 'PRIVATE_CHAT')) return undefined;
    return ctx.companions.some(companion => companion.userId === userId && companion.status === 'APPROVED') ? user : undefined;
  };
  /** Every reason a person is not offered to this companion. The send route applies the same test. */
  const greetable = (viewerId: string, targetId: string, now: number) => {
    const viewer = getUserById(viewerId);
    const target = getUserById(targetId);
    if (!viewer || !target || targetId === viewerId) return false;
    if (target.role === 'ADMIN' || target.deletion || target.greetingsOff) return false;
    if (target.accountStatus && target.accountStatus !== 'ACTIVE') return false;
    if (getBanError(target, 'PRIVATE_CHAT')) return false;
    // Ordinary users only: an approved companion is not offered to other companions.
    if (ctx.companions.some(companion => companion.userId === targetId && companion.status === 'APPROVED')) return false;
    if (!(target.createdAt > now - NEW_USER_WINDOW_MS) || target.createdAt > now) return false;
    if (!sameRegion(viewer, target) || ctx.social.blocked(viewerId, targetId)) return false;
    // One greeting per person, ever; and nobody the companion already talks to.
    if (greetings.some(row => row.senderId === viewerId && row.recipientId === targetId)) return false;
    if (ctx.conversations.some(c => c.participants.includes(viewerId) && c.participants.includes(targetId))) return false;
    // A person who already received the day's share of greetings is left alone until the next Riyadh day.
    const day = riyadhDay(now);
    return greetings.filter(row => row.recipientId === targetId && row.day === day).length < GREETING_DAILY_RECEIVE_LIMIT;
  };
  const sentToday = (userId: string, now: number) => {
    const day = riyadhDay(now);
    return greetings.filter(row => row.senderId === userId && row.day === day).length;
  };

  app.get('/api/greetings/new-users', authMiddleware, (req, res) => {
    const userId = actor(req);
    if (!sender(userId)) return sendError(res, 403, 'GREETING_FORBIDDEN', 'Only approved companions can greet new users');
    const now = clock();
    const users = ctx.users.filter(user => greetable(userId, user.id, now))
      .sort((a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id))
      .slice(0, NEW_USER_LIST_LIMIT)
      // Name and picture only: no sign-up time, country or anything else about the person.
      .map(user => ({ id: user.id, name: user.username, avatarUrl: user.avatarUrl ?? null }));
    const body: NewUserList = { users, limit: GREETING_DAILY_LIMIT, remaining: Math.max(0, GREETING_DAILY_LIMIT - sentToday(userId, now)) };
    res.json(body);
  });

  app.post('/api/greetings', authMiddleware, (req, res) => {
    const userId = actor(req);
    if (!sender(userId)) return sendError(res, 403, 'GREETING_FORBIDDEN', 'Only approved companions can greet new users');
    const body = Send.safeParse(req.body);
    if (!body.success) return sendError(res, 422, 'GREETING_INVALID', 'Choose a person and one of the greetings');
    const now = clock();
    const { userId: targetId, textId } = body.data;
    if (greetings.some(row => row.senderId === userId && row.recipientId === targetId)) {
      return sendError(res, 409, 'GREETING_ALREADY_SENT', 'You already greeted this person');
    }
    // One answer for every other reason, so the list cannot be probed for who blocked, left or opted out.
    if (!greetable(userId, targetId, now)) return sendError(res, 404, 'GREETING_USER_UNAVAILABLE', 'This person cannot be greeted');
    if (sentToday(userId, now) >= GREETING_DAILY_LIMIT) {
      return sendError(res, 429, 'GREETING_DAILY_LIMIT', 'Daily greeting limit reached', { limit: GREETING_DAILY_LIMIT });
    }
    // Everything from the checks above to the save runs without yielding, so two requests cannot both pass the limit.
    const { conversation, created } = ensureDirectConversation(ctx.conversations, userId, targetId, now);
    const message = { sequence: conversation.messages.length + 1, senderId: userId, content: greetingText('en', textId), createdAt: now, greeting: { textId } };
    const record = { id: randomUUID(), senderId: userId, recipientId: targetId, textId, day: riyadhDay(now), conversationId: conversation.id, createdAt: now };
    conversation.messages.push(message);
    greetings.push(record);
    try { persistState(); } catch {
      greetings.splice(greetings.indexOf(record), 1);
      conversation.messages.pop();
      if (created) ctx.conversations.splice(ctx.conversations.indexOf(conversation), 1);
      return sendError(res, 503, 'GREETING_SAVE_FAILED', 'Could not send the greeting');
    }
    res.status(201).json({ conversationId: conversation.id, limit: GREETING_DAILY_LIMIT, remaining: Math.max(0, GREETING_DAILY_LIMIT - sentToday(userId, now)) });
  });

  // Whether companions may greet this account. Off removes it from every new-user list.
  const settings = (userId: string): GreetingSettings => ({ allowGreetings: !getUserById(userId)?.greetingsOff });
  app.get('/api/greetings/settings', authMiddleware, (req, res) => { res.json(settings(actor(req))); });
  app.put('/api/greetings/settings', authMiddleware, (req, res) => {
    const user = getUserById(actor(req));
    if (!user) return sendError(res, 404, 'USER_NOT_FOUND', 'User not found');
    const body = Settings.safeParse(req.body);
    if (!body.success) return sendError(res, 422, 'GREETING_SETTINGS_INVALID', 'Invalid greeting settings');
    const previous = user.greetingsOff;
    if (body.data.allowGreetings) delete user.greetingsOff; else user.greetingsOff = true;
    try { persistState(); } catch {
      if (previous) user.greetingsOff = previous; else delete user.greetingsOff;
      return sendError(res, 503, 'GREETING_SETTINGS_UNAVAILABLE', 'Cannot save greeting settings');
    }
    res.json(settings(user.id));
  });
}
