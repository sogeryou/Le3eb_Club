import type {
  CompanionEntity,
  CompanionGameEntity,
  CompanionServiceEntity,
  OrderEntity,
  ReviewEntity,
  UserEntity,
} from './types.js';
import { resolveStoredGame, validOptions } from '../../shared/games.js';
import { normalizeServiceUnit, type ServiceUnit } from '../../shared/serviceUnits.js';
import { publicVoice } from './voiceGreeting.js';

/** What the companion's base price is charged per. Rows saved before the unit existed read as hour. */
export function companionServiceUnit(
  companion: CompanionEntity,
  companionServices?: CompanionServiceEntity[],
  companionGames?: CompanionGameEntity[],
): ServiceUnit {
  if (companionServices && companionGames) {
    const approvedGameIds = new Set(
      companionGames.filter(g => g.companionId === companion.id && g.status === 'APPROVED').map(g => g.id),
    );
    const active = companionServices.filter(
      s => s.companionId === companion.id && s.deletedAt === undefined && approvedGameIds.has(s.companionGameId),
    );
    const primary = active.find(s => s.listed) ?? active[0];
    if (primary) return normalizeServiceUnit(primary.unit);
  }
  return normalizeServiceUnit(companion.serviceUnit ?? companion.services?.[0]?.unit);
}

/** Services a buyer can book, each with a canonical unit. Without configured services the base price is the only one. */
export function bookableServices(
  companion: CompanionEntity,
  gameName: string,
  companionGames?: CompanionGameEntity[],
  companionServices?: CompanionServiceEntity[],
  options?: { includeUnapproved?: boolean; includeUnlisted?: boolean },
) {
  if (companionGames && companionServices) {
    const allowedGames = new Set(
      companionGames
        .filter(
          g =>
            g.companionId === companion.id &&
            g.status !== 'REMOVED' &&
            (options?.includeUnapproved || g.status === 'APPROVED'),
        )
        .map(g => g.id),
    );
    const matching = companionServices.filter(
      s =>
        s.companionId === companion.id &&
        s.deletedAt === undefined &&
        allowedGames.has(s.companionGameId) &&
        (options?.includeUnlisted || s.listed),
    );
    if (matching.length > 0 || companionGames.some(g => g.companionId === companion.id)) {
      return matching.map(service => ({
        id: service.legacyServiceId ?? service.id,
        name: service.name,
        unitPrice: service.unitPrice,
        unit: normalizeServiceUnit(service.unit),
      }));
    }
  }
  return companion.services?.length
    ? companion.services.map(service => ({ ...service, unit: normalizeServiceUnit(service.unit) }))
    : [{ id: companion.id, name: gameName, unitPrice: companion.hourlyRate, unit: companionServiceUnit(companion) }];
}

export function publicCompanionGames(
  companion: CompanionEntity,
  user: UserEntity,
  companionGames: CompanionGameEntity[],
  companionServices: CompanionServiceEntity[],
) {
  const approved = companionGames.filter(g => g.companionId === companion.id && g.status === 'APPROVED');
  return approved.flatMap(gameRow => {
    const catalog = resolveStoredGame(gameRow.gameId) ?? resolveStoredGame(gameRow.gameName);
    if (!catalog) return [];
    const link = user.playlinks?.find(row => row.id === catalog.id);
    const mergedOptions = validOptions(catalog, {
      ...(link ?? {}),
      ...(gameRow.rank ? { rank: gameRow.rank } : {}),
      ...(gameRow.server ? { server: gameRow.server } : {}),
      ...(gameRow.role ? { role: gameRow.role } : {}),
      ...(gameRow.platform ? { platform: gameRow.platform } : {}),
      ...(gameRow.style ? { style: gameRow.style } : {}),
    });
    const services = companionServices
      .filter(s => s.companionGameId === gameRow.id && s.deletedAt === undefined && s.listed)
      .map(s => ({
        id: s.id,
        ...(s.legacyServiceId ? { legacyServiceId: s.legacyServiceId } : {}),
        gameId: catalog.id,
        name: s.name,
        description: s.description,
        unit: normalizeServiceUnit(s.unit),
        unitPrice: s.unitPrice,
        listed: s.listed,
      }));
    return [
      {
        id: gameRow.id,
        gameId: catalog.id,
        gameName: catalog.name,
        approvedProfileVersion: gameRow.approvedProfileVersion,
        intro: gameRow.introduction,
        coverUrl: gameRow.coverUrl ?? null,
        coverIntro: gameRow.coverIntro,
        /** The approved greeting of this game, or null: no play key is shown without one. */
        voice: publicVoice(gameRow),
        ...(Object.keys(mergedOptions).length ? { gamePreferences: mergedOptions } : {}),
        services,
      },
    ];
  });
}

export function publicCompanion(
  companion: CompanionEntity,
  user: UserEntity | undefined,
  orders: OrderEntity[],
  reviews: ReviewEntity[],
  companionGames?: CompanionGameEntity[],
  companionServices?: CompanionServiceEntity[],
) {
  if (companion.status !== 'APPROVED' || companion.suspended || !user || user.deletion || user.id !== companion.userId) {
    return null;
  }

  const hasSplitGames = Boolean(companionGames && companionGames.some(g => g.companionId === companion.id));
  const projectedGames =
    hasSplitGames && companionGames && companionServices
      ? publicCompanionGames(companion, user, companionGames, companionServices)
      : undefined;

  const primaryProjected = projectedGames?.[0];
  const game = primaryProjected
    ? resolveStoredGame(primaryProjected.gameId)
    : resolveStoredGame(companion.gameName);
  if (!game) return null;

  const visibleReviews = reviews.filter(r => r.companionId === companion.id && r.status === 'APPROVED');
  const { id, availability } = companion;
  const intro = primaryProjected?.intro ?? companion.intro;
  const primaryService = primaryProjected?.services[0];
  const hourlyRate = primaryService?.unitPrice ?? companion.hourlyRate;
  const serviceUnit = primaryService?.unit ?? companionServiceUnit(companion, companionServices, companionGames);
  const link = user.playlinks?.find(row => row.id === game.id);
  const gamePreferences = primaryProjected?.gamePreferences ?? (link ? validOptions(game, link) : undefined);

  return {
    ...(gamePreferences && Object.keys(gamePreferences).length ? { gamePreferences } : {}),
    id,
    userId: user.id,
    gameId: game.id,
    gameName: game.name,
    intro,
    hourlyRate,
    availability,
    serviceUnit,
    displayName: user.username,
    avatarUrl: user.avatarUrl ?? null,
    rating: visibleReviews.length
      ? Number((visibleReviews.reduce((sum, r) => sum + r.rating, 0) / visibleReviews.length).toFixed(2))
      : null,
    reviewCount: visibleReviews.length,
    completedOrderCount: orders.filter(o => o.companionId === id && o.status === 'COMPLETED').length,
    /** For rows that show the companion, not one game: the first game in profile order that has a greeting. */
    voice: projectedGames?.find(g => g.voice)?.voice ?? null,
    ...(projectedGames
      ? {
          gameIds: projectedGames.map(g => g.gameId),
          games: projectedGames,
        }
      : {}),
  };
}
