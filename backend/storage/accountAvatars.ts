import path from 'node:path';
import { DATA_DIR } from '../state/jsonState.js';
import { readdir, rm } from 'node:fs/promises';
import { localFileCandidates } from './localFiles.js';
import { resolveObjectStore, S3ObjectStore } from './objectStore.js';

export async function purgeAccountAvatars(userId: string, postIds: string[] = [], retained = new Set<string>()) {
  if (!/^[a-zA-Z0-9_-]+$/.test(userId)) throw Error('Invalid avatar owner');
  const store = resolveObjectStore();
  if (store instanceof S3ObjectStore) await store.deleteAccountAvatars(userId, retained);
  const images = path.join(DATA_DIR, 'player-images', 'uploads', userId);
  if (!retained.size) await rm(images, { recursive: true, force: true });
  else {
    for (const folder of ['player_cover', 'player_game_screenshot', 'player_voice']) {
      await rm(path.join(images, folder), { recursive: true, force: true });
    }
    const covers = path.join(images, 'agency_cover');
    const names = await readdir(covers).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return [];
      throw error;
    });
    for (const name of names) {
      if (!retained.has(`uploads/${userId}/agency_cover/${name}`)) await rm(path.join(covers, name), { force: true });
    }
  }
  // An account's own files are removed wherever they are, also in the earlier location.
  for (const directory of localFileCandidates('avatars', 'uploads', userId, 'avatars')) await rm(directory, { recursive: true, force: true });
  for (const postId of postIds) {
    if (!/^[a-zA-Z0-9_-]+$/.test(postId)) throw Error('Invalid community media id');
    for (const postDir of localFileCandidates('community', postId)) await rm(postDir, { recursive: true, force: true });
  }
}
