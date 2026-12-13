import { createHash } from 'node:crypto';
import type { PersistedState } from './types.js';
import { verifyLedgerInvariants } from './assetLedger.js';
import { migrateState, validateStoredCollections } from '../state/jsonState.js';

export type LedgerMigrationManifest = {
  version: 15;
  sourceSchemaVersion: number;
  sourceHash: string;
  targetHash: string;
  migratedUsers: number;
  createdEntries: number;
  createdLots: number;
  createdEdges: number;
  createdDebts: number;
  createdAt: number;
  sourceSnapshot: string;
};

function sha256(content: string): string {
  return createHash('sha256').update(content).digest('hex');
}

export function planLedgerV15Migration(rawJson: string, now = Date.now()): {
  migratedState: PersistedState;
  migratedJson: string;
  manifest: LedgerMigrationManifest;
} {
  const parsed = JSON.parse(rawJson) as Record<string, unknown>;
  const sourceSchemaVersion = typeof parsed.schemaVersion === 'number' ? parsed.schemaVersion : 1;
  const sourceHash = sha256(rawJson);

  if (![14, 15].includes(sourceSchemaVersion)) throw Error('MIGRATION_VERSION');
  validateStoredCollections(parsed);
  const migratedState = migrateState(parsed, true);
  const check = verifyLedgerInvariants(migratedState);
  if (!check.balanced) {
    throw new Error(`LEDGER_MIGRATION_INVARIANT_FAILED:${JSON.stringify(check.violations)}`);
  }

  const migratedJson = sourceSchemaVersion === 15 ? rawJson : JSON.stringify(migratedState, null, 2);
  const targetHash = sha256(migratedJson);

  const manifest: LedgerMigrationManifest = {
    version: 15,
    sourceSchemaVersion,
    sourceHash,
    targetHash,
    migratedUsers: sourceSchemaVersion === 15 ? 0 : new Set((migratedState.assetLedgerEntries ?? []).map(e => e.userId)).size,
    createdEntries: sourceSchemaVersion === 15 ? 0 : (migratedState.assetLedgerEntries ?? []).length,
    createdLots: sourceSchemaVersion === 15 ? 0 : (migratedState.assetLots ?? []).length,
    createdEdges: sourceSchemaVersion === 15 ? 0 : (migratedState.assetAllocationEdges ?? []).length,
    createdDebts: sourceSchemaVersion === 15 ? 0 : (migratedState.debtObligations ?? []).length,
    createdAt: now,
    sourceSnapshot: rawJson,
  };

  return { migratedState, migratedJson, manifest };
}

export function rollbackLedgerV15Migration(currentJson: string, manifest: LedgerMigrationManifest): string {
  const currentHash = sha256(currentJson);
  if (currentHash !== manifest.targetHash) {
    throw new Error('MIGRATION_ROLLBACK_CONFLICT');
  }
  const restoredHash = sha256(manifest.sourceSnapshot);
  if (restoredHash !== manifest.sourceHash) {
    throw new Error('MIGRATION_MANIFEST_CORRUPT');
  }
  return manifest.sourceSnapshot;
}
