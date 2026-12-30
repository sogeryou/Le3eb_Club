import { randomBytes } from 'node:crypto';
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { inspectVoice, isVoiceKey, VOICE_MAX_BYTES, type VoiceInspection } from '../../shared/voiceGreeting.js';
import { logger } from '../logging/logger.js';
import { DATA_DIR } from '../state/jsonState.js';
import { resolveObjectStore, S3ObjectStore } from './objectStore.js';
import { reportLocalEnabled, reportPrivateS3Enabled } from './reportAttachment.js';

/**
 * Companion voice greetings in the existing object storage.
 *
 * Where the files are (account deletion has to clear these):
 * - object storage: `uploads/<userId>/player_voice/<32 hex>.wav` in the private bucket
 * - development storage: `<DATA_DIR>/player-images/uploads/<userId>/player_voice/<32 hex>.wav`
 *   (the same local root as covers and screenshots)
 *
 * Nothing here is served by a storage URL: every read goes through a route that decides who may
 * hear it, so a pending recording is never reachable by address alone.
 */
export const voiceFolder = (userId: string) => `uploads/${userId}/player_voice/`;

export function voiceKey(userId: string) {
  return voiceFolder(userId) + randomBytes(16).toString('hex') + '.wav';
}

export const ownedVoice = (key: string, userId: string) => /^[a-zA-Z0-9_-]+$/.test(userId) && isVoiceKey(key, userId);

const localFile = (key: string) => path.join(DATA_DIR, 'player-images', key);

/** Private storage is the same requirement as for covers and screenshots. */
export const voiceStorageAvailable = () => reportLocalEnabled() || reportPrivateS3Enabled();

/** Development storage only: the bytes are checked before they are kept. */
export async function writeLocalVoice(key: string, bytes: Buffer) {
  const file = localFile(key);
  await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  await writeFile(file, bytes, { flag: 'wx', mode: 0o600 });
}

export type StoredVoice = { bytes: Buffer; voice: Extract<VoiceInspection, { ok: true }> };

/** The stored recording with what its bytes really are, or null when missing or not a valid greeting. */
export async function readVoice(key: string, userId: string): Promise<StoredVoice | null> {
  if (!ownedVoice(key, userId)) return null;
  try {
    const store = resolveObjectStore();
    let bytes: Buffer | null;
    if (store instanceof S3ObjectStore) {
      bytes = reportPrivateS3Enabled() ? await store.readPrivateObject(key, VOICE_MAX_BYTES) : null;
    } else {
      bytes = reportLocalEnabled() ? await readFile(localFile(key)) : null;
    }
    if (!bytes) return null;
    const voice = inspectVoice(bytes);
    return voice.ok ? { bytes, voice } : null;
  } catch {
    return null;
  }
}

async function remove(keys: string[]) {
  const valid = keys.filter(key => isVoiceKey(key));
  if (!valid.length) return;
  const store = resolveObjectStore();
  if (store instanceof S3ObjectStore) await store.deleteKeys(valid);
  else await Promise.all(valid.map(key => rm(localFile(key), { force: true })));
}

/** Deletes recordings nothing refers to any more. Never fails the request that triggered it. */
export function deleteVoices(keys: string[]) {
  if (!keys.length) return Promise.resolve();
  return remove(keys).catch(error => { logger.warn({ err: error, count: keys.length }, 'voice greeting cleanup failed'); });
}

/**
 * Removes one account's uploads that were never attached to a form (picked, then abandoned) and
 * anything an earlier cleanup missed. Files newer than `minAgeMs` are left alone: they may belong
 * to a form that is still being filled in.
 */
export async function sweepVoices(userId: string, referenced: Set<string>, minAgeMs = 24 * 60 * 60 * 1000) {
  if (!/^[a-zA-Z0-9_-]+$/.test(userId)) return;
  const before = Date.now() - minAgeMs;
  try {
    const store = resolveObjectStore();
    let stale: string[];
    if (store instanceof S3ObjectStore) {
      stale = (await store.listPrefix(voiceFolder(userId))).filter(o => o.modifiedAt <= before).map(o => o.key);
    } else {
      const folder = localFile(voiceFolder(userId));
      const names = await readdir(folder).catch(() => [] as string[]);
      stale = [];
      for (const name of names) {
        const info = await stat(path.join(folder, name)).catch(() => null);
        if (info && info.mtimeMs <= before) stale.push(voiceFolder(userId) + name);
      }
    }
    await remove(stale.filter(key => !referenced.has(key)));
  } catch (error) {
    logger.warn({ err: error }, 'voice greeting sweep failed');
  }
}
