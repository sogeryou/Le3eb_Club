import { createHash } from 'node:crypto';
import { isVoiceKey, publicVoicePath } from '../../shared/voiceGreeting.js';
import type { AppContext } from '../app/context.js';
import { deleteVoices } from '../storage/playerVoice.js';
import type { CompanionGameEntity } from './types.js';

/**
 * Who may hear a greeting, and when its file goes away.
 *
 * Public: only the recording on an APPROVED game of an approved, unsuspended companion whose
 * account is neither deleted nor frozen. A replacement under review does not change that: the game
 * keeps its approved recording until the new one is approved.
 *
 * Deletion: a file is deleted as soon as nothing live refers to it. "Live" is a draft, a pending
 * application, or an approved game of the same account. So:
 * - replaced: the old file goes when the new one is approved;
 * - rejected or withdrawn: the recording stays only in the applicant's restored draft (private to
 *   them, like the screenshots) and goes when that draft drops it or is submitted with another;
 * - game removed, the greeting removed by an approved edit, or taken down by the platform: the file
 *   goes at once, unless the companion's own draft or pending application still holds it;
 * - never attached to a form: swept on the account's next upload, a day after it was stored.
 * Account deletion clears the folder as a whole (see `storage/playerVoice.ts` for the location).
 */
export function voiceReferences(ctx: Pick<AppContext, 'playerDrafts' | 'playerApplications' | 'companionGames'>, userId: string) {
  const keys = new Set<string>();
  const add = (key?: string | null) => { if (key) keys.add(key); };
  for (const draft of ctx.playerDrafts) if (draft.userId === userId) add(draft.form.presentation?.voiceGreeting?.audioKey);
  for (const row of ctx.playerApplications) {
    if (row.userId === userId && row.status === 'PENDING_REVIEW') add(row.form.presentation.voiceGreeting?.audioKey);
  }
  for (const game of ctx.companionGames) if (game.userId === userId && game.status === 'APPROVED') add(game.voiceGreeting?.audioKey);
  return keys;
}

/** Call after the change is saved: deletes those of `keys` that nothing refers to any more. */
export function releaseVoices(ctx: Pick<AppContext, 'playerDrafts' | 'playerApplications' | 'companionGames'>, userId: string, keys: Array<string | null | undefined>) {
  const live = voiceReferences(ctx, userId);
  const gone = [...new Set(keys.filter((key): key is string => !!key && isVoiceKey(key, userId) && !live.has(key)))];
  return deleteVoices(gone);
}

/** What buyers get for one approved game: where to play it and how long it is. */
export function publicVoice(game: Pick<CompanionGameEntity, 'voiceGreeting' | 'userId'>) {
  const voice = game.voiceGreeting;
  if (!voice?.audioKey || !isVoiceKey(voice.audioKey, game.userId)) return null;
  return { url: publicVoicePath(voice.audioKey), durationSec: voice.durationSec };
}

/** Checked on every public read, before and after the file is loaded. */
export function voiceIsPublic(ctx: Pick<AppContext, 'getUserById' | 'companions' | 'companionGames'>, key: string, userId: string) {
  const user = ctx.getUserById(userId);
  if (!user || user.deletion || user.accountStatus === 'FROZEN' || user.accountStatus === 'RISK_HOLD') return false;
  const player = ctx.companions.find(c => c.userId === userId);
  if (!player || player.status !== 'APPROVED' || player.suspended) return false;
  return ctx.companionGames.some(g => g.companionId === player.id && g.userId === userId && g.status === 'APPROVED' &&
    g.voiceGreeting?.audioKey === key);
}

/** The approved recording of one game, if `key` is the one buyers hear right now. */
export function liveVoiceGame(ctx: Pick<AppContext, 'companionGames'>, userId: string, gameId: string, key?: string | null) {
  return key ? ctx.companionGames.find(g => g.userId === userId && g.gameId === gameId && g.status === 'APPROVED' &&
    g.voiceGreeting?.audioKey === key) : undefined;
}

/**
 * Tells the companion their greeting was taken down, once per recording. Call after the takedown
 * is saved. The row carries the game and the reason in `preview`, nothing about the file.
 */
export function notifyVoiceRemoved(ctx: Pick<AppContext, 'systemNotifications' | 'persistState'>, userId: string, key: string, preview: string) {
  const id = 'sn_' + createHash('sha256').update(JSON.stringify([userId, 'PLAYER_VOICE_REMOVED:' + key])).digest('hex');
  const list = ctx.systemNotifications;
  if (list.some(item => item.id === id)) return;
  // Newest first: device push reads the head of the list.
  list.unshift({ id, recipientId: userId, kind: 'PLAYER_VOICE_REMOVED', preview, timestamp: Date.now() });
  try {
    ctx.persistState();
  } catch {
    list.splice(list.findIndex(item => item.id === id), 1);
    console.warn('voice_removal_notification_failed');
  }
}
