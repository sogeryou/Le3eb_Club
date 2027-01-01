import { reviewedAdjust } from '../helpers/financeReview.js';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { isolatedApp } from '../helpers/isolatedApp.js';
import { LOCAL_SEED_ACCOUNTS, LOCAL_SEED_PASSWORD } from '../../scripts/seed-local.js';

// Synthetic data only: a closed account that exists nowhere but in this disposable copy.
const CLOSED = 'ret_closed_fixture';
const DAY = 86_400_000;
let app: Awaited<ReturnType<typeof isolatedApp>>;
let sealedAuditId = '';
const avatar = () => path.join(app.root, 'backend/data/avatars/uploads', CLOSED, 'avatars/synthetic.png');
const ticketKey = `uploads/${CLOSED}/tickets/${'a'.repeat(32)}.png`;
const ticketFile = () => path.join(app.root, 'backend/data/ticket-attachments', ticketKey);
const strayReport = () => path.join(app.root, 'backend/data/report-attachments/uploads', CLOSED, 'reports', 'b'.repeat(32) + '.png');
const runLogFile = () => path.join(app.root, 'backend/data/retention-runs.json');
const runLog = () => existsSync(runLogFile()) ? JSON.parse(readFileSync(runLogFile(), 'utf8')) : [];
// The first start writes its own summary before the fixture exists; only runs after the restart count.
let runsBeforeFixture = 0;

const emailOf = (prefix: string) => LOCAL_SEED_ACCOUNTS.find(a => a.email.startsWith(prefix))!.email;
const call = (url: string, token?: string, body?: unknown, method = body === undefined ? 'GET' : 'POST') => fetch(app.origin + url, {
  method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
  body: body === undefined ? undefined : JSON.stringify(body),
});
const loginAs = (prefix: string) => call('/api/auth/login', undefined, { email: emailOf(prefix), password: LOCAL_SEED_PASSWORD }).then(r => r.json());

beforeAll(async () => {
  app = await isolatedApp({ secondReviewer: true });
  const admin = await loginAs('admin@');
  const buyer = await loginAs('buyer1@');
  // Any admin action writes an audit entry; it becomes the sealed one below.
  expect((await reviewedAdjust(app.origin, admin.token, buyer.user.id, { coinDelta: 1, reason: 'retention fixture' })).status).toBe(200);
  await app.restart({}, () => {
    const state = app.state();
    const now = Date.now();
    runsBeforeFixture = runLog().length;
    sealedAuditId = state.auditLogs[0].id;
    state.users.push({ id: CLOSED, username: 'Deleted account', email: 'deleted-00000000-0000-4000-8000-000000000000@deleted.invalid',
      passwordHash: '', role: 'USER', createdAt: 1, accountStatus: 'FROZEN', authVersion: 1,
      deletion: { requestId: 'req_fixture', requestedAt: now - 2000 * DAY, executeAfter: now - 1993 * DAY, confirmedDiamonds: 0,
        assetSnapshot: { coins: 0, diamonds: 0, revision: 'fixture' }, anonymizedAt: now - 1993 * DAY, retentionReviewRequired: true,
        avatarCleanupPending: false, forfeited: { coins: 0, diamonds: 0 }, retention: { sealedAuditIds: [sealedAuditId] } } });
    state.sessions.fixture_session = { token: 'fixture_session', userId: CLOSED, expiresAt: now + DAY };
    state.relationships.push({ actorId: CLOSED, userId: buyer.user.id, type: 'FOLLOW', createdAt: 1 });
    state.tickets.push({ id: 'ticket_fixture', userId: CLOSED, subject: 'synthetic', body: 'synthetic', status: 'RESOLVED',
      createdAt: now - 1995 * DAY, resolvedAt: now - 1994 * DAY, responses: [],
      attachments: [{ id: 'att_fixture', key: ticketKey, mime: 'image/png' }] });
    writeFileSync(path.join(app.root, 'backend/data/storage.json'), JSON.stringify(state));
    for (const file of [avatar(), ticketFile(), strayReport()]) {
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, 'synthetic');
    }
  });
}, 40000);
afterAll(async () => { if (app) await app.stop(); });

it('only counts by default: the start-up run and an admin preview leave data and files in place', async () => {
  await expect.poll(() => runLog().length, { timeout: 15000 }).toBeGreaterThan(runsBeforeFixture);
  expect(runLog()[0]).toMatchObject({ mode: 'DRY_RUN', trigger: 'TIMER', accountsScanned: 1, accountsPurged: 0 });

  const admin = await loginAs('admin@');
  const view = await (await call('/api/admin/account-deletion/retention', admin.token)).json();
  expect(view.enabled).toBe(false);
  expect(view.holds).toEqual([]);
  expect(view.categories.find((c: { id: string }) => c.id === 'payout-account-saved').status).toBe('ACTIVE');
  expect(view.categories.find((c: { id: string }) => c.id === 'profile-identity')).toEqual(
    { id: 'profile-identity', tier: 'PROFILE_30D', action: 'DELETE', status: 'ACTIVE', anchor: 'REQUESTED' });

  const response = await call('/api/admin/account-deletion/retention/preview', admin.token, {});
  expect(response.status).toBe(200);
  const text = await response.text();
  expect(text).not.toContain(CLOSED);
  const preview = JSON.parse(text);
  expect(preview).toMatchObject({ mode: 'DRY_RUN', trigger: 'ADMIN', accountsScanned: 1, accountsPurged: 0 });
  expect(preview.categories['profile-sessions']).toMatchObject({ dueAccounts: 1, dueItems: 1, purgedItems: 0 });
  expect(preview.categories['social-relationships'].dueItems).toBe(1);
  expect(preview.categories['profile-images'].dueItems).toBe(1);

  const state = app.state();
  expect(state.sessions.fixture_session).toBeTruthy();
  expect(state.relationships.some((edge: { actorId: string }) => edge.actorId === CLOSED)).toBe(true);
  expect(preview.categories['support-tickets'].dueItems).toBe(1);
  expect(state.tickets.some((ticket: { id: string }) => ticket.id === 'ticket_fixture')).toBe(true);
  for (const file of [avatar(), ticketFile(), strayReport()]) expect(existsSync(file)).toBe(true);
  expect(JSON.stringify(runLog())).not.toContain(CLOSED);
});

it('requires the risk review permission', async () => {
  const content = await loginAs('content-admin@');
  const buyer = await loginAs('buyer1@');
  expect((await call('/api/admin/account-deletion/retention')).status).toBe(401);
  for (const token of [content.token, buyer.token]) {
    expect((await call('/api/admin/account-deletion/retention', token)).status).toBe(403);
    expect((await call('/api/admin/account-deletion/retention/preview', token, {})).status).toBe(403);
    expect((await call(`/api/admin/account-deletion/retention/holds/${CLOSED}`, token, { retain: false }, 'PUT')).status).toBe(403);
  }
});

it('sets and clears an administrator retain mark, with error codes for bad input', async () => {
  const admin = await loginAs('admin@');
  const hold = (userId: string, body: unknown) => call(`/api/admin/account-deletion/retention/holds/${userId}`, admin.token, body, 'PUT');
  const bad = await hold(CLOSED, { retain: true });
  expect(bad.status).toBe(422);
  expect((await bad.json()).error.code).toBe('RETENTION_HOLD_INVALID');
  const missing = await hold('local_buyer_2', { retain: true, reasonCode: 'LEGAL' });
  expect(missing.status).toBe(404);
  expect((await missing.json()).error.code).toBe('RETENTION_ACCOUNT_NOT_FOUND');

  const set = await hold(CLOSED, { retain: true, reasonCode: 'LEGAL', note: 'synthetic note' });
  expect(set.status).toBe(200);
  expect((await set.json()).retain).toMatchObject({ reasonCode: 'LEGAL', note: 'synthetic note' });
  const view = await (await call('/api/admin/account-deletion/retention', admin.token)).json();
  expect(view.holds).toMatchObject([{ userId: CLOSED, reasons: ['ADMIN_RETAIN'] }]);
  const preview = await (await call('/api/admin/account-deletion/retention/preview', admin.token, {})).json();
  expect(preview).toMatchObject({ accountsHeld: 1, holds: { ADMIN_RETAIN: 1 } });
  expect(JSON.stringify(preview)).not.toContain('synthetic note');

  expect((await hold(CLOSED, { retain: false })).status).toBe(200);
  expect((await (await call('/api/admin/account-deletion/retention', admin.token)).json()).holds).toEqual([]);
});

it('shows a sealed audit entry to the highest admin role only', async () => {
  const admin = await loginAs('admin@');
  const content = await loginAs('content-admin@');
  for (const url of ['/api/admin/audit-logs?pageSize=100', '/api/admin/audit-logs/export', '/api/admin/dashboard']) {
    expect(await (await call(url, admin.token)).text()).toContain(sealedAuditId);
    const limited = await call(url, content.token);
    // The export is for the highest admin role alone; the list and the dashboard leave the sealed entry out.
    expect(limited.status).toBe(url.includes('/export') ? 403 : 200);
    expect(await limited.text()).not.toContain(sealedAuditId);
  }
});

it('removes due data and files once the switch is on, and a second start changes nothing more', async () => {
  await app.restart({ ACCOUNT_RETENTION_PURGE_ENABLED: 'true' });
  await expect.poll(() => runLog()[0].mode).toBe('PURGE');
  expect(runLog()[0]).toMatchObject({ trigger: 'TIMER', accountsPurged: 1, accountsFailed: 0 });
  expect(runLog()[0].categories['profile-sessions'].purgedItems).toBe(1);
  let state = app.state();
  expect(state.sessions.fixture_session).toBeUndefined();
  expect(state.relationships.some((edge: { actorId: string }) => edge.actorId === CLOSED)).toBe(false);
  expect(state.tickets.some((ticket: { id: string }) => ticket.id === 'ticket_fixture')).toBe(false);
  expect(existsSync(avatar())).toBe(false);
  expect(existsSync(ticketFile())).toBe(false);
  const closed = state.users.find((user: { id: string }) => user.id === CLOSED);
  expect(closed.deletion.retention.profileFilesPurgedAt).toBeGreaterThan(0);
  expect(state.auditLogs.some((log: { action: string; targetId: string }) => log.action === 'ACCOUNT_RETENTION_PURGED' && log.targetId === CLOSED)).toBe(true);
  // Other accounts are untouched.
  expect(state.users.filter((user: { deletion?: unknown }) => !user.deletion).map(user => user.id).sort())
    .toEqual([...LOCAL_SEED_ACCOUNTS.map(user => user.id), 'local_second'].sort());

  // Uploads that were never attached go on the next run, once no ticket or report of the account is left.
  let runs = runLog().length;
  await app.restart();
  await expect.poll(() => runLog().length).toBe(runs + 1);
  expect(runLog()[0].categories['security-upload-leftovers'].purgedItems).toBe(1);
  expect(existsSync(strayReport())).toBe(false);

  runs = runLog().length;
  await app.restart();
  await expect.poll(() => runLog().length).toBe(runs + 1);
  expect(runLog()[0]).toMatchObject({ mode: 'PURGE', accountsPurged: 0, accountsFailed: 0 });
  state = app.state();
  expect(state.auditLogs.filter((log: { action: string }) => log.action === 'ACCOUNT_RETENTION_PURGED')).toHaveLength(2);
}, 40000);
