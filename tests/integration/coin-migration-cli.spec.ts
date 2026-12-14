import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { defaultState } from '../../backend/state/jsonState.js';
import { migrateStateToV15 } from '../../backend/domain/assetLedger.js';

it('previews offline, writes a protected manifest once, and rolls back unchanged snapshots only', () => {
  const dir = mkdtempSync(join(tmpdir(), 'coin-cutover-'));
  const file = join(dir, 'fixture.json');
  const manifest = join(dir, 'backup.json');
  const cli = (...args: string[]) => execFileSync(process.execPath,
    ['--import', 'tsx', 'scripts/ledger-migration.ts', '--file', file, '--manifest', manifest, ...args],
    { encoding: 'utf8', stdio: 'pipe' });
  try {
    const state = defaultState();
    state.schemaVersion = 15;
    state.wallets.u = { userId: 'u', balance: 20, giftedBalance: 60, lastUpdated: 1 };
    migrateStateToV15(state);
    const original = JSON.stringify(state);
    writeFileSync(file, original);
    const preview = JSON.parse(cli());
    expect(readFileSync(file, 'utf8')).toBe(original);
    cli('--apply');
    const migrated = readFileSync(file, 'utf8');
    expect(JSON.parse(readFileSync(manifest, 'utf8')).targetHash).toBe(preview.targetHash);
    expect(JSON.parse(migrated).wallets.u.availableCoins).toBe(20);
    cli('--apply');
    expect(readFileSync(file, 'utf8')).toBe(migrated);
    writeFileSync(file, migrated + ' ');
    expect(() => cli('--rollback', '--apply')).toThrow('MIGRATION_ROLLBACK_CONFLICT');
    writeFileSync(file, migrated);
    cli('--rollback', '--apply');
    expect(readFileSync(file, 'utf8')).toBe(original);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}, 60000);
