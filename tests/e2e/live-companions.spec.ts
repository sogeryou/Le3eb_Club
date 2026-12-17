import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';
import { DEMO_BUYER, LEGACY_ADMIN, expect, test } from '../helpers/legacyE2e';


test('empty directory, approved real record and server-backed booking', async ({ page, request }, info) => {
  const adminEmail = LEGACY_ADMIN.email;
  const adminPassword = LEGACY_ADMIN.password;
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  async function login(email: string, password: string) {
    const response = await request.post('/api/auth/login', { data: { email, password } });
    expect(response.ok()).toBeTruthy();
    return (await response.json()).token as string;
  }

  // The current UI only shows the companion directory to signed-in users, so the
  // buyer is signed in from the start (the old spec checked it anonymously).
  const buyer = await login(DEMO_BUYER.email, DEMO_BUYER.password);
  await page.addInitScript(({ token, storageKey }) => {
    localStorage.setItem(storageKey, token);
  }, { token: buyer, storageKey: BUSINESS_TOKEN_KEY });

  const availableHeading = page.getByRole('heading', { name: 'رفقاء متاحون', exact: true });
  async function expectEmptyDirectory() {
    await expect(page.getByRole('heading', { name: 'العوالم الشائعة', exact: true })).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: 'جارٍ التحميل' })).toHaveCount(0);
    await expect(page.getByRole('alert').filter({ hasText: 'تعذر تحميل الدليل' })).toHaveCount(0);
    await expect(availableHeading).toHaveCount(0);
  }

  await page.setViewportSize({ width: 1280, height: 1100 });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expectEmptyDirectory();
  await page.screenshot({ path: info.outputPath('empty-home.png'), fullPage: true });

  const email = `card1-${Date.now()}@local.invalid`;
  const password = 'local-test-only-2026';
  const player = 'Card 1 Test Player';
  const registration = await request.post('/api/auth/register', { data: { nationality: 'SA', email, password, username: player } });
  expect(registration.status()).toBe(201);
  const playerToken = await login(email, password);
  const application = await request.post('/api/companions/apply', {
    headers: auth(playerToken), data: { gameName: 'PUBG Mobile', intro: 'Local acceptance account', hourlyRate: 7 },
  });
  expect(application.status()).toBe(201);
  const { id } = await application.json();
  const admin = await login(adminEmail, adminPassword);
  const review = (action: string) => request.post(`/api/admin/companions/${id}/review`, { headers: auth(admin), data: { action, reason: action === 'REJECT' ? 'Local review test' : undefined } });
  expect((await review('REJECT')).ok()).toBeTruthy();
  expect((await request.get(`/api/companions/${id}`)).status()).toBe(404);
  await page.reload();
  await expectEmptyDirectory();
  const resubmit = await request.post('/api/companions/apply', {
    headers: auth(playerToken), data: { gameName: 'PUBG Mobile', intro: 'Local acceptance account', hourlyRate: 7 },
  });
  expect(resubmit.ok()).toBeTruthy();
  expect((await review('APPROVE')).ok()).toBeTruthy();
  expect((await request.patch(`/api/companions/${id}/availability`, {
    headers: auth(playerToken), data: { availability: 'ONLINE' },
  })).ok()).toBeTruthy();

  expect((await request.post('/api/orders', { headers: auth(buyer), data: { companionId: 'demo-fake-id', quantity: 1 } })).status()).toBe(404);
  await page.reload();
  await expect(availableHeading).toBeVisible();
  const name = page.getByRole('heading', { name: player, exact: true });
  await expect(name).toHaveCount(1);
  const card = page.locator('div').filter({ has: name }).filter({ has: page.getByRole('button', { name: `احجز مع ${player}` }) }).last();
  await expect(card).toContainText('7');
  const avatar = card.getByRole('img', { name: player });
  await expect(avatar).toHaveJSProperty('complete', true);
  expect(await avatar.evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await page.screenshot({ path: info.outputPath('registered-companion-home.png'), fullPage: true });

  // Switch to English through Me > Settings > Language.
  await page.getByRole('button', { name: 'أنا', exact: true }).click();
  await page.getByRole('button', { name: 'الإعدادات' }).click();
  await page.getByRole('button', { name: 'اللغة' }).click();
  await page.getByRole('button', { name: 'English', exact: true }).click();
  await page.getByRole('button', { name: 'تأكيد', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Available Companions', exact: true })).toBeVisible();
  await expect(page.getByText('Lumina_Sky')).toHaveCount(0);

  // Game pages list only companions for that game.
  await page.getByText('Valorant', { exact: true }).first().click();
  await expect(page.getByRole('heading', { name: 'Valorant', level: 1 })).toBeVisible();
  await expect(page.getByText('No companions for this game yet')).toBeVisible();
  await expect(name).toHaveCount(0);
  await page.goto('/');
  await page.getByText('PUBG Mobile', { exact: true }).first().click();
  await expect(page.getByRole('heading', { name: 'PUBG Mobile', level: 1 })).toBeVisible();
  await name.click();
  await expect(page.getByRole('heading', { name: player })).toBeVisible();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const created = page.waitForResponse(r => r.url().endsWith('/api/orders') && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Confirm order', exact: true }).click();
  await page.getByRole('dialog', { name: 'Confirm this order' }).getByRole('button', { name: 'Place order' }).click();
  const order = await created;
  expect(order.status()).toBe(201);
  expect(await order.json()).toMatchObject({ companionId: id, unitPrice: 7, totalPrice: 7 });
  await expect(page.getByText('Waiting for acceptance', { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath('order-created.png'), fullPage: true });
});
