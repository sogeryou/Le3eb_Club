import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { migrateRegions, rollbackRegions, type RegionMigrationManifest } from '../backend/domain/regionMigration.js';
import type { PersistedState } from '../backend/domain/types.js';

// Deliberately offline: only explicit temporary copies; never the app's storage path or a repository file.
const args = process.argv.slice(2);
const option = (key: string) => { const index = args.indexOf(key); return index < 0 ? undefined : args[index + 1]; };
try {
  if (process.env.NODE_ENV === 'production' || process.env.DATABASE_URL || process.env.REDIS_URL || !args.includes('--confirm-isolated')) throw new Error('Use isolated offline copies with --confirm-isolated');
  const source = realpathSync(option('--source') ?? '');
  const tempRoots = [tmpdir(), ...((existsSync('/tmp')) ? ['/tmp'] : [])].map(root => realpathSync(root) + path.sep);
  const inTemp = (value: string) => tempRoots.some(root => value.startsWith(root));
  if (!inTemp(source)) throw new Error('Source must be a disposable temporary copy');
  const data = JSON.parse(readFileSync(source, 'utf8')) as PersistedState;
  if (args.includes('--rollback')) {
    const manifestPath = realpathSync(option('--manifest') ?? '');
    if (!inTemp(manifestPath)) throw new Error('Manifest must be a disposable temporary copy');
    const result = rollbackRegions(data, JSON.parse(readFileSync(manifestPath, 'utf8')) as RegionMigrationManifest);
    if (args.includes('--apply')) writeFileSync(source + '.rollback.json', JSON.stringify(result, null, 2), { flag: 'wx', mode: 0o600 });
    console.log(JSON.stringify({ mode: args.includes('--apply') ? 'rollback-copy-created' : 'dry-run-rollback', schemaVersion: result.schemaVersion }));
  } else {
    const { state, manifest } = migrateRegions(data);
    if (args.includes('--apply')) {
      writeFileSync(source + '.regions.json', JSON.stringify(state, null, 2), { flag: 'wx', mode: 0o600 });
      writeFileSync(source + '.manifest.json', JSON.stringify(manifest, null, 2), { flag: 'wx', mode: 0o600 });
    }
    console.log(JSON.stringify({ mode: args.includes('--apply') ? 'migration-copy-created' : 'dry-run', recordsChanged: manifest.changes.length,
      placed: state.users.filter(u => u.region).length, review: state.users.filter(u => u.role !== 'ADMIN' && !u.region).length }));
  }
} catch (error) { console.error(error instanceof Error ? error.message : 'Offline migration failed'); process.exitCode = 1; }
