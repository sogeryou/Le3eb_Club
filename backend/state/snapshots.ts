import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const SNAPSHOT_NAME = /^storage-\d{4}-\d{2}-\d{2}\.json$/;

/**
 * Copies the state file to `<snapshotDir>/storage-YYYY-MM-DD.json` (UTC date)
 * once per day and deletes all but the newest `keep` snapshots. Returns the
 * new snapshot's path, or null when there is nothing to do.
 *
 * Snapshots live next to the state file, so they guard against bad writes and
 * logical corruption, not against losing the volume: that needs an off-volume
 * backup (see docs/STAGING.md).
 */
export function snapshotStorage(dataFile: string, snapshotDir: string, now: number, keep: number): string | null {
  if (!fs.existsSync(dataFile)) return null;
  const target = path.join(snapshotDir, `storage-${new Date(now).toISOString().slice(0, 10)}.json`);
  if (fs.existsSync(target)) return null;
  const raw = fs.readFileSync(dataFile, 'utf-8');
  try {
    JSON.parse(raw);
  } catch {
    throw new Error(`Refusing to snapshot ${dataFile}: it is not valid JSON.`);
  }
  fs.mkdirSync(snapshotDir, { recursive: true });
  const temporary = `${target}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(temporary, raw, { encoding: 'utf-8', mode: 0o600 });
  fs.renameSync(temporary, target);
  const existing = fs.readdirSync(snapshotDir).filter(name => SNAPSHOT_NAME.test(name)).sort();
  for (const old of existing.slice(0, Math.max(0, existing.length - keep))) {
    fs.rmSync(path.join(snapshotDir, old), { force: true });
  }
  return target;
}
