import { resolveStoredGame } from '../../shared/games.js';
import type { AppContext } from '../app/context.js';
import type { UserEntity } from './types.js';
import { companionRegion, differentRegions } from './regionScope.js';

export function giftRecipient(ctx: AppContext, sender: UserEntity | undefined, companion: AppContext['companions'][number]) {
  const owner = ctx.getUserById(companion.userId);
  if (!sender || !owner || owner.id === sender.id || owner.role !== 'PLAYER' ||
      companion.status !== 'APPROVED' || !resolveStoredGame(companion.gameName) ||
      differentRegions(sender, owner) || companionRegion(companion, owner) !== sender.region ||
      ctx.getBanError(owner, 'ACCEPT_ORDER') || owner.accountStatus === 'RISK_HOLD' ||
      ctx.social.blocked(sender.id, owner.id)) return null;
  return owner;
}
