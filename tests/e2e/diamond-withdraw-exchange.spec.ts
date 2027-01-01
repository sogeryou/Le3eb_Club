import bs58check from 'bs58check';
import { payoutEnv, confirmedPayout } from '../helpers/payoutFixture.js';
import { verifyLedgerInvariants } from '../../backend/domain/assetLedger';
import { expect as baseExpect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { payoutConfirmCopy } from '../../admin/payoutConfirmCopy';
import { withdrawalCopy, fill as adminFill } from '../../admin/withdrawalCopy';
import { diamondCopy, fill } from '../../client/components/diamondCopy';
import { formatCurrency, formatNumber } from '../../client/i18n/format';
import type { Locale } from '../../client/i18n/locale';
import { messages } from '../../client/i18n/messages';
import { sourceCopy } from '../../client/i18n/sourceCopy';
import { BUSINESS_TOKEN_KEY, BUSINESS_UI_AUTH_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { isolatedApp, type IsolatedApp } from '../helpers/isolatedApp';

// Diamond withdrawal and exchange in the wallet (390px) and the admin withdrawals and policy pages,
// against a disposable real backend. QA_CAPTURE=1 writes the screenshots to qa-artifacts/withdrawals.
const expect = baseExpect.configure({ timeout: 15_000 });
const meTab = { en: 'Me', ar: 'أنا', tr: 'Profilim' };
const PLAYER = 'local_player_ff', DEBTOR = 'local_player_pubg';
const POLICY = '/api/admin/finance/diamond-policy';

test.describe.serial('diamond withdrawal and exchange', () => {
  let app: IsolatedApp;
  let admin: string, player: string, debtor: string;
  let request: APIRequestContext;
  let shots: string;

  const login = async (account: string) => {
    const response = await request.post(app.origin + '/api/auth/login', { data: { email: account + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD } });
    expect(response.ok(), 'login ' + account).toBeTruthy();
    return (await response.json()).token as string;
  };
  const api = async (token: string, url: string, data?: unknown, method: 'POST' | 'PATCH' | 'GET' = data ? 'POST' : 'GET') => {
    const response = await request.fetch(app.origin + url, { method, data, headers: { Authorization: 'Bearer ' + token } });
    expect(response.ok(), `${url} ${response.status()} ${await response.text()}`).toBeTruthy();
    return response.json();
  };
  const confirmReceipt = async (id: string, orderRef: string, owner: string, frozenBefore: number) => {
    const sent = app.state();
    const row = sent.withdrawalRequests.find(w => w.id === id)!;
    expect(row).toMatchObject({ status: 'IN_TRANSIT', sentBy: 'local_admin' });
    expect(row.paidAt).toBeUndefined();
    expect(row.orderRef).toBeUndefined();
    expect(await api(admin, '/api/admin/operations/withdrawals/' + id + '/account')).toMatchObject({ orderRef });
    expect(sent.diamondWallets[owner].frozenBalance).toBe(frozenBefore);
    expect(verifyLedgerInvariants(sent).balanced).toBe(true);
    const endpoint = '/api/admin/operations/withdrawals/' + id + '/confirm-paid';
    for (let i = 0; i < 2; i++) {
      expect(await api(admin, endpoint, { orderRef, confirmation: 'RECEIVED' }))
        .toMatchObject({ status: 'PAID', paidBy: 'local_admin' });
    }
    const paid = app.state();
    expect(JSON.stringify(paid)).not.toContain(orderRef);
    expect(await api(admin, '/api/admin/operations/withdrawals/' + id + '/account')).toMatchObject({ orderRef });
    expect(paid.diamondWallets[owner].frozenBalance ?? 0).toBe(frozenBefore - row.diamondAmount);
    expect(paid.assetLedgerEntries!.filter(e => e.referenceId === id && e.category === 'WITHDRAW_SETTLE')).toHaveLength(1);
    expect(verifyLedgerInvariants(paid).balanced).toBe(true);
  };
  const patchPolicy = async (rules: object) => {
    const { version } = await api(admin, POLICY);
    return api(admin, POLICY, { expectedVersion: version, rules, reason: 'E2E fixture' }, 'PATCH');
  };
  const open = async (browser: Browser, token: string, locale: Locale, target = '', viewport = { width: 390, height: 844 }) => {
    const page = await browser.newPage({ viewport });
    page.setDefaultTimeout(15_000);
    await page.route(/^https?:\/\/(?!127\.0\.0\.1:)/, route => route.abort());
    await page.addInitScript(({ token, key, uiKey, loc }) => {
      localStorage.setItem(key, token);
      sessionStorage.setItem(uiKey, '1');
      localStorage.setItem('le3eb_locale', loc);
    }, { token, key: BUSINESS_TOKEN_KEY, uiKey: BUSINESS_UI_AUTH_KEY, loc: locale });
    await page.goto(app.origin + target);
    await expect(page.locator('html')).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
    return page;
  };
  const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  const shot = async (page: Page, name: string, fullPage = false) => {
    await fits(page);
    await page.screenshot({ path: path.join(shots, name + '.png'), animations: 'disabled', fullPage });
  };
  const records = (page: Page, status?: string) => page.locator(status ? `[data-withdrawal-record][data-status=${status}]` : '[data-withdrawal-record]');
  const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).first();
  /** Profile > Wallet > Diamonds for a companion account. */
  const openDiamonds = async (browser: Browser, token: string, locale: Locale) => {
    const page = await open(browser, token, locale);
    const s = (text: string) => sourceCopy(locale, text);
    await button(page, meTab[locale]).click();
    await button(page, s('Wallet')).click();
    await button(page, s('Diamonds')).click();
    await expect(page.getByText(s('Diamond Balance'), { exact: true })).toBeVisible();
    return page;
  };

  test.beforeAll(async ({ playwright }, info) => {
    test.setTimeout(180_000);
    shots = process.env.QA_CAPTURE ? path.resolve('qa-artifacts/withdrawals') : info.outputPath('evidence');
    mkdirSync(shots, { recursive: true });
    request = await playwright.request.newContext();
    app = await isolatedApp({ env: payoutEnv, client: true, startupTimeoutMs: 120_000 });
    [admin, player, debtor] = await Promise.all(['admin', 'freefire', 'pubg'].map(login));
    await api(admin, `/api/admin/operations/users/${PLAYER}/wallet-adjust`, { diamondDelta: 15100, reason: 'E2E fixture' });
  });
  test.afterAll(async () => {
    await request?.dispose();
    await app?.stop();
  });

  test('wallet: validates, withdraws, follows a policy change, hits the weekly limit and exchanges', async ({ browser }) => {
    test.setTimeout(300_000);
    const copy = diamondCopy.en;
    const n = (value: number) => formatNumber(value, 'en');
    const usd = (value: number) => formatCurrency(value, 'USD', 'en');
    let page = await openDiamonds(browser, player, 'en');
    await expect(page.getByText(n(15100), { exact: true })).toBeVisible();
    let withdraw = button(page, sourceCopy('en', 'Withdraw')), exchange = button(page, sourceCopy('en', 'Exchange'));
    await expect(exchange).toBeVisible();

    // The sheet says what is wrong before anything is sent.
    await withdraw.click();
    let sheet = page.getByRole('dialog', { name: copy.withdrawTitle });
    let amount = sheet.getByRole('textbox', { name: copy.amount });
    let send = sheet.getByRole('button', { name: copy.submitWithdraw, exact: true });
    const vars = { min: n(3000), step: n(3), max: n(249999), limit: n(3) };
    await expect(send).toBeDisabled();
    for (const [value, code] of [['2999', 'WITHDRAW_BELOW_MIN'], ['3001', 'WITHDRAW_STEP_INVALID'], ['250002', 'WITHDRAW_ABOVE_MAX'], ['15102', 'WALLET_INSUFFICIENT_DIAMONDS']] as const) {
      await amount.fill(value);
      await expect(sheet.getByRole('alert')).toHaveText(fill(copy.errors[code], vars));
      await expect(send).toBeDisabled();
    }
    expect(app.state().withdrawalRequests).toHaveLength(0);
    await amount.fill('3000');
    await expect(sheet.locator('[data-withdraw-payout]')).toHaveText(usd(20));
    await expect(sheet.getByRole('alert')).toHaveText('');
    const submitAccount = async (remember = false) => {
      if (remember) await sheet.getByLabel('Remember this account').check();
      await sheet.getByLabel('Wise email').fill(confirmedPayout.account.email);
      await sheet.getByLabel('Recipient name').fill(confirmedPayout.account.name);
      const count = app.state().withdrawalRequests.length;
      await send.click();
      await expect(sheet.locator('[data-account-review]')).toContainText(confirmedPayout.account.email);
      expect(app.state().withdrawalRequests).toHaveLength(count);
      await sheet.getByRole('button', { name: 'Confirm account and submit' }).click();
    };
    await expect(send).toBeDisabled();
    await shot(page, 'wallet-withdraw-sheet-en');
    await submitAccount(true);
    await expect(page.getByText(fill(copy.withdrawDone, { d: n(3000), usd: usd(20) }))).toBeVisible();
    await expect(sheet).toHaveCount(0);
    await expect(page.getByText(n(12100), { exact: true })).toBeVisible();
    await expect(page.locator('[data-diamonds-held]')).toHaveText(fill(copy.frozen, { n: n(3000) }));
    expect(app.state().withdrawalRequests).toMatchObject([{ userId: PLAYER, diamondAmount: 3000, payoutUsd: 20, status: 'PENDING' }]);
    expect(app.state().diamondWallets[PLAYER]).toMatchObject({ balance: 12100, frozenBalance: 3000 });
    await expect(records(page)).toHaveCount(1);
    await expect(records(page, 'PENDING')).toContainText(fill(copy.recordAmount, { d: n(3000), usd: usd(20) }));
    await expect(records(page, 'PENDING')).toContainText(copy.recordStatus.PENDING);
    await shot(page, 'wallet-diamonds-held-en');

    // The policy changes while the sheet is open: the stale quote is refused, the sheet reads the new one.
    await withdraw.click();
    await amount.fill('3000');
    await expect(sheet.getByLabel('Wise email')).toHaveValue(confirmedPayout.account.email);
    await sheet.getByRole('button', { name: 'Delete saved account' }).click();
    await expect(sheet.getByLabel('Wise email')).toHaveValue('');
    await patchPolicy({ withdrawMinUsd: 10 });
    await submitAccount();
    await expect(sheet.getByRole('alert')).toHaveText(copy.errors.DIAMOND_POLICY_CONFLICT);
    await expect(sheet.getByText(fill(copy.rules, { ...vars, min: n(1500) }), { exact: true })).toBeVisible();
    // The default policy charges no fee: the payout is the full amount and no fee line is drawn.
    await expect(sheet.locator('[data-withdraw-payout]')).toHaveText(usd(20));
    await expect(sheet.getByText(copy.fee, { exact: true })).toHaveCount(0);
    expect(app.state().withdrawalRequests).toHaveLength(1);
    await submitAccount();
    await expect(page.getByText(fill(copy.withdrawDone, { d: n(3000), usd: usd(20) }))).toBeVisible();
    await expect(sheet).toHaveCount(0);
    // Back to the default rules for the rest of the run; the page reads them on its next load.
    await patchPolicy({ withdrawMinUsd: 20 });
    await page.close();
    page = await openDiamonds(browser, player, 'en');
    withdraw = button(page, sourceCopy('en', 'Withdraw')); exchange = button(page, sourceCopy('en', 'Exchange'));
    sheet = page.getByRole('dialog', { name: copy.withdrawTitle });
    amount = sheet.getByRole('textbox', { name: copy.amount });
    send = sheet.getByRole('button', { name: copy.submitWithdraw, exact: true });

    // Third request fills the rolling limit; the fourth gets the plain weekly-limit sentence.
    for (const expected of ['', fill(copy.errors.WITHDRAWAL_WEEKLY_LIMIT, vars)]) {
      await withdraw.click();
      await amount.fill('3000');
      if (!expected) {
        const address = bs58check.encode(Buffer.from([65, ...Array(20).fill(4)]));
        await sheet.getByLabel('Receive via').selectOption('USDT');
        await sheet.getByLabel('TRC20 address').fill(address);
        await send.click();
        await expect(sheet.locator('[data-account-review]')).toContainText('TRC20 · ' + address);
        expect(app.state().withdrawalRequests).toHaveLength(2);
        await sheet.getByRole('button', { name: 'Confirm account and submit' }).click();
        await expect(sheet).toHaveCount(0);
        expect(JSON.stringify(app.state())).not.toContain(address);
      } else await submitAccount();
      if (expected) await expect(sheet.getByRole('alert')).toHaveText(expected);
      else await expect(sheet).toHaveCount(0);
    }
    expect(app.state().withdrawalRequests.map(row => row.status)).toEqual(['PENDING', 'PENDING', 'PENDING']);
    expect(app.state().withdrawalRequests.every(row => /^wd_[a-f0-9]{64}$/.test(row.id))).toBe(true);
    await sheet.getByRole('button', { name: copy.close, exact: true }).click();
    await expect(page.getByText(n(6100), { exact: true })).toBeVisible();

    // Records: newest first; a pending request can be cancelled, which returns its diamonds and frees a slot.
    await expect(records(page, 'PENDING')).toHaveCount(3);
    const newest = app.state().withdrawalRequests[0].id;
    await expect(records(page).first()).toHaveAttribute('data-withdrawal-record', newest);
    await records(page).first().getByRole('button', { name: copy.cancelRequest, exact: true }).click();
    const ask = page.getByRole('dialog', { name: copy.cancelTitle });
    await expect(ask).toContainText(fill(copy.cancelText, { d: n(3000) }));
    await ask.getByRole('button', { name: copy.keepRequest, exact: true }).click();
    await expect(ask).toHaveCount(0);
    expect(app.state().withdrawalRequests[0].status).toBe('PENDING');
    await records(page).first().getByRole('button', { name: copy.cancelRequest, exact: true }).click();
    await ask.getByRole('button', { name: copy.cancelRequest, exact: true }).click();
    await expect(page.getByText(fill(copy.cancelDone, { d: n(3000) }))).toBeVisible();
    await expect(records(page, 'CANCELLED')).toHaveCount(1);
    await expect(records(page, 'CANCELLED')).toContainText(copy.recordStatus.CANCELLED);
    await expect(records(page, 'CANCELLED').getByRole('button')).toHaveCount(0);
    await expect(page.getByText(n(9100), { exact: true })).toBeVisible();
    expect(app.state().withdrawalRequests[0]).toMatchObject({ id: newest, status: 'CANCELLED' });
    expect(app.state().diamondWallets[PLAYER]).toMatchObject({ balance: 9100, frozenBalance: 6000 });
    await withdraw.click();
    await amount.fill('3000');
    await submitAccount();
    await expect(sheet).toHaveCount(0);
    await expect(records(page)).toHaveCount(4);
    await expect(records(page, 'PENDING')).toHaveCount(3);
    await expect(page.getByText(n(6100), { exact: true })).toBeVisible();

    // Exchange: the coins are shown before sending, then land in the one coin balance.
    await exchange.click();
    const swap = page.getByRole('dialog', { name: copy.exchangeTitle });
    await swap.getByRole('textbox', { name: copy.amount }).fill('6101');
    await expect(swap.getByRole('alert')).toHaveText(copy.errors.WALLET_INSUFFICIENT_DIAMONDS);
    await swap.getByRole('textbox', { name: copy.amount }).fill('100');
    await expect(swap.locator('[data-exchange-coins]')).toHaveText(n(100));
    await expect(swap.locator('[data-exchange-debt]')).toHaveCount(0);
    await shot(page, 'wallet-exchange-sheet-en');
    await swap.getByRole('button', { name: copy.submitExchange, exact: true }).click();
    await expect(page.getByText(fill(copy.exchangeDone, { d: n(100), c: n(100) }))).toBeVisible();
    await expect(page.getByText(n(6000), { exact: true })).toBeVisible();
    expect(app.state().wallets[PLAYER]).toMatchObject({ balance: 100 });
    expect(app.state().diamondWallets[PLAYER]).toMatchObject({ balance: 6000, frozenBalance: 9000 });
    await page.close();
  });

  test('wallet: Arabic and Turkish sheets, hidden actions, and exchange that repays debt', async ({ browser }) => {
    test.setTimeout(300_000);
    for (const locale of ['ar', 'tr'] as const) {
      const copy = diamondCopy[locale];
      const n = (value: number) => formatNumber(value, locale);
      const page = await openDiamonds(browser, player, locale);
      await fits(page);
      await expect(records(page)).toHaveCount(4);
      if (locale === 'ar') await shot(page, 'wallet-diamonds-ar');
      await button(page, sourceCopy(locale, 'Withdraw')).click();
      const sheet = page.getByRole('dialog', { name: copy.withdrawTitle });
      await sheet.getByRole('textbox', { name: copy.amount }).fill('2999');
      await expect(sheet.getByRole('alert')).toHaveText(fill(copy.errors.WITHDRAW_BELOW_MIN, { min: n(3000) }));
      await sheet.getByRole('textbox', { name: copy.amount }).fill('3000');
      await expect(sheet.locator('[data-withdraw-payout]')).toHaveText(formatCurrency(20, 'USD', locale));
      if (locale === 'ar') await shot(page, 'wallet-withdraw-sheet-ar');
      await sheet.getByRole('button', { name: copy.close, exact: true }).click();
      await button(page, sourceCopy(locale, 'Exchange')).click();
      const swap = page.getByRole('dialog', { name: copy.exchangeTitle });
      await swap.getByRole('textbox', { name: copy.amount }).fill('250');
      await expect(swap.locator('[data-exchange-coins]')).toHaveText(n(250));
      if (locale === 'ar') await shot(page, 'wallet-exchange-sheet-ar');
      await page.close();
    }

    // A policy flag that is off hides its action; the other one stays.
    for (const off of ['withdrawalsEnabled', 'exchangeEnabled'] as const) {
      const page = await open(browser, player, 'en');
      await page.route('**/api/money/policy', async route => {
        const response = await route.fetch();
        await route.fulfill({ response, json: { ...(await response.json()), [off]: false } });
      });
      await button(page, meTab.en).click();
      await button(page, 'Wallet').click();
      await button(page, 'Diamonds').click();
      const shown = off === 'withdrawalsEnabled' ? 'Exchange' : 'Withdraw', hidden = off === 'withdrawalsEnabled' ? 'Withdraw' : 'Exchange';
      await expect(button(page, shown)).toBeVisible();
      await expect(page.getByRole('button', { name: hidden, exact: true })).toHaveCount(0);
      await page.close();
    }

    // Refund debt: a recharge is spent (taken back here by an admin adjustment), then charged back.
    await api(admin, `/api/admin/operations/users/${DEBTOR}/wallet-adjust`, { diamondDelta: 500, reason: 'E2E fixture' });
    const policy = await api(debtor, '/api/money/policy');
    const order = await api(debtor, '/api/recharge/create', { packageId: 'usd_1', paymentMethod: 'GOOGLE_PAY', policyId: policy.policyId });
    await api(debtor, '/api/recharge/verify', { orderId: order.id, transactionId: 'e2e-debt-1', receipt: 'sandbox-ok', status: 'SUCCESS' });
    await api(admin, `/api/admin/operations/users/${DEBTOR}/wallet-adjust`, { coinDelta: -100, reason: 'E2E fixture' });
    await api(admin, '/api/recharge/chargeback', { transactionId: 'e2e-debt-1' });
    expect(app.state().wallets[DEBTOR].recoverableDebt).toBe(100);
    for (const locale of ['en', 'ar'] as const) {
      const copy = diamondCopy[locale];
      const n = (value: number) => formatNumber(value, locale);
      const page = await openDiamonds(browser, debtor, locale);
      // Withdrawal is blocked while there is debt, and the sheet says so before sending.
      await button(page, sourceCopy(locale, 'Withdraw')).click();
      const sheet = page.getByRole('dialog', { name: copy.withdrawTitle });
      await expect(sheet.getByRole('alert')).toHaveText(fill(copy.debtBlocksWithdraw, { n: n(100) }));
      await expect(sheet.getByRole('button', { name: copy.submitWithdraw, exact: true })).toBeDisabled();
      await sheet.getByRole('button', { name: copy.close, exact: true }).click();
      await button(page, sourceCopy(locale, 'Exchange')).click();
      const swap = page.getByRole('dialog', { name: copy.exchangeTitle });
      await swap.getByRole('textbox', { name: copy.amount }).fill('150');
      await expect(swap.locator('[data-exchange-debt]')).toHaveText(fill(copy.debtFirst, { n: n(100) }));
      await shot(page, 'wallet-exchange-debt-' + locale);
      if (locale === 'ar') {
        await swap.getByRole('button', { name: copy.submitExchange, exact: true }).click();
        await expect(page.getByText(fill(copy.exchangeDoneDebt, { d: n(150), c: n(150), r: n(100) }))).toBeVisible();
        expect(app.state().wallets[DEBTOR]).toMatchObject({ balance: 50, recoverableDebt: 0 });
        expect(app.state().diamondWallets[DEBTOR].balance).toBe(350);
      }
      await page.close();
    }
  });

  test('admin: roles see only what they can use; review, pre-check, mark paid and the policy page work', async ({ browser }) => {
    test.setTimeout(300_000);
    const desktop = { width: 1280, height: 900 };
    const copy = withdrawalCopy.en;
    const nav = (page: Page, locale: Locale, key: 'admin.nav.withdrawals' | 'admin.nav.diamondPolicy' | 'admin.nav.dashboard') =>
      page.getByRole('navigation').getByRole('button', { name: messages[locale][key], exact: true });
    const rows = (page: Page, status?: string) => page.locator(status ? `[data-withdrawal][data-status=${status}]` : '[data-withdrawal]');
    const pending = () => app.state().withdrawalRequests.filter(row => row.status === 'PENDING').map(row => row.id);
    const find = (id: string) => app.state().withdrawalRequests.find(row => row.id === id)!;
    expect(pending()).toHaveLength(3);

    // A content admin has no FINANCE_RECON: neither page is offered.
    let other = await login('content-admin');
    let page = await open(browser, other, 'en', '/admin', desktop);
    await expect(nav(page, 'en', 'admin.nav.dashboard')).toBeVisible();
    await expect(nav(page, 'en', 'admin.nav.withdrawals')).toHaveCount(0);
    await expect(nav(page, 'en', 'admin.nav.diamondPolicy')).toHaveCount(0);
    await page.close();

    // A finance admin reviews but cannot pay and cannot open the policy.
    await api(admin, '/api/admin/users/local_content_admin/role-template', { roleTemplate: 'FINANCE_ADMIN' });
    other = await login('content-admin');
    page = await open(browser, other, 'en', '/admin', desktop);
    await expect(nav(page, 'en', 'admin.nav.diamondPolicy')).toHaveCount(0);
    await nav(page, 'en', 'admin.nav.withdrawals').click();
    await expect(rows(page, 'PENDING')).toHaveCount(3);
    await shot(page, 'admin-withdrawals-pending-en');
    // Reject needs a reason.
    const [rejectId, approveId, laterId] = pending();
    const reject = rows(page).filter({ has: page.locator(`text=${rejectId}`) });
    await reject.getByRole('button', { name: copy.reject, exact: true }).click();
    const confirm = reject.getByRole('button', { name: copy.confirmReject, exact: true });
    await expect(confirm).toBeDisabled();
    await reject.getByRole('textbox', { name: copy.rejectReason }).fill('Name does not match');
    await confirm.click();
    await expect(page.getByRole('status').filter({ hasText: copy.rejected })).toBeVisible();
    expect(find(rejectId)).toMatchObject({ status: 'REJECTED', adminNote: 'Name does not match' });
    // Approve asks once more, naming the user, the diamonds and the payout.
    const approveRow = rows(page).filter({ has: page.locator(`text=${approveId}`) });
    await approveRow.getByRole('button', { name: copy.approve, exact: true }).click();
    expect(find(approveId).status).toBe('PENDING');
    await expect(approveRow.locator('[data-approve-confirm]')).toContainText(formatCurrency(20, 'USD', 'en'));
    await approveRow.getByRole('button', { name: copy.confirmApprove, exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: copy.approved })).toBeVisible();
    expect(find(approveId).status).toBe('APPROVED');
    await expect(rows(page, 'PENDING')).toHaveCount(1);
    // Filters: by status, then by text on the loaded page.
    await page.getByRole('combobox', { name: copy.statusFilter }).selectOption('APPROVED');
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page, 'APPROVED')).toContainText(copy.status.APPROVED);
    await expect(page.getByRole('button', { name: copy.payoutOpen, exact: true })).toHaveCount(0);
    await page.getByRole('combobox', { name: copy.statusFilter }).selectOption('');
    await expect(rows(page)).toHaveCount(4);
    await page.getByRole('combobox', { name: copy.statusFilter }).selectOption('CANCELLED');
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page, 'CANCELLED').locator('button:not([data-view-account])')).toHaveCount(0);
    await expect(rows(page, 'CANCELLED').locator('[data-view-account]')).toHaveCount(1);
    await page.getByRole('combobox', { name: copy.statusFilter }).selectOption('');
    await page.getByRole('searchbox', { name: copy.search }).fill('no-such-user');
    await expect(page.getByText(copy.empty, { exact: true })).toBeVisible();
    await page.getByRole('searchbox', { name: copy.search }).fill('free fire');
    await expect(rows(page)).toHaveCount(4);
    await page.close();
    // The server agrees: payout routes refuse the finance admin.
    const refused = await request.post(`${app.origin}/api/admin/operations/withdrawals/${approveId}/payout-check`, { headers: { Authorization: 'Bearer ' + other }, data: {} });
    expect(refused.status()).toBe(403);

    // Super admin: warning, pre-check, then record the transfer that was sent offline.
    page = await open(browser, admin, 'en', '/admin', desktop);
    await nav(page, 'en', 'admin.nav.withdrawals').click();
    await page.getByRole('combobox', { name: copy.statusFilter }).selectOption('APPROVED');
    const approved = rows(page, 'APPROVED');
    await approved.getByRole('button', { name: copy.payoutOpen, exact: true }).click();
    await expect(approved.getByRole('note')).toHaveText(copy.payoutWarning);
    const record = approved.getByRole('button', { name: copy.markPaid, exact: true });
    await expect(record).toBeDisabled();
    // Record payment stays locked until a pre-check has passed for this request, even with the form filled in.
    await approved.getByRole('textbox', { name: copy.orderRef }).fill('BANK-2026-0001');
    await approved.getByRole('checkbox', { name: copy.confirmPaid }).check();
    await expect(record).toBeDisabled();
    await expect(approved.locator('[data-payout-lock]')).toHaveText(copy.precheckFirst);
    await approved.getByRole('button', { name: copy.precheck, exact: true }).click();
    await expect(approved.locator('[data-precheck=ok]')).toContainText(formatCurrency(20, 'USD', 'en'));
    await expect(approved.locator('[data-payout-lock]')).toHaveCount(0);
    await expect(record).toBeEnabled();
    await approved.getByRole('checkbox', { name: copy.confirmPaid }).uncheck();
    await expect(record).toBeDisabled();
    await approved.getByRole('checkbox', { name: copy.confirmPaid }).check();
    await shot(page, 'admin-payout-form-en');
    expect(find(approveId).status).toBe('APPROVED');
    await record.click();
    // The first press only shows who is paid and how much.
    await expect(approved.locator('[data-pay-confirm]')).toContainText(formatCurrency(20, 'USD', 'en'));
    expect(find(approveId).status).toBe('APPROVED');
    await approved.getByRole('button', { name: copy.confirmMarkPaid, exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: payoutConfirmCopy.en.markedSent })).toBeVisible();
    await confirmReceipt(approveId, 'BANK-2026-0001', PLAYER, 6000);
    expect(find(approveId)).toMatchObject({ status: 'PAID', paidBy: 'local_admin' });
    expect(app.state().diamondWallets[PLAYER]).toMatchObject({ balance: 9000, frozenBalance: 3000 });
    await page.getByRole('combobox', { name: copy.statusFilter }).selectOption('PAID');
    const paidRow = rows(page, 'PAID');
    await expect(paidRow).toContainText('***');
    await expect(paidRow).not.toContainText('BANK-2026-0001');
    await paidRow.locator('[data-view-account]').click();
    await expect(paidRow.locator('[data-account-detail]')).toContainText('BANK-2026-0001');
    await paidRow.locator('[data-view-account]').click();
    await expect(paidRow).not.toContainText('BANK-2026-0001');

    // Policy page: save against the loaded version; a stale version is refused and the latest is loaded.
    await nav(page, 'en', 'admin.nav.diamondPolicy').click();
    const version = page.locator('[data-policy-version]');
    await expect(version).toHaveAttribute('data-policy-version', '2');
    const save = page.getByRole('button', { name: copy.save, exact: true });
    await expect(save).toBeDisabled();
    // The default policy: no platform fee.
    await expect(page.getByRole('textbox', { name: copy.fields.withdrawPlatformFeeRate })).toHaveValue('0');
    await shot(page, 'admin-diamond-policy-en');
    await page.getByRole('textbox', { name: copy.fields.exchangeCoins }).fill('50');
    await page.getByRole('textbox', { name: copy.reason }).fill('Lower exchange rate');
    await save.click();
    await expect(page.getByRole('status').filter({ hasText: adminFill(copy.saved, { n: 3 }) })).toBeVisible();
    expect(await api(admin, POLICY)).toMatchObject({ version: 3, rules: { exchangeCoins: 50, withdrawPlatformFeeRate: 0 } });
    await patchPolicy({ withdrawWeeklyLimit: 5 });
    await page.getByRole('textbox', { name: copy.fields.exchangeCoins }).fill('60');
    await page.getByRole('textbox', { name: copy.reason }).fill('Stale edit');
    await save.click();
    await expect(page.getByRole('status').filter({ hasText: copy.errors.DIAMOND_POLICY_CONFLICT })).toBeVisible();
    await expect(version).toHaveAttribute('data-policy-version', '4');
    await expect(page.getByRole('textbox', { name: copy.fields.withdrawWeeklyLimit })).toHaveValue('5');
    await expect(page.getByRole('textbox', { name: copy.fields.exchangeCoins })).toHaveValue('50');
    expect((await api(admin, POLICY)).rules.exchangeCoins).toBe(50);
    await page.close();

    // Arabic: the same pages right-to-left, on the default rules again.
    await patchPolicy({ exchangeCoins: 100, withdrawWeeklyLimit: 3 });
    const arabic = withdrawalCopy.ar;
    page = await open(browser, admin, 'ar', '/admin', desktop);
    await nav(page, 'ar', 'admin.nav.withdrawals').click();
    await page.getByRole('combobox', { name: arabic.statusFilter }).selectOption('');
    await expect(rows(page)).toHaveCount(4);
    await rows(page).filter({ has: page.locator(`text=${laterId}`) }).getByRole('button', { name: arabic.approve, exact: true }).click();
    await expect(rows(page).locator('[data-approve-confirm]')).toBeVisible();
    await shot(page, 'admin-withdrawal-approve-confirm-ar');
    await rows(page).getByRole('button', { name: arabic.confirmApprove, exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: arabic.approved })).toBeVisible();
    await shot(page, 'admin-withdrawals-all-ar');
    await rows(page, 'APPROVED').getByRole('button', { name: arabic.payoutOpen, exact: true }).click();
    await expect(rows(page, 'APPROVED').getByRole('note')).toHaveText(arabic.payoutWarning);
    await expect(rows(page, 'APPROVED').getByRole('button', { name: arabic.markPaid, exact: true })).toBeDisabled();
    // Arabic money reads symbol first, left to right, inside the right-to-left line.
    await expect(rows(page, 'APPROVED')).toContainText('\u2066US$20.00\u2069');
    await rows(page, 'APPROVED').getByRole('button', { name: arabic.markPaid, exact: true }).scrollIntoViewIfNeeded();
    await shot(page, 'admin-payout-form-ar');
    await nav(page, 'ar', 'admin.nav.diamondPolicy').click();
    await expect(page.getByRole('textbox', { name: arabic.fields.diamondsPerUsd })).toHaveValue('150');
    await expect(page.getByRole('textbox', { name: arabic.fields.withdrawPlatformFeeRate })).toHaveValue('0');
    await shot(page, 'admin-diamond-policy-ar');
    await page.close();
    expect(find(laterId).status).toBe('APPROVED');
    expect(app.state().withdrawalRequests.map(row => [row.feeUsd, row.payoutUsd])).toEqual([[0, 20], [0, 20], [0, 20], [0, 20]]);

    // Back in the wallet the user sees each outcome, with the reason for the rejection.
    for (const locale of ['en', 'ar'] as const) {
      const text = diamondCopy[locale];
      const wallet = await openDiamonds(browser, player, locale);
      await expect(records(wallet)).toHaveCount(4);
      for (const status of ['REJECTED', 'PAID', 'APPROVED', 'CANCELLED'] as const) {
        await expect(records(wallet, status)).toHaveCount(1);
        await expect(records(wallet, status)).toContainText(text.recordStatus[status]);
      }
      await expect(records(wallet, 'REJECTED')).toContainText(fill(text.recordReason, { note: 'Name does not match' }));
      await expect(wallet.getByRole('button', { name: text.cancelRequest, exact: true })).toHaveCount(0);
      await shot(wallet, 'wallet-withdrawal-records-' + locale, true);
      await wallet.close();
    }
  });

  test('wallet: a long list of requests loads the next page on scroll', async ({ browser }) => {
    test.setTimeout(180_000);
    await api(admin, '/api/admin/operations/users/local_player_fc/wallet-adjust', { diamondDelta: 3000 * 23, reason: 'E2E fixture' });
    await patchPolicy({ withdrawWeeklyLimit: 30 });
    const owner = await login('fc');
    const { policyId } = await api(owner, '/api/money/policy');
    for (let index = 0; index < 23; index++) {
      const response = await request.post(app.origin + '/api/wallet/withdraw-requests', {
        headers: { Authorization: 'Bearer ' + owner, 'Idempotency-Key': 'e2e-scroll-' + index }, data: { ...confirmedPayout, diamondAmount: 3000, policyId },
      });
      expect(response.status()).toBe(201);
    }
    const page = await openDiamonds(browser, owner, 'en');
    // One page of twenty first; the rest arrives when the end of the list is reached.
    await expect(records(page)).toHaveCount(20);
    await page.waitForTimeout(500);
    await expect(records(page)).toHaveCount(20);
    const pages = page.waitForResponse(response => response.url().includes('/api/wallet/withdraw-requests?') && response.url().includes('cursor='));
    await records(page).last().scrollIntoViewIfNeeded();
    expect((await pages).ok()).toBeTruthy();
    await expect(records(page)).toHaveCount(23);
    await expect(page.getByRole('button', { name: diamondCopy.en.showMore, exact: true })).toHaveCount(0);
    expect(new Set(await records(page).evaluateAll(nodes => nodes.map(node => node.getAttribute('data-withdrawal-record')))).size).toBe(23);
    // Only this user's requests are listed.
    expect(app.state().withdrawalRequests.filter(row => row.userId === 'local_player_fc')).toHaveLength(23);
    await fits(page);
    await page.close();

    // Times read 2026/12/13 21:04 in every language, in the wallet and in the admin rows.
    const stamp = /^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}$/;
    for (const locale of ['en', 'ar', 'tr'] as const) {
      const wallet = await openDiamonds(browser, player, locale);
      await expect(records(wallet)).toHaveCount(4);
      for (const text of await records(wallet).locator('time').allTextContents()) expect(text).toMatch(stamp);
      await wallet.close();
    }

    // Debt after an offline payment: the pre-check fails with WALLET_DEBT_BLOCKED, and only then a marked
    // "already sent" path with its own confirmation unlocks Record payment. Other failures keep it locked.
    const mine = app.state().withdrawalRequests.filter(row => row.userId === 'local_player_fc').map(row => row.id);
    const [debtId, debtIdAr] = mine;
    for (const id of [debtId, debtIdAr]) await api(admin, `/api/admin/operations/withdrawals/${id}/review`, { decision: 'APPROVE' });
    const order = await api(owner, '/api/recharge/create', { packageId: 'usd_1', paymentMethod: 'GOOGLE_PAY', policyId });
    await api(owner, '/api/recharge/verify', { orderId: order.id, transactionId: 'e2e-debt-2', receipt: 'sandbox-ok', status: 'SUCCESS' });
    await api(admin, '/api/admin/operations/users/local_player_fc/wallet-adjust', { coinDelta: -100, reason: 'E2E fixture' });
    await api(admin, '/api/recharge/chargeback', { transactionId: 'e2e-debt-2' });
    expect(app.state().wallets.local_player_fc.recoverableDebt).toBe(100);
    // The super admin's own approved request: the pre-check refuses it for another reason.
    await api(admin, '/api/admin/operations/users/local_admin/wallet-adjust', { diamondDelta: 3000, reason: 'E2E fixture' });
    const own = await request.post(app.origin + '/api/wallet/withdraw-requests', {
      headers: { Authorization: 'Bearer ' + admin, 'Idempotency-Key': 'e2e-own-request' }, data: { ...confirmedPayout, diamondAmount: 3000 },
    });
    expect(own.status()).toBe(201);
    const ownId = (await own.json()).id as string;
    await api(await login('content-admin'), `/api/admin/operations/withdrawals/${ownId}/review`, { decision: 'APPROVE' });

    for (const locale of ['en', 'ar'] as const) {
      const text = withdrawalCopy[locale];
      const ops = await open(browser, admin, locale, '/admin', { width: 1280, height: 900 });
      await ops.getByRole('navigation').getByRole('button', { name: messages[locale]['admin.nav.withdrawals'], exact: true }).click();
      await ops.getByRole('combobox', { name: text.statusFilter }).selectOption('APPROVED');
      const row = (id: string) => ops.locator(`[data-withdrawal="${id}"]`);
      const target = row(locale === 'en' ? debtId : debtIdAr);
      await expect(target).toContainText(/\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}/);
      await expect(target).not.toContainText(/Dec|ديسمبر|Ara/);
      if (locale === 'en') {
        // Another failure: no "already sent" path, and the form stays locked.
        await row(ownId).getByRole('button', { name: text.payoutOpen, exact: true }).click();
        await row(ownId).getByRole('textbox', { name: text.orderRef }).fill('BANK-OWN-1');
        await row(ownId).getByRole('checkbox', { name: text.confirmPaid }).check();
        await row(ownId).getByRole('button', { name: text.precheck, exact: true }).click();
        await expect(row(ownId).locator('[data-precheck=bad]')).toHaveText(text.errors.WITHDRAWAL_SELF_PAYMENT);
        await expect(row(ownId).locator('[data-already-sent]')).toHaveCount(0);
        await expect(row(ownId).locator('[data-payout-lock]')).toBeVisible();
        await expect(row(ownId).getByRole('button', { name: text.markPaid, exact: true })).toBeDisabled();
        await row(ownId).getByRole('button', { name: text.cancel, exact: true }).click();
      }
      await target.getByRole('button', { name: text.payoutOpen, exact: true }).click();
      const record = target.getByRole('button', { name: text.markPaid, exact: true });
      await target.getByRole('textbox', { name: text.orderRef }).fill('BANK-DEBT-' + locale);
      await target.getByRole('checkbox', { name: text.confirmPaid }).check();
      await expect(target.locator('[data-already-sent]')).toHaveCount(0);
      await target.getByRole('button', { name: text.precheck, exact: true }).click();
      await expect(target.locator('[data-precheck=bad]')).toHaveText(text.errors.WALLET_DEBT_BLOCKED);
      const sent = target.getByRole('group', { name: text.alreadySentTitle });
      await expect(sent).toContainText(text.alreadySentText);
      // The first confirmation alone is not enough.
      await expect(record).toBeDisabled();
      await sent.getByRole('checkbox', { name: text.alreadySentConfirm }).check();
      await expect(record).toBeEnabled();
      await record.scrollIntoViewIfNeeded();
      await shot(ops, 'admin-payout-already-sent-' + locale);
      // Running the pre-check again clears the second confirmation.
      await target.getByRole('button', { name: text.precheck, exact: true }).click();
      await expect(target.locator('[data-precheck=bad]')).toHaveText(text.errors.WALLET_DEBT_BLOCKED);
      await expect(record).toBeDisabled();
      if (locale === 'en') {
        await sent.getByRole('checkbox', { name: text.alreadySentConfirm }).check();
        await record.click();
        const frozenBefore = app.state().diamondWallets.local_player_fc.frozenBalance!;
        await target.getByRole('button', { name: text.confirmMarkPaid, exact: true }).click();
        await expect(ops.getByRole('status').filter({ hasText: payoutConfirmCopy[locale].markedSent })).toBeVisible();
        await confirmReceipt(debtId, 'BANK-DEBT-en', 'local_player_fc', frozenBefore);
        expect(app.state().withdrawalRequests.find(item => item.id === debtId)).toMatchObject({ status: 'PAID', paidBy: 'local_admin' });
      }
      await ops.close();
    }
    expect(app.state().withdrawalRequests.find(item => item.id === debtIdAr)!.status).toBe('APPROVED');

    // A non-default fee is the only case that draws the fee line (after every screenshot was taken).
    await patchPolicy({ withdrawPlatformFeeRate: 0.1 });
    const paid = await openDiamonds(browser, player, 'en');
    await button(paid, 'Withdraw').click();
    const sheet = paid.getByRole('dialog', { name: diamondCopy.en.withdrawTitle });
    await sheet.getByRole('textbox', { name: diamondCopy.en.amount }).fill('3000');
    await expect(sheet.locator('[data-withdraw-payout]')).toHaveText(formatCurrency(18, 'USD', 'en'));
    await expect(sheet.getByText(diamondCopy.en.fee, { exact: true })).toBeVisible();
    await paid.close();
  });
});
