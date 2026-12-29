import type { AppContext } from '../app/context.js';
import { differentRegions } from './regionScope.js';

type Target = 'user' | 'companion' | 'order';
type Denial = [status: number, code: string, message: string];

export function chatRestriction(ctx: AppContext, viewer: string, peer: string, target: Target): Denial | null {
  const owner = ctx.getUserById(viewer);
  const other = ctx.getUserById(peer);
  if (ctx.getBanError(owner, 'PRIVATE_CHAT')) return [403, 'CHAT_ACTION_BLOCKED', 'Chat is unavailable'];
  if (target === 'user' && (!ctx.social.follows(viewer, peer) || !ctx.social.follows(peer, viewer))) {
    return [404, 'CHAT_PEER_NOT_FOUND', 'Participant not found'];
  }
  if (viewer === peer) return [400, 'CHAT_SELF_NOT_ALLOWED', 'Cannot message yourself'];
  if (!other || other.deletion) return [404, 'CHAT_PEER_NOT_FOUND', 'Participant not found'];
  if (target !== 'order' && ctx.social.blocked(viewer, peer)) return [403, 'CHAT_ACTION_BLOCKED', 'Chat is unavailable'];
  // Existing threads can be reopened read-only across regions.
  if (differentRegions(owner, other) &&
      !ctx.conversations.some(c => c.participants.includes(viewer) && c.participants.includes(peer))) {
    return [403, 'CHAT_REGION_UNAVAILABLE', 'Chat is only available within your region'];
  }
  return null;
}
