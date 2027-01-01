import { reviewedAdjust } from '../helpers/financeReview.js';
import { payoutEnv, confirmedPayout } from '../helpers/payoutFixture';
import bs58check from 'bs58check';
import { expect as baseExpect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { payoutConfirmCopy } from '../../admin/payoutConfirmCopy';
import { fill as adminFill, withdrawalCopy } from '../../admin/withdrawalCopy';
import { verifyLedgerInvariants } from '../../backend/domain/assetLedger';
import { diamondCopy, fill } from '../../client/components/diamondCopy';
import { formatCurrency, formatNumber } from '../../client/i18n/format';
import { messages } from '../../client/i18n/messages';
import { sourceCopy } from '../../client/i18n/sourceCopy';
import { BUSINESS_TOKEN_KEY, BUSINESS_UI_AUTH_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { isolatedApp, type IsolatedApp } from '../helpers/isolatedApp';

// The admin withdrawals page after a transfer was recorded: awaiting arrival with the diamonds still
// frozen, then arrival confirmed, transfer returned, or never sent. Clicked in a browser against a
// disposable real backend; the wallet and ledger are read after every step.
// PAYOUT_SHOTS=<dir> also writes screenshots.
const expect = baseExpect.configure({ timeout: 15_000 });
const tron = { method: 'USDT', network: 'TRC20', address: bs58check.encode(Buffer.from([65, ...Array(20).fill(2)])) };
const PLAYER = 'local_player_ff';
const copy = withdrawalCopy.en, after = payoutConfirmCopy.en, mine = diamondCopy.en;
const shotDir = process.env.PAYOUT_SHOTS ? path.resolve(process.env.PAYOUT_SHOTS) : null;
const desktop = { width: 1280, height: 900 };

test.describe.serial('withdrawal: awaiting arrival, confirm arrival, return', () => {
  let app: IsolatedApp;
  let request: APIRequestContext;
  let admin: string, player: string, finance: string;
  const ids: Record<'arrive' | 'giveBack' | 'unsent' | 'race' | 'own', string> = { arrive: '', giveBack: '', unsent: '', race: '', own: '' };

  const login = async (account: string) => {
    const response = await request.post(app.origin + '/api/auth/login', { data: { email: account + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD } });
    expect(response.ok(), 'login ' + account).toBeTruthy();
    return (await response.json()).token as string;
  };
  const api = async (token: string, url: string, data?: unknown, method: 'POST' | 'PATCH' | 'GET' = data ? 'POST' : 'GET', key?: string) => {
    const response = await request.fetch(app.origin + url, { method, data, headers: { Authorization: 'Bearer ' + token, ...(key ? { 'Idempotency-Key': key } : {}) } });
    expect(response.ok(), `${url} ${response.status()} ${await response.text()}`).toBeTruthy();
    return response.json();
  };
  const find = (id: string) => app.state().withdrawalRequests.find((row: { id: string }) => row.id === id)!;
  const wallet = (user = PLAYER) => { const w = app.state().diamondWallets[user]; return { balance: w.balance, frozen: w.frozenBalance ?? 0 }; };
  const entries = (id: string, category: string) => app.state().assetLedgerEntries.filter((e: { referenceId: string; category: string }) => e.referenceId === id && e.category === category);
  const balanced = () => expect(verifyLedgerInvariants(app.state()).balanced).toBe(true);
  const withdraw = async (token: string, key: string) => (await api(token, '/api/wallet/withdraw-requests', { diamondAmount: 3000, ...confirmedPayout, account: key.endsWith('-race') ? tron : confirmedPayout.account }, 'POST', key)).id as string;
  const send = (id: string, orderRef: string) => api(admin, `/api/admin/operations/withdrawals/${id}/mark-paid`, { orderRef, paidAt: Date.now() });

  const open = async (browser: Browser, token: string, target: string, viewport: { width: number; height: number }) => {
    const page = await browser.newPage({ viewport });
    page.setDefaultTimeout(15_000);
    await page.route(/^https?:\/\/(?!127\.0\.0\.1:)/, route => route.abort());
    await page.addInitScript(({ token, key, uiKey }) => {
      localStorage.setItem(key, token);
      sessionStorage.setItem(uiKey, '1');
      localStorage.setItem('le3eb_locale', 'en');
    }, { token, key: BUSINESS_TOKEN_KEY, uiKey: BUSINESS_UI_AUTH_KEY });
    await page.goto(app.origin + target);
    return page;
  };
  /** The console's withdrawals page with every status listed. */
  const openWithdrawals = async (browser: Browser, token: string) => {
    const page = await open(browser, token, '/admin', desktop);
    await page.getByRole('navigation').getByRole('button', { name: messages.en['admin.nav.withdrawals'], exact: true }).click();
    await page.getByRole('combobox', { name: copy.statusFilter }).selectOption('');
    await expect(page.locator('[data-withdrawal]').first()).toBeVisible();
    return page;
  };
  /** Profile > Wallet > Diamonds in the app, as the companion. */
  const openDiamonds = async (browser: Browser) => {
    const page = await open(browser, player, '', { width: 390, height: 844 });
    const s = (text: string) => sourceCopy('en', text);
    for (const name of ['Me', s('Wallet'), s('Diamonds')]) await page.getByRole('button', { name, exact: true }).first().click();
    await expect(page.locator('[data-withdrawal-record]').first()).toBeVisible();
    return page;
  };
  const row = (page: Page, id: string) => page.locator(`[data-withdrawal="${id}"]`);
  const posts = (page: Page, action: string) => {
    const seen: string[] = [];
    page.on('request', r => { if (r.method() === 'POST' && r.url().endsWith('/' + action)) seen.push(r.url()); });
    return seen;
  };
  const shot = async (page: Page, name: string) => {
    if (!shotDir) return;
    mkdirSync(shotDir, { recursive: true });
    await page.mouse.move(0, 0);
    await page.screenshot({ path: path.join(shotDir, name + '.png'), animations: 'disabled', fullPage: true });
  };
  const summary = { usd: formatCurrency(20, 'USD', 'en'), n: formatNumber(3000, 'en') };

  test.beforeAll(async ({ playwright }) => {
    test.setTimeout(240_000);
    request = await playwright.request.newContext();
    app = await isolatedApp({ secondReviewer: true, env: payoutEnv, client: true, startupTimeoutMs: 180_000 });
    [admin, player] = await Promise.all(['admin', 'freefire'].map(login));
    await api(admin, '/api/admin/users/local_content_admin/role-template', { roleTemplate: 'FINANCE_ADMIN' });
    finance = await login('content-admin');
    const policy = await api(admin, '/api/admin/finance/diamond-policy');
    await api(admin, '/api/admin/finance/diamond-policy', { expectedVersion: policy.version, rules: { withdrawWeeklyLimit: 30 }, reason: 'E2E fixture' }, 'PATCH');
    await reviewedAdjust(app.origin, admin, PLAYER, { diamondDelta: 15000, reason: 'E2E fixture' });
    await reviewedAdjust(app.origin, admin, 'local_admin', { diamondDelta: 3000, reason: 'E2E fixture' });
    for (const key of ['arrive', 'giveBack', 'unsent', 'race'] as const) {
      ids[key] = await withdraw(player, 'payout-confirm-' + key);
      await api(admin, `/api/admin/operations/withdrawals/${ids[key]}/review`, { decision: 'APPROVE' });
    }
    ids.own = await withdraw(admin, 'payout-confirm-own');
    await api(finance, `/api/admin/operations/withdrawals/${ids.own}/review`, { decision: 'APPROVE' });
  });
  test.afterAll(async () => {
    await request?.dispose();
    await app?.stop();
  });

  test('super admin: a recorded transfer awaits arrival; arrival, return and never-sent each ask twice and post once', async ({ browser }) => {
    test.setTimeout(300_000);
    const start = wallet();
    expect(start.frozen).toBe(12000);
    const page = await openWithdrawals(browser, admin);

    // Recording the transfer does not pay: the request awaits arrival and the diamonds stay frozen.
    const sentRow = row(page, ids.arrive);
    await shot(page, '01-approved');
    await sentRow.getByRole('button', { name: copy.payoutOpen, exact: true }).click();
    await sentRow.getByRole('button', { name: copy.precheck, exact: true }).click();
    await expect(sentRow.locator('[data-precheck=ok]')).toBeVisible();
    await sentRow.getByRole('textbox', { name: copy.orderRef }).fill('WISE-ARRIVE-1');
    await sentRow.getByRole('checkbox', { name: copy.confirmPaid }).check();
    await sentRow.getByRole('button', { name: copy.markPaid, exact: true }).click();
    await expect(sentRow.locator('[data-pay-confirm]')).toHaveText(adminFill(after.sendConfirm, { ...summary, user: '\u2068[LOCAL] Free Fire Player\u2069', usd: '\u2068' + summary.usd + '\u2069' }));
    await sentRow.getByRole('button', { name: copy.confirmMarkPaid, exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: after.markedSent })).toBeVisible();
    await expect(sentRow).toHaveAttribute('data-status', 'IN_TRANSIT');
    await expect(sentRow).toContainText(after.status.IN_TRANSIT);
    await expect(sentRow).not.toContainText(copy.status.PAID);
    await expect(sentRow.locator('[data-still-frozen]')).toHaveText(adminFill(after.frozenLine, { n: summary.n }));
    await expect(sentRow).not.toContainText('WISE-ARRIVE-1');
    await expect(sentRow).toContainText('***');
    expect(find(ids.arrive)).toMatchObject({ status: 'IN_TRANSIT', sealedReference: expect.any(String), accountSnapshot: expect.any(String) });
    expect(JSON.stringify(app.state())).not.toContain('WISE-ARRIVE-1');
    const reads = () => app.state().auditLogs.filter(a => a.action === 'WITHDRAW_ACCOUNT_READ').length;
    const beforeRead = reads();
    await sentRow.locator('[data-view-account]').click();
    await expect(sentRow.locator('[data-account-detail]')).toContainText('WISE-ARRIVE-1');
    await expect(sentRow.locator('[data-account-detail]')).toContainText(confirmedPayout.account.email);
    expect(reads()).toBe(beforeRead + 1);
    await row(page, ids.giveBack).locator('[data-view-account]').click();
    await expect(row(page, ids.giveBack).locator('[data-account-detail]')).toBeVisible();
    await expect(sentRow).not.toContainText('WISE-ARRIVE-1');
    await row(page, ids.giveBack).locator('[data-view-account]').click();
    await expect(page.locator('[data-account-detail]')).toHaveCount(0);
    expect(find(ids.arrive).paidAt).toBeUndefined();
    expect(wallet()).toEqual(start);
    await shot(page, '02-awaiting-arrival');

    // The user sees "awaiting arrival", not paid.
    let wall = await openDiamonds(browser);
    await expect(wall.locator(`[data-withdrawal-record="${ids.arrive}"]`)).toContainText(mine.recordStatus.IN_TRANSIT);
    await expect(wall.locator(`[data-withdrawal-record="${ids.arrive}"]`)).toContainText('Check your email');
    await shot(wall, '03-app-awaiting-arrival');
    await wall.close();

    // Confirm arrival: the way it was confirmed is required, the first press only describes the result.
    const paidPosts = posts(page, 'confirm-paid');
    await sentRow.getByRole('button', { name: after.arrive, exact: true }).click();
    const arriveForm = sentRow.locator('[data-after-send=arrive]');
    const arriveButton = arriveForm.getByRole('button', { name: after.arrive, exact: true });
    await expect(arriveButton).toBeDisabled();
    await arriveForm.getByRole('radio', { name: after.how.RECEIVED }).check();
    await arriveButton.click();
    await expect(arriveForm.locator('[data-after-confirm]')).toContainText(summary.usd);
    await expect(arriveForm.locator('[data-after-confirm]')).toContainText(summary.n);
    expect(find(ids.arrive).status).toBe('IN_TRANSIT');
    await shot(page, '04-confirm-arrival');
    await arriveForm.getByRole('button', { name: after.arriveDo, exact: true }).dblclick();
    await expect(page.getByRole('status').filter({ hasText: after.arrived })).toBeVisible();
    await expect(sentRow).toHaveAttribute('data-status', 'PAID');
    await expect(sentRow.locator('button:not([data-view-account])')).toHaveCount(0);
    await expect(sentRow.locator('[data-view-account]')).toHaveCount(1);
    expect(paidPosts).toHaveLength(1);
    expect(find(ids.arrive)).toMatchObject({ status: 'PAID', paidBy: 'local_admin', confirmation: 'RECEIVED' });
    expect(entries(ids.arrive, 'WITHDRAW_SETTLE')).toHaveLength(1);
    expect(wallet()).toEqual({ balance: start.balance, frozen: start.frozen - 3000 });
    balanced();

    // Confirm return: the original reference and a reason are required; the diamonds go back once.
    await send(ids.giveBack, 'WISE-RETURN-1');
    await page.getByRole('combobox', { name: copy.statusFilter }).selectOption('IN_TRANSIT');
    const backRow = row(page, ids.giveBack);
    await expect(page.locator('[data-withdrawal]')).toHaveCount(1);
    const returnPosts = posts(page, 'confirm-return');
    await backRow.getByRole('button', { name: after.giveBack, exact: true }).click();
    const backForm = backRow.locator('[data-after-send=giveBack]');
    const backButton = backForm.getByRole('button', { name: after.giveBack, exact: true });
    await backForm.getByRole('textbox', { name: after.reason }).fill('The bank returned the transfer');
    await expect(backButton).toBeDisabled();
    await backForm.getByRole('textbox', { name: after.originalRef }).fill('WISE-OTHER-9');
    await expect(backForm.getByRole('alert')).toHaveText(after.refMismatch);
    await expect(backButton).toBeDisabled();
    await backForm.getByRole('textbox', { name: after.originalRef }).fill('WISE-RETURN-1');
    await backButton.click();
    await expect(backForm.locator('[data-after-confirm]')).toContainText(summary.usd);
    await expect(backForm.locator('[data-after-confirm]')).toContainText(summary.n);
    expect(find(ids.giveBack).status).toBe('IN_TRANSIT');
    await shot(page, '05-confirm-return');
    await backForm.getByRole('button', { name: after.giveBackDo, exact: true }).dblclick();
    await expect(page.getByRole('status').filter({ hasText: adminFill(after.returned, { n: summary.n }) })).toBeVisible();
    expect(returnPosts).toHaveLength(1);
    expect(find(ids.giveBack)).toMatchObject({ status: 'FAILED_RETURNED', failedBy: 'local_admin', adminNote: 'The bank returned the transfer' });
    expect(entries(ids.giveBack, 'WITHDRAW_RELEASE')).toHaveLength(1);
    expect(wallet()).toEqual({ balance: start.balance + 3000, frozen: start.frozen - 6000 });
    balanced();

    // Approved and never sent: a reason returns the diamonds. The admin's own request offers none of this.
    await page.getByRole('combobox', { name: copy.statusFilter }).selectOption('APPROVED');
    const ownRow = row(page, ids.own);
    await expect(ownRow).toBeVisible();
    for (const name of [after.unsent, after.arrive, after.giveBack]) await expect(ownRow.getByRole('button', { name, exact: true })).toHaveCount(0);
    const unsentPosts = posts(page, 'fail-unsent');
    const unsentRow = row(page, ids.unsent);
    await unsentRow.getByRole('button', { name: after.unsent, exact: true }).click();
    const unsentForm = unsentRow.locator('[data-after-send=unsent]');
    await expect(unsentForm.getByRole('button', { name: after.unsent, exact: true })).toBeDisabled();
    await unsentForm.getByRole('textbox', { name: after.reason }).fill('Account details could not be verified');
    await unsentForm.getByRole('button', { name: after.unsent, exact: true }).click();
    await expect(unsentForm.locator('[data-after-confirm]')).toContainText(summary.usd);
    await expect(unsentForm.locator('[data-after-confirm]')).toContainText(summary.n);
    expect(find(ids.unsent).status).toBe('APPROVED');
    await shot(page, '06-confirm-not-sent');
    await unsentForm.getByRole('button', { name: after.giveBackDo, exact: true }).dblclick();
    await expect(page.getByRole('status').filter({ hasText: adminFill(after.returned, { n: summary.n }) })).toBeVisible();
    expect(unsentPosts).toHaveLength(1);
    expect(find(ids.unsent)).toMatchObject({ status: 'FAILED_NOT_SENT', adminNote: 'Account details could not be verified' });
    expect(entries(ids.unsent, 'WITHDRAW_RELEASE')).toHaveLength(1);
    // Before: 3,000 available and 12,000 frozen. One paid, two returned, one still approved.
    expect(wallet()).toEqual({ balance: start.balance + 6000, frozen: 3000 });
    balanced();
    await page.getByRole('combobox', { name: copy.statusFilter }).selectOption('');
    await shot(page, '07-all-statuses');
    await page.close();

    // The user's records: received, and for both returns the diamonds that came back with the reason.
    wall = await openDiamonds(browser);
    const record = (id: string) => wall.locator(`[data-withdrawal-record="${id}"]`);
    await expect(record(ids.arrive)).toContainText(mine.recordStatus.PAID);
    for (const [id, note] of [[ids.giveBack, 'The bank returned the transfer'], [ids.unsent, 'Account details could not be verified']]) {
      await expect(record(id)).toContainText(mine.recordStatus.FAILED_RETURNED);
      await expect(record(id).locator('[data-diamonds-returned]')).toHaveText(fill(mine.recordReturned, { d: summary.n }));
      await expect(record(id)).toContainText(note);
      await expect(record(id).getByRole('button')).toHaveCount(0);
    }
    await expect(wall.getByText(formatNumber(start.balance + 6000, 'en'), { exact: true }).first()).toBeVisible();
    await shot(wall, '08-app-records');
    await wall.close();
  });

  test('two admins press arrival and return at the same moment: one result, one ledger entry', async ({ browser }) => {
    test.setTimeout(180_000);
    await send(ids.race, 'WISE-RACE-1');
    const before = wallet();
    const [first, second] = await Promise.all([openWithdrawals(browser, admin), openWithdrawals(browser, admin)]);
    const arriveForm = row(first, ids.race).locator('[data-after-send=arrive]');
    await row(first, ids.race).getByRole('button', { name: after.arrive, exact: true }).click();
    await expect(row(first, ids.race).locator('[data-account-detail]')).toContainText('TRC20 · ' + tron.address);
    await expect(arriveForm.getByRole('radio', { name: after.how.RECEIVED })).toHaveCount(0);
    await arriveForm.getByRole('radio', { name: after.how.CHAIN_SUCCESS }).check();
    await arriveForm.getByRole('button', { name: after.arrive, exact: true }).click();
    const backForm = row(second, ids.race).locator('[data-after-send=giveBack]');
    await row(second, ids.race).getByRole('button', { name: after.giveBack, exact: true }).click();
    await backForm.getByRole('textbox', { name: after.originalRef }).fill('WISE-RACE-1');
    await backForm.getByRole('textbox', { name: after.reason }).fill('Returned by the bank');
    await backForm.getByRole('button', { name: after.giveBack, exact: true }).click();
    await Promise.all([
      arriveForm.getByRole('button', { name: after.arriveDo, exact: true }).click(),
      backForm.getByRole('button', { name: after.giveBackDo, exact: true }).click(),
    ]);
    const notices = await Promise.all([first, second].map(async page => {
      const status = page.getByRole('status').filter({ hasText: /\S/ });
      await expect(status).toBeVisible();
      return status.innerText();
    }));
    const result = find(ids.race);
    const settled = entries(ids.race, 'WITHDRAW_SETTLE').length, released = entries(ids.race, 'WITHDRAW_RELEASE').length;
    expect(settled + released).toBe(1);
    if (result.status === 'PAID') {
      expect(notices).toEqual([after.arrived, after.errors.WITHDRAWAL_NOT_APPROVED]);
      expect(wallet()).toEqual({ balance: before.balance, frozen: before.frozen - 3000 });
    } else {
      expect(result.status).toBe('FAILED_RETURNED');
      expect(notices).toEqual([after.errors.WITHDRAWAL_NOT_APPROVED, adminFill(after.returned, { n: summary.n })]);
      expect(wallet()).toEqual({ balance: before.balance + 3000, frozen: before.frozen - 3000 });
    }
    // Both pages reloaded the list and agree with the server; neither offers the steps again.
    for (const page of [first, second]) {
      await expect(row(page, ids.race)).toHaveAttribute('data-status', result.status);
      await expect(row(page, ids.race).locator('button:not([data-view-account])')).toHaveCount(0);
      await expect(row(page, ids.race).locator('[data-view-account]')).toHaveCount(1);
      await page.close();
    }
    balanced();
  });

  test('finance sees the states and the counts but no payout steps; a transfer older than 10 days is counted', async ({ browser }) => {
    test.setTimeout(240_000);
    const lateId = await withdraw(player, 'payout-confirm-late');
    await api(admin, `/api/admin/operations/withdrawals/${lateId}/review`, { decision: 'APPROVE' });
    await send(lateId, 'WISE-LATE-1');
    // Age the transfer while the server is stopped: sent 10 days and one hour ago.
    await app.restart({}, () => {
      const file = path.join(app.root, 'backend/data/storage.json');
      const state = JSON.parse(readFileSync(file, 'utf8'));
      const late = state.withdrawalRequests.find((item: { id: string }) => item.id === lateId);
      const days = 86400000;
      Object.assign(late, { createdAt: late.createdAt - 12 * days, reviewedAt: late.reviewedAt - 11 * days, sentAt: Date.now() - 10 * days - 3600000 });
      writeFileSync(file, JSON.stringify(state));
    });
    const list = await api(finance, '/api/admin/operations/withdrawals?pageSize=50');
    expect(list.overdueCount).toBe(1);
    const page = await openWithdrawals(browser, finance);
    await expect(page.locator('[data-payout-alerts]')).toHaveText(adminFill(after.counts, { overdue: 1, review: list.manualReviewCount }));
    const late = row(page, lateId);
    await expect(late).toContainText(after.status.IN_TRANSIT);
    await expect(late.locator('[data-overdue]')).toHaveText(after.overdue);
    await expect(row(page, ids.arrive)).toContainText(copy.status.PAID);
    await expect(row(page, ids.giveBack)).toContainText(after.status.FAILED_RETURNED);
    await expect(row(page, ids.unsent)).toContainText(after.status.FAILED_NOT_SENT);
    for (const name of [after.arrive, after.giveBack, after.unsent, copy.payoutOpen]) await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
    await shot(page, '09-finance-view');
    await expect(late).not.toContainText('WISE-LATE-1');
    await late.locator('[data-view-account]').click();
    await expect(late.locator('[data-account-detail]')).toContainText('WISE-LATE-1');
    await late.locator('[data-view-account]').click();
    await expect(late).not.toContainText('WISE-LATE-1');
    // The server agrees with the page.
    const refused = await request.post(`${app.origin}/api/admin/operations/withdrawals/${lateId}/confirm-paid`, {
      headers: { Authorization: 'Bearer ' + finance }, data: { orderRef: 'WISE-LATE-1', confirmation: 'RECEIVED' },
    });
    expect(refused.status()).toBe(403);
    expect(find(lateId).status).toBe('IN_TRANSIT');
    await page.close();
    balanced();
  });
});
