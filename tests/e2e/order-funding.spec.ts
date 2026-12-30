import { expect, test } from '@playwright/test';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { isolatedApp } from '../helpers/isolatedApp';

test('checkout confirms the hold before submitting, retries safely, and returns cancelled coins', async ({ page }) => {
  const app = await isolatedApp({ client: true });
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
    await page.getByLabel('All games', { exact: true }).selectOption({ label: 'PUBG Mobile' });
    await page.getByLabel('Sort by', { exact: true }).selectOption('orders');
    await expect(page.getByRole('heading', { name: '[LOCAL] FC Player', exact: true })).toHaveCount(0);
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
    await page.getByRole('button', { name: 'Orders', exact: true }).click();
    // Only companions get the My orders / Customer orders tabs.
    await expect(page.getByRole('button', { name: 'My orders', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Customer orders', exact: true })).toHaveCount(0);
    const statusFilter = page.getByRole('group', { name: 'Order status', exact: true });
    await expect(statusFilter.getByRole('button')).toHaveText(['All', 'Ongoing', 'Disputing', 'Completed']);
    await statusFilter.getByRole('button', { name: 'Disputing', exact: true }).click();
    await expect(page.getByText('No orders found', { exact: true })).toBeVisible();
  } finally {
    await app.stop();
  }
});

test('Arabic checkout and wallet filters fit a narrow screen and settled income appears under diamonds', async ({ page, browser }) => {
  const app = await isolatedApp({ client: true });
  const playerContext = await browser.newContext({ viewport: { width: 320, height: 709 } });
  try {
    async function headersFor(email: string) {
      const login = await page.request.post(app.origin + '/api/auth/login', {
        data: { email, password: LOCAL_SEED_PASSWORD },
      });
      expect(login.ok()).toBeTruthy();
      const { token } = await login.json();
      return { Authorization: 'Bearer ' + token };
    }
    const buyer = await headersFor('buyer1@local.le3eb.invalid');
    const player = await headersFor('pubg@local.le3eb.invalid');
    const policy = await (await page.request.get(app.origin + '/api/money/policy')).json();
    const recharge = await page.request.post(app.origin + '/api/recharge/create', {
      headers: buyer, data: { packageId: 'usd_1', paymentMethod: 'GOOGLE_PAY', policyId: policy.policyId },
    });
    expect(recharge.ok()).toBeTruthy();
    expect((await page.request.post(app.origin + '/api/recharge/verify', {
      headers: buyer,
      data: { orderId: (await recharge.json()).id, transactionId: 'wallet-history-browser-test', receipt: 'sandbox-ok', status: 'SUCCESS' },
    })).ok()).toBeTruthy();
    const order = await page.request.post(app.origin + '/api/orders', {
      headers: buyer, data: { companionId: 'local_cp_pubg', quantity: 1 },
    });
    expect(order.status()).toBe(201);
    const orderPath = app.origin + '/api/orders/' + (await order.json()).id;
    for (const [action, headers] of [['accept', player], ['start', player], ['start', buyer], ['complete', buyer]] as const) {
      expect((await page.request.post(orderPath + '/' + action, { headers })).ok()).toBeTruthy();
    }

    await page.addInitScript(({ authorization, storageKey }) => {
      localStorage.setItem(storageKey, authorization.slice('Bearer '.length));
      localStorage.setItem('le3eb_locale', 'ar');
    }, { authorization: buyer.Authorization, storageKey: BUSINESS_TOKEN_KEY });
    await page.goto(app.origin);
    await page.getByRole('heading', { name: '[LOCAL] PUBG Player', exact: true }).first().click();
    await page.getByRole('button', { name: 'العب', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'تأكيد الطلب' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'ملخص السعر' })).toBeVisible();
    await expect(page.getByRole('button', { name: /PUBG Mobile.*ساعة/ })).toBeVisible();

    const playerPage = await playerContext.newPage();
    await playerPage.addInitScript(({ authorization, storageKey }) => {
      localStorage.setItem(storageKey, authorization.slice('Bearer '.length));
      localStorage.setItem('le3eb_locale', 'ar');
    }, { authorization: player.Authorization, storageKey: BUSINESS_TOKEN_KEY });
    await playerPage.goto(app.origin);
    await playerPage.getByRole('button', { name: 'أنا', exact: true }).click();
    await playerPage.getByRole('button', { name: 'المحفظة', exact: true }).click();
    await playerPage.getByRole('button', { name: 'سجل المعاملات' }).click();
    await expect(playerPage.getByRole('heading', { name: 'سجل المعاملات' })).toBeVisible();
    await expect(playerPage.getByText('دخل الطلب')).toBeHidden();
    await playerPage.getByRole('button', { name: 'الألماس', exact: true }).click();
    await expect(playerPage.getByText('دخل الطلب')).toBeVisible();
    await expect(playerPage.getByText('+7', { exact: true })).toBeVisible();

    async function openFilter(name: string) {
      await playerPage.getByRole('button', { name, exact: true }).click();
      const popup = playerPage.getByRole('dialog', { name, exact: true });
      await expect(popup).toBeVisible();
      const bounds = await popup.boundingBox();
      expect(bounds!.x).toBeGreaterThanOrEqual(0);
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(320);
      return popup;
    }
    const types = await openFilter('نوع المعاملة');
    await types.getByRole('button', { name: 'الصادر', exact: true }).click();
    await expect(playerPage.getByText('دخل الطلب')).toBeHidden();
    await (await openFilter('نوع المعاملة')).getByRole('button', { name: 'كل الأنواع' }).click();
    await expect(playerPage.getByText('دخل الطلب')).toBeVisible();

    const dates = await openFilter('الفترة الزمنية');
    await expect(dates.getByRole('button', { name: 'تاريخ النهاية' })).toBeVisible();
    await dates.getByRole('button', { name: 'تاريخ البداية' }).click();
    await expect(playerPage.getByRole('heading', { name: 'تاريخ البداية' })).toBeVisible();
    await playerPage.getByRole('button', { name: 'إلغاء', exact: true }).click();
    await dates.getByRole('button', { name: 'تطبيق' }).click();
    await expect(dates).toBeHidden();
  } finally {
    await playerContext.close();
    await app.stop();
  }
});

test('an offline player cannot be booked, and no online players leaves a refresh action', async ({ page }, info) => {
  const app = await isolatedApp({ client: true });
  const signIn = async (name: string) => {
    const res = await page.request.post(app.origin + '/api/auth/login', {
      data: { email: name + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD },
    });
    return { Authorization: 'Bearer ' + (await res.json()).token };
  };
  try {
    const buyer = await signIn('buyer1');
    await page.addInitScript(({ key, value }) => {
      localStorage.setItem(key, value);
      localStorage.setItem('le3eb_locale', 'en');
    }, { key: BUSINESS_TOKEN_KEY, value: buyer.Authorization.slice(7) });
    await page.goto(app.origin);
    await page.getByLabel('Sort by', { exact: true }).selectOption('rating');
    await expect(page.getByRole('heading', { name: '[LOCAL] PUBG Player', exact: true })).toBeVisible();
    await page.screenshot({ path: info.outputPath('online.png'), fullPage: true });
    for (const name of ['pubg', 'fc', 'freefire']) {
      const response = await page.request.patch(app.origin + '/api/companions/local_cp_' + name + '/availability', {
        headers: await signIn(name), data: { availability: 'OFFLINE' },
      });
      expect(response.ok()).toBeTruthy();
    }
    const order = await page.request.post(app.origin + '/api/orders', {
      headers: { ...buyer, 'Idempotency-Key': 'offline-order-check' }, data: { companionId: 'local_cp_pubg', quantity: 1 },
    });
    expect(order.status()).toBe(409);
    expect(JSON.stringify(await order.json())).toContain('ORDER_COMPANION_UNAVAILABLE');
    await page.reload();
    await expect(page.getByText('No companions online for this selection.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Refresh', exact: true }).first()).toBeVisible();
    expect(app.state().orders).toHaveLength(0);
  } finally { await app.stop(); }
});
