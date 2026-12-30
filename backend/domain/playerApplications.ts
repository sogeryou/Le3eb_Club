import { randomUUID } from 'node:crypto';
import {
  PLAYER_APPLICATION_ERROR_CODES as E,
  type PlayerApplicationDecisionRecord, type PlayerApplicationSubmitInput,
  type PlayerDraftSaveInput, type PlayerSubmittedApplicationStatus,
  type PlayerReviewSource, type PlayerGamePolicy,
} from '../../shared/playerApplications.js';
import type { Region } from '../../shared/regions.js';
import type { AppContext } from '../app/context.js';
import { resolvePrimaryCompanionGame, validateServicePriceAgainstPolicy } from './companionProfile.js';

export type DraftRow = {
  id: string;
  userId: string;
  draftId: string;
  version: number;
  savedAt: number;
  form: PlayerDraftSaveInput;
};

export type ApplicationRow = {
  id: string;
  userId: string;
  version: number;
  status: PlayerSubmittedApplicationStatus;
  gameName: string;
  region: Region;
  submittedAt: number;
  membershipId?: string;
  agencyId?: string;
  form: PlayerApplicationSubmitInput;
  decision?: PlayerApplicationDecisionRecord;
  reviewerId?: string;
  draftId?: string;
};

export function reviewSource(ctx: AppContext, actorId: string, row: ApplicationRow): PlayerReviewSource | undefined {
  const actor = ctx.getUserById(actorId);
  if (!actor || actor.deletion || actor.accountStatus === 'FROZEN' || actorId === row.userId) return;
  if (actor.role === 'ADMIN' && (actor.adminRoleTemplate === 'SUPER_ADMIN' || actor.adminRoleTemplate === 'CONTENT_ADMIN') && actor.permissions?.includes('COMPANION_REVIEW')) return 'PLATFORM';
  if (ownsApplication(ctx, actorId, row)) return 'OWNER';
}

export function ownsApplication(ctx: AppContext, actorId: string, row: ApplicationRow) {
  const current = ctx.playerMembership?.(row.userId);
  return !!current && current.ownerId === actorId && current.membershipId === row.membershipId &&
    current.agencyId === row.agencyId && actorId !== row.userId;
}

export function transitionConflict(row: ApplicationRow, expected: number) {
  if (row.decision) return E.ALREADY_DECIDED;
  if (row.status !== 'PENDING_REVIEW') return E.NOT_PENDING;
  if (row.version !== expected) return E.VERSION_CONFLICT;
}

export function qualificationConflict(ctx: AppContext, userId: string, form: PlayerDraftSaveInput | PlayerApplicationSubmitInput) {
  const player = ctx.companions.find(c => c.userId === userId);
  if (player?.suspended) return E.SUSPENDED;
  if (player && ['PENDING', 'PENDING_REVIEW'].includes(player.status)) return E.FIRST_APPLICATION_PENDING;
  if (form.type === 'FIRST_PLAYER') {
    if (player?.status === 'APPROVED') return E.GAME_ALREADY_APPROVED;
    return;
  }
  if (player?.status !== 'APPROVED') return E.VALIDATION_FAILED;
  const approved = ctx.companionGames.some(g => g.companionId === player.id && g.gameId === form.gameId && g.status === 'APPROVED');
  if (form.type === 'ADD_GAME' && approved) return E.GAME_ALREADY_APPROVED;
  if (form.type === 'EDIT_GAME_PROFILE' && !approved) return E.GAME_NOT_FOUND;
}

export function validateForm(form: PlayerApplicationSubmitInput, policy: PlayerGamePolicy) {
  if (form.policyVersion !== policy.policyVersion || !policy.enabled) return { code: E.POLICY_VERSION_STALE };
  for (const rule of policy.fields) {
    const value = form.gameDetails[rule.field];
    if ((rule.required && !value) || (value && (!rule.visible ||
      (rule.field !== 'style' && rule.options && !rule.options.includes(value))))) {
      return { code: E.VALIDATION_FAILED, field: rule.field };
    }
  }
  if (policy.screenshotRequired && !form.gameDetails.screenshotKeys?.length) {
    return { code: E.VALIDATION_FAILED, field: 'screenshot' };
  }
  if ((form.services?.length ?? 0) > policy.maxServicesPerGame) return { code: E.SERVICE_LIMIT_REACHED, field: 'services' };
  for (const item of form.services ?? []) {
    const result = validateServicePriceAgainstPolicy(policy, item.unit, item.unitPrice);
    if (!result.ok) return { code: E.VALIDATION_FAILED, field: result.field, message: result.message };
  }
}

export const coverPath = (key: string) => '/api/player/covers/' + encodeURIComponent(key);

// Called only after the final synchronous authorization, status and policy checks.
// Pending forms live outside bookable games. An edit never writes service fields.
export function publish(ctx: AppContext, row: ApplicationRow, now: number) {
  const { userId, region, form, gameName } = row;
  const { gameId, gameDetails: d, presentation: p } = form;
  let player = ctx.companions.find(c => c.userId === userId);
  if (form.type === 'FIRST_PLAYER') {
    const service = form.services![0];
    if (player) {
      // A previously rejected legacy application has no live qualification.
      for (const game of ctx.companionGames.filter(g => g.companionId === player!.id)) {
        game.status = 'REMOVED';
        game.removedAt = now;
      }
      for (const old of ctx.companionServices.filter(s => s.companionId === player!.id)) {
        old.listed = false;
        old.deletedAt ??= now;
      }
    }
    const approved = {
      id: player?.id ?? randomUUID(), userId, region, serviceLanguage: region, gameName,
      intro: d.introduction, hourlyRate: service.unitPrice, serviceUnit: service.unit,
      status: 'APPROVED' as const, availability: 'OFFLINE' as const, firstApprovedAt: now,
      createdAt: player?.createdAt ?? now, updatedAt: now,
    };
    if (player) {
      Object.assign(player, approved);
      delete player.rejectionReason;
      delete player.services;
    } else {
      player = approved;
      ctx.companions.push(player);
    }
    const user = ctx.getUserById(userId)!;
    if (user.role === 'USER') user.role = 'PLAYER';
  }
  const companionId = player!.id;
  let game = ctx.companionGames.find(g => g.companionId === companionId && g.gameId === gameId && g.status === 'APPROVED');
  if (!game) {
    game = {
      id: randomUUID(), userId, companionId, gameId, gameName, status: 'APPROVED', approvedProfileVersion: 0,
      introduction: d.introduction, coverIntro: p.coverIntro, createdAt: now, updatedAt: now,
    };
    ctx.companionGames.push(game);
    for (const service of form.services!) {
      ctx.companionServices.push({ name: service.name, description: service.description, unit: service.unit,
        unitPrice: service.unitPrice, id: randomUUID(), companionId, companionGameId: game.id,
        userId, gameId, listed: true, createdAt: now, updatedAt: now });
    }
  }
  for (const field of ['gameAccountId', 'rank', 'role', 'server', 'platform', 'style'] as const) {
    game[field] = d[field] ?? undefined;
  }
  game.introduction = d.introduction;
  game.coverImageKey = p.coverImageKey!;
  game.coverUrl = coverPath(p.coverImageKey!);
  game.coverIntro = p.coverIntro;
  // An approved form without a recording clears the old one; the route then deletes its file.
  game.voiceGreeting = p.voiceGreeting?.audioKey ? { audioKey: p.voiceGreeting.audioKey, durationSec: p.voiceGreeting.durationSec } : undefined;
  game.approvedProfileVersion++;
  game.updatedAt = now;
  if (resolvePrimaryCompanionGame(player!, ctx.companionGames) === game) player!.intro = game.introduction;
  player!.updatedAt = now;
  return { playerId: companionId, workStatus: player!.availability,
    listed: ctx.companionServices.some(s => s.companionGameId === game.id && s.listed && !s.deletedAt) };
}
