import type { PersistedState } from './types.js';

// Membership is a transfer constraint even when account restrictions disable
// reviewer access. Read the current arrays: agency writes replace them atomically.
export function hasAgencyTie(state: Pick<PersistedState, 'agencyMemberships' | 'agencies'>, userId: string) {
  return state.agencyMemberships?.some(m => m.userId === userId && m.leftAt == null) ||
    state.agencies?.some(a => a.ownerId === userId && a.status === 'ACTIVE') || false;
}
