import { existsSync } from 'node:fs';
import { matchesGame } from '../../client/app/gameSearch';
import { describe, expect, it } from 'vitest';
import { GAME_CATALOG, resolveStoredGame, findCatalogGame, publicPlaylinks } from '../../shared/games.js';
import { gameDirectory } from '../../backend/domain/gameDirectory.js';
import type { CompanionEntity, UserEntity } from '../../backend/domain/types.js';

describe('shared real game directory', () => {
  it('lists the 32 agreed games once, with local art and category-specific options', () => {
    expect(GAME_CATALOG.map(g => g.id).sort()).toEqual(
      'pubg freefire codm warzone val lol dota2 cs2 mlbb hok apex fortnite ow2 r6 rivals delta fc efootball rocket roblox minecraft gta fallguys stumble amongus genshin coc cr brawl pool ludo jawaker'.split(' ').sort(),
    );
    expect(['competitive', 'sports', 'casual', 'strategy'].map(group => GAME_CATALOG.filter(g => g.group === group).length)).toEqual([16, 3, 7, 6]);
    for (const game of GAME_CATALOG) {
      expect(existsSync('client/public' + game.imageUrl)).toBe(true);
      expect(!!game.options?.style).toBe(game.group === 'competitive');
      for (const choices of Object.values(game.options!)) {
        expect(choices.length).toBeGreaterThan(0);
        expect(new Set(choices).size).toBe(choices.length);
      }
    }
    expect(GAME_CATALOG.every(g => g.imageUrl.startsWith('/'))).toBe(true);
    expect(GAME_CATALOG.some(g => 'onlineCount' in g)).toBe(false);
  });
  it('resolves explicit legacy aliases without guessing generic names', () => {
    expect(resolveStoredGame('League Pro')?.id).toBe('lol');
    expect(resolveStoredGame('Tactical Duo')?.id).toBe('val');
    expect(resolveStoredGame('EA FC')?.id).toBe('fc');
    expect(resolveStoredGame('Battle Royale')).toBeUndefined();
    expect(resolveStoredGame('Open World')).toBeUndefined();
    expect(findCatalogGame('League Pro')).toBeUndefined();
  });
  it('counts only approved, online companions with an existing account', () => {
    const player = (id: string, gameName: string, status = 'APPROVED', availability = 'ONLINE') =>
      ({ id, userId: id, gameName, status, availability }) as CompanionEntity;
    const companions = [
      player('one', 'PUBG Mobile'), player('two', 'PUBG Mobile', 'PENDING_REVIEW'),
      player('three', 'PUBG Mobile', 'APPROVED', 'BUSY'), player('four', 'Tactical Duo'),
      player('five', 'Battle Royale'), player('missing', 'PUBG Mobile'),
    ];
    const users = companions.filter(c => c.id !== 'missing').map(c => ({ id: c.id }) as UserEntity);
    const rows = gameDirectory(companions, users);
    expect(rows.find(g => g.id === 'pubg')?.onlineCompanions).toBe(1);
    expect(rows.find(g => g.id === 'val')?.onlineCompanions).toBe(1);
    expect(rows.find(g => g.id === 'roblox')?.onlineCompanions).toBe(0);
  });
});

describe('game page companion matching', () => {
  it('matches by catalog game, not by the first word of the name', async () => {
    const { playsGame } = await import('../../client/app/companionDiscovery');
    const fc = GAME_CATALOG.find(g => g.id === 'fc')!;
    const lol = GAME_CATALOG.find(g => g.id === 'lol')!;
    // "ea" (first word of "EA Sports FC") is inside "League of Legends".
    expect(playsGame('League of Legends', fc)).toBe(false);
    expect(playsGame('League of Legends', lol)).toBe(true);
    expect(playsGame('EA Sports FC / FC Mobile', fc)).toBe(true);
    expect(playsGame('EA FC', fc)).toBe(true);
    expect(playsGame('Open World', fc)).toBe(false);
    expect(playsGame('PUBG Mobile', undefined)).toBe(false);
  });
});

it('projects only supported values and canonical artwork without rewriting old cards', () => {
  const legacy = { id: 'pubg', gameName: 'PUBG', posterUrl: '/old.jpg', nickname: 'Nova', rank: 'Gold', platform: 'Mobile', role: 'ADC', style: 'Passive' };
  const snapshot = structuredClone(legacy);
  // Play style is free text, so a value outside the old list is shown; the other fields stay fixed choices.
  expect(publicPlaylinks([legacy])).toEqual([{ id: 'pubg', gameName: 'PUBG Mobile', posterUrl: '/game-pubg.jpg', nickname: 'Nova', rank: 'Gold', style: 'Passive' }]);
  expect(publicPlaylinks([{ ...legacy, style: 'x'.repeat(21) }])[0]).not.toHaveProperty('style');
  expect(legacy).toEqual(snapshot);
});

it('keeps the first seven field sets and rank endpoints distinct', () => {
  const fields = (id: string) => Object.keys(findCatalogGame(id)!.options!).sort();
  for (const id of ['pubg', 'freefire', 'lol']) expect(fields(id)).toEqual(['rank', 'role', 'server', 'style']);
  expect(fields('codm')).toEqual(['rank', 'role', 'style']);
  expect(fields('val')).toEqual(['platform', 'rank', 'role', 'server', 'style']);
  for (const id of ['fc', 'roblox']) expect(fields(id)).toEqual(['platform']);
  for (const [id, first, last] of [['pubg','Bronze','Conqueror'], ['freefire','Bronze','Grandmaster'], ['codm','Rookie','Legendary'], ['val','Iron','Radiant'], ['lol','Iron','Challenger']]) {
    const ranks = findCatalogGame(id)!.options!.rank!;
    expect([ranks[0], ranks.at(-1)]).toEqual([first, last]);
  }
});

it('finds catalog titles by common abbreviations or words in any order', () => {
  expect(matchesGame(findCatalogGame('cs2')!, 'CS2', 'en')).toBe(true);
  expect(matchesGame(findCatalogGame('fc')!, 'EA FC', 'ar')).toBe(true);
  expect(matchesGame(findCatalogGame('jawaker')!, 'Trix Baloot', 'tr')).toBe(true);
});

it('preserves the original cover paths for catalog titles, service aliases and historic cards', () => {
  const covers: Record<string, string> = {
    pubg: '/game-pubg.jpg', fc: '/game-fc.jpg', freefire: '/game-freefire.jpg', val: '/game-valorant.jpg',
    lol: '/game-lol.svg', codm: '/game-codm.svg', roblox: '/game-roblox.svg',
  };
  for (const { id, name, imageUrl } of GAME_CATALOG) {
    expect(imageUrl).toBe(covers[id] ?? '/games/' + id + '.svg');
    expect(resolveStoredGame(name)?.imageUrl).toBe(imageUrl);
    const [card] = publicPlaylinks([{ id, gameName: name, nickname: 'Nova', posterUrl: '/outdated.svg' }]);
    expect(card.posterUrl).toBe(imageUrl);
  }
  for (const alias of ['EA FC', 'EA Sports FC', 'FC Mobile', 'EA FC 24', 'EA FC 25', 'EA FC 26']) {
    expect(resolveStoredGame(alias)?.imageUrl).toBe(covers.fc);
  }
  expect(resolveStoredGame('League Pro')?.imageUrl).toBe(covers.lol);
  expect(resolveStoredGame('Tactical Duo')?.imageUrl).toBe(covers.val);
});
