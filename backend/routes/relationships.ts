import type { Application, Request } from 'express';
import { z } from 'zod';
import type { AppContext } from '../app/context.js';

const body = z.object({
  userId: z.string().min(1).max(128),
  action: z.enum(['follow', 'unfollow', 'block', 'unblock']),
}).strict();

export function registerRelationshipRoutes(app: Application, ctx: AppContext) {
  const actor = (req: Request) => (req as Request & {authUserId: string}).authUserId;
  const path = '/api/relationships';
  app.get(path, ctx.authMiddleware, (req, res) => {
    res.set('Cache-Control', 'private, no-store').json(ctx.social.snapshot(actor(req)));
  });
  app.put(path, ctx.authMiddleware, (req, res) => {
    const account = actor(req);
    const result = body.safeParse(req.body);
    if (!result.success || result.data.userId === account) {
      return ctx.sendError(res, 400, 'RELATIONSHIP_INVALID', 'Choose another account and a valid action');
    }
    const { userId, action } = result.data;
    if (!ctx.getUserById(account)) return ctx.sendError(res, 401, 'AUTH_UNAUTHORIZED', 'Unauthorized');
    if (action === 'follow' && !ctx.social.visible(account, userId)) {
      return ctx.sendError(res, 404, 'RELATIONSHIP_UNAVAILABLE', 'This account is unavailable');
    }
    if (action === 'block' && !ctx.getUserById(userId)) {
      return ctx.sendError(res, 404, 'RELATIONSHIP_UNAVAILABLE', 'This account is unavailable');
    }
    ctx.social.change(account, userId, action);
    res.set('Cache-Control', 'private, no-store').json(ctx.social.snapshot(account));
  });
}
