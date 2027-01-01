import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

// Hold the OS file lock from before loadState until process exit (including SIGKILL).
// A per-job lease cannot fence a stale in-memory JSON writer saving unrelated changes.
let writer: DatabaseSync | undefined;
export function acquireJsonWriter(directory: string) {
  if (writer) throw Error('JSON_WRITER_ALREADY_RUNNING');
  mkdirSync(directory, { recursive: true });
  const db = new DatabaseSync(join(directory, '.writer.sqlite'));
  try {
    db.exec('BEGIN EXCLUSIVE');
    writer = db;
  } catch (cause) {
    db.close();
    if ((cause as { errcode?: number }).errcode === 5) {
      throw Error('JSON_WRITER_ALREADY_RUNNING: stop the current writer before starting another', { cause });
    }
    throw Error('JSON_WRITER_LOCK_UNAVAILABLE', { cause });
  }
}
