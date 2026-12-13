import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { planLedgerV15Migration, rollbackLedgerV15Migration, type LedgerMigrationManifest } from '../backend/domain/ledgerMigration.js';

function replaceSnapshot(file: string, expected: string, content: string) {
  const tmp = file + '.' + randomUUID() + '.tmp';
  try {
    fs.writeFileSync(tmp, content, { flag: 'wx', mode: 0o600 });
    if (fs.readFileSync(file, 'utf8') !== expected) throw Error('MIGRATION_CONCURRENT_CHANGE');
    fs.renameSync(tmp, file);
  } finally { fs.rmSync(tmp, { force: true }); }
}

function main() {
  const args = process.argv.slice(2);
  const flag = (name: string) => {
    const idx = args.indexOf(name);
    return idx >= 0 ? args[idx + 1] : undefined;
  };
  const apply = args.includes('--apply');
  const rollback = args.includes('--rollback');
  const filePath = flag('--file');
  const manifestPath = flag('--manifest');

  if (!filePath) {
    console.error('Usage: tsx scripts/ledger-migration.ts --file <storage.json> [--apply] [--manifest <path>] [--rollback]');
    process.exit(1);
  }

  const absFile = path.resolve(filePath);
  const raw = fs.readFileSync(absFile, 'utf-8');

  if (rollback) {
    if (!manifestPath) {
      console.error('--rollback requires --manifest <path>');
      process.exit(1);
    }
    const manifest = JSON.parse(fs.readFileSync(path.resolve(manifestPath), 'utf-8')) as LedgerMigrationManifest;
    const restored = rollbackLedgerV15Migration(raw, manifest);
    if (apply) {
      replaceSnapshot(absFile, raw, restored);
      console.log(`Rolled back ${absFile} to sourceHash=${manifest.sourceHash}`);
    } else {
      console.log(`[dry-run] Rollback verified for ${absFile} -> sourceHash=${manifest.sourceHash}`);
    }
    return;
  }

  const { migratedJson, manifest } = planLedgerV15Migration(raw);
  if (!apply) {
    console.log(
      JSON.stringify(
        {
          dryRun: true,
          sourceSchemaVersion: manifest.sourceSchemaVersion,
          sourceHash: manifest.sourceHash,
          targetHash: manifest.targetHash,
          migratedUsers: manifest.migratedUsers,
          createdEntries: manifest.createdEntries,
          createdLots: manifest.createdLots,
          createdEdges: manifest.createdEdges,
          createdDebts: manifest.createdDebts,
        },
        null,
        2,
      ),
    );
    return;
  }

  if (manifest.sourceSchemaVersion === 15) return;
  const backup = path.resolve(manifestPath ?? absFile + '.v14-manifest.json');
  fs.writeFileSync(backup, JSON.stringify(manifest, null, 2), { flag: 'wx', mode: 0o600 });
  replaceSnapshot(absFile, raw, migratedJson);
  console.log(`Applied v15 migration to ${absFile} (targetHash=${manifest.targetHash})`);
}

main();
