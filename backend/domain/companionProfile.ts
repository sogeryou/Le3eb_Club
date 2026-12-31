import { createHash } from 'node:crypto';
import type { Game } from '../../shared/types.js';
import { gameFields } from '../../shared/gameOptions.js';
import { findCatalogGame, resolveStoredGame, validOptions } from '../../shared/games.js';
import type { Region } from '../../shared/regions.js';
import { normalizeServiceUnit, parseServiceUnit, type ServiceUnit } from '../../shared/serviceUnits.js';
import {
  PLAYER_COVER_INTRO_MAX,
  PLAYER_DEFAULT_MAX_SERVICES_PER_GAME,
  type PlayerCenterAction,
  type PlayerCenterEntry,
  type PlayerEligibilityStatus,
  type PlayerGameFieldPolicy,
  type PlayerGamePolicy,
  type PlayerGameSummary,
  type PlayerServiceItem,
} from '../../shared/playerApplications.js';
import { companionRegion } from './regionScope.js';
import type {
  CompanionEntity,
  CompanionGameEntity,
  CompanionServiceEntity,
  GameServicePolicyEntity,
  GameUnitPriceRangeConfig,
  PersistedState,
  UserEntity,
} from './types.js';

export const DEFAULT_GAME_POLICY_VERSION = 'pol_v1';
export const DEFAULT_UNIT_MIN_COINS = 5;
export const DEFAULT_UNIT_MAX_COINS = 60;

export const DEFAULT_PRICE_RANGES: readonly GameUnitPriceRangeConfig[] = Object.freeze([
  { unit: 'hour', minCoins: DEFAULT_UNIT_MIN_COINS, maxCoins: DEFAULT_UNIT_MAX_COINS, enabled: true },
  { unit: 'match', minCoins: DEFAULT_UNIT_MIN_COINS, maxCoins: DEFAULT_UNIT_MAX_COINS, enabled: true },
]);

export function resolveGameIdForStorage(gameName: string): { gameId: string; gameName: string; catalogGame?: Game } {
  const catalogGame = resolveStoredGame(gameName);
  if (catalogGame) {
    return { gameId: catalogGame.id, gameName: catalogGame.name, catalogGame };
  }
  const normalized = gameName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  const slug = normalized || createHash('sha256').update(gameName).digest('hex').slice(0, 8);
  return { gameId: `legacy:${slug}`, gameName };
}

export function deterministicCompanionGameId(companionId: string, gameId: string): string {
  return `cg_${companionId}_${gameId}`;
}

function defaultFieldsForGame(game: Game): PlayerGameFieldPolicy[] {
  const result: PlayerGameFieldPolicy[] = [];
  for (const field of gameFields) {
    if (field === 'style') {
      result.push({
        field,
        visible: true,
        required: false,
        ...(game.options?.style ? { options: [...game.options.style] } : {}),
      });
      continue;
    }
    const choices = game.options?.[field];
    const visible = Boolean(choices && choices.length > 0);
    const required =
      visible && (field === 'rank' || field === 'server' || (field === 'platform' && !game.options?.rank));
    result.push({
      field,
      visible,
      required,
      ...(choices ? { options: [...choices] } : {}),
    });
  }
  return result;
}

export function resolveGamePolicy(
  gameId: string,
  region: Region,
  policies: GameServicePolicyEntity[] = [],
  usedServiceCount = 0,
): PlayerGamePolicy | null {
  const game = findCatalogGame(gameId);
  if (!game) return null;
  const override = policies.find(item => item.gameId === game.id);
  const priceRanges = (override?.priceRanges?.length ? override.priceRanges : DEFAULT_PRICE_RANGES).map(range => ({
    unit: range.unit,
    minCoins: range.minCoins,
    maxCoins: range.maxCoins,
    enabled: range.enabled,
  }));
  const maxServicesPerGame = override?.maxServicesPerGame ?? PLAYER_DEFAULT_MAX_SERVICES_PER_GAME;
  return {
    gameId: game.id,
    gameName: game.name,
    region,
    policyVersion: override?.policyVersion ?? DEFAULT_GAME_POLICY_VERSION,
    enabled: override?.enabled ?? true,
    fields: defaultFieldsForGame(game),
    screenshotRequired: override?.screenshotRequired ?? game.group === 'competitive',
    // Owner decision: the greeting stays optional. A submit enforces this flag if it is ever turned on.
    voiceGreetingRequired: false,
    allowedUnits: priceRanges.filter(range => range.enabled).map(range => range.unit),
    priceRanges,
    maxServicesPerGame,
    usedServiceCount,
    remainingServiceSlots: Math.max(0, maxServicesPerGame - usedServiceCount),
  };
}

export type ServicePolicyValidationResult = {
  ok: boolean;
  field?: 'gameId' | 'unit' | 'unitPrice';
  message?: string;
  details?: Record<string, unknown>;
};

export function validateServicePriceAgainstPolicy(
  policy: PlayerGamePolicy,
  unit: ServiceUnit,
  unitPrice: number,
): ServicePolicyValidationResult {
  if (!policy.enabled) {
    return { ok: false, field: 'gameId', message: 'This game is currently unavailable for services' };
  }
  const range = policy.priceRanges.find(item => item.unit === unit);
  if (!range || !range.enabled) {
    return {
      ok: false,
      field: 'unit',
      message: `Pricing unit "${unit}" is not enabled for ${policy.gameName}`,
      details: { allowedUnits: policy.allowedUnits },
    };
  }
  if (!Number.isFinite(unitPrice) || unitPrice < range.minCoins || unitPrice > range.maxCoins) {
    return {
      ok: false,
      field: 'unitPrice',
      message: `Price must be between ${range.minCoins} and ${range.maxCoins} Coins per ${unit}`,
      details: { minCoins: range.minCoins, maxCoins: range.maxCoins, unit },
    };
  }
  return { ok: true };
}

function mapLegacyCompanionStatus(status: CompanionEntity['status']): CompanionGameEntity['status'] {
  if (status === 'APPROVED') return 'APPROVED';
  if (status === 'REJECTED') return 'REJECTED';
  return 'PENDING_REVIEW';
}

function allocateUniqueServiceId(
  preferred: string,
  companionId: string,
  usedIds: Set<string>,
  fallbackSuffix: string,
): string {
  if (!usedIds.has(preferred)) {
    usedIds.add(preferred);
    return preferred;
  }
  const scoped = `${companionId}:${preferred}`;
  if (!usedIds.has(scoped)) {
    usedIds.add(scoped);
    return scoped;
  }
  let attempt = 1;
  while (usedIds.has(`${companionId}:${fallbackSuffix}_${attempt}`)) {
    attempt += 1;
  }
  const unique = `${companionId}:${fallbackSuffix}_${attempt}`;
  usedIds.add(unique);
  return unique;
}

function createCompanionGameFromLegacy(
  companion: CompanionEntity,
  user: UserEntity | undefined,
): CompanionGameEntity {
  const { gameId, gameName, catalogGame } = resolveGameIdForStorage(companion.gameName);
  const link = catalogGame ? user?.playlinks?.find(row => row.id === catalogGame.id) : undefined;
  const opts = catalogGame && link ? validOptions(catalogGame, link) : {};
  const status = mapLegacyCompanionStatus(companion.status);
  const gameAccountId = link?.nickname?.trim() || undefined;
  const intro = companion.intro ?? '';
  return {
    id: deterministicCompanionGameId(companion.id, gameId),
    companionId: companion.id,
    userId: companion.userId,
    gameId,
    gameName,
    status,
    approvedProfileVersion: status === 'APPROVED' ? 1 : 0,
    ...(gameAccountId ? { gameAccountId } : {}),
    ...(opts.rank ? { rank: opts.rank } : {}),
    ...(opts.role ? { role: opts.role } : {}),
    ...(opts.server ? { server: opts.server } : {}),
    ...(opts.platform ? { platform: opts.platform } : {}),
    ...(opts.style ? { style: opts.style } : {}),
    introduction: intro,
    coverIntro: intro.trim().slice(0, PLAYER_COVER_INTRO_MAX),
    ...(status === 'REJECTED' && companion.rejectionReason ? { latestRejectionReason: companion.rejectionReason } : {}),
    createdAt: companion.createdAt,
    updatedAt: companion.updatedAt,
  };
}

function createServicesFromLegacyCompanion(
  companion: CompanionEntity,
  game: CompanionGameEntity,
  usedIds: Set<string>,
): CompanionServiceEntity[] {
  if (Array.isArray(companion.services) && companion.services.length > 0) {
    return companion.services.map((svc, index) => {
      const id = allocateUniqueServiceId(svc.id, companion.id, usedIds, `svc_${index}`);
      return {
        id,
        companionId: companion.id,
        companionGameId: game.id,
        userId: companion.userId,
        gameId: game.gameId,
        name: svc.name,
        description: companion.intro ?? '',
        unit: normalizeServiceUnit(svc.unit),
        unitPrice: svc.unitPrice,
        listed: true,
        legacyServiceId: svc.id,
        createdAt: companion.createdAt,
        updatedAt: companion.updatedAt,
      };
    });
  }
  const id = allocateUniqueServiceId(companion.id, companion.id, usedIds, 'default');
  return [
    {
      id,
      companionId: companion.id,
      companionGameId: game.id,
      userId: companion.userId,
      gameId: game.gameId,
      name: game.gameName,
      description: companion.intro ?? '',
      unit: normalizeServiceUnit(companion.serviceUnit),
      unitPrice: companion.hourlyRate,
      listed: true,
      createdAt: companion.createdAt,
      updatedAt: companion.updatedAt,
    },
  ];
}

/**
 * Lossless, idempotent v16 -> v17 migration that splits each legacy Companion row
 * into Companion (identity) -> CompanionGame (per-game profile) -> CompanionService (per-game services).
 * Historical orders and reviews are NEVER modified.
 */
export function migrateCompanionProfilesToV17(state: PersistedState): void {
  if (!Array.isArray(state.companionGames)) state.companionGames = [];
  if (!Array.isArray(state.companionServices)) state.companionServices = [];
  if (!Array.isArray(state.gamePolicies)) state.gamePolicies = [];
  if (!Array.isArray(state.playerIdempotencyRecords)) state.playerIdempotencyRecords = [];

  const usersById = new Map(state.users.map(user => [user.id, user]));
  const usedServiceIds = new Set(state.companionServices.map(svc => svc.id));

  for (const companion of state.companions) {
    // v16 has no approval timestamp. Preserve the identity row exactly so a
    // strict import can add the split rows to an existing PostgreSQL mirror.
    const existingGames = state.companionGames.filter(row => row.companionId === companion.id);
    if (existingGames.length > 0) {
      // Ensure every existing migrated game that has zero services at all (not even deleted) gets backfilled if legacy data was partial.
      const hasAnyServices = state.companionServices.some(svc => svc.companionId === companion.id);
      if (!hasAnyServices) {
        const primary = existingGames.find(g => g.status !== 'REMOVED') ?? existingGames[0];
        if (primary) {
          state.companionServices.push(...createServicesFromLegacyCompanion(companion, primary, usedServiceIds));
        }
      }
      continue;
    }

    const user = usersById.get(companion.userId);
    const game = createCompanionGameFromLegacy(companion, user);
    state.companionGames.push(game);
    state.companionServices.push(...createServicesFromLegacyCompanion(companion, game, usedServiceIds));
  }
}

/**
 * Safe startup reconciliation for v17 snapshots:
 * 1. Backfills any companion missing its split CompanionGame / CompanionService (e.g. hand-crafted seed/fixtures).
 * 2. Detects direct on-disk edits to legacy `companion.services` on single-game companions (e.g. legacy regression fixtures)
 *    and re-syncs the primary game's services without touching multi-game records or historical orders.
 */
export function reconcileLegacyCompanions(state: PersistedState): void {
  migrateCompanionProfilesToV17(state);

  const games = state.companionGames!;
  const services = state.companionServices!;

  for (const companion of state.companions) {
    if (!Array.isArray(companion.services) || companion.services.length === 0) continue;
    const companionGames = games.filter(g => g.companionId === companion.id && g.status !== 'REMOVED');
    if (companionGames.length !== 1) continue;
    const primaryGame = companionGames[0];
    const active = services.filter(s => s.companionGameId === primaryGame.id && s.deletedAt === undefined);
    const legacyList = companion.services;
    const matchesCurrent =
      active.length === legacyList.length &&
      legacyList.every((legacySvc, index) => {
        const current = active[index];
        return (
          current &&
          (current.legacyServiceId === legacySvc.id || current.id === legacySvc.id) &&
          current.name === legacySvc.name &&
          current.unitPrice === legacySvc.unitPrice &&
          current.unit === normalizeServiceUnit(legacySvc.unit)
        );
      });
    if (matchesCurrent) continue;

    // Legacy `companion.services` was edited externally (or carried pre-normalization units like '小时'/'局'): resync primary game services.
    for (let i = services.length - 1; i >= 0; i -= 1) {
      if (services[i].companionGameId === primaryGame.id && services[i].deletedAt === undefined) {
        services.splice(i, 1);
      }
    }
    const usedIds = new Set(services.map(s => s.id));
    services.push(...createServicesFromLegacyCompanion(companion, primaryGame, usedIds));
  }
}

export type CompanionSplitInvariantResult = {
  ok: boolean;
  errors: string[];
};

export function verifyCompanionSplitInvariants(
  state: Pick<PersistedState, 'users' | 'companions' | 'companionGames' | 'companionServices'>,
  options?: { requireBackfill?: boolean },
): CompanionSplitInvariantResult {
  const errors: string[] = [];
  const companionsById = new Map(state.companions.map(c => [c.id, c]));
  const games = state.companionGames ?? [];
  const services = state.companionServices ?? [];
  const gamesById = new Map<string, CompanionGameEntity>();
  const activeGameKeys = new Set<string>();

  for (const game of games) {
    if (gamesById.has(game.id)) {
      errors.push(`Duplicate companionGame id: ${game.id}`);
      continue;
    }
    gamesById.set(game.id, game);
    const companion = companionsById.get(game.companionId);
    if (!companion) {
      errors.push(`CompanionGame ${game.id} references missing companion ${game.companionId}`);
    } else if (companion.userId !== game.userId) {
      errors.push(`CompanionGame ${game.id} userId mismatch`);
    }
    if (game.status !== 'REMOVED') {
      const key = `${game.companionId}::${game.gameId}`;
      if (activeGameKeys.has(key)) {
        errors.push(`Duplicate active companionGame for ${key}`);
      }
      activeGameKeys.add(key);
    }
  }

  if (options?.requireBackfill) {
    for (const companion of state.companions) {
      const hasGame = games.some(g => g.companionId === companion.id);
      if (!hasGame) {
        errors.push(`Companion ${companion.id} has no CompanionGame row`);
      }
    }
  }

  const seenServices = new Set<string>();
  for (const service of services) {
    if (seenServices.has(service.id)) {
      errors.push(`Duplicate companionService id: ${service.id}`);
      continue;
    }
    seenServices.add(service.id);
    const companion = companionsById.get(service.companionId);
    const game = gamesById.get(service.companionGameId);
    if (!companion) {
      errors.push(`CompanionService ${service.id} references missing companion ${service.companionId}`);
    }
    if (!game) {
      errors.push(`CompanionService ${service.id} references missing companionGame ${service.companionGameId}`);
    } else {
      if (game.companionId !== service.companionId) {
        errors.push(`CompanionService ${service.id} companionId mismatch with game`);
      }
      if (game.userId !== service.userId) {
        errors.push(`CompanionService ${service.id} userId mismatch with game`);
      }
      if (game.gameId !== service.gameId) {
        errors.push(`CompanionService ${service.id} gameId mismatch with game`);
      }
    }
    if (parseServiceUnit(service.unit) === null) {
      errors.push(`CompanionService ${service.id} has invalid unit: ${String(service.unit)}`);
    }
    if (!Number.isFinite(service.unitPrice) || service.unitPrice <= 0) {
      errors.push(`CompanionService ${service.id} has non-positive unitPrice`);
    }
  }

  return { ok: errors.length === 0, errors };
}

export function activeCompanionGames(games: CompanionGameEntity[], companionId: string): CompanionGameEntity[] {
  return games.filter(g => g.companionId === companionId && g.status !== 'REMOVED');
}

export function approvedCompanionGames(games: CompanionGameEntity[], companionId: string): CompanionGameEntity[] {
  return games.filter(g => g.companionId === companionId && g.status === 'APPROVED');
}

/** Resolve only within one player. A retired canonical id must never select another game by alias. */
export function resolveOwnedService(services: CompanionServiceEntity[], companion: Pick<CompanionEntity, 'id' | 'userId'>, id: string) {
  const own = services.filter(s => s.companionId === companion.id && s.userId === companion.userId);
  const exact = own.find(s => s.id === id);
  if (exact) return exact.deletedAt === undefined ? exact : undefined;
  const aliases = own.filter(s => s.legacyServiceId === id && s.deletedAt === undefined);
  return aliases.length === 1 ? aliases[0] : undefined;
}

export function activeServicesForGame(
  services: CompanionServiceEntity[],
  companionId: string,
  gameId: string,
): CompanionServiceEntity[] {
  return services.filter(s => s.companionId === companionId && s.gameId === gameId && s.deletedAt === undefined);
}

export function activeServicesOnApprovedGames(
  games: CompanionGameEntity[],
  services: CompanionServiceEntity[],
  companionId: string,
): CompanionServiceEntity[] {
  const approved = new Map(approvedCompanionGames(games, companionId).map(g => [g.id, g]));
  return services.filter(s => {
    const parent = approved.get(s.companionGameId);
    return s.companionId === companionId && s.deletedAt === undefined && parent &&
      parent.gameId === s.gameId && parent.userId === s.userId;
  });
}

export function listedServicesOnApprovedGames(
  games: CompanionGameEntity[],
  services: CompanionServiceEntity[],
  companionId: string,
): CompanionServiceEntity[] {
  return activeServicesOnApprovedGames(games, services, companionId).filter(s => s.listed);
}

export function resolvePrimaryCompanionGame(
  companion: CompanionEntity,
  games: CompanionGameEntity[],
): CompanionGameEntity | undefined {
  const own = games.filter(g => g.companionId === companion.id && g.status !== 'REMOVED');
  if (own.length === 0) return undefined;
  const currentGameId = resolveGameIdForStorage(companion.gameName).gameId;
  return (
    own.find(g => g.gameId === currentGameId && g.status === 'APPROVED') ??
    own.find(g => g.status === 'APPROVED') ??
    own.find(g => g.gameId === currentGameId) ??
    own[0]
  );
}

/** Keeps legacy summary fields on Companion aligned with active split services without inventing legacy `services` array when absent. */
export function syncCompanionLegacySummary(
  state: Pick<PersistedState, 'companionGames' | 'companionServices'>,
  companion: CompanionEntity,
  now = Date.now(),
): void {
  const games = state.companionGames ?? [];
  const services = state.companionServices ?? [];
  const primaryGame = resolvePrimaryCompanionGame(companion, games);
  if (!primaryGame) return;

  const gameServices = services.filter(s => s.companionGameId === primaryGame.id && s.deletedAt === undefined);
  const firstListed = gameServices.find(s => s.listed) ?? gameServices[0];
  if (firstListed) {
    companion.hourlyRate = firstListed.unitPrice;
    companion.serviceUnit = firstListed.unit;
  }
  companion.gameName = primaryGame.gameName;
  if (companion.services !== undefined) {
    companion.services = gameServices.map(svc => ({
      id: svc.legacyServiceId ?? svc.id,
      name: svc.name,
      unitPrice: svc.unitPrice,
      unit: svc.unit,
    }));
  }
  companion.updatedAt = now;
}

export function syncLegacyCompanionApply(
  state: Pick<PersistedState, 'companionGames' | 'companionServices'>,
  companion: CompanionEntity,
  user: UserEntity | undefined,
  game: Game,
  intro: string,
  hourlyRate: number,
  serviceUnit: ServiceUnit,
  now: number,
): void {
  const games = state.companionGames!;
  const services = state.companionServices!;
  const ownGames = games.filter(g => g.companionId === companion.id && g.status !== 'REMOVED');
  const link = user?.playlinks?.find(row => row.id === game.id);
  const opts = link ? validOptions(game, link) : {};
  const gameAccountId = link?.nickname?.trim() || undefined;

  let targetGame = ownGames.find(g => g.gameId === game.id);
  if (!targetGame && ownGames.length === 1) {
    // Legacy single-game edit switching game title updates that game record in place.
    targetGame = ownGames[0];
    targetGame.gameId = game.id;
    targetGame.gameName = game.name;
    for (const svc of services) {
      if (svc.companionGameId === targetGame.id) svc.gameId = game.id;
    }
  }
  if (!targetGame) {
    targetGame = {
      id: deterministicCompanionGameId(companion.id, game.id),
      companionId: companion.id,
      userId: companion.userId,
      gameId: game.id,
      gameName: game.name,
      status: 'PENDING_REVIEW',
      approvedProfileVersion: 0,
      ...(gameAccountId ? { gameAccountId } : {}),
      ...(opts.rank ? { rank: opts.rank } : {}),
      ...(opts.role ? { role: opts.role } : {}),
      ...(opts.server ? { server: opts.server } : {}),
      ...(opts.platform ? { platform: opts.platform } : {}),
      ...(opts.style ? { style: opts.style } : {}),
      introduction: intro,
      coverIntro: intro.trim().slice(0, PLAYER_COVER_INTRO_MAX),
      createdAt: companion.createdAt,
      updatedAt: now,
    };
    games.push(targetGame);
  } else {
    targetGame.status = 'PENDING_REVIEW';
    targetGame.introduction = intro;
    targetGame.coverIntro = intro.trim().slice(0, PLAYER_COVER_INTRO_MAX);
    delete targetGame.latestRejectionReason;
    targetGame.updatedAt = now;
  }

  const active = services.filter(s => s.companionGameId === targetGame!.id && s.deletedAt === undefined);
  if (active.length === 0) {
    const usedIds = new Set(services.map(s => s.id));
    const id = allocateUniqueServiceId(companion.id, companion.id, usedIds, 'default');
    services.push({
      id,
      companionId: companion.id,
      companionGameId: targetGame.id,
      userId: companion.userId,
      gameId: targetGame.gameId,
      name: game.name,
      description: intro,
      unit: serviceUnit,
      unitPrice: hourlyRate,
      listed: true,
      createdAt: companion.createdAt,
      updatedAt: now,
    });
  } else {
    active[0].unitPrice = hourlyRate;
    active[0].unit = serviceUnit;
    active[0].description = intro;
    active[0].updatedAt = now;
  }
}

export function syncLegacyCompanionReview(
  state: Pick<PersistedState, 'companionGames'>,
  companion: CompanionEntity,
  action: 'APPROVE' | 'REJECT',
  reason: string | undefined,
  now: number,
): void {
  const games = state.companionGames ?? [];
  const target = resolvePrimaryCompanionGame(companion, games);
  if (!target) return;
  if (action === 'APPROVE') {
    if (target.approvedProfileVersion === 0) companion.firstApprovedAt ??= now;
    target.status = 'APPROVED';
    target.approvedProfileVersion = Math.max(1, target.approvedProfileVersion + 1);
    delete target.latestRejectionReason;
    target.updatedAt = now;
  } else {
    target.status = 'REJECTED';
    if (reason) target.latestRejectionReason = reason;
    target.updatedAt = now;
  }
}

export function syncLegacyCompanionGameResolve(
  state: Pick<PersistedState, 'companionGames' | 'companionServices'>,
  companion: CompanionEntity,
  game: Game,
  now: number,
): void {
  const games = state.companionGames ?? [];
  const services = state.companionServices ?? [];
  const target = resolvePrimaryCompanionGame(companion, games);
  if (!target) return;
  target.gameId = game.id;
  target.gameName = game.name;
  target.status = 'PENDING_REVIEW';
  delete target.latestRejectionReason;
  target.updatedAt = now;
  for (const svc of services) {
    if (svc.companionGameId === target.id) {
      svc.gameId = game.id;
      svc.updatedAt = now;
    }
  }
}

export function syncLegacyCompanionOperatorPatch(
  state: Pick<PersistedState, 'companionGames' | 'companionServices'>,
  companion: CompanionEntity,
  hourlyRate: number | undefined,
  patchedServices: Array<{ id: string; name: string; unitPrice: number; unit: ServiceUnit }> | undefined,
  now: number,
): void {
  const games = state.companionGames ?? [];
  const services = state.companionServices ?? [];
  const primaryGame = resolvePrimaryCompanionGame(companion, games);
  if (!primaryGame) return;

  const active = services.filter(s => s.companionGameId === primaryGame.id && s.deletedAt === undefined);
  if (Array.isArray(patchedServices) && patchedServices.length > 0) {
    const usedIds = new Set(services.map(s => s.id));
    const keptIds = new Set<string>();
    for (const incoming of patchedServices) {
      const existing = active.find(s => s.id === incoming.id || s.legacyServiceId === incoming.id);
      if (existing) {
        existing.name = incoming.name;
        existing.unitPrice = incoming.unitPrice;
        existing.unit = incoming.unit;
        existing.listed = true;
        existing.updatedAt = now;
        keptIds.add(existing.id);
      } else {
        const id = allocateUniqueServiceId(incoming.id, companion.id, usedIds, 'op');
        services.push({
          id,
          companionId: companion.id,
          companionGameId: primaryGame.id,
          userId: companion.userId,
          gameId: primaryGame.gameId,
          name: incoming.name,
          description: primaryGame.introduction,
          unit: incoming.unit,
          unitPrice: incoming.unitPrice,
          listed: true,
          legacyServiceId: incoming.id,
          createdAt: now,
          updatedAt: now,
        });
        keptIds.add(id);
      }
    }
    for (const prev of active) {
      if (!keptIds.has(prev.id)) {
        prev.deletedAt = now;
        prev.listed = false;
        prev.updatedAt = now;
      }
    }
  } else if (typeof hourlyRate === 'number' && hourlyRate > 0 && active.length > 0) {
    active[0].unitPrice = hourlyRate;
    active[0].updatedAt = now;
  }
}

export function toPlayerServiceItem(service: CompanionServiceEntity): PlayerServiceItem {
  return {
    serviceId: service.id,
    playerId: service.companionId,
    gameId: service.gameId,
    name: service.name,
    description: service.description,
    unit: service.unit,
    unitPrice: service.unitPrice,
    listed: service.listed,
    deletedAt: service.deletedAt ?? null,
    createdAt: service.createdAt,
    updatedAt: service.updatedAt,
  };
}

export function buildPlayerGameSummaries(
  state: Pick<PersistedState, 'companionGames' | 'companionServices' | 'gamePolicies'>,
  companionId: string,
  region: Region,
): PlayerGameSummary[] {
  const games = (state.companionGames ?? []).filter(g => g.companionId === companionId && g.status !== 'REMOVED');
  const services = state.companionServices ?? [];
  const policies = state.gamePolicies ?? [];
  return games.map(game => {
    const gameServices = services.filter(s => s.companionGameId === game.id && s.deletedAt === undefined);
    const policy = resolveGamePolicy(game.gameId, region, policies, gameServices.length);
    return {
      playerGameId: game.id,
      playerId: game.companionId,
      gameId: game.gameId,
      gameName: game.gameName,
      status: game.status,
      approvedProfileVersion: game.approvedProfileVersion,
      pendingApplicationId: game.pendingApplicationId ?? null,
      pendingApplicationVersion: game.pendingApplicationVersion ?? null,
      latestRejectionReason: game.latestRejectionReason ?? null,
      coverUrl: game.coverUrl ?? null,
      coverIntro: game.coverIntro,
      services: gameServices.map(toPlayerServiceItem),
      maxServicesPerGame: policy?.maxServicesPerGame ?? PLAYER_DEFAULT_MAX_SERVICES_PER_GAME,
    };
  });
}

export type PlayerOnlineCheckResult = { ok: boolean; reason?: string };

export function canPlayerGoOnline(
  state: Pick<PersistedState, 'companionGames' | 'companionServices'>,
  user: UserEntity | undefined,
  companion: CompanionEntity | undefined,
): PlayerOnlineCheckResult {
  if (!user || user.deletion || user.accountStatus === 'FROZEN') {
    return { ok: false, reason: 'Account is not active' };
  }
  if (user.banModules?.ACCEPT_ORDER) {
    return { ok: false, reason: 'Order acceptance is restricted on this account' };
  }
  if (!companion || companion.status !== 'APPROVED') {
    return { ok: false, reason: 'Player qualification is not approved' };
  }
  if (companion.suspended) {
    return { ok: false, reason: companion.suspendedReason || 'Player qualification is suspended' };
  }
  const region = companionRegion(companion, user);
  if (!region) {
    return { ok: false, reason: 'Account region is required before going online' };
  }
  const listed = listedServicesOnApprovedGames(state.companionGames ?? [], state.companionServices ?? [], companion.id);
  if (listed.length === 0) {
    return { ok: false, reason: 'At least one listed service on an approved game is required to go online' };
  }
  return { ok: true };
}

export function buildPlayerCenterEntry(
  state: Pick<PersistedState, 'users' | 'companions' | 'companionGames' | 'companionServices' | 'playerApplications' | 'playerDrafts'>,
  userId: string,
): PlayerCenterEntry {
  const user = state.users.find(u => u.id === userId);
  const companion = state.companions.find(c => c.userId === userId);
  const region = companion ? companionRegion(companion, user) ?? null : user?.region ?? null;
  const games = state.companionGames ?? [];
  const services = state.companionServices ?? [];

  if (!companion || companion.status === 'REJECTED') {
    const latest = state.playerApplications?.find(r => r.userId === userId && r.form.type === 'FIRST_PLAYER');
    const draft = state.playerDrafts?.filter(d => d.userId === userId && d.form.type === 'FIRST_PLAYER')
      .sort((a, b) => b.savedAt - a.savedAt)[0];
    const waiting = latest?.status === 'PENDING_REVIEW';
    const restoredRejection = latest?.status === 'REJECTED' && latest.draftId === draft?.draftId &&
      latest.version === draft?.version;
    const editing = draft && !waiting && !restoredRejection && (!latest || draft.savedAt >= (latest.decision?.decidedAt ?? latest.submittedAt));
    if (editing || waiting || latest?.status === 'REJECTED') {
      return {
        eligibilityStatus: editing ? 'DRAFT' : waiting ? 'FIRST_PENDING' : 'FIRST_REJECTED',
        playerId: null, region, workStatus: null, approvedGameCount: 0, listedServiceCount: 0,
        firstApplication: editing ? {
          applicationId: draft.draftId, version: draft.version, status: 'DRAFT', gameId: draft.form.gameId,
          gameName: findCatalogGame(draft.form.gameId)?.name ?? draft.form.gameId, submittedAt: null,
        } : {
          applicationId: latest!.id, version: latest!.version, status: latest!.status, gameId: latest!.form.gameId,
          gameName: latest!.gameName, submittedAt: latest!.submittedAt, decision: latest!.decision ?? null,
        },
        allowedActions: [editing ? 'CONTINUE_DRAFT' : waiting ? 'WITHDRAW_FIRST_APPLICATION' : 'RESUBMIT_FIRST_APPLICATION'],
        blockedReason: null,
      };
    }
  }
  if (!companion) {
    return {
      eligibilityStatus: 'NOT_APPLIED',
      playerId: null,
      region,
      workStatus: null,
      approvedGameCount: 0,
      listedServiceCount: 0,
      firstApplication: null,
      allowedActions: region ? ['START_FIRST_APPLICATION'] : [],
      blockedReason: region ? null : 'Account region is required to apply as a player',
    };
  }

  const approvedGames = approvedCompanionGames(games, companion.id);
  const listedServices = listedServicesOnApprovedGames(games, services, companion.id);
  const primaryGame = resolvePrimaryCompanionGame(companion, games);

  let eligibilityStatus: PlayerEligibilityStatus;
  if (companion.suspended) {
    eligibilityStatus = 'SUSPENDED';
  } else if (companion.status === 'APPROVED') {
    eligibilityStatus = 'APPROVED';
  } else if (companion.status === 'REJECTED') {
    eligibilityStatus = 'FIRST_REJECTED';
  } else {
    eligibilityStatus = 'FIRST_PENDING';
  }

  const allowedActions: PlayerCenterAction[] = [];
  let blockedReason: string | null = null;

  if (eligibilityStatus === 'FIRST_PENDING') {
    allowedActions.push('WITHDRAW_FIRST_APPLICATION');
  } else if (eligibilityStatus === 'FIRST_REJECTED') {
    allowedActions.push('RESUBMIT_FIRST_APPLICATION');
  } else if (eligibilityStatus === 'SUSPENDED') {
    blockedReason = companion.suspendedReason || 'Player qualification is suspended';
  } else if (eligibilityStatus === 'APPROVED') {
    allowedActions.push('ADD_GAME', 'SET_BUSY', 'SET_OFFLINE');
    const onlineCheck = canPlayerGoOnline(state, user, companion);
    if (onlineCheck.ok) {
      allowedActions.push('SET_ONLINE');
    } else {
      blockedReason = onlineCheck.reason ?? null;
    }
  }

  const firstApplication =
    eligibilityStatus === 'FIRST_PENDING' || eligibilityStatus === 'FIRST_REJECTED'
      ? {
          applicationId: primaryGame?.pendingApplicationId ?? companion.id,
          version: primaryGame?.pendingApplicationVersion ?? 1,
          status: (eligibilityStatus === 'FIRST_PENDING' ? 'PENDING_REVIEW' : 'REJECTED') as
            | 'PENDING_REVIEW'
            | 'REJECTED',
          gameId: primaryGame?.gameId ?? resolveGameIdForStorage(companion.gameName).gameId,
          gameName: primaryGame?.gameName ?? companion.gameName,
          submittedAt: companion.updatedAt ?? companion.createdAt,
          decision:
            eligibilityStatus === 'FIRST_REJECTED' && companion.rejectionReason
              ? {
                  action: 'REJECT' as const,
                  source: 'PLATFORM' as const,
                  reason: companion.rejectionReason,
                  decidedAt: companion.updatedAt,
                }
              : null,
        }
      : null;

  return {
    eligibilityStatus,
    playerId: eligibilityStatus === 'APPROVED' || eligibilityStatus === 'SUSPENDED' ? companion.id : null,
    region,
    workStatus: eligibilityStatus === 'APPROVED' || eligibilityStatus === 'SUSPENDED' ? companion.availability : null,
    approvedGameCount: approvedGames.length,
    listedServiceCount: listedServices.length,
    firstApplication,
    allowedActions,
    blockedReason,
  };
}
