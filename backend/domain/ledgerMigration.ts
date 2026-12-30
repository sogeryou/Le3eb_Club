import { createHash } from 'node:crypto';
import type { PersistedState } from './types.js';
import { verifyLedgerInvariants } from './assetLedger.js';
import { migrateState, validateStoredCollections } from '../state/jsonState.js';

export type LedgerMigrationManifest = {
  version: 16;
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

export function planLedgerV16Migration(rawJson: string, now = Date.now()): {
  migratedState: PersistedState;
  migratedJson: string;
  manifest: LedgerMigrationManifest;
} {
  const parsed = JSON.parse(rawJson) as Record<string, unknown>;
  const sourceSchemaVersion = typeof parsed.schemaVersion === 'number' ? parsed.schemaVersion : 1;
  const sourceHash = sha256(rawJson);

  if (![14, 15, 16, 17, 18].includes(sourceSchemaVersion)) throw Error('MIGRATION_VERSION');
  validateStoredCollections(parsed);
  // The loader mutates nested collections. Keep an independent baseline for counts and per-user checks.
  const migratedState = migrateState(structuredClone(parsed), true);
  const baseline = parsed as unknown as PersistedState;
  for (const [id, before] of Object.entries(baseline.wallets)) {
    const after = migratedState.wallets[id];
    if (id !== before.userId || !after || before.balance !== after.balance)
      throw Error('COIN_MIGRATION_IMBALANCE:' + id);
    if (sourceSchemaVersion === 15 && (before.frozenPurchased ?? 0) + (before.frozenGifted ?? 0) !== after.frozenCoins)
      throw Error('COIN_MIGRATION_FROZEN_IMBALANCE:' + id);
  }
  const check = verifyLedgerInvariants(migratedState);
  if (!check.balanced) {
    throw new Error(`LEDGER_MIGRATION_INVARIANT_FAILED:${JSON.stringify(check.violations)}`);
  }

  const migratedJson = sourceSchemaVersion >= 16 ? rawJson : JSON.stringify(migratedState, null, 2);
  const targetHash = sha256(migratedJson);

  const manifest: LedgerMigrationManifest = {
    version: 16,
    sourceSchemaVersion,
    sourceHash,
    targetHash,
    migratedUsers: sourceSchemaVersion >= 16 ? 0 : Object.keys(migratedState.wallets).length,
    createdEntries: (migratedState.assetLedgerEntries?.length ?? 0) - (baseline.assetLedgerEntries?.length ?? 0),
    createdLots: (migratedState.assetLots?.length ?? 0) - (baseline.assetLots?.length ?? 0),
    createdEdges: (migratedState.assetAllocationEdges?.length ?? 0) - (baseline.assetAllocationEdges?.length ?? 0),
    createdDebts: (migratedState.debtObligations?.length ?? 0) - (baseline.debtObligations?.length ?? 0),
    createdAt: now,
    sourceSnapshot: rawJson,
  };

  return { migratedState, migratedJson, manifest };
}

export function rollbackLedgerV16Migration(currentJson: string, manifest: LedgerMigrationManifest): string {
  if (manifest.version !== 16 || ![14,15].includes(manifest.sourceSchemaVersion)) throw Error('MIGRATION_VERSION');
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
