import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { snapshotStorage } from '../../backend/state/snapshots.js';

describe('daily storage snapshots', () => {
  let dir: string, dataFile: string, snapshots: string;
  const day = (iso: string) => new Date(iso + 'T12:00:00Z').getTime();
  const files = () => readdirSync(snapshots).sort();

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'le3eb-snapshots-'));
    dataFile = path.join(dir, 'storage.json');
    snapshots = path.join(dir, 'snapshots');
    writeFileSync(dataFile, JSON.stringify({ schemaVersion: 12, users: [] }));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('copies the current state into a dated file', () => {
    expect(snapshotStorage(dataFile, snapshots, day('2026-12-10'), 7)).toBe(path.join(snapshots, 'storage-2026-12-10.json'));
    expect(JSON.parse(readFileSync(path.join(snapshots, 'storage-2026-12-10.json'), 'utf8'))).toEqual({ schemaVersion: 12, users: [] });
  });

  it('takes at most one snapshot per day', () => {
    snapshotStorage(dataFile, snapshots, day('2026-12-10'), 7);
    writeFileSync(dataFile, JSON.stringify({ schemaVersion: 12, users: ['later'] }));
    expect(snapshotStorage(dataFile, snapshots, day('2026-12-10') + 3600_000, 7)).toBeNull();
    expect(JSON.parse(readFileSync(path.join(snapshots, 'storage-2026-12-10.json'), 'utf8')).users).toEqual([]);
  });

  it('keeps only the newest snapshots', () => {
    for (const date of ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04']) snapshotStorage(dataFile, snapshots, day(date), 3);
    expect(files()).toEqual(['storage-2026-12-02.json', 'storage-2026-12-03.json', 'storage-2026-12-04.json']);
  });

  it('does nothing before any state has been written', () => {
    rmSync(dataFile);
    expect(snapshotStorage(dataFile, snapshots, day('2026-12-10'), 7)).toBeNull();
  });

  it('refuses to snapshot a file that is not valid JSON', () => {
    writeFileSync(dataFile, '{"schemaVersion": 12, "users": [');
    expect(() => snapshotStorage(dataFile, snapshots, day('2026-12-10'), 7)).toThrow(/not valid JSON/);
  });
});
