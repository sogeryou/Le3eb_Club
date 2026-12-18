import path from 'node:path';
import { DATA_DIR } from '../state/jsonState.js';
import { rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolveObjectStore, S3ObjectStore } from './objectStore.js';

export async function purgeAccountAvatars(userId: string, postIds: string[] = []) {
  if (!/^[a-zA-Z0-9_-]+$/.test(userId)) throw Error('Invalid avatar owner');
  const store = resolveObjectStore();
  if (store instanceof S3ObjectStore) await store.deleteAccountAvatars(userId);
  await rm(path.join(DATA_DIR, 'player-images', 'uploads', userId), { recursive: true, force: true });
  const directory = fileURLToPath(new URL(`../data/avatars/uploads/${userId}/avatars/`, import.meta.url));
  await rm(directory, { recursive: true, force: true });
  for (const postId of postIds) {
    if (!/^[a-zA-Z0-9_-]+$/.test(postId)) throw Error('Invalid community media id');
    const postDir = fileURLToPath(new URL(`../data/community/${postId}`, import.meta.url));
    await rm(postDir, { recursive: true, force: true });
  }
}
