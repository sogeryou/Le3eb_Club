import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';

const earlier = fileURLToPath(new URL('../../backend/data/', import.meta.url));
const load = async (dataDir?: string) => {
  vi.resetModules();
  if (dataDir) vi.stubEnv('STORAGE_DATA_DIR', dataDir); else vi.stubEnv('STORAGE_DATA_DIR', '');
  return import('../../backend/storage/localFiles.js');
};

describe('upload folders on disk', () => {
  const made: string[] = [];
  afterEach(() => { vi.unstubAllEnvs(); for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true }); });

  it('uses the one default folder when no data directory is configured', async () => {
    const files = await load();
    expect(files.localFolder('order-proofs')).toBe(path.join(earlier, 'order-proofs'));
    expect(files.localFileCandidates('order-proofs', 'abc')).toEqual([path.join(earlier, 'order-proofs', 'abc')]);
  });

  it('writes under the configured data directory and reads from there first, then from the earlier folder', async () => {
    const dataDir = mkdtempSync(path.join(tmpdir(), 'le3eb-local-files-'));
    made.push(dataDir);
    const files = await load(dataDir);
    for (const folder of ['order-proofs', 'community', 'home-banners', 'avatars'] as const) {
      expect(files.localFolder(folder)).toBe(path.join(dataDir, folder));
      expect(files.localFileCandidates(folder, 'a', 'b')).toEqual([path.join(dataDir, folder, 'a', 'b'), path.join(earlier, folder, 'a', 'b')]);
    }
    // Found nowhere: the data directory's path, so a read fails there as a plain missing file.
    const name = 'local-files-spec-' + Date.now();
    expect(files.existingLocalFile('home-banners', name)).toBe(path.join(dataDir, 'home-banners', name));
    // Only in the earlier folder: that one.
    const old = path.join(earlier, 'home-banners', name);
    mkdirSync(path.dirname(old), { recursive: true });
    writeFileSync(old, 'old');
    made.push(old);
    expect(files.existingLocalFile('home-banners', name)).toBe(old);
    // In both: the data directory wins.
    mkdirSync(path.join(dataDir, 'home-banners'), { recursive: true });
    writeFileSync(path.join(dataDir, 'home-banners', name), 'new');
    expect(files.existingLocalFile('home-banners', name)).toBe(path.join(dataDir, 'home-banners', name));
  });

  it('refuses a name that would leave the folder', async () => {
    const files = await load();
    expect(() => files.existingLocalFile('avatars', '..', 'storage.json')).toThrow();
    expect(() => files.localFileCandidates('community', '../../etc/passwd')).toThrow();
  });
});
