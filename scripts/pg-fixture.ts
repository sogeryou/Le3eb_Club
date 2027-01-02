import { z } from 'zod';
import { snapshotSchema, collectionModels } from './pg-snapshot-schema.js';

/** Synthetic only: fills every persisted field, including optional nested data. */
function sample(schema: z.ZodTypeAny, key = ''): unknown {
  if (schema instanceof z.ZodDefault) return sample(schema.removeDefault(), key);
  if (schema instanceof z.ZodNull) return null;
  if (schema instanceof z.ZodOptional) return sample(schema.unwrap(), key);
  if (schema instanceof z.ZodLiteral) return schema.value;
  if (schema instanceof z.ZodUnion) return sample(schema.options[0], key);
  if (schema instanceof z.ZodString) return key === 'email' ? 'synthetic@fixture.invalid' : 'synthetic';
  if (schema instanceof z.ZodNumber) return /At$|timestamp|lastUpdated|lastReset/i.test(key) ? 1700000000000 : /amount|balance|price|rate|fee|payout|coins|diamonds|value|minSpend|debt/i.test(key) ? 1.234567891011 : 1;
  if (schema instanceof z.ZodBoolean) return true;
  if (schema instanceof z.ZodArray) return [sample(schema.element, key)];
  if (schema instanceof z.ZodTuple) return schema.items.map((s: z.ZodTypeAny) => sample(s));
  if (schema instanceof z.ZodRecord) return { synthetic: sample(schema.valueSchema) };
  if (schema instanceof z.ZodObject) return Object.fromEntries(Object.entries(schema.shape).map(([k, s]) => [k, sample(s as z.ZodTypeAny, k)]));
  return { synthetic: true };
}

export function syntheticSnapshot() {
  const state = sample(snapshotSchema) as Record<string, unknown>;
  state.schemaVersion = 14;
  for (const key of ['assetLedgerEntries','assetLots','assetAllocationEdges','debtObligations','companionGames','companionServices','gamePolicies','playerIdempotencyRecords','companionLevels','companionLevelSettlements','companionLoginDays','companionSettlementRuns','companionLevelConfigs','playerApplications','playerDrafts','agencies','agencyOrderAttributions','agencyMemberships','agencyApplications','agencyInvitations','agencyCooldowns','agencyWrites']) state[key] = [];
  state.localSeedOnly = true;
  // A real conversation has two distinct participants; both belong to this snapshot.
  const users = state.users as Record<string, unknown>[];
  users.push({ ...users[0], id: 'synthetic-peer', email: 'peer@fixture.invalid', googleSubject: 'synthetic-peer', appleSubject: 'synthetic-apple-peer' });
  const conversation = (state.conversations as Record<string, unknown>[])[0];
  conversation.participants = ['synthetic', 'synthetic-peer'];
  conversation.readThrough = { synthetic: 1, 'synthetic-peer': 0 };
  for (const [collection, config] of Object.entries(collectionModels)) {
    if (!config.array && collection !== 'dailyRechargeLimits') {
      const value = (state[collection] as Record<string, Record<string, unknown>>).synthetic;
      value[config.key] = 'synthetic';
    }
  }
  return snapshotSchema.parse(state);
}
