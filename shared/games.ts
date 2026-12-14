import type { Game, Playlink } from './types.js';
import { cleanPlayStyle, gameFields, playStyleLength, playStyleLimit, type GameOptions, type GameGroup } from './gameOptions.js';

const medals = ['Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond'];
const regions = ['Middle East', 'Europe', 'Asia', 'North America', 'South America', 'Southeast Asia'];
const consolePlatforms = ['PC', 'PS', 'Xbox'];
const crossPlay = [...consolePlatforms, 'Switch'];
const allPlatforms = [...crossPlay, 'Mobile'];
const squad = ['Assault', 'Support', 'Sniper'];
const style = ['Aggressive', 'Steady', 'Team-player', 'Carry'];

function game(id: string, name: string, group: GameGroup, fields: GameOptions, imageUrl = '/games/' + id + '.svg'): Game {
  const options = group === 'competitive' ? { ...fields, style } : fields;
  return Object.freeze({ id, name, category: 'GAMES', group, imageUrl,
    options, hasRank: !!options.rank, hasMain: !!options.role, hasServer: !!options.server, hasPlatform: !!options.platform });
}

export const GAME_CATALOG: readonly Game[] = Object.freeze([
  game('pubg', 'PUBG Mobile', 'competitive', {
    rank: [...medals, 'Crown', 'Ace', 'Ace Master', 'Ace Dominator', 'Conqueror'], server: regions, role: [...squad, 'In-game Leader'],
  }, '/game-pubg.jpg'),
  game('fc', 'EA Sports FC / FC Mobile', 'sports', { platform: allPlatforms }, '/game-fc.jpg'),
  game('freefire', 'Free Fire', 'competitive', {
    rank: [...medals, 'Heroic', 'Master', 'Grandmaster'], server: [...regions, 'Brazil', 'India'], role: squad,
  }, '/game-freefire.jpg'),
  game('val', 'Valorant', 'competitive', {
    rank: ['Iron', ...medals, 'Ascendant', 'Immortal', 'Radiant'],
    server: ['Europe', 'North America', 'Asia Pacific', 'Brazil', 'Latin America', 'Korea'],
    role: ['Duelist', 'Initiator', 'Controller', 'Sentinel'], platform: ['PC', 'Console'],
  }, '/game-valorant.jpg'),
  game('lol', 'League of Legends', 'competitive', {
    rank: ['Iron', 'Bronze', 'Silver', 'Gold', 'Platinum', 'Emerald', 'Diamond', 'Master', 'Grandmaster', 'Challenger'],
    server: ['Europe West', 'Europe Nordic & East', 'Middle East', 'Türkiye', 'North America', 'Brazil', 'Korea', 'Oceania', 'Southeast Asia'],
    role: ['Top', 'Jungle', 'Mid', 'ADC', 'Support'],
  }, '/game-lol.svg'),
  game('codm', 'Call of Duty: Mobile', 'competitive', {
    rank: ['Rookie', 'Veteran', 'Elite', 'Pro', 'Master', 'Grand Master', 'Legendary'], role: ['Assault', 'Objective', 'Support', 'Sniper'],
  }, '/game-codm.svg'),
  game('roblox', 'Roblox', 'casual', { platform: ['PC', 'Mobile', 'Xbox', 'PS'] }, '/game-roblox.svg'),
  game('warzone', 'Call of Duty: Warzone', 'competitive', {
    rank: [...medals, 'Crimson', 'Iridescent', 'Top 250'], platform: consolePlatforms, role: squad,
  }),
  game('dota2', 'Dota 2', 'competitive', {
    rank: ['Herald', 'Guardian', 'Crusader', 'Archon', 'Legend', 'Ancient', 'Divine', 'Immortal'],
    role: ['Carry', 'Mid', 'Offlane', 'Soft Support', 'Hard Support'], server: regions,
  }),
  game('cs2', 'Counter-Strike 2', 'competitive', { server: regions, role: [...squad, 'In-game Leader'] }),
  game('mlbb', 'Mobile Legends: Bang Bang', 'competitive', {
    rank: ['Warrior', 'Elite', 'Master', 'Grandmaster', 'Epic', 'Legend', 'Mythic', 'Mythical Honor', 'Mythical Glory', 'Mythical Immortal'],
    role: ['Gold Lane', 'EXP Lane', 'Mid', 'Jungle', 'Roam'],
  }),
  game('hok', 'Honor of Kings', 'competitive', {
    rank: [...medals, 'Master', 'Grandmaster'], role: ['Clash Lane', 'Jungle', 'Mid', 'Farm Lane', 'Roam'],
  }),
  game('apex', 'Apex Legends', 'competitive', { rank: ['Rookie', ...medals, 'Master', 'Apex Predator'], platform: crossPlay }),
  game('fortnite', 'Fortnite', 'competitive', { rank: [...medals, 'Elite', 'Champion', 'Unreal'], platform: allPlatforms }),
  game('ow2', 'Overwatch 2', 'competitive', { rank: [...medals, 'Master', 'Grandmaster', 'Champion'], role: ['Tank', 'Damage', 'Support'], platform: crossPlay }),
  game('r6', 'Rainbow Six Siege', 'competitive', {
    rank: ['Copper', 'Bronze', 'Silver', 'Gold', 'Platinum', 'Emerald', 'Diamond', 'Champion'], platform: consolePlatforms,
  }),
  game('rivals', 'Marvel Rivals', 'competitive', {
    rank: [...medals, 'Grandmaster', 'Celestial', 'Eternity', 'One Above All'], role: ['Vanguard', 'Duelist', 'Strategist'], platform: consolePlatforms,
  }),
  game('delta', 'Delta Force', 'competitive', { platform: [...consolePlatforms, 'Mobile'], role: squad }),
  game('efootball', 'eFootball', 'sports', { platform: [...consolePlatforms, 'Mobile'] }),
  game('rocket', 'Rocket League', 'sports', { rank: [...medals, 'Champion', 'Grand Champion', 'Supersonic Legend'], platform: crossPlay }),
  game('minecraft', 'Minecraft', 'casual', { platform: allPlatforms }),
  game('gta', 'GTA V / GTA Online', 'casual', { platform: consolePlatforms }),
  game('fallguys', 'Fall Guys', 'casual', { platform: allPlatforms }),
  game('stumble', 'Stumble Guys', 'casual', { platform: allPlatforms }),
  game('amongus', 'Among Us', 'casual', { platform: allPlatforms }),
  game('genshin', 'Genshin Impact', 'casual', { server: ['America', 'Europe', 'Asia', 'TW/HK/MO'], platform: [...consolePlatforms, 'Mobile'] }),
  game('coc', 'Clash of Clans', 'strategy', { platform: ['Mobile', 'PC'] }),
  game('cr', 'Clash Royale', 'strategy', { platform: ['Mobile', 'PC'] }),
  game('brawl', 'Brawl Stars', 'strategy', {}),
  game('pool', '8 Ball Pool', 'strategy', { platform: ['Mobile', 'PC'] }),
  game('ludo', 'Yalla Ludo', 'strategy', {}),
  game('jawaker', 'Jawaker (Baloot, Trix)', 'strategy', { platform: ['Mobile', 'PC'] }),
]);

const key = (value: string) => value.trim().toLowerCase();
const accepted = new Map<string, Game>();
for (const game of GAME_CATALOG) {
  accepted.set(key(game.id), game);
  accepted.set(key(game.name), game);
}
for (const name of ['EA FC', 'EA Sports FC', 'FC Mobile', 'EA FC 24', 'EA FC 25', 'EA FC 26']) accepted.set(key(name), accepted.get('fc')!);
const legacy = new Map([['league pro', 'lol'], ['tactical duo', 'val']]);

/** Valid new submissions: canonical IDs/names and actual known title variants only. */
export function findCatalogGame(value: string | null | undefined) {
  return typeof value === 'string' ? accepted.get(key(value)) : undefined;
}

/** Read-only compatibility: ambiguous historic labels stay unresolved for admin review. */
export function resolveStoredGame(value: string | null | undefined) {
  if (typeof value !== 'string') return undefined;
  return findCatalogGame(value) ?? findCatalogGame(legacy.get(key(value)));
}

export function sameGame(left: string | null | undefined, right: string | null | undefined) {
  const a = resolveStoredGame(left);
  const b = resolveStoredGame(right);
  return Boolean(a && b && a.id === b.id);
}

export function validOptions(game: Game, data: Partial<Playlink>) {
  return Object.fromEntries(gameFields.flatMap((field): [string, string][] => {
    const value = data[field];
    if (field === 'style') {
      // Free text for every game; a value over the limit is dropped, never truncated.
      const style = typeof value === 'string' ? cleanPlayStyle(value) : '';
      return style && playStyleLength(style) <= playStyleLimit ? [[field, style]] : [];
    }
    return value && game.options?.[field]?.includes(value) ? [[field, value]] : [];
  })) as Partial<Record<typeof gameFields[number], string>>;
}

/** A projection only. Keep historic owner data intact until explicit save. */
export function publicPlaylinks(links: Playlink[] = []): Playlink[] {
  return links.flatMap(link => {
    const game = findCatalogGame(link.id);
    if (!game || typeof link.nickname !== 'string' || !link.nickname.trim()) return [];
    return [{ id: game.id, gameName: game.name, posterUrl: game.imageUrl, nickname: link.nickname, ...validOptions(game, link) }];
  });
}
