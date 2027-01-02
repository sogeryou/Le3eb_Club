import { validateAgencyOrders } from '../backend/domain/agencyAttribution.js';
import { validateAgencyState } from '../backend/domain/agencies.js';
import { unifyCoins, verifyLedgerInvariants, type LedgerStateSlice } from '../backend/domain/assetLedger.js';
import { verifyCompanionSplitInvariants } from '../backend/domain/companionProfile.js';
import { Prisma, PrismaClient } from '@prisma/client';
import { snapshotSchema, collectionModels } from './pg-snapshot-schema.js';

type Collection = keyof typeof collectionModels;
type Row = Record<string, unknown>;
const ordered: Collection[] = ['users', 'regionRequests', 'wallets', 'diamondWallets', 'sessions', 'dailyRechargeLimits', 'companions', 'companionGames', 'companionServices', 'gamePolicies', 'playerIdempotencyRecords', 'companionLevels', 'companionLevelSettlements', 'companionLoginDays', 'companionSettlementRuns', 'companionLevelConfigs', 'agencies', 'agencyOrderAttributions', 'agencyMemberships', 'agencyApplications', 'agencyInvitations', 'agencyCooldowns','agencyWrites', 'playerApplications', 'playerDrafts', 'conversations', 'orders', 'reviews', 'rechargeOrders', 'walletTransactions', 'diamondPolicies', 'financeReviews', 'savedPayoutAccounts', 'withdrawalRequests', 'riskEvents', 'auditLogs', 'moderationReports', 'moderationAppeals', 'couponTemplates', 'couponGrants', 'deviceBans', 'exposureLogs', 'tickets', 'homeBanners', 'communityPosts', 'relationships', 'socialNotifications', 'systemNotifications', 'pushDevices', 'greetings', 'assetLedgerEntries', 'assetLots', 'assetAllocationEdges', 'debtObligations'];

// JSON edges have no id. Encode the complete natural key without delimiter collisions.
function identityRow(collection: Collection, value: Row): Row {
  return collection === 'relationships'
    ? { ...value, id: JSON.stringify([value.actorId, value.userId, value.type]) }
    : value;
}

export function validateSnapshot(raw: unknown) {
  const result = snapshotSchema.safeParse(raw);
  // Map keys may contain tokens: do not expose validation values or paths.
  if (!result.success) throw new Error('Invalid schema v11-v14 snapshot');
  const state = result.data;
  validateAgencyState(state);
  validateAgencyOrders(state);
  for (const collection of ordered) {
    const config = collectionModels[collection];
    const seen = new Set<string>();
    for (const [mapKey, value] of Object.entries(state[collection])) {
      const row = identityRow(collection, value as Row);
      const identity = config.array ? row[config.key] : mapKey;
      if (typeof identity !== 'string' || !identity || seen.has(identity)) throw new Error(`Invalid or duplicate identity in ${collection}`);
      seen.add(identity);
      if (!config.array && collection !== 'dailyRechargeLimits' && row[config.key] !== mapKey) throw new Error(`Map identity mismatch in ${collection}`);
    }
  }
  if (state.schemaVersion < 15 && (state.assetLedgerEntries.length || state.assetLots.length ||
      state.assetAllocationEdges.length || state.debtObligations.length)) throw Error('LEDGER_VERSION_INVALID');
  if (state.schemaVersion < 17 && (state.companionGames.length || state.companionServices.length ||
      state.playerApplications.length || state.playerDrafts.length || state.gamePolicies.length || state.playerIdempotencyRecords.length)) throw Error('COMPANION_SPLIT_VERSION_INVALID');
  // Validate v15 via an isolated projection. The imported rows remain byte-for-byte historical.
  const projection = (state.schemaVersion === 15 ? structuredClone(state) : state) as LedgerStateSlice;
  if (state.schemaVersion === 15) unifyCoins(projection);
  if (state.schemaVersion >= 15 && !verifyLedgerInvariants(projection).balanced) {
    throw Error('LEDGER_MIGRATION_INVARIANT_FAILED');
  }
  if (state.schemaVersion >= 17 && !verifyCompanionSplitInvariants(state).ok) {
    throw Error('COMPANION_SPLIT_INVARIANT_FAILED');
  }
  return state;
}

function canonical(value: unknown): string {
  if (value instanceof Prisma.Decimal) return JSON.stringify(value.toNumber());
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
  return JSON.stringify(value);
}

type Delegate = {
  count(args?: unknown): Promise<number>;
  findUnique(args: unknown): Promise<Row | null>;
  create(args: unknown): Promise<Row>;
};

export async function importSnapshot(client: PrismaClient, raw: unknown) {
  const state = validateSnapshot(raw);
  return client.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(1123581321)`;
    const report: Record<string, { source: number; before: number; inserted: number; matched: number; after: number }> = {};
    for (const collection of ordered) {
      const config = collectionModels[collection];
      // Prisma validates dynamic delegates, fields and relationships at runtime.
      const delegate = (tx as unknown as Record<string, Delegate>)[config.model];
      const model = Prisma.dmmf.datamodel.models.find(m => m.name[0].toLowerCase() + m.name.slice(1) === config.model)!;
      const fields = model.fields.filter(f => f.kind !== 'object');
      const entries = Object.entries(state[collection]);
      const before = await delegate.count();
      let inserted = 0;
      for (const [mapKey, value] of entries) {
        const row: Row = { ...identityRow(collection, value as Row), ...(!config.array ? { [config.key]: mapKey } : {}) };
        const data: Row = {};
        for (const field of fields) {
          const value = row[field.name];
          if (value === undefined) continue;
          if (field.type === 'Decimal') {
            const decimal = new Prisma.Decimal(value as number);
            if (decimal.decimalPlaces() > 12 || decimal.abs().gte('1000000000000000000')) throw new Error(`Decimal precision exceeded in ${collection}`);
            data[field.name] = decimal;
          } else data[field.name] = value;
        }
        const where = { [config.key]: row[config.key] };
        let stored = await delegate.findUnique({ where });
        if (!stored) {
          stored = await delegate.create({ data });
          inserted++;
        }
        for (const field of fields) {
          if (canonical(stored[field.name]) !== canonical(row[field.name] ?? null)) throw new Error(`Stored field conflict in ${collection}`);
        }
      }
      const after = await delegate.count();
      const identities = entries.map(([key, row]) => config.array ? identityRow(collection, row as Row)[config.key] : key);
      const matched = await delegate.count({ where: { [config.key]: { in: identities } } });
      if (matched !== entries.length || after !== before + inserted) throw new Error(`Count validation failed in ${collection}`);
      report[collection] = { source: entries.length, before, inserted, matched, after };
    }
    return report;
  }, { timeout: 120_000, maxWait: 10_000, isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}
