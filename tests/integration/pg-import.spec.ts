import { describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { importSnapshot } from '../../scripts/pg-import.js';
import { syntheticSnapshot } from '../../scripts/pg-fixture.js';
import { createPgProbe } from '../../backend/storage/postgres.js';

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
});
