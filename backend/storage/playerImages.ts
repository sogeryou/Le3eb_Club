import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { AgencyUploadPurpose } from '../../shared/agency.js';
import type { PlayerUploadPurpose } from '../../shared/playerApplications.js';
import { DATA_DIR } from '../state/jsonState.js';
import { avatarKey, AVATAR_MAX_BYTES, imageMime, matchesAvatarMime, type AvatarMime } from './avatarUpload.js';
import { resolveObjectStore, S3ObjectStore } from './objectStore.js';
import { reportLocalEnabled, reportPrivateS3Enabled } from './reportAttachment.js';

export function playerImageKey(userId: string, purpose: PlayerUploadPurpose | AgencyUploadPurpose, mime: AvatarMime) {
  return avatarKey(userId, mime).replace('/avatars/', '/' + purpose + '/');
}

export function ownedImage(key: string, userId: string, purpose: PlayerUploadPurpose | AgencyUploadPurpose) {
  return key.startsWith('uploads/' + userId + '/' + purpose + '/') &&
    /^uploads\/[a-zA-Z0-9_-]+\/(agency_cover|player_cover|player_game_screenshot)\/[a-f0-9]{32}\.(jpg|png|webp)$/.test(key);
}

export function mimeFor(key: string): AvatarMime {
  return key.endsWith('.jpg') ? 'image/jpeg' : key.endsWith('.png') ? 'image/png' : 'image/webp';
}

const localFile = (key: string) => path.join(DATA_DIR, 'player-images', key);

export async function writePlayerImage(key: string, bytes: Buffer) {
  const file = localFile(key);
  await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  await writeFile(file, bytes, { flag: 'wx', mode: 0o600 });
}

export async function readPlayerImage(key: string, userId: string, purpose: PlayerUploadPurpose | AgencyUploadPurpose) {
  if (!ownedImage(key, userId, purpose)) return null;
  try {
    const store = resolveObjectStore();
    if (store instanceof S3ObjectStore && reportPrivateS3Enabled()) {
      const file = await store.readPrivateImage(key);
      return file && matchesAvatarMime(key, file.mime) ? file : null;
    }
    if (!reportLocalEnabled()) return null;
    const bytes = await readFile(localFile(key));
    const mime = imageMime(bytes);
    return bytes.length <= AVATAR_MAX_BYTES && matchesAvatarMime(key, mime) ? { bytes, mime } : null;
  } catch {
    return null;
  }
}
