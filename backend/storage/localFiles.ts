import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA_DIR } from '../state/jsonState.js';

/**
 * Where uploaded files live on disk when no object store holds them: order evidence, community
 * post images, home banners and avatars.
 *
 * They follow the configured data directory (`STORAGE_DATA_DIR`), like the rest of the stored
 * data, so they stay on the mounted volume wherever the code itself is installed. Before that they
 * were written next to the code, in `backend/data`. Files already there are neither moved nor
 * deleted: reads look in the data directory first and then in that earlier place.
 */
export type LocalFolder = 'order-proofs' | 'community' | 'home-banners' | 'avatars';

/** The earlier, fixed location next to the code. The same as DATA_DIR unless STORAGE_DATA_DIR moves it. */
const EARLIER_DIR = fileURLToPath(new URL('../data/', import.meta.url));

const inside = (base: string, folder: LocalFolder, segments: string[]) => {
  const root = path.join(base, folder);
  const target = path.join(root, ...segments);
  if (target !== root && !target.startsWith(root + path.sep)) throw new Error('Path leaves the upload folder');
  return target;
};

/** Where new files of this kind are written. */
export const localFolder = (folder: LocalFolder) => path.join(DATA_DIR, folder);

/** Every place a file of this kind may be: the data directory, then the earlier location if it differs. */
export function localFileCandidates(folder: LocalFolder, ...segments: string[]) {
  const current = inside(DATA_DIR, folder, segments);
  const earlier = inside(EARLIER_DIR, folder, segments);
  return path.resolve(current) === path.resolve(earlier) ? [current] : [current, earlier];
}

/** The path to read an existing file from: wherever it is found, else the data directory. */
export function existingLocalFile(folder: LocalFolder, ...segments: string[]) {
  const candidates = localFileCandidates(folder, ...segments);
  return candidates.find(candidate => existsSync(candidate)) ?? candidates[0];
}
