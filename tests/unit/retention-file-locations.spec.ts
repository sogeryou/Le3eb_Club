import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, expect, it, vi } from 'vitest';

// Synthetic names only; files are created here and removed again.
const earlier = fileURLToPath(new URL('../../backend/data/', import.meta.url));
const made: string[] = [];
afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); for (const target of made.splice(0)) rmSync(target, { recursive: true, force: true }); });

const put = (file: string) => { mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, 'x'); return file; };

it('counts and removes closed-account files in the data directory and in the earlier folder', async () => {
  const dataDir = mkdtempSync(path.join(tmpdir(), 'le3eb-retention-files-'));
  const stamp = Date.now();
  const user = 'ret_files_' + stamp, oldProof = 'ret_proof_old_' + stamp, newProof = 'ret_proof_new_' + stamp;
  made.push(dataDir, path.join(earlier, 'avatars', 'uploads', user), path.join(earlier, 'order-proofs', oldProof));
  vi.resetModules();
  vi.stubEnv('STORAGE_DATA_DIR', dataDir);
  const { createRetentionFiles } = await import('../../backend/storage/retentionFiles.js');
  const files = createRetentionFiles();

  const proofs = [put(path.join(earlier, 'order-proofs', oldProof)), put(path.join(dataDir, 'order-proofs', newProof))];
  const kept = put(path.join(dataDir, 'order-proofs', 'ret_proof_other_' + stamp));
  await files.deleteAttachments('order-proof', [oldProof, newProof]);
  expect(proofs.map(file => existsSync(file))).toEqual([false, false]);
  expect(existsSync(kept)).toBe(true);
  await expect(files.deleteAttachments('order-proof', ['../storage.json'])).rejects.toThrow();

  const avatars = [put(path.join(earlier, 'avatars', 'uploads', user, 'avatars', 'old.png')),
    put(path.join(dataDir, 'avatars', 'uploads', user, 'avatars', 'new.png'))];
  expect(await files.countProfileFiles(user, new Set())).toBe(2);
  await files.purgeProfileFiles(user, new Set());
  expect(avatars.map(file => existsSync(file))).toEqual([false, false]);
  expect(await files.countProfileFiles(user, new Set())).toBe(0);
});
