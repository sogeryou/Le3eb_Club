import { DEMO_BUYER, LEGACY_ADMIN, expect, test } from '../helpers/legacyE2e';


test('manual companion review gates discovery and orders', async ({ request, page, browser }, info) => {
  page.setDefaultTimeout(8_000);
  const data = { email: `review-${Date.now()}@local.invalid`, password: 'local-card4-test-only' };
  const username = `Review test ${Date.now()}`;
  expect((await request.post('/api/auth/register', { data: { nationality: 'SA', ...data, username } })).status()).toBe(201);
  const login = async (credentials: { email: string; password: string }) => {
    const result = await request.post('/api/auth/login', { data: credentials });
    expect(result.ok()).toBeTruthy();
    return { Authorization: `Bearer ${(await result.json()).token}` };
  };
  const headers = await login(data);
  const admin = await login({ email: LEGACY_ADMIN.email, password: LEGACY_ADMIN.password });
  const buyer = await login(DEMO_BUYER);
  const profile = { gameName: 'PUBG Mobile', intro: 'Duo', hourlyRate: 7 };
  const apply = async (intro: string) => {
    const result = await request.post('/api/companions/apply', { headers, data: { ...profile, intro } });
    expect(result.ok()).toBeTruthy();
    const record = await result.json();
    expect(record.status).toBe('PENDING_REVIEW');
    return record.id as string;
  };
  const id = await apply(profile.intro);
  const review = (action: string, reason?: string, auth = admin) => request.post(`/api/admin/companions/${id}/review`, { headers: auth, data: { action, reason } });
  const order = () => request.post('/api/orders', { headers: buyer, data: { companionId: id, quantity: 1 } });
  const mine = async () => (await request.get('/api/companions/me', { headers })).json();
  const listed = async () => ((await (await request.get('/api/companions?region=ar')).json()) as { id: string }[]).some(p => p.id === id);
  expect(await listed()).toBe(false);
  const queue = await request.get('/api/admin/companions?status=PENDING_REVIEW', { headers: admin });
  expect((await queue.json()).items).toEqual(expect.arrayContaining([expect.objectContaining({ id, displayName: username, hourlyRate: 7 })]));
  expect((await request.get(`/api/companions/${id}`)).status()).toBe(404);
  const unapproved = await order();
  expect(unapproved.status()).toBe(409);
  expect(await unapproved.json()).toMatchObject({ error: { code: 'ORDER_COMPANION_NOT_APPROVED' } });
  expect((await review('APPROVE', undefined, headers)).status()).toBe(403);
  expect((await review('REJECT', '   ')).status()).toBe(400);
  const stale = await request.post(`/api/admin/companions/${id}/review`, { headers: admin, data: { action: 'APPROVE', expectedUpdatedAt: 0 } });
  expect(stale.status()).toBe(409);
  // Every full page load of the dev client costs ~140 requests against the server's
  // 600 requests/minute limit, so the journey avoids reloads and stays in-app.
  await page.addInitScript(token => {
    localStorage.setItem('le3eb_locale', 'en');
    localStorage.setItem('business_workbench_token', token);
  }, headers.Authorization.slice(7));
  await page.goto('/');
  const openApplication = async () => {
    await page.getByRole('button', { name: 'Me', exact: true }).click();
    await page.getByRole('button', { name: /Become a Player/i }).click();
  };
  const pending = page.getByRole('heading', { name: 'Application Pending' });
  const nextStep = page.getByRole('button', { name: 'Next Step', exact: true });
  const fillApplication = async (intro: string) => {
    await expect(page.getByRole('heading', { name: 'Choose Your Game' })).toBeVisible();
    await page.getByRole('button', { name: 'PUBG Mobile', exact: true }).click();
    await nextStep.click();
    const introduction = page.getByRole('textbox', { name: 'Tell users about your skills and playstyle...' });
    await introduction.fill(intro);
    await expect(introduction).toHaveValue(intro);
    await nextStep.click();
    await nextStep.click();
    await page.getByRole('button', { name: 'Add Service', exact: true }).click();
    await page.getByRole('textbox', { name: 'e.g. Pro Carry Service' }).fill('Duo');
    await page.getByPlaceholder('Hourly price in coins').fill(String(profile.hourlyRate));
    await page.getByRole('button', { name: 'Add Service', exact: true }).click();
  };
  const submitted = () => page.waitForResponse(res => res.url().endsWith('/api/companions/apply') && res.request().method() === 'POST');
  await openApplication();
  await expect(pending).toBeVisible();
  await page.screenshot({ path: info.outputPath('pending-application.png'), animations: 'disabled' });
  const adminContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    await adminContext.addInitScript(token => {
      localStorage.setItem('le3eb_locale', 'en');
      localStorage.setItem('business_workbench_token', token);
      sessionStorage.setItem('business_ui_authenticated', '1');
    }, admin.Authorization.slice(7));
    const adminPage = await adminContext.newPage();
    adminPage.setDefaultTimeout(8_000);
    await adminPage.goto(new URL('/admin', page.url()).href);
    await adminPage.getByRole('button', { name: 'Companion Review', exact: true }).click();
    const row = adminPage.getByRole('row').filter({ hasText: username });
    await expect(row).toBeVisible();
    await adminPage.screenshot({ path: info.outputPath('admin-review-queue.png'), animations: 'disabled' });
    adminPage.once('dialog', dialog => dialog.accept('Introduction needs more detail'));
    const rejected = adminPage.waitForResponse(res => res.url().endsWith(`/api/admin/companions/${id}/review`) && res.request().method() === 'POST');
    await row.getByRole('button', { name: '驳回' }).click();
    expect((await rejected).ok()).toBeTruthy();
  } finally { await adminContext.close(); }
  expect(await mine()).toMatchObject({ status: 'REJECTED', rejectionReason: 'Introduction needs more detail' });
  // A rejected application reopens the wizard and tells the applicant why.
  await page.getByRole('button', { name: 'Back to Profile', exact: true }).click();
  await page.getByRole('button', { name: /Become a Player/i }).click();
  await expect(page.getByRole('heading', { name: 'Choose Your Game' })).toBeVisible();
  await expect(pending).toBeHidden();
  const notice = page.getByRole('alert').filter({ hasText: 'Application not approved' });
  await expect(notice).toContainText('Introduction needs more detail');
  await page.screenshot({ path: info.outputPath('rejected-application.png'), animations: 'disabled' });
  expect((await order()).status()).toBe(409);
  await fillApplication('Revised introduction');
  const reapplied = submitted();
  await page.getByRole('button', { name: 'Submit Application', exact: true }).click();
  const reapplication = await reapplied;
  expect(reapplication.ok()).toBeTruthy();
  expect(await reapplication.json()).toMatchObject({ id, status: 'PENDING_REVIEW', intro: 'Revised introduction', hourlyRate: 7 });
  await expect(pending).toBeVisible();
  expect((await review('APPROVE')).ok()).toBeTruthy();
  expect(await listed()).toBe(true);
  expect((await order()).status()).toBe(201);
  const unchanged = await request.post('/api/companions/apply', { headers, data: { ...profile, intro: 'Revised introduction' } });
  expect(await unchanged.json()).toMatchObject({ id, status: 'APPROVED' });
  // Home hides the viewer's own companion card, so check discovery as the buyer.
  const buyerContext = await browser.newContext();
  try {
    await buyerContext.addInitScript(token => {
      localStorage.setItem('le3eb_locale', 'en');
      localStorage.setItem('business_workbench_token', token);
    }, buyer.Authorization.slice(7));
    const buyerPage = await buyerContext.newPage();
    buyerPage.setDefaultTimeout(8_000);
    await buyerPage.goto(new URL('/', page.url()).href);
    await expect(buyerPage.getByRole('heading', { name: username, exact: true }).first()).toBeVisible();
    await buyerPage.screenshot({ path: info.outputPath('approved-on-home.png'), animations: 'disabled' });
  } finally { await buyerContext.close(); }
  // An approved player changes their service through Player Center > Game Services.
  await page.getByRole('button', { name: 'Back to Profile', exact: true }).click();
  await page.getByRole('button', { name: 'Player Center', exact: true }).click();
  // Every control on the two player pages is a full 44px touch target.
  const smallButtons = () => page.locator('button:visible').evaluateAll(buttons => buttons
    .map(button => ({ name: button.getAttribute('aria-label') || button.textContent?.trim().slice(0, 24) || button.className.slice(0, 40), ...button.getBoundingClientRect().toJSON() }))
    .filter(box => box.width > 0 && (box.width < 44 || box.height < 44))
    .map(box => `${box.name} ${Math.round(box.width)}x${Math.round(box.height)}`));
  await expect(page.getByRole('heading', { level: 1, name: 'Player Center' })).toBeVisible();
  expect(await smallButtons()).toEqual([]);
  await page.getByRole('button', { name: 'Game Services', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Game Services' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add New Service', exact: true })).toBeVisible();
  expect(await smallButtons()).toEqual([]);
  await page.getByRole('button', { name: 'Add New Service', exact: true }).click();
  await fillApplication('Changed after approval');
  const edited = submitted();
  await page.getByRole('button', { name: 'Update Service', exact: true }).click();
  expect((await edited).ok()).toBeTruthy();
  await expect(page.getByRole('status').filter({ hasText: 'Application submitted for review.' })).toBeVisible();
  await expect(pending).toBeVisible();
  expect(await mine()).toMatchObject({ id, status: 'PENDING_REVIEW', intro: 'Changed after approval', hourlyRate: 7 });
  await page.screenshot({ path: info.outputPath('profile-sent-for-review.png'), animations: 'disabled' });
  expect(await listed()).toBe(false);
  expect((await order()).status()).toBe(409);
  const rankings = await request.get('/api/companions/rankings?limit=100');
  expect((await rankings.json()).some((p: { companionId: string }) => p.companionId === id)).toBe(false);
  const audits = await request.get('/api/admin/audit-logs', { headers: admin });
  expect((await audits.json()).items).toEqual(expect.arrayContaining([
    expect.objectContaining({ action: 'COMPANION_REJECT', targetId: id, metadata: { status: 'REJECTED', reason: 'Introduction needs more detail' } }),
    expect.objectContaining({ action: 'COMPANION_APPROVE', targetId: id, metadata: { status: 'APPROVED' } }),
  ]));
});
