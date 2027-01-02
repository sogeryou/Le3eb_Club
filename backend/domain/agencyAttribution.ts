import type { AssetLedgerEntry } from '../../shared/assetLedger.js';
import type { PersistedState } from './types.js';

type Source = Pick<PersistedState, 'agencies' | 'agencyMemberships' | 'agencyOrderAttributions'>;

// Snapshot identity, not access or commission eligibility. A later transfer must
// never reclassify a previously posted order as the new owner's own order.
export function captureAgencyOrder(state: Source, income: AssetLedgerEntry) {
  const rows = state.agencyOrderAttributions ??= [];
  const id = income.referenceId;
  if (rows.some(row => row.id === id)) throw Error('AGENCY_ORDER_ALREADY_ATTRIBUTED');
  const member = state.agencyMemberships?.find(m => m.userId === income.userId && m.leftAt == null);
  const agency = member && state.agencies?.find(a => a.id === member.agencyId && a.status === 'ACTIVE');
  rows.push({
    id, incomeEntryId: income.id, recipientId: income.userId, settledAt: income.timestamp,
    diamonds: income.deltas.DIAMOND_AVAILABLE!, ownerOrder: agency?.ownerId === income.userId,
    ...(agency && member ? { agencyId: agency.id, membershipId: member.id, ownerId: agency.ownerId } : {}),
  });
}

// Validate recorded facts against the immutable income, never today's roster.
export function validateAgencyOrders(state: Pick<PersistedState, 'agencyOrderAttributions' | 'assetLedgerEntries'>) {
  if (!state.agencyOrderAttributions?.length) return;
  const entries = new Map(state.assetLedgerEntries?.map(e => [e.id, e]));
  const seen = new Set<string>();
  for (const row of state.agencyOrderAttributions) {
    const income = entries.get(row.incomeEntryId);
    const binding = [row.agencyId, row.membershipId, row.ownerId];
    if (!row.id || seen.has(row.id) || !income || income.category !== 'ORDER_INCOME' ||
      income.referenceType !== 'ORDER' || income.referenceId !== row.id || income.userId !== row.recipientId ||
      income.timestamp !== row.settledAt || income.deltas.DIAMOND_AVAILABLE !== row.diamonds ||
      !Number.isSafeInteger(row.diamonds) || row.diamonds <= 0 || row.ownerOrder !== (row.ownerId === row.recipientId) ||
      !(binding.every(v => v === undefined) || binding.every(v => typeof v === 'string' && v.length))) {
      throw Error('AGENCY_ORDER_ATTRIBUTION_INVALID');
    }
    seen.add(row.id);
  }
}
