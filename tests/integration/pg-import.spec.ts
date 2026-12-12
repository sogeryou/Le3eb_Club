import { describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { importSnapshot } from '../../scripts/pg-import.js';
import { syntheticSnapshot } from '../../scripts/pg-fixture.js';
import { createPgProbe } from '../../backend/storage/postgres.js';
import { defaultState } from '../../backend/state/jsonState.js';
import { createAccountDeletion, COOLING_MS } from '../../backend/domain/accountDeletion.js';

describe.skipIf(!process.env.PG_IMPORT_TEST_URL)('isolated PG import transaction', () => {
  it('rolls back foreign-key failures, checks every collection, retries without duplication and refuses conflicting rows', async () => {
    const url = process.env.PG_IMPORT_TEST_URL!;
    const client = new PrismaClient({ datasources: { db: { url } }, log: [] });
    const probe = createPgProbe(url);
    try {
      // Never clear an existing database; callers must provide a clean dedicated DB.
      expect(await client.user.count()).toBe(0);
      const fixture = syntheticSnapshot();
      const overPrecision = structuredClone(fixture);
      overPrecision.wallets.synthetic.balance = 0.1234567890123;
      await expect(importSnapshot(client, overPrecision)).rejects.toThrow('Decimal precision');
      expect(await client.user.count()).toBe(0);
      const bad = structuredClone(fixture);
      bad.tickets[0].userId = 'absent';
      await expect(importSnapshot(client, bad)).rejects.toThrow();
      expect(await client.user.count()).toBe(0);
      expect(await client.companionExposureLog.count()).toBe(0);
      const first = await importSnapshot(client, fixture);
      expect((await client.user.findUnique({ where: { id: fixture.users[0].id } }))?.appleSubject).toBe(fixture.users[0].appleSubject);
      expect(Object.values(first).every(c => c.source > 0 && c.inserted === c.source && c.matched === c.source)).toBe(true);
      expect(await probe.ping()).toBe(true);
      const second = await importSnapshot(client, fixture);
      expect(Object.values(second).every(c => c.inserted === 0 && c.source === c.matched && c.before === c.after)).toBe(true);
      const conflict = structuredClone(fixture);
      conflict.users[0].username = 'conflicting';
      await expect(importSnapshot(client, conflict)).rejects.toThrow('Stored field conflict');
      const drift = fixture.users[0].id;
      await client.user.update({ where: { id: drift }, data: { username: 'database drift' } });
      await expect(importSnapshot(client, fixture)).rejects.toThrow('Stored field conflict');
    } finally { await probe.close(); await client.$disconnect(); }
  }, 30_000);
  it('imports v14 region, coin-bucket, and finalized account-deletion snapshots strictly and rejects tampered fields', async () => {
    const client = new PrismaClient({ datasources: { db: { url: process.env.PG_IMPORT_TEST_URL! } }, log: [] });
    try {
      const state = defaultState();
      const userId = 'account-deletion-mirror-user';
      state.users.push({
        id: userId, username: 'Before Name', email: 'before@fixture.invalid', passwordHash: 'before-hash',
        role: 'USER', region: 'tr', regionRevision: 1, createdAt: 1,
      });
      state.wallets[userId] = { userId, balance: 100, giftedBalance: 30, lastUpdated: 1 };
      const lifecycle = createAccountDeletion(state, () => {});
      lifecycle.request(userId, true, 1);
      lifecycle.executeDue(1 + COOLING_MS);

      const first = await importSnapshot(client, state);
      expect(first.users.inserted).toBe(1);
      expect(first.wallets.inserted).toBe(1);
      expect(first.walletTransactions.inserted).toBe(1);

      const second = await importSnapshot(client, state);
      expect(second.users.inserted).toBe(0);

      const tampered = structuredClone(state) as Record<string, unknown>;
      (tampered.users as Record<string, unknown>[])[0].extraUnknown = true;
      await expect(importSnapshot(client, tampered)).rejects.toThrow(/Invalid schema v11-v14 snapshot/);
    } finally { await client.$disconnect(); }
  }, 30000);

});
