import { describe, expect, it } from 'vitest';
import { filterActive, gameCompanions, gamesByLetter, noFilter, orderHomeCompanions, searchCompanions, serviceCover, unitKey } from '../../mobile/src/lib/discovery';
import type { DirectoryGame, PublicCompanion } from '../../shared/contracts';

const companion = (id: string, patch: Partial<PublicCompanion> = {}): PublicCompanion => ({
  id, userId: 'user_' + id, gameId: 'pubg', gameName: 'PUBG Mobile', displayName: 'Player ' + id, avatarUrl: null, intro: '', hourlyRate: 7,
  availability: 'ONLINE', rating: null, reviewCount: 0, completedOrderCount: 0, ...patch,
});
const lower = (value: string) => value.toLowerCase();

describe('home companions', () => {
  const rows = ['a', 'b', 'c', 'd', 'e', 'f'].map(id => companion(id));
  it('lists only companions who are online and never the viewer’s own listing', () => {
    const list = orderHomeCompanions([...rows, companion('busy', { availability: 'BUSY' }), companion('off', { availability: 'OFFLINE' })], 7, 'user_c');
    expect(list.map(row => row.id).sort()).toEqual(['a', 'b', 'd', 'e', 'f']);
  });
  it('keeps one order per seed and changes it with the seed', () => {
    expect(orderHomeCompanions(rows, 42)).toEqual(orderHomeCompanions(rows, 42));
    const orders = new Set([1, 2, 3, 4, 5, 6, 7, 8].map(seed => orderHomeCompanions(rows, seed).map(row => row.id).join('')));
    expect(orders.size).toBeGreaterThan(1);
  });
  it('orders the same way as the web for the same seed', () => {
    // The order client/app/companionDiscovery.ts gives for these six ids and seed 99.
    expect(orderHomeCompanions(rows, 99).map(row => row.id)).toEqual(['b', 'c', 'f', 'e', 'd', 'a']);
  });
});

describe('search', () => {
  const rows = [companion('cp_one', { displayName: 'Noor' }), companion('cp_two', { displayName: 'Deniz', userId: 'local_player_fc' })];
  it('finds by name or by ID, ignoring case', () => {
    expect(searchCompanions(rows, 'noo', lower).map(row => row.id)).toEqual(['cp_one']);
    expect(searchCompanions(rows, 'CP_TWO', lower).map(row => row.id)).toEqual(['cp_two']);
    expect(searchCompanions(rows, 'player_fc', lower).map(row => row.id)).toEqual(['cp_two']);
  });
  it('shows nothing until something is typed', () => {
    expect(searchCompanions(rows, '   ', lower)).toEqual([]);
  });
});

describe('game page list', () => {
  const rows = [companion('a', { completedOrderCount: 3, rating: 4 }), companion('b', { completedOrderCount: 9, rating: 3, availability: 'OFFLINE' }),
    companion('c', { completedOrderCount: 1, rating: 5 }), companion('x', { gameId: 'fc' })];
  it('keeps only the game’s companions and leaves the order alone until a sort is chosen', () => {
    expect(gameCompanions(rows, 'pubg', noFilter).map(row => row.id)).toEqual(['a', 'b', 'c']);
    expect(gameCompanions(rows, 'pubg', { ...noFilter, sort: 'orders' }).map(row => row.id)).toEqual(['b', 'a', 'c']);
  });
  it('sorts by rating and can keep only those online', () => {
    expect(gameCompanions(rows, 'pubg', { ...noFilter, sort: 'rating', onlineOnly: true }).map(row => row.id)).toEqual(['c', 'a']);
  });
  it('narrows by price and by the game’s own fields', () => {
    const priced = [companion('cheap', { hourlyRate: 5, gamePreferences: { rank: 'Gold' } }), companion('dear', { hourlyRate: 60, gamePreferences: { rank: 'Silver' } })];
    expect(gameCompanions(priced, 'pubg', { ...noFilter, maxPrice: 20 }).map(row => row.id)).toEqual(['cheap']);
    expect(gameCompanions(priced, 'pubg', { ...noFilter, fields: { rank: 'Silver' } }).map(row => row.id)).toEqual(['dear']);
  });
  it('knows when a filter is in effect', () => {
    expect(filterActive(noFilter)).toBe(false);
    expect(filterActive({ ...noFilter, maxPrice: 40 })).toBe(true);
    expect(filterActive({ ...noFilter, fields: { server: 'Europe' } })).toBe(true);
  });
});

describe('all games', () => {
  const games = [{ name: 'Valorant' }, { name: 'Apex Legends' }, { name: 'Among Us' }, { name: '8 Ball Pool' }];
  it('groups games under their first letter in A–Z order', () => {
    expect(gamesByLetter(games, '', lower)).toEqual([
      { letter: '#', games: [{ name: '8 Ball Pool' }] },
      { letter: 'A', games: [{ name: 'Among Us' }, { name: 'Apex Legends' }] },
      { letter: 'V', games: [{ name: 'Valorant' }] },
    ]);
  });
  it('narrows the grid to the search text', () => {
    expect(gamesByLetter(games, 'apex', lower)).toEqual([{ letter: 'A', games: [{ name: 'Apex Legends' }] }]);
  });
});

describe('price units and service pictures', () => {
  it('names the unit the way the web does and reads unknown units as hourly', () => {
    expect(unitKey('hour', 'per')).toBe('v4.perHour');
    expect(unitKey('game', 'suffix')).toBe('v4.unitMatchShort');
    expect(unitKey(undefined, 'name')).toBe('v4.unitHour');
  });
  it('uses the picture of the game a service is named after, else the listing’s game', () => {
    const games = [{ id: 'pubg', name: 'PUBG Mobile', imageUrl: '/pubg.jpg' }, { id: 'fc', name: 'EA Sports FC', imageUrl: '/fc.jpg' }] as DirectoryGame[];
    expect(serviceCover(games, 'ea sports fc', 'pubg')).toBe('/fc.jpg');
    expect(serviceCover(games, 'Ranked push', 'pubg')).toBe('/pubg.jpg');
    expect(serviceCover(undefined, 'Ranked push', 'pubg')).toBeUndefined();
  });
});
