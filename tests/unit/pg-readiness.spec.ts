import { describe, expect, it } from 'vitest';
import { createPgProbe } from '../../backend/storage/postgres.js';

describe('PG readiness probe', () => {
  it('does not claim PG healthy when unconfigured', async () => {
    const probe = createPgProbe(undefined);
    expect(await probe.ping()).toBe(false);
    await probe.close();
  });
  it('returns false for an unreachable configured database', async () => {
    const probe = createPgProbe('postgresql://test:test@127.0.0.1:1/absent');
    expect(await probe.ping()).toBe(false);
    await probe.close();
  });
});
