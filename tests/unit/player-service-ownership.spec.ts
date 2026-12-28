import { expect, it } from 'vitest';
import { activeServicesOnApprovedGames, resolveOwnedService } from '../../backend/domain/companionProfile.js';
import type { CompanionGameEntity, CompanionServiceEntity } from '../../backend/domain/types.js';

const player = { id: 'player', userId: 'owner' };
const service: CompanionServiceEntity = {
  id: 'first', userId: player.userId, companionId: player.id, companionGameId: 'approved', gameId: 'pubg',
  name: 'Duo', description: 'Practice', unitPrice: 15, unit: 'hour', listed: false, createdAt: 1, updatedAt: 1,
};
const game: CompanionGameEntity = {
  id: 'approved', companionId: player.id, userId: player.userId, gameId: 'pubg', gameName: 'PUBG Mobile',
  introduction: 'Practice', coverIntro: 'Practice', approvedProfileVersion: 1, status: 'APPROVED', createdAt: 1, updatedAt: 1,
};

it('prefers canonical service IDs and refuses ambiguous aliases, retired IDs and unrelated owners', () => {
  const other = { ...service, id: 'second', legacyServiceId: 'first', gameId: 'val', companionGameId: 'other' };
  expect(resolveOwnedService([other, service], player, 'first')).toBe(service);
  expect(resolveOwnedService([other, { ...service, deletedAt: 2 }], player, 'first')).toBeUndefined();
  expect(resolveOwnedService([other, { ...other, id: 'third' }], player, 'first')).toBeUndefined();
  expect(resolveOwnedService([other], player, 'first')).toBe(other);
  expect(resolveOwnedService([{ ...service, userId: 'foreign' }], player, 'first')).toBeUndefined();
});

it('counts paused services but excludes mismatched, deleted and unapproved rows from the last-service guard', () => {
  const rows = [service, { ...service, userId: 'foreign' }, { ...service, gameId: 'val' },
    { ...service, deletedAt: 2 }, { ...service, companionGameId: 'other' }];
  expect(activeServicesOnApprovedGames([game, { ...game, id: 'other', status: 'REJECTED' }], rows, player.id)).toEqual([service]);
});
