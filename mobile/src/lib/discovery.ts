import { normalizeServiceUnit } from '../../../shared/serviceUnits';
import type { DirectoryGame, PublicCompanion } from '../../../shared/contracts';
import type { MobileMessageKey } from '../../../shared/mobileMessages';

/**
 * Home's "Available Companions", as on the web (client/app/companionDiscovery.ts): the companions who are
 * online, without the viewer's own listing, in an order that is random per seed and stable within it.
 */
export function orderHomeCompanions<T extends { id: string; availability: string; userId?: string }>(rows: readonly T[], seed: number, ownUserId?: string): T[] {
  function score(id: string) {
    let hash = seed ^ 0x811c9dc5;
    for (let index = 0; index < id.length; index += 1) hash = Math.imul(hash ^ id.charCodeAt(index), 0x01000193);
    // Mix the bits so similar or sequential IDs do not cluster.
    hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
    hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
    return (hash ^ (hash >>> 16)) >>> 0;
  }
  return rows.filter(row => row.availability === 'ONLINE' && !(ownUserId && row.userId === ownUserId))
    .map(row => ({ row, score: score(row.id) }))
    .sort((a, b) => a.score - b.score || (a.row.id < b.row.id ? -1 : a.row.id > b.row.id ? 1 : 0))
    .map(({ row }) => row);
}
export const newSeed = () => Math.floor(Math.random() * 0x100000000);

/** Search by ID or name over the loaded companions, as the web's search page does. */
export function searchCompanions<T extends { id: string; userId?: string; displayName: string }>(rows: readonly T[], query: string, lower: (value: string) => string): T[] {
  const text = lower(query.trim());
  if (!text) return [];
  return rows.filter(row => lower(row.displayName).includes(text) || lower(row.id).includes(text) || Boolean(row.userId && lower(row.userId).includes(text)));
}

export type GameSort = 'orders' | 'rating';
/** A game page's list: that game's companions, optionally only those online, most orders or best rated first. */
export function gameCompanions(rows: readonly PublicCompanion[], gameId: string, filter: { sort: GameSort; onlineOnly: boolean }): PublicCompanion[] {
  return rows.filter(row => row.gameId === gameId && (!filter.onlineOnly || row.availability === 'ONLINE'))
    .sort((a, b) => filter.sort === 'rating' ? (b.rating ?? 0) - (a.rating ?? 0) || b.completedOrderCount - a.completedOrderCount : b.completedOrderCount - a.completedOrderCount || (b.rating ?? 0) - (a.rating ?? 0));
}

/** Games grouped under their first letter, A to Z, for the all-games grid. */
export function gamesByLetter<T extends { name: string }>(games: readonly T[], query: string, lower: (value: string) => string): { letter: string; games: T[] }[] {
  const text = lower(query.trim());
  const groups = new Map<string, T[]>();
  for (const game of [...games].sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
    if (text && !lower(game.name).includes(text)) continue;
    const first = game.name.trim().charAt(0).toUpperCase();
    const letter = /[A-Z]/.test(first) ? first : '#';
    groups.set(letter, [...(groups.get(letter) ?? []), game]);
  }
  return [...groups].map(([letter, list]) => ({ letter, games: list }));
}

const unitKeys = {
  hour: { per: 'v4.perHour', suffix: 'v4.unitHourShort', name: 'v4.unitHour' },
  match: { per: 'v4.perMatch', suffix: 'v4.unitMatchShort', name: 'v4.unitMatch' },
} as const satisfies Record<string, Record<string, MobileMessageKey>>;
/** The wording for a price unit: "per hour" under a price, "/h" beside it, "hour" after a slash. */
export const unitKey = (unit: unknown, form: 'per' | 'suffix' | 'name'): MobileMessageKey => unitKeys[normalizeServiceUnit(unit)][form];

/** The picture of the game a service is for; the web shows the game's own cover on a service card. */
export function serviceCover(games: readonly DirectoryGame[] | undefined, serviceName: string, gameId?: string): string | undefined {
  const name = serviceName.trim().toLowerCase();
  return (games?.find(game => game.name.trim().toLowerCase() === name) ?? games?.find(game => game.id === gameId))?.imageUrl;
}
