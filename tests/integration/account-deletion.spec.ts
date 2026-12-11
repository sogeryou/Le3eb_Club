import { afterAll, beforeAll, expect, it } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { isolatedApp } from '../helpers/isolatedApp.js';
import { LOCAL_SEED_ACCOUNTS, LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';

let app: Awaited<ReturnType<typeof isolatedApp>>;
beforeAll(async () => { app = await isolatedApp(); }, 25000);
afterAll(async () => { if (app) await app.stop(); });
const email = LOCAL_SEED_ACCOUNTS.find(a => a.email.startsWith('buyer1@'))!.email;
const call = (url: string, token?: string, body?: unknown) => fetch(app.origin + url, {
  method: body === undefined ? 'GET' : 'POST',
  headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
  body: body === undefined ? undefined : JSON.stringify(body),
});
const login = () => call('/api/auth/login', undefined, { email, password: LOCAL_SEED_PASSWORD }).then(r => r.json());
async function mailCode(purpose: string) {
  let code = '';
  await expect.poll(() => {
    try {
      const row = readFileSync(path.join(app.root, 'logs/dev.log'), 'utf8').split('\n').reverse()
        .find(line => line.includes('auth_email_code') && line.includes(email) && JSON.parse(line).purpose === purpose && !usedMailRows.has(line));
      code = row ? JSON.parse(row).code : '';
      if (row) usedMailRows.add(row);
    } catch { /* local mail log flush */ }
    return code;
  }).toMatch(/^\d{6}$/);
  return code;
}
const usedMailRows = new Set<string>();

it('binds deletion codes, blocks all business tokens and grants only cancellable login proof', async () => {
  const session = await login();
  expect((await call('/api/account/deletion', session.token)).status).toBe(200);
  expect((await call('/api/account/deletion/code', session.token, {})).status).toBe(200);
  expect((await call('/api/account/deletion/code', session.token, {})).status).toBe(429);
  const code = await mailCode('delete:' + session.user.id);
  const other = await (await call('/api/auth/login', undefined, { email: 'buyer2@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD })).json();
  expect((await call('/api/account/deletion', other.token, { code, confirmCoins: true, abandonDiamonds: true, diamondBalance: 0 })).status).toBe(401);
  expect((await call('/api/auth/email-code/login', undefined, { email, code })).status).toBe(401);
  expect((await call('/api/account/deletion', session.token, { code, confirmCoins: true, abandonDiamonds: true, diamondBalance: 0 })).status).toBe(202);
  for (const token of [session.token, session.legacyToken]) {
    expect((await call('/api/auth/session', token)).status).toBeGreaterThanOrEqual(400);
    expect((await call('/api/wallet/balance', token)).status).toBeGreaterThanOrEqual(400);
  }
  expect((await call('/api/auth/refresh', undefined, { refreshToken: session.refreshToken })).status).toBe(401);
  const restricted = await login();
  expect(restricted.kind).toBe('deletion');
  expect(restricted.token).toBeUndefined();
  expect((await call('/api/wallet/balance', restricted.cancellationToken)).status).toBe(401);
  expect((await call('/api/account/deletion/cancel', session.token, {})).status).toBe(401);
  expect((await call('/api/auth/email-code/send', undefined, { email })).status).toBe(200);
  const loginCode = await mailCode('login');
  const welcome = await (await call('/api/auth/welcome/email', undefined, { email, code: loginCode })).json();
  expect(welcome).toMatchObject({ kind: 'deletion' });
  expect(welcome.token).toBeUndefined();
  expect((await call('/api/account/deletion/cancel', restricted.cancellationToken, {})).status).toBe(200);
  expect((await call('/api/account/deletion/cancel', restricted.cancellationToken, {})).status).toBe(409);
  expect((await call('/api/auth/session', session.token)).status).toBe(401);
  const fresh = await login();
  expect((await call('/api/wallet/balance', fresh.token)).status).toBe(200);
  expect((await call('/api/account/deletion', fresh.token, { code, confirmCoins: true, abandonDiamonds: true, diamondBalance: 0 })).status).toBe(401);
}, 30000);

it('executes due requests after restart, keeps ledger amounts and allows the email to register a new userId', async () => {
  const session = await login();
  // Restart clears only in-memory verification cooldown; persisted lifecycle remains authoritative.
  await app.restart();
  expect((await call('/api/account/deletion/code', session.token, {})).status).toBe(200);
  const code = await mailCode('delete:' + session.user.id);
  expect((await call('/api/account/deletion', session.token, { code, confirmCoins: true, abandonDiamonds: true, diamondBalance: 0 })).status).toBe(202);
  const state = app.state();
  await app.restart({}, () => {
    const fixture = app.state();
    fixture.users.find((u: { id: string }) => u.id === session.user.id).deletion.executeAfter = Date.now() - 1;
    writeFileSync(path.join(app.root, 'backend/data/storage.json'), JSON.stringify(fixture));
  });
  const tombstone = app.state().users.find((u: { id: string }) => u.id === session.user.id);
  expect(tombstone.deletion.anonymizedAt).toBeTypeOf('number');
  expect(tombstone.email).not.toBe(email);
  expect(tombstone.passwordHash).toBe('');
  expect((await login()).token).toBeUndefined();
  expect((await call('/api/auth/register', undefined, { username: 'Fresh Player', email, password: 'FreshPassword123!' })).status).toBe(201);
  expect(app.state().users.find((u: { email: string }) => u.email === email).id).not.toBe(session.user.id);
  const oldEntries = state.walletTransactions.filter((t: { userId: string }) => t.userId === session.user.id);
  for (const entry of oldEntries) expect(app.state().walletTransactions.find((t: { id: string }) => t.id === entry.id)).toEqual(entry);
}, 60000);
