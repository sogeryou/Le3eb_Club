import { randomUUID } from 'node:crypto';
import type { Application } from 'express';
import { z } from 'zod';
import { giftCatalog, MAX_GIFTS } from '../../shared/gifts.js';
import type { AppContext } from '../app/context.js';
import { giftRecipient } from '../domain/gifts.js';
import { authUserOf } from '../domain/regionScope.js';
import { moneyConfig } from '../policy/moneyConfig.js';
import { ensureDirectConversation } from './conversations.js';

const send = z.object({
  requestId: z.string().uuid(),
  companionId: z.string().min(1).max(128),
  giftId: z.string().min(1).max(64),
  quantity: z.number().int().min(1).max(MAX_GIFTS),
  unitPrice: z.number().int().positive().safe(),
}).strict();

export function registerGiftRoutes(app: Application, ctx: AppContext) {
  const { sendError } = ctx;
  app.get('/api/gifts/catalog', (_req, res) => {
    res.set('Cache-Control', 'no-store').json(giftCatalog.filter(item => item.enabled));
  });
  app.post('/api/gifts/send', ctx.authMiddleware, (req, res) => {
    const sender = authUserOf(req);
    if (!sender || sender.deletion || (sender.accountStatus && sender.accountStatus !== 'ACTIVE') ||
        Object.values(sender.banModules ?? {}).some(Boolean)) {
      return sendError(res, 403, 'GIFT_BLOCKED', 'Gifting is unavailable');
    }
    const body = send.safeParse(req.body);
    if (!body.success) return sendError(res, 400, 'GIFT_INVALID', 'Invalid gift request');
    const { requestId, companionId, giftId, quantity, unitPrice } = body.data;
    // Bind retries to the original quote even after catalog or policy changes.
    const previous = ctx.walletTransactions.find(tx => tx.type === 'GIFT_PAY' && tx.userId === sender.id &&
      tx.gift?.payment?.requestId === requestId);
    if (previous?.gift) {
      const saved = previous.gift;
      if (saved.companionId !== companionId || saved.giftId !== giftId ||
          saved.unitPrice !== unitPrice || saved.quantity !== quantity) {
        return sendError(res, 409, 'GIFT_REQUEST_MISMATCH', 'Request already used');
      }
      return res.json({ referenceId: previous.referenceId });
    }
    const companion = ctx.companions.find(row => row.id === companionId);
    const recipient = companion && giftRecipient(ctx, sender, companion);
    if (!recipient) return sendError(res, 404, 'GIFT_UNAVAILABLE', 'Recipient unavailable');
    const item = giftCatalog.find(row => row.enabled && row.id === giftId);
    if (!item || item.price !== unitPrice) return sendError(res, 409, 'GIFT_CHANGED', 'Refresh the catalog');
    const coinAmount = item.price * quantity;
    const diamonds = coinAmount * moneyConfig.orderDiamondsPerCoin;
    if (!Number.isSafeInteger(coinAmount) || !Number.isSafeInteger(diamonds)) {
      return sendError(res, 400, 'GIFT_INVALID', 'Invalid amount');
    }
    const referenceId = randomUUID();
    const now = Date.now();
    const message = { icon: item.icon, name: item.name, quantity };
    const { conversation, created } = ensureDirectConversation(ctx.conversations, sender.id, recipient.id, now);
    const length = conversation.messages.length;
    try {
      ctx.ledger.recordGiftSend({
        senderUserId: sender.id, recipientUserId: recipient.id, giftId: referenceId, requestId,
        idempotencyKey: `gift:send:${sender.id}:${requestId}`,
        coinAmount, diamondAmount: diamonds, timestamp: now, policyId: moneyConfig.policyId,
        receipt: { ...message, giftId, companionId, unitPrice, policyId: moneyConfig.policyId,
          diamonds, giftIncomeUsd: diamonds / moneyConfig.diamondsPerUsd },
      }, {
        beforePersist() {
          conversation.messages.push({ sequence: length + 1, senderId: sender.id, createdAt: now,
            content: item.icon + ' × ' + quantity, gift: message });
        },
        rollbackExternal() {
          conversation.messages.length = length;
          if (created) ctx.conversations.pop();
        },
      });
      return res.status(201).json({ referenceId });
    } catch (error) {
      if (error instanceof Error && ['WALLET_PURCHASED_DEBT_BLOCKED', 'WALLET_INSUFFICIENT_BALANCE'].includes(error.message)) {
        return sendError(res, 409, error.message, 'Wallet unavailable');
      }
      throw error;
    }
  });
}
