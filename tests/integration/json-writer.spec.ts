import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { isolatedApp } from '../helpers/isolatedApp.js';

it('excludes a second JSON writer before load and releases on shutdown or crash without deleting the lock file', async () => {
  const app = await isolatedApp();
  const directory = join(app.root, 'backend/data');
  const lock = join(directory, '.writer.sqlite');
  const snapshot = () => readFileSync(join(directory, 'storage.json'), 'utf8');
  async function checkExclusive() {
    const before = snapshot();
    const attempt = isolatedApp({ seeded: false, env: { STORAGE_DATA_DIR: directory } });
    await expect(attempt.then(async other => other.stop())).rejects.toThrow('JSON_WRITER_ALREADY_RUNNING');
    expect(snapshot()).toBe(before);
    expect((await fetch(app.origin + '/healthz')).ok).toBe(true);
  }
  try {
    await checkExclusive();
    await app.restart({}, () => { expect(existsSync(lock)).toBe(true); });
    await checkExclusive();
    await app.crash();
    expect(existsSync(lock)).toBe(true);
    await app.restart();
    await checkExclusive();
  } finally {
    await app.stop();
  }
}, 90_000);
