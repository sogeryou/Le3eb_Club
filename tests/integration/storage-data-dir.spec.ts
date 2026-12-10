import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { isolatedApp } from '../helpers/isolatedApp.js';

it('keeps state and its daily snapshot in STORAGE_DATA_DIR when set', async () => {
  const dataDir = mkdtempSync(path.join(tmpdir(), 'le3eb-data-dir-'));
  const app = await isolatedApp({ seeded: false, env: { STORAGE_DATA_DIR: dataDir } });
  try {
    expect(existsSync(path.join(dataDir, 'storage.json'))).toBe(true);
    const today = new Date().toISOString().slice(0, 10);
    expect(existsSync(path.join(dataDir, 'snapshots', `storage-${today}.json`))).toBe(true);
    expect(existsSync(path.join(app.root, 'backend', 'data', 'storage.json'))).toBe(false);
  } finally {
    await app.stop();
    rmSync(dataDir, { recursive: true, force: true });
  }
}, 30_000);
