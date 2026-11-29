import { expect, test } from '@playwright/test';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { isolatedApp } from '../helpers/isolatedApp';

test.use({ channel: 'chrome' });

test('checkout confirms the hold before submitting, retries safely, and returns cancelled coins', async ({ page }) => {
  const app = await isolatedApp();
  try {
    const login = await page.request.post(app.origin + '/api/auth/login', {
      data: { email: 'buyer1@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD },
    });
    expect(login.ok()).toBeTruthy();
    const { token } = await login.json();
    const headers = { Authorization: 'Bearer ' + token };
    const policy = await (await page.request.get(app.origin + '/api/money/policy')).json();
    const recharge = await page.request.post(app.origin + '/api/recharge/create', {
      headers, data: { packageId: 'usd_1', paymentMethod: 'GOOGLE_PAY', policyId: policy.policyId },
    });
    expect(recharge.ok()).toBeTruthy();
    const { id } = await recharge.json();
    expect((await page.request.post(app.origin + '/api/recharge/verify', {
      headers, data: { orderId: id, transactionId: 'checkout-browser-test', receipt: 'sandbox-ok', status: 'SUCCESS' },
    })).ok()).toBeTruthy();
    await page.addInitScript(({ token, storageKey }) => {
      localStorage.setItem(storageKey, token);
      localStorage.setItem('le3eb_locale', 'en');
    }, { token, storageKey: BUSINESS_TOKEN_KEY });

    let submissions = 0;
    await page.route('**/api/orders', async route => {
      if (route.request().method() !== 'POST') return route.continue();
      submissions += 1;
      if (submissions > 1) return route.continue();
      const result = await route.fetch();
      expect(result.status()).toBe(201);
      await route.abort();
    });
    await page.goto(app.origin);
    await page.getByRole('heading', { name: '[LOCAL] PUBG Player', exact: true }).first().click();
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    const balance = () => page.request.get(app.origin + '/api/wallet/balance', { headers }).then(result => result.json());
    const confirm = page.getByRole('button', { name: 'Confirm order', exact: true });
    const dialog = page.getByRole('dialog', { name: 'Confirm this order' });
    await page.getByRole('button', { name: /PUBG Mobile.*7.*hour/i }).click();
    await expect(page.getByRole('button', { pressed: true, name: /PUBG Mobile/i })).toBeVisible();
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(page.getByText('7 coins held until completion.')).toBeHidden();
    await confirm.click();
    await expect(dialog.getByText('7 coins held until completion.')).toBeVisible();
    await dialog.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(dialog).toBeHidden();
    expect(submissions).toBe(0);
    expect(await balance()).toMatchObject({ balance: 100, frozenCoins: 0 });
    await confirm.click();
    const placeOrder = dialog.getByRole('button', { name: 'Place order', exact: true });
    await placeOrder.click();
    await expect(dialog.getByRole('alert')).toContainText('Could not create the order.');
    await placeOrder.click();
    await expect(page.getByText('Waiting for acceptance', { exact: true })).toBeVisible();
    await expect(page.locator('details article').getByLabel('7 coins', { exact: true })).toBeVisible();
    await expect(page.locator('details article').getByText(/Quantity/)).toBeHidden();
    expect(await balance()).toMatchObject({ balance: 93, frozenCoins: 7 });
    const orders = await page.request.get(app.origin + '/api/orders', { headers }).then(result => result.json());
    expect(orders).toHaveLength(1);
    await page.getByRole('button', { name: 'Order details', exact: true }).click();
    const cancelOrder = page.getByRole('button', { name: 'Cancel Order', exact: true });
    const cancelDialog = page.getByRole('dialog', { name: 'Cancel Order', exact: true });
    await cancelOrder.click();
    await expect(cancelDialog).toBeVisible();
    expect(await balance()).toMatchObject({ balance: 93, frozenCoins: 7 });
    await cancelDialog.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(cancelDialog).toBeHidden();
    expect(await balance()).toMatchObject({ balance: 93, frozenCoins: 7 });
    await cancelOrder.click();
    await cancelDialog.getByRole('button', { name: 'Confirm', exact: true }).click();
    await expect(page.getByText('Refunded', { exact: true })).toBeVisible();
    expect(await balance()).toMatchObject({ balance: 100, frozenCoins: 0 });
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page.getByRole('textbox', { name: 'Message', exact: true })).toBeVisible();
    await expect(page.getByText('Pinned order', { exact: true })).toBeHidden();
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Messages', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Order', exact: true }).click();
    await expect(page.getByRole('button', { name: 'My Orders', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Customer Orders', exact: true })).toHaveCount(0);
    const statusFilter = page.getByLabel('Order status', { exact: true });
    await expect(statusFilter.locator('option')).toHaveText(['All', 'Pending', 'Ongoing', 'Disputing', 'Completed']);
    await statusFilter.selectOption('DISPUTED');
    await expect(page.getByText('No orders found', { exact: true })).toBeVisible();
  } finally {
    await app.stop();
  }
});
