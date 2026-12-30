import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { messages } from '../../client/i18n/messages';
import { BUSINESS_TOKEN_KEY, BUSINESS_UI_AUTH_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { isolatedApp } from '../helpers/isolatedApp';

/**
 * The platform's guild review queues in the admin console, against a real, disposable backend:
 * a new agency (approved, and another rejected with a reason), a profile change, a join request,
 * an escalated leave request and a leave appeal, then the leave cooldown setting. Arabic is checked
 * right-to-left, and an admin without the super admin template cannot review.
 *
 * Set ADMIN_REVIEW_SCREENSHOTS=<dir> to also write English and Arabic screenshots of this run.
 */
const en = messages.en;
const ar = messages.ar;
const shotDir = process.env.ADMIN_REVIEW_SCREENSHOTS ? path.resolve(process.env.ADMIN_REVIEW_SCREENSHOTS) : null;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
let app: Awaited<ReturnType<typeof isolatedApp>>;

test.beforeAll(async () => {
  test.setTimeout(180_000);
  // Existing self-service installations retain their application workflow during migration.
  app = await isolatedApp({ env: { AGENCY_CREATION_POLICY: 'self-service' }, client: true, startupTimeoutMs: 120_000 });
});
test.afterAll(async () => { await app?.stop(); });

async function signIn(request: APIRequestContext, name: string): Promise<string> {
  const response = await request.post(app.origin + '/api/auth/login', { data: { email: name + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD } });
  const token = (await response.json()).token as string;
  expect(token, name).toBeTruthy();
  return token;
}

async function api(request: APIRequestContext, method: 'GET' | 'POST', url: string, token: string, data?: object) {
  const response = await request.fetch(app.origin + url, {
    method, data, headers: { Authorization: 'Bearer ' + token, ...(method === 'GET' ? {} : { 'Idempotency-Key': randomUUID() }) },
  });
  const body = await response.json().catch(() => null);
  expect(response.status(), `${method} ${url} ${JSON.stringify(body)}`).toBeLessThan(300);
  return body;
}

const shoot = async (page: Page, name: string) => {
  if (!shotDir) return;
  mkdirSync(shotDir, { recursive: true });
  await page.mouse.move(0, 0);
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(shotDir, `${name}.png`), fullPage: true });
};

async function openGuilds(browser: Browser, token: string, locale: 'en' | 'ar') {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'Asia/Riyadh' });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  await page.route(/^https?:\/\/(?!127\.0\.0\.1:)/, route => route.abort());
  await page.addInitScript(({ value, key, uiKey, lang }) => {
    localStorage.setItem(key, value);
    localStorage.setItem('le3eb_locale', lang);
    sessionStorage.setItem(uiKey, '1');
  }, { value: token, key: BUSINESS_TOKEN_KEY, uiKey: BUSINESS_UI_AUTH_KEY, lang: locale });
  await page.goto(app.origin + '/admin');
  return { page, context };
}

test('the platform reviews new agencies, profile changes, join and leave requests, and sets the cooldown', async ({ browser, request }) => {
  test.setTimeout(300_000);
  const [owner, member, second, third, admin, contentAdmin] = await Promise.all(
    ['buyer1', 'buyer2', 'fc', 'pubg', 'admin', 'content-admin'].map(name => signIn(request, name)));

  // A cover under review is private; the queue must show it with the admin's token.
  const signed = await api(request, 'POST', '/api/uploads/signed', owner, { purpose: 'agency_cover', mime: 'image/png' });
  const put = await request.put(app.origin + signed.url, { headers: { Authorization: 'Bearer ' + owner, 'Content-Type': 'image/png' }, data: PNG });
  expect(put.status()).toBe(204);
  await api(request, 'POST', '/api/agencies/applications', owner, { name: 'Falcon Guild', intro: 'Squads from Riyadh.', coverKey: signed.key });
  await api(request, 'POST', '/api/agencies/applications', second, { name: 'Copied Name', intro: '' });

  const { page, context } = await openGuilds(browser, admin, 'en');
  await page.getByRole('button', { name: en['agency.admin.title'] }).first().click();
  const reviews = page.locator('[data-admin-agency-reviews]');
  const rows = reviews.locator('[data-admin-review]');
  const tab = (id: string) => reviews.locator(`[data-admin-review-tab="${id}"]`);
  const status = (text: string) => reviews.getByRole('status').filter({ hasText: text });
  const confirmButton = (dict = en) => reviews.locator('[data-admin-review-confirm]').getByRole('button', { name: dict['agency.admin.confirm'] });

  // --- New agencies: approve one, reject the other (a reason is required) ------------------------
  await expect(rows).toHaveCount(2);
  const falcon = rows.filter({ hasText: 'Falcon Guild' });
  await expect(falcon.locator('img')).toHaveAttribute('src', /^blob:/);
  await shoot(page, 'en-01-create-queue');
  await falcon.locator('[data-admin-review-approve]').click();
  await expect(reviews.locator('[data-admin-review-confirm="APPROVE"]')).toContainText('Falcon Guild');
  await shoot(page, 'en-02-create-approve-confirm');
  expect((await api(request, 'GET', '/api/agencies/me', owner)).agency ?? null).toBeNull();
  await confirmButton().click();
  await expect(status(en['agency.adminReview.approved'])).toBeVisible();
  const agencyId = (await api(request, 'GET', '/api/agencies/me', owner)).agency.id as string;

  const copied = rows.filter({ hasText: 'Copied Name' });
  await copied.locator('[data-admin-review-reject]').click();
  await confirmButton().click();
  await expect(reviews.getByRole('alert').filter({ hasText: en['agency.admin.reasonRequired'] })).toBeVisible();
  await reviews.locator('[data-admin-review-confirm]').getByRole('textbox').fill('The name copies another agency.');
  await shoot(page, 'en-03-create-reject-reason');
  await confirmButton().click();
  await expect(status(en['agency.adminReview.rejected'])).toBeVisible();
  await expect(rows).toHaveCount(0);
  await expect(reviews.getByText(en['agency.adminReview.empty'])).toBeVisible();
  expect((await api(request, 'GET', '/api/agencies/me', second)).latestApplication)
    .toMatchObject({ status: 'REJECTED', decision: { reason: 'The name copies another agency.' } });
  // "All" also lists the decided ones, without buttons.
  await reviews.getByRole('combobox', { name: en['agency.admin.filter'] }).selectOption('');
  await expect(rows).toHaveCount(2);
  await expect(reviews.locator('[data-admin-review-approve]')).toHaveCount(0);
  await reviews.getByRole('combobox', { name: en['agency.admin.filter'] }).selectOption('PENDING');

  // --- Profile change: current and proposed side by side ----------------------------------------
  await api(request, 'POST', `/api/agencies/${agencyId}/profile-changes`, owner, { name: 'Falcon Legends', intro: 'New season.' });
  await tab('PROFILE').click();
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText(en['agency.adminReview.current']);
  await expect(rows).toContainText('Falcon Legends');
  await shoot(page, 'en-04-profile-change');
  await rows.locator('[data-admin-review-approve]').click();
  await confirmButton().click();
  await expect(status(en['agency.adminReview.approved'])).toBeVisible();
  expect((await api(request, 'GET', '/api/agencies/me', owner)).agency.name).toBe('Falcon Legends');

  // --- Join requests: the platform may decide before the owner ----------------------------------
  await api(request, 'POST', `/api/agencies/${agencyId}/join-requests`, member, {});
  const thirdJoin = await api(request, 'POST', `/api/agencies/${agencyId}/join-requests`, third, {});
  await tab('JOIN').click();
  await expect(rows).toHaveCount(2);
  await shoot(page, 'en-05-join-queue');
  await rows.filter({ hasText: 'Buyer 2' }).locator('[data-admin-review-approve]').click();
  await confirmButton().click();
  await expect(status(en['agency.adminReview.approved'])).toBeVisible();
  expect((await api(request, 'GET', '/api/agencies/me', member)).agency.id).toBe(agencyId);
  // The owner decides the other one while it is on the admin's screen: the admin is told it changed.
  await rows.locator('[data-admin-review-reject]').click();
  await reviews.locator('[data-admin-review-confirm]').getByRole('textbox').fill('Too late');
  await api(request, 'POST', `/api/agencies/join-requests/${thirdJoin.applicationId}/decision`, owner, { action: 'APPROVE', expectedVersion: thirdJoin.version });
  await confirmButton().click();
  await expect(status(en['agency.adminReview.stale'])).toBeVisible();
  await expect(rows).toHaveCount(0);

  // --- Leave requests: owner agreed (reason optional), and an appeal (reason required) -----------
  const leave = await api(request, 'POST', `/api/agencies/${agencyId}/leave-requests`, member, { reasonCode: 'NO_TIME', note: 'Exams this month.' });
  await api(request, 'POST', `/api/agencies/leave-requests/${leave.requestId}/decision`, owner, { action: 'APPROVE', expectedVersion: leave.version });
  const refused = await api(request, 'POST', `/api/agencies/${agencyId}/leave-requests`, third, { reasonCode: 'MANAGEMENT', note: '' });
  const afterOwner = await api(request, 'POST', `/api/agencies/leave-requests/${refused.requestId}/decision`, owner, { action: 'REJECT', expectedVersion: refused.version, reason: 'We need you.' });
  await api(request, 'POST', `/api/agencies/leave-requests/${refused.requestId}/appeal`, third, { expectedVersion: afterOwner.version, note: 'I asked twice.' });
  await tab('LEAVE').click();
  await expect(rows).toHaveCount(2);
  const agreed = rows.filter({ hasText: en['agency.adminReview.leave.OWNER_APPROVED'] });
  const appealed = rows.filter({ hasText: en['agency.adminReview.leave.APPEAL'] });
  await expect(agreed).toContainText('Exams this month.');
  await expect(appealed).toContainText('We need you.');
  await expect(appealed).toContainText('I asked twice.');
  await shoot(page, 'en-06-leave-queue');
  await agreed.locator('[data-admin-review-approve]').click();
  await shoot(page, 'en-07-leave-approve-confirm');
  await confirmButton().click();
  await expect(status(en['agency.adminReview.approved'])).toBeVisible();
  expect((await api(request, 'GET', '/api/agencies/me', member)).agency ?? null).toBeNull();
  // A ruling on an appeal needs a reason even to approve.
  await appealed.locator('[data-admin-review-approve]').click();
  await confirmButton().click();
  await expect(reviews.getByRole('alert').filter({ hasText: en['agency.admin.reasonRequired'] })).toBeVisible();
  await reviews.locator('[data-admin-review-confirm]').getByRole('textbox').fill('The member may leave.');
  await confirmButton().click();
  await expect(status(en['agency.adminReview.approved'])).toBeVisible();
  await expect(rows).toHaveCount(0);
  await reviews.getByRole('status').first().waitFor();

  // --- Leave cooldown ---------------------------------------------------------------------------
  const cooldown = reviews.locator('[data-admin-agency-cooldown]');
  const save = cooldown.getByRole('button', { name: en['agency.adminReview.config.save'] });
  await expect(save).toBeDisabled();
  await cooldown.getByRole('textbox', { name: en['agency.adminReview.config.days'] }).fill('91');
  await save.click();
  await expect(cooldown.getByRole('alert')).toHaveText(en['agency.adminReview.config.invalid']);
  await cooldown.getByRole('textbox', { name: en['agency.adminReview.config.days'] }).fill('3');
  await save.click();
  await expect(cooldown.getByRole('alert')).toHaveText(en['agency.admin.reasonRequired']);
  await cooldown.getByRole('textbox', { name: en['agency.admin.reason'] }).fill('Shorter wait for the launch month.');
  await save.click();
  await expect(cooldown.getByRole('status')).toHaveText(en['agency.adminReview.config.saved']);
  await shoot(page, 'en-08-cooldown-saved');
  expect((await api(request, 'GET', '/api/admin/agencies/config', admin)).leaveCooldownDays).toBe(3);
  // The existing guild list still sits below the queues.
  await expect(page.locator('[data-admin-agencies]')).toBeVisible();
  await context.close();

  // --- Arabic, right to left --------------------------------------------------------------------
  await api(request, 'POST', '/api/agencies/applications', member, { name: 'نقابة الصقور', intro: 'فريق من الرياض.' }).catch(() => null);
  const arabic = await openGuilds(browser, admin, 'ar');
  await arabic.page.getByRole('button', { name: ar['agency.admin.title'] }).first().click();
  const arReviews = arabic.page.locator('[data-admin-agency-reviews]');
  await expect(arabic.page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(arReviews.getByRole('heading', { name: ar['agency.adminReview.title'] })).toBeVisible();
  await arReviews.getByRole('combobox', { name: ar['agency.admin.filter'] }).selectOption('');
  await expect(arReviews.locator('[data-admin-review]').first()).toBeVisible();
  await shoot(arabic.page, 'ar-01-create-queue');
  await arReviews.locator('[data-admin-review-tab="LEAVE"]').click();
  await expect(arReviews.locator('[data-admin-review]')).toHaveCount(2);
  await expect(arReviews).toContainText(ar['agency.adminReview.leave.APPEAL']);
  await shoot(arabic.page, 'ar-02-leave-queue');
  await expect(arReviews).not.toContainText(/Review queues|Leave cooldown|Applicant/);
  await arabic.context.close();

  // --- An admin without the super admin template cannot review ----------------------------------
  const limited = await openGuilds(browser, contentAdmin, 'en');
  const guildNav = limited.page.getByRole('navigation').getByRole('button', { name: en['agency.admin.title'], exact: true });
  if (await guildNav.count()) {
    await guildNav.click();
    const limitedReviews = limited.page.locator('[data-admin-agency-reviews]');
    await expect(limitedReviews.getByRole('alert')).toHaveText(en['agency.admin.forbidden']);
    await expect(limitedReviews.locator('[data-admin-review-approve]')).toHaveCount(0);
    await expect(limitedReviews.locator('[data-admin-agency-cooldown]')).toHaveCount(0);
    await shoot(limited.page, 'en-09-no-permission');
  }
  const refusedRead = await request.get(app.origin + '/api/admin/agencies/create-applications', { headers: { Authorization: 'Bearer ' + contentAdmin } });
  expect(refusedRead.status()).toBe(403);
  await limited.context.close();
});
