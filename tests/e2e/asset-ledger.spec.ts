import { test, expect, type Page } from '@playwright/test';
import path from 'node:path';
import { ledgerFixture } from '../helpers/ledgerFixture';
import { BUSINESS_TOKEN_KEY, BUSINESS_UI_AUTH_KEY } from '../../client/router/routes';
import { accountDeletionCopy } from '../../client/components/accountDeletionCopy';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';

test('real debt, ticket entry, automatic repayments and finance review', async ({ browser, request }, info) => {
  test.setTimeout(300000);
  const app = await ledgerFixture(true);
  const evidence = process.env.LEDGER_CAPTURE_EVIDENCE ? path.resolve('docs/testing/asset-ledger/screenshots') : info.outputPath('evidence');
  const capture = async (page: Page, name: string) => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: path.join(evidence, name + '.png'), animations: 'disabled', fullPage: true });
  };
  const post = async (route: string, data: object, token = '') => {
    const r = await request.post(app.origin + '/api/' + route, { data, headers: { Authorization: 'Bearer ' + token } });
    expect(r.ok(), await r.text()).toBeTruthy();
    return r.json();
  };
  const login = async (name: string) => (await post('auth/login', { email: name + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD })).token;
  try {
    const admin = await login('admin');
    const buyer = await login('buyer1');
    await post('recharge/chargeback', { transactionId: 'receipt-0' }, admin);
    const policy = await (await request.get(app.origin + '/api/money/policy')).json();
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.addInitScript(({ key, buyer }) => localStorage.setItem(key, buyer), { key: BUSINESS_TOKEN_KEY, buyer });
    await page.goto(app.origin);
    for (const stage of ['debt-ledger','repay-partial','repay-cleared']) {
      if (stage !== 'debt-ledger') {
        const order = await post('recharge/create', { packageId: 'usd_1', paymentMethod: 'GOOGLE_PAY', policyId: policy.policyId }, buyer);
        await post('recharge/verify', { orderId: order.id, transactionId: 'receipt-' + stage, status: 'SUCCESS' }, buyer);
      }
      expect(app.state().wallets.local_buyer_1.recoverableDebt).toBe(stage === 'debt-ledger' ? 80 : stage === 'repay-partial' ? 30 : 0);
      for (const locale of ['en','ar','tr']) {
        const copy = accountDeletionCopy(locale);
        const profile = async () => {
          await page.evaluate(value => localStorage.setItem('le3eb_locale', value), locale);
          await page.goto(app.origin);
          await expect(page.locator('html')).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
          await page.getByRole('button', { name: locale === 'ar' ? 'أنا' : locale === 'tr' ? 'Profilim' : 'Me', exact: true }).click();
        };
        if (stage === 'debt-ledger') {
          await profile();
          await page.getByRole('button', { name: locale === 'ar' ? 'الإعدادات' : locale === 'tr' ? 'Ayarlar' : 'Settings', exact: true }).click();
          await page.getByRole('button', { name: copy.title, exact: true }).click();
          await expect(page.getByText(copy.debt)).toBeVisible();
          await expect(page.getByRole('button', { name: copy.submit })).toBeDisabled();
          await capture(page, 'deletion-blocked-debt-' + locale);
          await page.getByRole('button', { name: copy.contact }).click();
          await expect(page.locator('textarea').first()).toBeVisible();
        }
        await profile();
        await page.getByRole('button', { name: locale === 'ar' ? 'المحفظة' : locale === 'tr' ? 'Cüzdan' : 'Wallet', exact: true }).click();
        if (stage === 'repay-cleared') await expect(page.getByRole('alert')).toHaveCount(0);
        else await expect(page.getByRole('alert')).toContainText(stage === 'debt-ledger' ? '80' : '30');
        await capture(page, 'wallet-' + stage + '-' + locale);
        await page.locator('button:has(svg.lucide-history)').first().click();
        await expect(page.getByText(locale === 'ar' ? 'استرداد قيمة الشحن' : locale === 'tr' ? 'Yükleme iadesi' : 'Recharge refund', { exact: true })).toBeVisible();
        if (stage !== 'debt-ledger') await expect(page.getByText(locale === 'ar' ? 'سداد تلقائي' : locale === 'tr' ? 'Otomatik borç ödemesi' : 'Automatic repayment', { exact: true }).first()).toBeVisible();
        await capture(page, 'history-' + stage + '-' + locale);
      }
    }
    await page.close();
    const ops = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await ops.addInitScript(({ key, uiKey, admin }) => {
      localStorage.setItem(key, admin); sessionStorage.setItem(uiKey, '1'); localStorage.setItem('le3eb_locale', 'zh-CN');
    }, { key: BUSINESS_TOKEN_KEY, uiKey: BUSINESS_UI_AUTH_KEY, admin });
    await ops.goto(app.origin + '/admin');
    await ops.getByRole('button', { name: /Risk Events|风控事件/i }).first().click();
    await expect(ops.getByRole('region', { name: '账号注销冲突审核队列' })).toContainText('存在未结清待追偿欠额');
    await capture(ops, 'admin-deletion-debt-conflict-zh');
    await ops.getByRole('button', { name: /Finance Reconciliation|财务对账/i }).first().click();
    const search = () => ops.getByRole('button', { name: '查询', exact: true }).click();
    await ops.getByPlaceholder('用户 ID', { exact: true }).fill('local_buyer_1');
    await search();
    await expect(ops.getByText('账本核对一致')).toBeVisible();
    await capture(ops, 'admin-user-ledger-zh');
    await ops.getByRole('button', { name: '待追偿欠额' }).click();
    await search();
    await ops.locator('summary').filter({ hasText: 'purchase-0' }).click();
    await capture(ops, 'admin-debt-list-zh');
    await ops.getByRole('button', { name: '退款资金追溯' }).click();
    await ops.getByPlaceholder('充值单号或渠道交易号').fill('receipt-0');
    await search();
    await expect(ops.getByText(/资金守恒核对通过/)).toBeVisible();
    await capture(ops, 'admin-refund-trace-zh');
    await ops.close();
  } finally { await app.stop(); }
});
