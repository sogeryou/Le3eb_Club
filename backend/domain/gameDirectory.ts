import { GAME_CATALOG, resolveStoredGame } from '../../shared/games.js';
import type { CompanionEntity, CompanionGameEntity, CompanionServiceEntity, UserEntity } from './types.js';

export function gameDirectory(
  companions: CompanionEntity[],
  users: UserEntity[],
  companionGames?: CompanionGameEntity[],
  companionServices?: CompanionServiceEntity[],
) {
  const accounts = new Set(users.filter(user => !user.deletion).map(user => user.id));
  const counts = new Map<string, number>();

  for (const companion of companions) {
    if (companion.status !== 'APPROVED' || companion.suspended || companion.availability !== 'ONLINE' || !accounts.has(companion.userId)) {
      continue;
    }

    const ownGames = companionGames?.filter(g => g.companionId === companion.id);
    if (ownGames && ownGames.length > 0) {
      const countedForCompanion = new Set<string>();
      for (const gameRow of ownGames) {
        if (gameRow.status !== 'APPROVED') continue;
        if (companionServices) {
          const hasListed = companionServices.some(
            s => s.companionGameId === gameRow.id && s.deletedAt === undefined && s.listed,
          );
          if (!hasListed) continue;
        }
        const catalog = resolveStoredGame(gameRow.gameId) ?? resolveStoredGame(gameRow.gameName);
        if (catalog && !countedForCompanion.has(catalog.id)) {
          countedForCompanion.add(catalog.id);
          counts.set(catalog.id, (counts.get(catalog.id) ?? 0) + 1);
        }
      }
      continue;
    }

    const game = resolveStoredGame(companion.gameName);
    if (game) counts.set(game.id, (counts.get(game.id) ?? 0) + 1);
  }
  return GAME_CATALOG.map(game => ({ ...game, onlineCompanions: counts.get(game.id) ?? 0 }));
}
