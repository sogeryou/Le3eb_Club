import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { AttachmentKind, RetentionFiles } from '../domain/accountRetention.js';
import { DATA_DIR } from '../state/jsonState.js';
import { purgeAccountAvatars } from './accountAvatars.js';
import { localFileCandidates } from './localFiles.js';
import { resolveObjectStore, S3ObjectStore } from './objectStore.js';
import { isValidReportAttachmentKey, reportAttachmentDirectory } from './reportAttachment.js';
import { isValidTicketAttachmentKey, ticketAttachmentDirectory } from './ticketAttachment.js';

const SAFE_ID = /^[a-zA-Z0-9_-]+$/;
const PROFILE_FOLDERS = ['avatars', 'agency_cover', 'player_cover', 'player_game_screenshot', 'player_voice'];

async function countLocal(directory: string, keyPrefix: string, retained: Set<string>) {
  const names = await readdir(directory, { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  return names.filter(entry => entry.isFile() && !retained.has(keyPrefix + entry.name)).length;
}

const owner = (userId: string) => {
  if (!SAFE_ID.test(userId)) throw Error('Invalid file owner');
  return userId;
};

/** File side of the retention purge: local data directory and, when configured, the object store. */
export function createRetentionFiles(): RetentionFiles {
  const s3 = () => { const store = resolveObjectStore(); return store instanceof S3ObjectStore ? store : null; };
  const leftoverFolders = (userId: string) => [
    { local: path.join(ticketAttachmentDirectory(), 'uploads', userId, 'tickets'), prefix: `uploads/${userId}/tickets/` },
    { local: path.join(reportAttachmentDirectory(), 'uploads', userId, 'reports'), prefix: `uploads/${userId}/reports/` },
  ];
  return {
    async countProfileFiles(userId, retained) {
      owner(userId);
      let total = 0;
      // Files written before the data directory was configured are counted and removed where they are.
      for (const directory of localFileCandidates('avatars', 'uploads', userId, 'avatars')) {
        total += await countLocal(directory, `uploads/${userId}/avatars/`, retained);
      }
      for (const folder of PROFILE_FOLDERS.slice(1)) {
        total += await countLocal(path.join(DATA_DIR, 'player-images', 'uploads', userId, folder), `uploads/${userId}/${folder}/`, retained);
      }
      const store = s3();
      if (store) for (const folder of PROFILE_FOLDERS) total += await store.countAccountFolder(`uploads/${userId}/${folder}/`, retained);
      return total;
    },
    purgeProfileFiles: (userId, retained) => purgeAccountAvatars(owner(userId), [], retained),
    async deleteAttachments(kind: AttachmentKind, keys) {
      if (kind === 'order-proof') {
        for (const id of keys) {
          if (!SAFE_ID.test(id)) throw Error('Invalid order evidence id');
          for (const file of localFileCandidates('order-proofs', id)) await rm(file, { force: true });
        }
        return;
      }
      const valid = kind === 'ticket' ? isValidTicketAttachmentKey : isValidReportAttachmentKey;
      const directory = kind === 'ticket' ? ticketAttachmentDirectory() : reportAttachmentDirectory();
      for (const key of keys) {
        if (!valid(key)) throw Error('Invalid attachment key');
        await rm(path.join(directory, key), { force: true });
      }
      await s3()?.deleteObjects(keys);
    },
    async countUploadLeftovers(userId) {
      owner(userId);
      let total = 0;
      for (const folder of leftoverFolders(userId)) {
        total += await countLocal(folder.local, folder.prefix, new Set());
        total += await s3()?.countAccountFolder(folder.prefix) ?? 0;
      }
      return total;
    },
    async purgeUploadLeftovers(userId) {
      owner(userId);
      for (const folder of leftoverFolders(userId)) {
        await rm(folder.local, { recursive: true, force: true });
        await s3()?.deleteAccountFolder(folder.prefix);
      }
    },
  };
}

/** Age in days of the oldest local daily snapshot, or null when there is none. Snapshots are not rewritten by the purge. */
export async function oldestSnapshotDays(directory: string, now: number) {
  const names = await readdir(directory).catch(() => [] as string[]);
  const days = names.flatMap(name => {
    const match = /^storage-(\d{4}-\d{2}-\d{2})\.json$/.exec(name);
    return match ? [Date.parse(match[1] + 'T00:00:00Z')] : [];
  }).filter(Number.isFinite);
  return days.length ? Math.max(0, Math.floor((now - Math.min(...days)) / 86_400_000)) : null;
}

/** Keeps the latest run summaries in a small file next to the state. Summaries hold counts only. */
export function createRetentionRunLog(file: string, keep = 200) {
  async function read<T>(): Promise<T[]> {
    try { const rows = JSON.parse(await readFile(file, 'utf8')); return Array.isArray(rows) ? rows : []; }
    catch { return []; }
  }
  async function append<T>(summary: T) {
    const rows = [summary, ...await read<T>()].slice(0, keep);
    await mkdir(path.dirname(file), { recursive: true });
    const temporary = file + '.tmp';
    await writeFile(temporary, JSON.stringify(rows), { mode: 0o600 });
    await rename(temporary, file);
  }
  return { read, append };
}
