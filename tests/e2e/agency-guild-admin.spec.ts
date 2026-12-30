import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { messages } from '../../client/i18n/messages';
import { BUSINESS_TOKEN_KEY, BUSINESS_UI_AUTH_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { isolatedApp } from '../helpers/isolatedApp';

/**
 * Guild notices and guild management against a real, disposable backend. The owner opens a join
 * request notice and lands on the Join tab of the review queue; the platform hands the agency to
 * the member (a reason and a second confirmation are required); the old owner's notice now says
 * only that they have no permission; finally the platform dissolves the agency.
 *
 * Set GUILD_SCREENSHOTS=<dir> to also write 390×844 phone screenshots (English and Arabic) and the
 * admin console screenshots of this run.
 */
const en = messages.en;
const ar = messages.ar;
const shotDir = process.env.GUILD_SCREENSHOTS ? path.resolve(process.env.GUILD_SCREENSHOTS) : null;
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

const shoot = async (page: Page, name: string, fullPage = false) => {
  if (!shotDir) return;
  mkdirSync(shotDir, { recursive: true });
  await page.mouse.move(0, 0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(shotDir, `${name}.png`), fullPage });
};

/** The phone app signed in as `token`, on the System tab of the notification center. */
async function openNotices(browser: Browser, token: string, locale: 'en' | 'ar') {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Riyadh' });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  await page.route(/^https?:\/\/(?!127\.0\.0\.1:)/, route => route.abort());
  await page.addInitScript(({ value, key, lang }) => {
    localStorage.setItem(key, value);
    localStorage.setItem('le3eb_locale', lang);
  }, { value: token, key: BUSINESS_TOKEN_KEY, lang: locale });
  await page.goto(app.origin);
  await page.getByRole('button', { name: locale === 'ar' ? 'الرسائل' : 'Messages', exact: true }).first().click();
  await page.getByRole('button', { name: locale === 'ar' ? 'الإشعارات' : 'Notifications' }).first().click();
  await page.getByRole('button', { name: locale === 'ar' ? 'النظام' : 'System', exact: true }).first().click();
  return { page, context };
}
const notice = (page: Page, title: string) => page.getByRole('button').filter({ hasText: title }).first();

test('guild notices follow the current state; the platform transfers and dissolves with a reason', async ({ browser, request }) => {
  test.setTimeout(300_000);
  const [ownerToken, memberToken, adminToken, applicantToken] = await Promise.all(['buyer1', 'buyer2', 'admin', 'fc'].map(name => signIn(request, name)));

  // An approved agency, and a member's join request waiting for the owner.
  const created = await api(request, 'POST', '/api/agencies/applications', ownerToken, { name: 'Falcon Guild', intro: 'Squads from Riyadh.' });
  await api(request, 'POST', `/api/admin/agencies/create-applications/${created.applicationId}/decision`, adminToken, { action: 'APPROVE', expectedVersion: created.version });
  const agencyId = (await api(request, 'GET', '/api/agencies/me', ownerToken)).agency.id as string;
  const join = await api(request, 'POST', `/api/agencies/${agencyId}/join-requests`, memberToken, {});

  // The owner's notice has its own title and names the agency; opening it lands on the Join tab.
  const owner = await openNotices(browser, ownerToken, 'en');
  const joinNotice = notice(owner.page, en['agency.notice.AGENCY_JOIN_REQUEST_RECEIVED']);
  await expect(joinNotice).toBeVisible();
  await expect(notice(owner.page, en['agency.notice.AGENCY_CREATE_APPROVED'])).toBeVisible();
  await shoot(owner.page, 'en-01-notices-owner');
  await joinNotice.click();
  await expect(owner.page.locator('[data-agency-review="JOIN"]')).toHaveCount(1);
  await shoot(owner.page, 'en-02-join-tab-from-notice');
  await owner.context.close();

  const ownerAr = await openNotices(browser, ownerToken, 'ar');
  await expect(notice(ownerAr.page, ar['agency.notice.AGENCY_JOIN_REQUEST_RECEIVED'])).toBeVisible();
  await shoot(ownerAr.page, 'ar-01-notices-owner');
  await notice(ownerAr.page, ar['agency.notice.AGENCY_JOIN_REQUEST_RECEIVED']).click();
  await expect(ownerAr.page.locator('[data-agency-review="JOIN"]')).toHaveCount(1);
  await shoot(ownerAr.page, 'ar-02-join-tab-from-notice');
  await ownerAr.context.close();

  await api(request, 'POST', `/api/agencies/join-requests/${join.applicationId}/decision`, ownerToken, { action: 'APPROVE', expectedVersion: join.version });

  // A second join request; the owner has the notice on screen when the agency changes hands.
  await api(request, 'POST', `/api/agencies/${agencyId}/join-requests`, applicantToken, {});
  const staleEn = await openNotices(browser, ownerToken, 'en');
  const staleAr = await openNotices(browser, ownerToken, 'ar');
  await expect(notice(staleEn.page, en['agency.notice.AGENCY_JOIN_REQUEST_RECEIVED'])).toBeVisible();
  await expect(notice(staleAr.page, ar['agency.notice.AGENCY_JOIN_REQUEST_RECEIVED'])).toBeVisible();

  // --- The platform: find the agency, see its members, hand it to the member -------------------
  const adminContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const admin = await adminContext.newPage();
  admin.setDefaultTimeout(15_000);
  await admin.addInitScript(({ token, key, uiKey }) => {
    localStorage.setItem(key, token);
    localStorage.setItem('le3eb_locale', 'en');
    sessionStorage.setItem(uiKey, '1');
  }, { token: adminToken, key: BUSINESS_TOKEN_KEY, uiKey: BUSINESS_UI_AUTH_KEY });
  await admin.goto(app.origin + '/admin');
  await admin.getByRole('button', { name: en['agency.admin.title'] }).first().click();
  const list = admin.locator('[data-admin-agencies]');
  await list.getByRole('searchbox').fill('Falcon');
  await list.getByRole('button', { name: en['agency.admin.searchAction'] }).click();
  await list.getByRole('button').filter({ hasText: 'Falcon Guild' }).click();
  const detail = admin.locator('[data-admin-agency-detail]');
  const members = detail.locator('[data-admin-agency-members] li');
  await expect(members).toHaveCount(2);
  await shoot(admin, 'admin-01-members', true);

  await detail.getByRole('tab', { name: en['agency.admin.invitations'] }).click();
  await expect(detail.getByText(en['agency.admin.noInvitations'])).toBeVisible();
  await detail.getByRole('tab', { name: en['agency.admin.members'] }).click();

  await members.filter({ hasText: 'Buyer 2' }).getByRole('button', { name: en['agency.admin.transfer'] }).click();
  const confirm = detail.locator('[data-admin-agency-confirm="transfer"]');
  await confirm.getByRole('button', { name: en['agency.admin.confirm'] }).click();
  await expect(confirm.getByRole('alert')).toHaveText(en['agency.admin.reasonRequired']);
  await confirm.getByLabel(en['agency.admin.reason']).fill('Owner asked to step down.');
  await shoot(admin, 'admin-02-transfer-confirm', true);
  await confirm.getByRole('button', { name: en['agency.admin.confirm'] }).click();
  await expect(detail.getByRole('status').first()).toHaveText(en['agency.admin.transferred']);
  await expect(detail.locator('dl')).toContainText('Buyer 2');
  await shoot(admin, 'admin-03-transferred', true);

  // The old owner opens the notice already on screen: it says only that they have no permission.
  for (const [stale, dict, locale] of [[staleEn, en, 'en'], [staleAr, ar, 'ar']] as const) {
    await notice(stale.page, dict['agency.notice.AGENCY_JOIN_REQUEST_RECEIVED']).click();
    await expect(stale.page.getByText(dict['agency.notice.noAccess'])).toBeVisible();
    await expect(stale.page.locator('[data-agency-review]')).toHaveCount(0);
    await shoot(stale.page, `${locale}-03-no-permission`);
    await stale.context.close();
  }
  // On the next read the server no longer lists it at all.
  const formerEn = await openNotices(browser, ownerToken, 'en');
  await expect(notice(formerEn.page, en['agency.notice.AGENCY_CREATE_APPROVED'])).toBeVisible();
  await expect(notice(formerEn.page, en['agency.notice.AGENCY_JOIN_REQUEST_RECEIVED'])).toHaveCount(0);
  await formerEn.context.close();

  // --- The platform dissolves the agency, again with a reason --------------------------------------
  await detail.locator('[data-admin-dissolve]').click();
  const dissolve = detail.locator('[data-admin-agency-confirm="dissolve"]');
  await dissolve.getByLabel(en['agency.admin.reason']).fill('Inactive for six months.');
  await shoot(admin, 'admin-04-dissolve-confirm', true);
  await dissolve.getByRole('button', { name: en['agency.admin.confirm'] }).click();
  await expect(detail.getByRole('status').first()).toHaveText(en['agency.admin.dissolved']);
  await expect(detail.locator('[data-admin-dissolve]')).toHaveCount(0);
  await expect(detail.locator('[data-admin-transfer]')).toHaveCount(0);
  await shoot(admin, 'admin-05-dissolved', true);
  await adminContext.close();

  // The member who became owner sees both results, in both languages.
  for (const [locale, dict] of [['en', en], ['ar', ar]] as const) {
    const member = await openNotices(browser, memberToken, locale);
    await expect(notice(member.page, dict['agency.notice.AGENCY_OWNER_TRANSFERRED'])).toBeVisible();
    await expect(notice(member.page, dict['agency.notice.AGENCY_DISSOLVED'])).toBeVisible();
    await shoot(member.page, `${locale}-04-notices-member`);
    // A result about the reader opens their own Agency Center, which shows the current state.
    await notice(member.page, dict['agency.notice.AGENCY_DISSOLVED']).click();
    await expect(member.page.locator('[data-agency-page]')).toBeVisible();
    await shoot(member.page, `${locale}-05-center-after-dissolve`);
    await member.context.close();
  }
});
