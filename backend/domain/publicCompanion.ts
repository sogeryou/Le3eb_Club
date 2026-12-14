import type { CompanionEntity, OrderEntity, ReviewEntity, UserEntity } from './types.js';
import { resolveStoredGame, validOptions } from '../../shared/games.js';
import { normalizeServiceUnit, type ServiceUnit } from '../../shared/serviceUnits.js';

/** What the companion's base price is charged per. Rows saved before the unit existed read as hour. */
export function companionServiceUnit(companion: CompanionEntity): ServiceUnit {
  return normalizeServiceUnit(companion.serviceUnit ?? companion.services?.[0]?.unit);
}

/** Services a buyer can book, each with a canonical unit. Without configured services the base price is the only one. */
export function bookableServices(companion: CompanionEntity, gameName: string) {
  return companion.services?.length
    ? companion.services.map(service => ({ ...service, unit: normalizeServiceUnit(service.unit) }))
    : [{ id: companion.id, name: gameName, unitPrice: companion.hourlyRate, unit: companionServiceUnit(companion) }];
}

export function publicCompanion(
  companion: CompanionEntity,
  user: UserEntity | undefined,
  orders: OrderEntity[],
  reviews: ReviewEntity[],
) {
  if (companion.status !== 'APPROVED' || !user || user.deletion || user.id !== companion.userId) return null;
  const game = resolveStoredGame(companion.gameName);
  if (!game) return null;
  const visibleReviews = reviews.filter(r => r.companionId === companion.id && r.status === 'APPROVED');
  const { id, gameName, intro, hourlyRate, availability } = companion;
  const link = user.playlinks?.find(row => row.id === game.id);
  return {
    ...(link ? { gamePreferences: validOptions(game, link) } : {}),
    id, userId: user.id, gameId: game.id, gameName: game.name, intro, hourlyRate, availability,
    serviceUnit: companionServiceUnit(companion),
    displayName: user.username,
    avatarUrl: user.avatarUrl ?? null,
    rating: visibleReviews.length
      ? Number((visibleReviews.reduce((sum, r) => sum + r.rating, 0) / visibleReviews.length).toFixed(2))
      : null,
    reviewCount: visibleReviews.length,
    completedOrderCount: orders.filter(o => o.companionId === id && o.status === 'COMPLETED').length,
  };
}
