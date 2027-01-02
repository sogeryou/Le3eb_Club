import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startAdminFixtureApp } from '../helpers/adminFixture.js';

// Malformed admin input must be refused with 400 and must not change stored data.

describe.sequential('admin input validation', () => {
  let fx: Awaited<ReturnType<typeof startAdminFixtureApp>>;
  beforeAll(async () => { fx = await startAdminFixtureApp(); }, 60_000);
  afterAll(async () => { if (fx) await fx.stop(); }, 10_000);

  const refused = async (method: string, url: string, body: object, collection: string, id: string) => {
    const before = JSON.stringify(fx.find(collection, id));
    const result = await fx.call(method, url, fx.tokens.super, body);
    expect(result.status, JSON.stringify(body)).toBe(400);
    expect(JSON.stringify(fx.find(collection, id)), 'stored record changed').toBe(before);
  };

  it('grants only whole, bounded voucher amounts', async () => {
    const url = '/api/admin/operations/users/local_buyer_1/voucher';
    const coins = () => fx.app.state().wallets.local_buyer_1.balance;
    const before = coins();
    for (const body of [{ coins: 1.5 }, { coins: '10' }, { coins: Number.MAX_SAFE_INTEGER + 1 }, { coins: 5, code: 'x'.repeat(200) }]) {
      expect((await fx.call('POST', url, fx.tokens.super, body)).status, JSON.stringify(body)).toBe(400);
    }
    expect(coins()).toBe(before);
  });

  it('accepts only known ban modules with true/false values', async () => {
    const url = '/api/admin/operations/users/local_buyer_2/account-status';
    for (const banModules of [{ chat: true }, { ORDER: 'yes' }, ['ORDER'], { ORDER: true, __proto__x: true }]) {
      await refused('POST', url, { accountStatus: 'FROZEN', banModules }, 'users', 'local_buyer_2');
    }
  });

  it('accepts only APPROVE or REJECT when moderating a review', async () => {
    await refused('POST', '/api/admin/reviews/fx_review/moderate', { action: 'MAYBE' }, 'reviews', 'fx_review');
    await refused('POST', '/api/admin/reviews/fx_review/moderate', { action: 'REJECT', reason: 'x'.repeat(2000) }, 'reviews', 'fx_review');
  });

  it('validates admin profile edits instead of ignoring bad fields', async () => {
    const url = '/api/admin/operations/users/local_buyer_2/profile';
    for (const body of [
      { username: 'x'.repeat(200) },
      { username: '<script>' },
      { username: 42 },
      { country: 'Atlantis' },
      { phone: 'x'.repeat(100) },
      { gender: 'X' },
    ]) {
      await refused('POST', url, body, 'users', 'local_buyer_2');
    }
  });

  it('requires a text reason and note of sensible length', async () => {
    await refused('POST', '/api/admin/operations/users/local_buyer_1/wallet-adjust', { coinDelta: 5, reason: { toString: 'x' } }, 'users', 'local_buyer_1');
    await refused('POST', '/api/admin/operations/users/local_buyer_1/wallet-adjust', { coinDelta: 5, reason: 'x'.repeat(2000) }, 'users', 'local_buyer_1');
    await refused('POST', '/api/admin/operations/withdrawals/fx_withdrawal/review', { decision: 'REJECT', note: 'x'.repeat(2000) }, 'withdrawalRequests', 'fx_withdrawal');
    await refused('POST', '/api/admin/operations/reports/fx_report/resolve', { status: 'RESOLVED', note: ['x'] }, 'moderationReports', 'fx_report');
  });

  it('still accepts well-formed input after all of the above', async () => {
    expect((await fx.call('POST', '/api/admin/operations/users/local_buyer_1/voucher', fx.tokens.super, { coins: 10, code: 'OK' })).status).toBe(202);
    expect((await fx.call('POST', '/api/admin/operations/users/local_buyer_2/account-status', fx.tokens.super,
      { accountStatus: 'FROZEN', banModules: { ORDER: true, POST: false } })).status).toBe(200);
    expect((await fx.call('POST', '/api/admin/reviews/fx_review/moderate', fx.tokens.super, { action: 'APPROVE' })).status).toBe(200);
    expect((await fx.call('POST', '/api/admin/operations/users/local_buyer_2/profile', fx.tokens.super,
      { username: 'Valid Name', country: 'SA', gender: 'M' })).status).toBe(200);
  });
});
