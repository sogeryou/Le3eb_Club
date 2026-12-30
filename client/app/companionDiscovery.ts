import type { EPal } from '@shared/types';
import type { PublicCompanion } from '../services/businessApi';
import { resolveStoredGame } from '@shared/games';
import { normalizeServiceUnit } from '@shared/serviceUnits';

export const defaultAvatar = '/default-companion.svg';


export function safeAvatar(url: string | null) {
  if (url?.startsWith('/') && !url.startsWith('//') && !url.includes('\\')) return url;
  try {
    const parsed = new URL(url ?? '');
    if (parsed.protocol === 'https:') return parsed.href;
  } catch { /* use the local avatar */ }
  return defaultAvatar;
}

export function orderHomeCompanions(rows: readonly EPal[], seed: number, ownCompanionId?: string) {
  function score(id: string) {
    let hash = seed ^ 0x811c9dc5;
    for (let index = 0; index < id.length; index += 1) {
      hash = Math.imul(hash ^ id.charCodeAt(index), 0x01000193);
    }
    // Mix the bits so similar or sequential IDs do not cluster.
    hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
    hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
    return (hash ^ (hash >>> 16)) >>> 0;
  }

  return rows
    .filter(row => row.onlineStatus === 'Online' && row.id !== ownCompanionId)
    .map(row => ({ row, score: score(row.id) }))
    .sort((a, b) => a.score - b.score || a.row.id.localeCompare(b.row.id))
    .map(({ row }) => row);
}

export function toEPal(row: PublicCompanion): EPal {
  // Only same-origin playback paths are ever handed to the player.
  const voice = (value?: { url: string } | null) => value && /^\/api\/player\/voice\/[^/]+$/.test(value.url) ? value.url : undefined;
  const voiceByGame: Record<string, string> = {};
  const voiceByService = new Map<string, string>();
  for (const game of row.games ?? []) {
    const url = voice(game.voice);
    if (!url) continue;
    voiceByGame[game.gameId] = url;
    for (const service of game.services) {
      voiceByService.set(service.id, url);
      if (service.legacyServiceId) voiceByService.set(service.legacyServiceId, url);
    }
  }
  return {
    ...(voice(row.voice) ? { voiceUrl: voice(row.voice) } : {}),
    ...(Object.keys(voiceByGame).length ? { voiceByGame } : {}),
    gamePreferences: row.gamePreferences,
    id: row.id, userId: row.userId, name: row.displayName, game: row.gameName, bio: row.intro,
    avatarUrl: safeAvatar(row.avatarUrl), price: row.hourlyRate, priceUnit: normalizeServiceUnit(row.serviceUnit),
    rating: row.rating ?? 0, orderCount: String(row.completedOrderCount), tags: [],
    onlineStatus: ({ ONLINE: 'Online', OFFLINE: 'Offline', BUSY: 'Busy' } as const)[row.availability],
    services: row.services?.map(service => ({
      id: service.id, name: service.name, icon: '', posterUrl: resolveStoredGame(service.name)?.imageUrl ?? '/default-cover.svg', description: row.intro,
      rating: row.rating ?? 0, orderCount: String(row.completedOrderCount), screenshots: [],
      ...(voiceByService.has(service.id) ? { voiceUrl: voiceByService.get(service.id) } : {}),
      variants: [{ name: service.name, price: service.unitPrice, unit: normalizeServiceUnit(service.unit) }],
    })),
    reviews: row.reviews?.map(review => ({
      id: review.id, userName: review.displayName ?? '—', userAvatar: safeAvatar(review.avatarUrl),
      rating: review.rating, comment: review.accountDeleted ? '' : review.content,
      ...(review.accountDeleted ? { accountDeleted: true } : {}),
      date: new Date(review.createdAt).toISOString().slice(0, 10), timestamp: review.createdAt,
    })),
  };
}

/** True when a stored game name is the given catalog game (by id, including legacy aliases). */
export function playsGame(gameName: string | null | undefined, game: { id: string } | null | undefined) {
  return Boolean(game && resolveStoredGame(gameName)?.id === game.id);
}
