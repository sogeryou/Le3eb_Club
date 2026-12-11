import { expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { defaultState } from '../../backend/state/jsonState.js';

it('runs offline dry-run, creates copies once and rejects rollback over runtime updates', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'le3eb-region-migration-'));
  const source = path.join(root, 'synthetic.json');
  const initial = defaultState(); initial.schemaVersion = 12;
  initial.users.push({ id: 'synthetic', username: 'Local fixture', email: 'synthetic@example.invalid', role: 'USER', passwordHash: '', createdAt: 1, country: 'SY', systemLanguage: 'ar' });
  initial.wallets.synthetic = { userId: 'synthetic', balance: 70, lastUpdated: 1 };
  writeFileSync(source, JSON.stringify(initial));
  const run = (...args: string[]) => spawnSync(process.execPath, ['--import', 'tsx', 'scripts/region-migration.ts', ...args], {
    cwd: process.cwd(), env: { PATH: process.env.PATH, TMPDIR: tmpdir(), NODE_ENV: 'test' }, encoding: 'utf8', timeout: 20000,
  });
  try {
    expect(run('--source', source).status).toBe(1);
    expect(run('--source', source, '--confirm-isolated').status).toBe(0);
    expect(existsSync(source + '.regions.json')).toBe(false);
    expect(run('--source', source, '--confirm-isolated', '--apply').status).toBe(0);
    expect(JSON.parse(readFileSync(source, 'utf8'))).toEqual(initial);
    const migrated = source + '.regions.json'; const manifest = source + '.manifest.json';
    expect(run('--source', source, '--confirm-isolated', '--apply').status).toBe(1);
    const args = ['--source', migrated, '--confirm-isolated', '--rollback', '--manifest', manifest];
    expect(run(...args).status).toBe(0);
    expect(run(...args, '--apply').status).toBe(0);
    expect(JSON.parse(readFileSync(migrated + '.rollback.json', 'utf8'))).toEqual(initial);
    const changed = JSON.parse(readFileSync(migrated, 'utf8')); changed.wallets.synthetic.balance++;
    writeFileSync(migrated, JSON.stringify(changed));
    expect(run(...args).status).toBe(1);
  } finally { rmSync(root, { recursive: true, force: true }); }
}, 60000);

it('rejects invalid source structure before creating migration output or a manifest', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'le3eb-region-invalid-'));
  const source = path.join(root, 'invalid.json');
  const original = JSON.stringify({ ...defaultState(), users: [{ id: 'incomplete' }] });
  writeFileSync(source, original);
  try {
    const result = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/region-migration.ts', '--source', source, '--confirm-isolated', '--apply'], {
      cwd: process.cwd(), env: { PATH: process.env.PATH, TMPDIR: tmpdir(), NODE_ENV: 'test' }, encoding: 'utf8', timeout: 20000,
    });
    expect(result.status).toBe(1); expect(result.stderr).toContain('MIGRATION_STRUCTURE_INVALID');
    expect(readFileSync(source, 'utf8')).toBe(original);
    expect(existsSync(source + '.regions.json')).toBe(false);
    expect(existsSync(source + '.manifest.json')).toBe(false);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
