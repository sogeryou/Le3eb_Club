import { rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolveObjectStore, S3ObjectStore } from './objectStore.js';

export async function purgeAccountAvatars(userId: string) {
  if (!/^[a-zA-Z0-9_-]+$/.test(userId)) throw Error('Invalid avatar owner');
  const store = resolveObjectStore();
  if (store instanceof S3ObjectStore) await store.deleteAccountAvatars(userId);
  const directory = fileURLToPath(new URL(`../data/avatars/uploads/${userId}/avatars/`, import.meta.url));
  await rm(directory, { recursive: true, force: true });
}
