import { hasAgencyTie } from './agencyRegion.js';
import { REGION_AGENCY_MEMBERSHIP_ACTIVE_ERROR } from '../../shared/agency.js';
import { createHash } from 'node:crypto';
import type { PersistedState } from './types.js';
import { countryRegion, languageRegion, regionPolicy } from './regions.js';
import { validateRegionMigrationSource } from './regionMigrationValidation.js';

type Collection = 'users' | 'companions' | 'wallets';
type Change = { collection: Collection; key: string; before: unknown; after: unknown };
export type RegionMigrationManifest = { version: 1; sourceVersion: number; targetVersion: 13 | 14 | 15 | 16 | 17; sourceHash: string; changes: Change[] };
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

/** Pure offline migration. Places test accounts by their registration country (no IP guessing). Unknown coin provenance stays purchased. */
export function migrateRegions(source: PersistedState): { state: PersistedState; manifest: RegionMigrationManifest } {
  if (![11, 12, 13, 14, 15, 16, 17, 18].includes(source.schemaVersion)) throw new Error('MIGRATION_VERSION');
  validateRegionMigrationSource(source);
  const state = structuredClone(source);
  const targetVersion: 13 | 14 | 15 | 16 | 17 =
    source.schemaVersion === 17
      ? 17
      : source.schemaVersion === 16
        ? 16
        : source.schemaVersion === 15
          ? 15
          : source.schemaVersion === 14
            ? 14
            : 13;
  const manifest: RegionMigrationManifest = { version: 1, sourceVersion: source.schemaVersion, targetVersion, sourceHash: hash(source), changes: [] };
  const record = (collection: Collection, key: string, before: unknown, after: unknown) => {
    if (hash(before) !== hash(after)) manifest.changes.push({ collection, key, before: structuredClone(before), after: structuredClone(after) });
  };
  state.users = state.users.map(user => {
    if (user.role === 'ADMIN') {
      if (user.adminRoleTemplate !== 'SUPER_ADMIN' || user.permissions?.includes('REGION_REVIEW')) return user;
      const next = { ...user, permissions: [...(user.permissions ?? []), 'REGION_REVIEW' as const] };
      record('users', user.id, user, next); return next;
    }
    if (user.deletion || user.region || user.regionDecision?.source === 'migration') return user;
    const country = countryRegion(user.nationality ?? user.country);
    const language = languageRegion(user.systemLanguage) ?? (user.systemLanguage?.split('-')[0] === 'en' ? 'en' : null);
    const region = country;
    if (region && hasAgencyTie(state, user.id)) throw Error(REGION_AGENCY_MEMBERSHIP_ACTIVE_ERROR);
    const next = { ...user, ...(region ? { region } : {}), regionReviewRequired: !region, regionRevision: (user.regionRevision ?? 0) + 1,
      regionDecision: { region, reason: user.nationality ? 'explicit-nationality' : region ? 'registration-country' : 'missing-registration-country',
        conflict: Boolean(country && language && country !== language), scores: { ar: 0, tr: 0, en: 0 }, policyVersion: regionPolicy.version, source: 'migration' as const } };
    record('users', user.id, user, next); return next;
  });
  state.companions = state.companions.map(row => {
    if (row.region) return row;
    const owner = state.users.find(u => u.id === row.userId);
    const serviceRegion = row.serviceLanguage === 'en' ? 'en' : languageRegion(row.serviceLanguage);
    const region = serviceRegion ?? owner?.region;
    if (!region) return row;
    const next = { ...row, region }; record('companions', row.id, row, next); return next;
  });
  // Explicit giftedBalance is retained; missing bucket information is entirely purchased.
  for (const [key, wallet] of Object.entries(state.wallets)) {
    // Purchased debt after a chargeback must remain debt, even with gifts present.
    if (source.schemaVersion >= 16) continue;
    const next = { ...wallet, giftedBalance: wallet.giftedBalance ?? 0 };
    record('wallets', key, wallet, next); state.wallets[key] = next;
  }
  state.schemaVersion = targetVersion;
  return { state, manifest };
}

/** Compare entire changed records before rolling anything back, so concurrent runtime edits cannot be lost. */
export function rollbackRegions(source: PersistedState, manifest: RegionMigrationManifest): PersistedState {
  if (manifest.version !== 1 || source.schemaVersion !== manifest.targetVersion) throw new Error('MIGRATION_VERSION');
  validateRegionMigrationSource(source);
  const state = structuredClone(source);
  for (const change of manifest.changes) {
    const collection = state[change.collection];
    const index = Array.isArray(collection) ? collection.findIndex(row => row.id === change.key) : change.key;
    const row = (collection as unknown as Record<string | number, unknown>)[index];
    if (!row || hash(row) !== hash(change.after)) throw new Error('MIGRATION_ROLLBACK_CONFLICT');
    if (change.collection === 'users' && hasAgencyTie(state, change.key) &&
        (change.before as { region?: string })?.region !== (change.after as { region?: string })?.region) {
      throw Error(REGION_AGENCY_MEMBERSHIP_ACTIVE_ERROR);
    }
  }
  for (const change of manifest.changes) {
    const collection = state[change.collection];
    const index = Array.isArray(collection) ? collection.findIndex(row => row.id === change.key) : change.key;
    (collection as unknown as Record<string | number, unknown>)[index] = structuredClone(change.before);
  }
  // Restoring the old version is safe only when the complete source is restored.
  const older = { ...state, schemaVersion: manifest.sourceVersion };
  if (hash(older) !== manifest.sourceHash) throw new Error('MIGRATION_ROLLBACK_CONFLICT');
  return older;
}
