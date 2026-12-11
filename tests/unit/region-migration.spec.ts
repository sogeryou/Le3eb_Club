import { expect, it } from 'vitest';
import { defaultState } from '../../backend/state/jsonState.js';
import { migrateRegions, rollbackRegions } from '../../backend/domain/regionMigration.js';

it('places only agreeing country/language and keeps ambiguous residence in review', () => {
  const source = defaultState();
  source.users = ['SY', 'TR', 'DE'].map((country, i) => ({ id: String(i), username: 'Test', email: i + '@example.invalid', passwordHash: '', role: 'USER', createdAt: 1, country, systemLanguage: ['ar', 'ar', 'en'][i] }));
  source.wallets['0'] = { userId: '0', balance: 42, lastUpdated: 1 };
  const { state, manifest } = migrateRegions(source);
  expect(state.users.map(u => u.region)).toEqual(['ar', undefined, 'en']);
  expect(state.users[1].regionReviewRequired).toBe(true);
  expect(state.wallets['0'].giftedBalance ?? 0).toBe(0);
  expect(source.users[0].region).toBeUndefined();
  expect(rollbackRegions(state, manifest)).toEqual(source);
  state.users[0].username = 'Runtime edit';
  expect(() => rollbackRegions(state, manifest)).toThrow('MIGRATION_ROLLBACK_CONFLICT');
});
it('is repeatable and refuses a future data version', () => {
  const first = migrateRegions(defaultState());
  expect(migrateRegions(first.state).manifest.changes).toHaveLength(0);
  expect(() => migrateRegions({ ...defaultState(), schemaVersion: 999 })).toThrow('MIGRATION_VERSION');
});

it.each([
  { users: [null] }, { users: [{ id: 'broken' }] }, { wallets: [] },
  { wallets: { u: { userId: 'u', balance: 10, giftedBalance: -1, lastUpdated: 1 } } },
  { orders: [{ id: 'broken', coinSplit: { purchased: 0, gifted: -1 } }] },
  { regionRequests: [{ id: 'broken', target: 'unknown' }] }, { unknownCollection: [] },
])('rejects malformed source before backfilling any records: %j', invalid => {
  const source = { ...defaultState(), ...invalid };
  const before = structuredClone(source);
  expect(() => migrateRegions(source as ReturnType<typeof defaultState>)).toThrow('MIGRATION_STRUCTURE_INVALID');
  expect(source).toEqual(before);
});

it('refuses duplicate and mismatched identities before writing a manifest', () => {
  const source = defaultState();
  const user = { id: 'u', username: 'Test', email: 'u@example.invalid', passwordHash: '', role: 'USER' as const, createdAt: 1 };
  source.users = [user, { ...user }];
  expect(() => migrateRegions(source)).toThrow('MIGRATION_IDENTITY_INVALID');
  source.users = [user]; source.wallets.u = { userId: 'other', balance: 0, lastUpdated: 1 };
  expect(() => migrateRegions(source)).toThrow('MIGRATION_IDENTITY_INVALID');
});

it('preserves purchased debt, upgrades only super-admin permission and rolls back exactly', () => {
  const source = defaultState(); source.schemaVersion = 12;
  source.wallets.u = { userId: 'u', balance: 10, giftedBalance: 30, lastUpdated: 1 };
  source.users = ['SUPER_ADMIN', 'FINANCE_ADMIN'].map((adminRoleTemplate, i) => ({
    id: String(i), username: 'Test', email: i + '@example.invalid', passwordHash: '', role: 'ADMIN',
    adminRoleTemplate: adminRoleTemplate as 'SUPER_ADMIN' | 'FINANCE_ADMIN', permissions: [], createdAt: 1,
  }));
  const { state, manifest } = migrateRegions(source);
  expect(state.wallets.u).toEqual(source.wallets.u);
  expect(state.users[0].permissions).toEqual(['REGION_REVIEW']);
  expect(state.users[1].permissions).toEqual([]);
  expect(rollbackRegions(state, manifest)).toEqual(source);
  expect(migrateRegions(state).manifest.changes).toHaveLength(0);
});
