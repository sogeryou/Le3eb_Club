import { expect, it } from 'vitest';
import { defaultState } from '../../backend/state/jsonState.js';
import { migrateRegions, rollbackRegions } from '../../backend/domain/regionMigration.js';

it('places test accounts directly by registration country and queues missing-country accounts for review', () => {
  const source = defaultState();
  source.users = [
    { id: '0', username: 'Syria', email: '0@example.invalid', passwordHash: '', role: 'USER', createdAt: 1, country: 'SY', systemLanguage: 'tr' },
    { id: '1', username: 'Turkey', email: '1@example.invalid', passwordHash: '', role: 'USER', createdAt: 1, country: 'TR' },
    { id: '2', username: 'Germany', email: '2@example.invalid', passwordHash: '', role: 'USER', createdAt: 1, country: 'DE', systemLanguage: 'en' },
    { id: '3', username: 'Unspecified', email: '3@example.invalid', passwordHash: '', role: 'USER', createdAt: 1, country: 'ZZ' },
  ];
  source.wallets['0'] = { userId: '0', balance: 42, lastUpdated: 1 };
  const { state, manifest } = migrateRegions(source);
  expect(state.users.map(u => u.region)).toEqual(['ar', 'tr', 'en', undefined]);
  expect(state.users[0].regionReviewRequired).toBe(false);
  expect(state.users[1].regionDecision?.reason).toBe('registration-country');
  expect(state.users[3].regionReviewRequired).toBe(true);
  expect(state.users[3].regionDecision?.reason).toBe('missing-registration-country');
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

it('does not place an unplaced member or roll back placement after joining', () => {
  const source = defaultState();
  source.users = [{ id: 'u', username: 'Member', email: 'u@example.invalid', passwordHash: '', role: 'USER', createdAt: 1, country: 'TR' }];
  const { state, manifest } = migrateRegions(source);
  for (const snapshot of [source, state]) {
    snapshot.agencies = [{ id: 'a', ownerId: 'u', publicId: '123456', version: 1, createdAt: 2,
      region: 'ar', profile: { name: 'Agency', intro: '' }, status: 'ACTIVE' }];
    snapshot.agencyMemberships = [{ id: 'term', agencyId: 'a', userId: 'u', joinedAt: 2 }];
  }
  const before = structuredClone([source, state]);
  expect(() => migrateRegions(source)).toThrow('REGION_AGENCY_MEMBERSHIP_ACTIVE');
  expect(() => rollbackRegions(state, manifest)).toThrow('REGION_AGENCY_MEMBERSHIP_ACTIVE');
  expect([source, state]).toEqual(before);
});
