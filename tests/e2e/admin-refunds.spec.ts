import { expect as baseExpect, test, type APIRequestContext, type Browser, type Locator, type Page } from '@playwright/test';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fill, refundCopy } from '../../admin/refundCopy';
import { createAssetLedgerService } from '../../backend/domain/assetLedger';
import type { PersistedState } from '../../backend/domain/types';
import { formatNumber } from '../../client/i18n/format';
import type { Locale } from '../../client/i18n/locale';
import { messages } from '../../client/i18n/messages';
import { BUSINESS_TOKEN_KEY, BUSINESS_UI_AUTH_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD, seedLocal } from '../../scripts/seed-local';
import { isolatedApp } from '../helpers/isolatedApp';

// The admin refunds and chargebacks page against a disposable real backend with synthetic recharges.
// QA_CAPTURE=1 writes the screenshots to qa-artifacts/refunds.
const expect = baseExpect.configure({ timeout: 15_000 });
const APP_TIME = /\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}/;
type App = Awaited<ReturnType<typeof isolatedApp>>;

/**
 * Credited recharges recover coins; a paid recharge with no ledger credit cannot be proven and goes
 * to manual review. Each scenario has its own user, so one recovery never draws on another's coins.
 */
async function refundFixture() {
  const dir = mkdtempSync(path.join(tmpdir(), 'le3eb-refunds-'));
  const file = path.join(dir, 'storage.json');
  try {
    await seedLocal(file, { NODE_ENV: 'test', LE3EB_LOCAL_SEED: '1' }, true);
    const state: PersistedState = JSON.parse(readFileSync(file, 'utf8'));
    const ledger = createAssetLedgerService(state, () => {});
    const at = Date.now() - 3 * 86400000;
    const recharge = (id: string, userId: string, paymentMethod: 'APPLE_PAY' | 'GOOGLE_PAY', coins: number, credited: boolean) => {
      state.rechargeOrders.push({ id: 'order-' + id, transactionId: id, userId, status: 'SUCCESS', coins, amount: coins / 50,
        packageId: 'usd_' + coins / 50, paymentMethod, timestamp: at });
      if (credited) ledger.recordRecharge({ userId, amount: coins, rechargeOrderId: 'order-' + id, description: 'Recharge', timestamp: at });
    };
    recharge('tx-store', 'local_buyer_1', 'APPLE_PAY', 100, true);
    // 80 of the 100 coins are already spent, so the refund leaves a debt of 80.
    state.orders.push({ id: 'spent-1', userId: 'local_buyer_1', companionId: 'local_cp_pubg', serviceName: 'PUBG', quantity: 1, unitPrice: 80,
      totalPrice: 80, status: 'COMPLETED', createdAt: at + 1, settlementDone: true, settlementDiamonds: 80 });
    ledger.recordOrderComplete({ buyerUserId: 'local_buyer_1', companionUserId: 'local_player_pubg', orderId: 'spent-1',
      totalPrice: 80, held: false, settlementDiamonds: 80, timestamp: at + 2 });
    recharge('tx-chargeback', 'local_buyer_2', 'GOOGLE_PAY', 50, true);
    recharge('tx-arabic', 'local_player_fc', 'APPLE_PAY', 50, true);
    for (const id of ['tx-review-store', 'tx-review-chargeback', 'tx-review-arabic', 'tx-review-role']) recharge(id, 'local_player_ff', id.endsWith('chargeback') || id.endsWith('role') ? 'GOOGLE_PAY' : 'APPLE_PAY', 100, false);
    // Two admins that hold one of the two permissions each. No role template has that split.
    const superAdmin = state.users.find(user => user.id === 'local_admin')!;
    for (const [id, permission] of [['finance_only', 'FINANCE_RECON'], ['manual_only', 'RECHARGE_MANUAL']] as const) {
      state.users.push({ ...superAdmin, id: 'local_' + id, email: id.replace('_', '-') + '@local.le3eb.invalid', username: '[LOCAL] ' + id,
        adminRoleTemplate: 'FINANCE_ADMIN', permissions: [permission] });
      state.wallets['local_' + id] = { ...state.wallets.local_admin, userId: 'local_' + id };
      state.diamondWallets['local_' + id] = { ...state.diamondWallets.local_admin, userId: 'local_' + id };
    }
    writeFileSync(file, JSON.stringify(state));
    return await isolatedApp({ client: true, restoreFrom: file, seeded: false, startupTimeoutMs: 120_000,
      env: { MONEY_POLICY_JSON: JSON.stringify({ coinsPerUsd: 50, rechargeAmountsUsd: [1, 2, 5, 10] }) } });
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

test.describe.serial('admin refunds and chargebacks', () => {
  let app: App;
  let request: APIRequestContext;
  let shots: string;
  const tokens: Record<string, string> = {};

  const state = (): PersistedState => app.state();
  const clawbacks = () => state().assetLedgerEntries!.filter(entry => entry.category === 'REFUND_CLAWBACK').length;
  const wallet = (userId: string) => { const { balance, recoverableDebt = 0 } = state().wallets[userId]; return { balance, recoverableDebt }; };
  const open = async (browser: Browser, account: string, locale: Locale) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 1100 } });
    page.setDefaultTimeout(15_000);
    await page.route(/^https?:\/\/(?!127\.0\.0\.1:)/, route => route.abort());
    await page.addInitScript(({ token, key, uiKey, loc }) => {
      localStorage.setItem(key, token);
      sessionStorage.setItem(uiKey, '1');
      localStorage.setItem('le3eb_locale', loc);
    }, { token: tokens[account], key: BUSINESS_TOKEN_KEY, uiKey: BUSINESS_UI_AUTH_KEY, loc: locale });
    await page.goto(app.origin + '/admin');
    await expect(page.locator('html')).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
    await expect(page.getByRole('button', { name: messages[locale]['admin.nav.dashboard'], exact: true })).toBeVisible();
    return page;
  };
  const nav = (page: Page, locale: Locale) => page.getByRole('button', { name: messages[locale]['admin.nav.refunds'], exact: true });
  const openRefunds = async (browser: Browser, account: string, locale: Locale) => {
    const page = await open(browser, account, locale);
    await nav(page, locale).click();
    await expect(page.getByRole('heading', { name: refundCopy[locale].title, exact: true, level: 2 })).toBeVisible();
    return page;
  };
  const panel = (page: Page, id: 'store' | 'chargeback' | 'trace') => page.locator(`[data-refund-panel=${id}]`);
  const tab = (page: Page, locale: Locale, id: 'store' | 'chargeback' | 'trace') => page.getByRole('tab', { name: refundCopy[locale].tabs[id], exact: true });
  const outcome = (scope: Locator) => scope.locator('[data-refund-outcome]');
  const shot = async (page: Page, name: string) => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    // The page itself, whole: the workbench keeps other tools above it, and a result can sit below the fold.
    await page.locator('section:has(> [role=tablist])').screenshot({ path: path.join(shots, name + '.png'), animations: 'disabled' });
  };
  /** Fills and sends the store refund form, and returns the JSON body the page sent. */
  const sendStore = async (page: Page, locale: Locale, transactionId: string, channel: 'APPLE_PAY' | 'GOOGLE_PAY', eventId: string) => {
    const copy = refundCopy[locale], form = panel(page, 'store');
    await form.getByLabel(copy.transactionId, { exact: true }).fill(transactionId);
    await form.getByLabel(copy.channel, { exact: true }).selectOption(channel);
    await form.getByLabel(copy.eventId, { exact: true }).fill(eventId);
    await form.getByRole('checkbox', { name: copy.storeConfirm }).check();
    const sent = page.waitForRequest(r => r.url().endsWith('/api/admin/finance/store-refunds') && r.method() === 'POST');
    const answered = page.waitForResponse(r => r.url().endsWith('/api/admin/finance/store-refunds'));
    await form.getByRole('button', { name: copy.storeSubmit, exact: true }).click();
    const body = (await sent).postDataJSON();
    return { body, status: (await answered).status() };
  };
  const sendChargeback = async (page: Page, locale: Locale, transactionId: string) => {
    const copy = refundCopy[locale], form = panel(page, 'chargeback');
    await form.getByLabel(copy.transactionId, { exact: true }).fill(transactionId);
    await form.getByRole('checkbox', { name: copy.chargebackConfirm }).check();
    const sent = page.waitForRequest(r => r.url().endsWith('/api/recharge/chargeback') && r.method() === 'POST');
    const answered = page.waitForResponse(r => r.url().endsWith('/api/recharge/chargeback'));
    await form.getByRole('button', { name: copy.chargebackSubmit, exact: true }).click();
    const body = (await sent).postDataJSON();
    return { body, status: (await answered).status() };
  };
  const coins = (locale: Locale, value: number) => fill(refundCopy[locale].coins, { n: formatNumber(value, locale) });
  const fact = (scope: Locator, name: string) => scope.locator('dt', { hasText: new RegExp('^' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$') }).locator('xpath=following-sibling::dd');

  test.beforeAll(async ({ playwright }, info) => {
    test.setTimeout(240_000);
    shots = process.env.QA_CAPTURE ? path.resolve('qa-artifacts/refunds') : info.outputPath('evidence');
    mkdirSync(shots, { recursive: true });
    request = await playwright.request.newContext();
    app = await refundFixture();
    for (const account of ['admin', 'content-admin', 'finance-only', 'manual-only']) {
      const response = await request.post(app.origin + '/api/auth/login', { data: { email: account + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD } });
      expect(response.ok(), 'login ' + account).toBeTruthy();
      tokens[account] = (await response.json()).token;
    }
  });
  test.afterAll(async () => {
    await request?.dispose();
    await app?.stop();
  });

  test('store refund: recovered, already recorded, errors and manual review stay apart', async ({ browser }) => {
    test.setTimeout(240_000);
    const copy = refundCopy.en;
    const page = await openRefunds(browser, 'admin', 'en');
    const form = panel(page, 'store');
    for (const id of ['store', 'chargeback', 'trace'] as const) await expect(tab(page, 'en', id)).toBeVisible();
    await expect(tab(page, 'en', 'store')).toHaveAttribute('aria-selected', 'true');
    // No partial refund and no amount can be entered: the form has two ID boxes, the store and one confirmation.
    await expect(form.locator('input:not([type=checkbox])')).toHaveCount(2);
    await expect(form.locator('input[type=number]')).toHaveCount(0);

    // Nothing can be sent until the operator confirms a full refund already executed by the store.
    const submit = form.getByRole('button', { name: copy.storeSubmit, exact: true });
    await form.getByLabel(copy.transactionId, { exact: true }).fill('tx-store');
    await form.getByLabel(copy.eventId, { exact: true }).fill('evt-1');
    await expect(submit).toBeDisabled();
    await form.getByRole('checkbox', { name: copy.storeConfirm }).check();
    await expect(submit).toBeEnabled();
    await shot(page, 'store-refund-form-en');

    // 1. Coins recovered.
    let sent = await sendStore(page, 'en', 'tx-store', 'APPLE_PAY', 'evt-1');
    expect(sent.status).toBe(201);
    expect(sent.body).toEqual({ transactionId: 'tx-store', channel: 'APPLE_PAY', eventId: 'evt-1', executed: true, fullRefund: true });
    let result = outcome(form);
    await expect(result).toHaveAttribute('data-refund-outcome', 'recovered');
    await expect(result.getByRole('heading', { name: copy.outcome.recovered.title, exact: true })).toBeVisible();
    await expect(fact(result, copy.recoveryCoins)).toHaveText(coins('en', 100));
    await expect(fact(result, copy.reclaimed)).toHaveText(coins('en', 20));
    await expect(fact(result, copy.debtCreated)).toHaveText(coins('en', 80));
    await expect(result).toContainText('tx-store');
    await expect(result).toContainText(APP_TIME);
    await expect(result.locator('[data-no-resubmit]')).toHaveCount(0);
    // The form is empty again, so the same event is not sent twice by habit.
    await expect(form.getByLabel(copy.transactionId, { exact: true })).toHaveValue('');
    await expect(form.getByRole('checkbox', { name: copy.storeConfirm })).not.toBeChecked();
    // The stored balance is the available coins minus the debt.
    expect(wallet('local_buyer_1')).toEqual({ balance: -80, recoverableDebt: 80 });
    expect(clawbacks()).toBe(1);
    await shot(page, 'store-refund-recovered-en');

    // 2. Already recorded: the same event again deducts nothing more.
    sent = await sendStore(page, 'en', 'tx-store', 'APPLE_PAY', 'evt-1');
    expect(sent.status).toBe(200);
    await expect(result).toHaveAttribute('data-refund-outcome', 'recorded');
    await expect(result.getByRole('heading', { name: copy.outcome.recorded.title, exact: true })).toBeVisible();
    await expect(result).toContainText(copy.outcome.recorded.text);
    await expect(result.locator('[data-amount]')).toHaveCount(0);
    await expect(result.getByText(copy.outcome.recovered.title, { exact: true })).toHaveCount(0);
    expect(wallet('local_buyer_1')).toEqual({ balance: -80, recoverableDebt: 80 });
    expect(clawbacks()).toBe(1);
    await shot(page, 'store-refund-already-recorded-en');

    // Errors read as plain sentences, show no result and change nothing.
    for (const [transactionId, channel, eventId, status, code] of [
      ['tx-arabic', 'GOOGLE_PAY', 'evt-2', 409, 'STORE_REFUND_CHANNEL_MISMATCH'],
      ['tx-arabic', 'APPLE_PAY', 'evt-1', 409, 'STORE_REFUND_EVENT_CONFLICT'],
      ['tx-missing', 'APPLE_PAY', 'evt-3', 404, 'STORE_REFUND_ORDER_NOT_FOUND'],
    ] as const) {
      sent = await sendStore(page, 'en', transactionId, channel, eventId);
      expect(sent.status).toBe(status);
      await expect(form.getByRole('alert')).toHaveText(copy.errors[code]);
      await expect(result).toHaveCount(0);
      // A refused event stays in the form for correction.
      await expect(form.getByLabel(copy.transactionId, { exact: true })).toHaveValue(transactionId);
    }
    expect(wallet('local_player_fc')).toEqual({ balance: 50, recoverableDebt: 0 });
    expect(clawbacks()).toBe(1);
    await shot(page, 'store-refund-error-en');

    // 3. Manual review: recorded, nothing deducted, and the page says not to resubmit.
    const before = wallet('local_player_ff');
    sent = await sendStore(page, 'en', 'tx-review-store', 'APPLE_PAY', 'evt-review');
    expect(sent.status).toBe(202);
    result = outcome(form);
    await expect(result).toHaveAttribute('data-refund-outcome', 'review');
    await expect(result.getByRole('heading', { name: copy.outcome.review.title, exact: true })).toBeVisible();
    await expect(result).toContainText(copy.outcome.review.text);
    await expect(result).toContainText(copy.reviewStep1);
    await expect(result.locator('[data-no-resubmit]')).toHaveText(copy.reviewNoResubmit);
    await expect(result.locator('[data-amount]')).toHaveCount(0);
    await expect(result.getByText(copy.reviewRepeat)).toHaveCount(0);
    expect(wallet('local_player_ff')).toEqual(before);
    expect(clawbacks()).toBe(1);
    expect(state().auditLogs.filter(log => log.action === 'REFUND_REVIEW_REQUIRED' && log.targetId === 'order-tx-review-store')).toHaveLength(1);
    await shot(page, 'store-refund-manual-review-en');

    // The result opens the trace for the same transaction, which shows the review.
    await result.getByRole('button', { name: copy.openTrace, exact: true }).click();
    await expect(tab(page, 'en', 'trace')).toHaveAttribute('aria-selected', 'true');
    const trace = panel(page, 'trace');
    await expect(trace.getByLabel(copy.lookupId, { exact: true })).toHaveValue('tx-review-store');
    await expect(trace.locator('[data-refund-trace]')).toHaveAttribute('data-refund-trace', 'MANUAL_REVIEW');
    await expect(trace.getByRole('heading', { name: copy.mode.MANUAL_REVIEW, exact: true })).toBeVisible();
    await expect(trace).toContainText(fill(copy.eventLine, { channel: copy.channels.APPLE_PAY, event: '\u2066evt-review\u2069', time: '' }).trim());
    await expect(trace).toContainText(APP_TIME);
    await shot(page, 'trace-manual-review-en');

    // The answer is still on the store tab; sending the event again stays a review and deducts nothing.
    await tab(page, 'en', 'store').click();
    await expect(result).toHaveAttribute('data-refund-outcome', 'review');
    sent = await sendStore(page, 'en', 'tx-review-store', 'APPLE_PAY', 'evt-review');
    expect(sent.status).toBe(202);
    await expect(result).toHaveAttribute('data-refund-outcome', 'review');
    await expect(result).toContainText(copy.reviewRepeat);
    expect(wallet('local_player_ff')).toEqual(before);
    expect(clawbacks()).toBe(1);

    // Trace by hand: a recovered refund, then an ID that matches nothing.
    await tab(page, 'en', 'trace').click();
    await trace.getByLabel(copy.lookupId, { exact: true }).fill('tx-store');
    await trace.getByRole('button', { name: copy.traceSubmit, exact: true }).click();
    await expect(trace.locator('[data-refund-trace]')).toHaveAttribute('data-refund-trace', 'CLAWBACK');
    await expect(trace.getByText(copy.matchedBy.TRANSACTION_ID, { exact: true })).toBeVisible();
    await expect(fact(trace, copy.fromOriginLot)).toHaveText(coins('en', 20));
    await expect(fact(trace, copy.debtCreated)).toHaveText(coins('en', 80));
    await expect(fact(trace, copy.debtRemaining)).toHaveText(coins('en', 80));
    await expect(fact(trace, copy.rechargedAt)).toHaveText(APP_TIME);
    await shot(page, 'trace-recovered-en');
    await trace.getByLabel(copy.lookupId, { exact: true }).fill('tx-missing');
    await trace.getByRole('button', { name: copy.traceSubmit, exact: true }).click();
    await expect(trace.getByRole('alert')).toHaveText(copy.errors.REFUND_TRACE_NOT_FOUND);
    await expect(trace.locator('[data-refund-trace]')).toHaveCount(0);
    await page.close();
  });

  test('chargeback: sends the transaction ID alone, recovers once, then review', async ({ browser }) => {
    test.setTimeout(180_000);
    const copy = refundCopy.en;
    const page = await openRefunds(browser, 'admin', 'en');
    await tab(page, 'en', 'chargeback').click();
    const form = panel(page, 'chargeback');
    await expect(form.locator('input:not([type=checkbox])')).toHaveCount(1);
    const submit = form.getByRole('button', { name: copy.chargebackSubmit, exact: true });
    await form.getByLabel(copy.transactionId, { exact: true }).fill('tx-chargeback');
    await expect(submit).toBeDisabled();
    await form.getByRole('checkbox', { name: copy.chargebackConfirm }).check();
    await expect(submit).toBeEnabled();
    await shot(page, 'chargeback-form-en');

    let sent = await sendChargeback(page, 'en', 'tx-chargeback');
    expect(sent.status).toBe(200);
    expect(sent.body).toEqual({ transactionId: 'tx-chargeback' });
    const result = outcome(form);
    await expect(result).toHaveAttribute('data-refund-outcome', 'recovered');
    await expect(fact(result, copy.recoveryCoins)).toHaveText(coins('en', 50));
    await expect(fact(result, copy.reclaimed)).toHaveText(coins('en', 50));
    await expect(fact(result, copy.debtCreated)).toHaveText(coins('en', 0));
    await expect(fact(result, copy.currentBalance)).toHaveText(coins('en', 0));
    await expect(fact(result, copy.recoverableDebt)).toHaveText(coins('en', 0));
    expect(wallet('local_buyer_2')).toEqual({ balance: 0, recoverableDebt: 0 });
    const posted = clawbacks();
    await shot(page, 'chargeback-recovered-en');

    // A second chargeback on the closed order is refused in plain words and deducts nothing.
    sent = await sendChargeback(page, 'en', 'tx-chargeback');
    expect(sent.status).toBe(404);
    await expect(form.getByRole('alert')).toHaveText(copy.errors.RECHARGE_SUCCESS_ORDER_NOT_FOUND);
    await expect(result).toHaveCount(0);
    expect(clawbacks()).toBe(posted);

    const before = wallet('local_player_ff');
    sent = await sendChargeback(page, 'en', 'tx-review-chargeback');
    expect(sent.status).toBe(202);
    await expect(outcome(form)).toHaveAttribute('data-refund-outcome', 'review');
    await expect(outcome(form).locator('[data-no-resubmit]')).toHaveText(copy.reviewNoResubmit);
    await expect(outcome(form).locator('[data-amount]')).toHaveCount(0);
    expect(wallet('local_player_ff')).toEqual(before);
    expect(clawbacks()).toBe(posted);
    await shot(page, 'chargeback-manual-review-en');
    await page.close();
  });

  test('Arabic and Turkish: the same three outcomes in right-to-left and translated copy', async ({ browser }) => {
    test.setTimeout(240_000);
    const copy = refundCopy.ar;
    let page = await openRefunds(browser, 'admin', 'ar');
    const form = panel(page, 'store');
    await form.getByLabel(copy.transactionId, { exact: true }).fill('tx-arabic');
    await form.getByLabel(copy.eventId, { exact: true }).fill('evt-arabic');
    await form.getByRole('checkbox', { name: copy.storeConfirm }).check();
    // IDs are typed left to right inside the right-to-left page.
    await expect(form.getByLabel(copy.transactionId, { exact: true })).toHaveCSS('direction', 'ltr');
    await shot(page, 'store-refund-form-ar');

    expect((await sendStore(page, 'ar', 'tx-arabic', 'APPLE_PAY', 'evt-arabic')).status).toBe(201);
    const result = outcome(form);
    await expect(result).toHaveAttribute('data-refund-outcome', 'recovered');
    await expect(result.getByRole('heading', { name: copy.outcome.recovered.title, exact: true })).toBeVisible();
    await expect(fact(result, copy.recoveryCoins)).toHaveText(coins('ar', 50));
    await expect(fact(result, copy.reclaimed)).toHaveText(coins('ar', 50));
    await expect(fact(result, copy.debtCreated)).toHaveText(coins('ar', 0));
    await expect(result).toContainText(APP_TIME);
    await shot(page, 'store-refund-recovered-ar');

    expect((await sendStore(page, 'ar', 'tx-arabic', 'APPLE_PAY', 'evt-arabic')).status).toBe(200);
    await expect(result).toHaveAttribute('data-refund-outcome', 'recorded');
    await expect(result).toContainText(copy.outcome.recorded.text);
    await shot(page, 'store-refund-already-recorded-ar');

    expect((await sendStore(page, 'ar', 'tx-arabic', 'GOOGLE_PAY', 'evt-other')).status).toBe(409);
    await expect(form.getByRole('alert')).toHaveText(copy.errors.STORE_REFUND_CHANNEL_MISMATCH);
    await shot(page, 'store-refund-error-ar');

    expect((await sendStore(page, 'ar', 'tx-review-arabic', 'APPLE_PAY', 'evt-review-arabic')).status).toBe(202);
    await expect(result).toHaveAttribute('data-refund-outcome', 'review');
    await expect(result.locator('[data-no-resubmit]')).toHaveText(copy.reviewNoResubmit);
    await shot(page, 'store-refund-manual-review-ar');
    await result.getByRole('button', { name: copy.openTrace, exact: true }).click();
    const trace = panel(page, 'trace');
    await expect(trace.getByRole('heading', { name: copy.mode.MANUAL_REVIEW, exact: true })).toBeVisible();
    await expect(trace).toContainText(APP_TIME);
    await shot(page, 'trace-manual-review-ar');
    await trace.getByLabel(copy.lookupId, { exact: true }).fill('tx-arabic');
    await trace.getByRole('button', { name: copy.traceSubmit, exact: true }).click();
    await expect(trace.getByRole('heading', { name: copy.mode.CLAWBACK, exact: true })).toBeVisible();
    await shot(page, 'trace-recovered-ar');
    await tab(page, 'ar', 'chargeback').click();
    await expect(panel(page, 'chargeback').getByRole('heading', { name: copy.chargebackTitle, exact: true })).toBeVisible();
    await shot(page, 'chargeback-form-ar');
    await page.close();

    // Turkish: the repeated event reads as already recorded.
    page = await openRefunds(browser, 'admin', 'tr');
    expect((await sendStore(page, 'tr', 'tx-arabic', 'APPLE_PAY', 'evt-arabic')).status).toBe(200);
    await expect(outcome(panel(page, 'store')).getByRole('heading', { name: refundCopy.tr.outcome.recorded.title, exact: true })).toBeVisible();
    await expect(outcome(panel(page, 'store'))).toContainText(refundCopy.tr.outcome.recorded.text);
    await page.close();
  });

  test('a role sees only the actions it can use', async ({ browser }) => {
    test.setTimeout(180_000);
    const copy = refundCopy.en;
    // Neither permission: the page is not in the menu.
    let page = await open(browser, 'content-admin', 'en');
    await expect(nav(page, 'en')).toHaveCount(0);
    await page.close();

    // FINANCE_RECON alone: store refund and trace, no chargeback.
    page = await openRefunds(browser, 'finance-only', 'en');
    await expect(tab(page, 'en', 'store')).toBeVisible();
    await expect(tab(page, 'en', 'trace')).toBeVisible();
    await expect(tab(page, 'en', 'chargeback')).toHaveCount(0);
    await expect(panel(page, 'chargeback')).toHaveCount(0);
    await expect(page.getByText(copy.chargebackSubmit)).toHaveCount(0);
    await page.close();

    // RECHARGE_MANUAL alone: chargeback only. A review tells the operator who can open the trace.
    page = await openRefunds(browser, 'manual-only', 'en');
    await expect(tab(page, 'en', 'chargeback')).toHaveAttribute('aria-selected', 'true');
    await expect(tab(page, 'en', 'store')).toHaveCount(0);
    await expect(tab(page, 'en', 'trace')).toHaveCount(0);
    await expect(page.getByText(copy.storeSubmit)).toHaveCount(0);
    expect((await sendChargeback(page, 'en', 'tx-review-role')).status).toBe(202);
    const result = outcome(panel(page, 'chargeback'));
    await expect(result).toHaveAttribute('data-refund-outcome', 'review');
    await expect(result).toContainText(copy.reviewNoTrace);
    await expect(result.getByRole('button', { name: copy.openTrace })).toHaveCount(0);
    await shot(page, 'chargeback-only-role-en');
    await page.close();

    // The backend holds the same line as the menu.
    const denied = await request.post(app.origin + '/api/admin/finance/store-refunds', { headers: { Authorization: 'Bearer ' + tokens['manual-only'] },
      data: { transactionId: 'tx-review-role', channel: 'GOOGLE_PAY', eventId: 'evt-denied', executed: true, fullRefund: true } });
    expect(denied.status()).toBe(403);
  });
});
