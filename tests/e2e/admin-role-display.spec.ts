import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type APIRequestContext, type Browser } from '@playwright/test';
import { dashboardCopy } from '../../admin/dashboardCopy';
import { agencyAr, agencyEn } from '../../client/i18n/agencyMessages';
import { messages } from '../../client/i18n/messages';
import { BUSINESS_TOKEN_KEY, BUSINESS_UI_AUTH_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { isolatedApp } from '../helpers/isolatedApp';

/**
 * What each of the four admin roles is shown: the sidebar lists only pages the role can use, a page
 * opened by its address without the permission says so and loads nothing, the user detail panel
 * draws only the forms the role can submit, Data Reports offers only the tabs the role can load,
 * and the dashboard shows the role as text.
 * Runs against a real, disposable backend.
 *
 * Set ADMIN_ROLE_SCREENSHOTS=<dir> to also write English and Arabic screenshots of this run.
 */
const shotDir = process.env.ADMIN_ROLE_SCREENSHOTS ? path.resolve(process.env.ADMIN_ROLE_SCREENSHOTS) : null;
const en = messages.en;
const label = {
  dashboard: en['admin.nav.dashboard'], users: en['admin.nav.users'], withdrawals: en['admin.nav.withdrawals'],
  diamondPolicy: en['admin.nav.diamondPolicy'], reports: en['admin.nav.reports'], tickets: en['admin.nav.tickets'],
  data: en['admin.nav.data'], companions: en['admin.nav.companions'], playerApplications: en['admin.nav.playerApplications'],
  orders: en['admin.nav.orders'], banners: en['admin.nav.banners'], reviews: en['admin.nav.reviews'], risks: en['admin.nav.risks'],
  finance: en['admin.nav.finance'], agencies: agencyEn['agency.admin.title'], refunds: en['admin.nav.refunds'], audit: en['admin.nav.audit'],
};
type Page = keyof typeof label;
const everyone: Page[] = ['dashboard', 'users', 'tickets', 'data', 'audit'];
// Written out by hand: what each role is expected to see, in sidebar order.
const roles: Array<{ role: 'SUPER_ADMIN' | 'FINANCE_ADMIN' | 'RISK_ADMIN' | 'CONTENT_ADMIN'; pages: Page[]; forms: string[]; reportTabs: string[] }> = [
  { role: 'SUPER_ADMIN', forms: ['walletAdjust', 'voucher', 'accountStatus', 'profile'], reportTabs: ['overview', 'recharges', 'orders', 'withdrawals', 'companions', 'recharge_risk'],
    pages: ['dashboard', 'users', 'withdrawals', 'diamondPolicy', 'reports', 'tickets', 'data', 'companions', 'playerApplications', 'orders', 'banners', 'reviews', 'risks', 'finance', 'agencies', 'refunds', 'audit'] },
  { role: 'FINANCE_ADMIN', forms: ['walletAdjust', 'voucher'], reportTabs: ['overview', 'recharges', 'orders', 'withdrawals', 'companions'], pages: ['dashboard', 'users', 'withdrawals', 'tickets', 'data', 'finance', 'refunds', 'audit'] },
  { role: 'RISK_ADMIN', forms: ['accountStatus', 'profile'], reportTabs: ['overview', 'recharges', 'orders', 'companions', 'recharge_risk'], pages: ['dashboard', 'users', 'tickets', 'data', 'orders', 'risks', 'audit'] },
  { role: 'CONTENT_ADMIN', forms: [], reportTabs: ['overview', 'recharges', 'orders', 'companions'], pages: ['dashboard', 'users', 'reports', 'tickets', 'data', 'companions', 'playerApplications', 'banners', 'reviews', 'audit'] },
];
let app: Awaited<ReturnType<typeof isolatedApp>>;

test.beforeAll(async () => {
  test.setTimeout(180_000);
  app = await isolatedApp({ client: true, startupTimeoutMs: 120_000 });
});
test.afterAll(async () => { await app?.stop(); });

async function signIn(request: APIRequestContext, name: string): Promise<string> {
  const response = await request.post(app.origin + '/api/auth/login', { data: { email: name + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD } });
  const token = (await response.json()).token as string;
  expect(token, name).toBeTruthy();
  return token;
}
async function openAdmin(browser: Browser, token: string, locale: 'en' | 'ar', hash = '') {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  await page.route(/^https?:\/\/(?!127\.0\.0\.1:)/, route => route.abort());
  await page.addInitScript(({ value, key, uiKey, lang }) => {
    localStorage.setItem(key, value);
    localStorage.setItem('le3eb_locale', lang);
    sessionStorage.setItem(uiKey, '1');
  }, { value: token, key: BUSINESS_TOKEN_KEY, uiKey: BUSINESS_UI_AUTH_KEY, lang: locale });
  // Every admin request the page makes, with its answer.
  const calls: Array<{ url: string; status: number }> = [];
  page.on('response', response => {
    const url = new URL(response.url());
    if (url.pathname.startsWith('/api/admin/')) calls.push({ url: url.pathname, status: response.status() });
  });
  await page.goto(app.origin + '/admin' + hash);
  await expect(page.getByRole('navigation').getByRole('button').first()).toBeVisible();
  return { page, context, calls };
}
const shoot = async (page: Awaited<ReturnType<typeof openAdmin>>['page'], name: string) => {
  if (!shotDir) return;
  mkdirSync(shotDir, { recursive: true });
  await page.mouse.move(0, 0);
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(shotDir, `${name}.png`), fullPage: true });
};

test('each admin role is shown only the pages and forms it can use', async ({ browser, request }) => {
  test.setTimeout(300_000);
  const superAdmin = await signIn(request, 'admin');
  for (const { role, pages, forms, reportTabs } of roles) {
    let token = superAdmin;
    if (role !== 'SUPER_ADMIN') {
      const changed = await request.post(app.origin + '/api/admin/users/local_content_admin/role-template', { headers: { Authorization: 'Bearer ' + superAdmin }, data: { roleTemplate: role } });
      expect(changed.status(), role).toBe(200);
      token = await signIn(request, 'content-admin');
    }
    const slug = role.toLowerCase().replace('_admin', '');
    const { page, context, calls } = await openAdmin(browser, token, 'en');
    const nav = page.getByRole('navigation');

    // Sidebar: exactly the role's pages.
    await expect(nav.getByRole('button')).toHaveText(pages.map(id => label[id]));
    // Dashboard: the role is text, not a control.
    await expect(page.locator('[data-admin-role]')).toHaveText(dashboardCopy.en.roles[role]);
    await expect(page.getByRole('main').locator('select').filter({ hasText: dashboardCopy.en.roles.FINANCE_ADMIN })).toHaveCount(0);
    await shoot(page, `en-${slug}-01-dashboard`);

    // Every listed page opens without a refused request.
    for (const id of pages) {
      await nav.getByRole('button', { name: label[id], exact: true }).click();
      await expect(page.locator('[data-admin-no-access]'), `${role} ${id}`).toHaveCount(0);
      await page.waitForLoadState('networkidle');
      if (id !== 'data') continue;
      // Data Reports: only the tabs this role can load, and each of them loads.
      const tabs = page.locator('[data-report-tab]');
      expect(await tabs.evaluateAll(nodes => nodes.map(node => node.getAttribute('data-report-tab'))), `${role} report tabs`).toEqual(reportTabs);
      for (const tab of reportTabs) {
        await page.locator(`[data-report-tab="${tab}"]`).click();
        await page.waitForLoadState('networkidle');
      }
      await shoot(page, `en-${slug}-04-data-reports`);
    }
    expect(calls.filter(call => call.status === 403), `${role}: refused requests while browsing its own pages`).toEqual([]);

    // User detail: only the forms this role can submit.
    await nav.getByRole('button', { name: label.users, exact: true }).click();
    await page.getByRole('button', { name: '详情', exact: true }).first().click();
    await expect(page.getByText('最近流水（最多 200 条）')).toBeVisible();
    expect(await page.locator('[data-user-form]').evaluateAll(nodes => nodes.map(node => node.getAttribute('data-user-form'))), `${role} forms`).toEqual(forms);
    await shoot(page, `en-${slug}-02-user-detail`);
    await context.close();

    // A page this role lacks, opened by its address: it says so and asks the server for nothing of that page.
    const missing = (Object.keys(label) as Page[]).filter(id => !pages.includes(id));
    for (const id of missing) {
      const direct = await openAdmin(browser, token, 'en', '#' + id);
      await expect(direct.page.locator('[data-admin-no-access]'), `${role} #${id}`).toHaveText(agencyEn['agency.admin.forbidden']);
      await expect(direct.page.getByRole('navigation').getByRole('button', { name: label[id], exact: true })).toHaveCount(0);
      await direct.page.waitForLoadState('networkidle');
      await direct.page.waitForTimeout(1_000);
      expect(direct.calls.filter(call => call.status === 403), `${role} #${id}: refused requests`).toEqual([]);
      if (id === 'agencies') {
        expect(direct.calls.filter(call => call.url.startsWith('/api/admin/agencies')), `${role}: guild requests`).toEqual([]);
        await shoot(direct.page, `en-${slug}-03-guilds-no-access`);
      }
      await direct.context.close();
    }
    expect(missing.length + pages.length).toBe(Object.keys(label).length);
    expect(everyone.every(id => pages.includes(id))).toBe(true);
  }

  // Arabic, right to left, as the last role (content admin): the arrow of the open page points left
  // and sits at the far edge, and the region label keeps a gap from its list.
  const token = await signIn(request, 'content-admin');
  const arabic = await openAdmin(browser, token, 'ar');
  await expect(arabic.page.locator('html')).toHaveAttribute('dir', 'rtl');
  const navAr = arabic.page.getByRole('navigation');
  await expect(navAr.getByRole('button', { name: agencyAr['agency.admin.title'], exact: true })).toHaveCount(0);
  const active = navAr.getByRole('button', { name: messages.ar['admin.nav.dashboard'], exact: true });
  const arrow = active.locator('svg').last();
  expect(await arrow.evaluate(node => getComputedStyle(node).scale)).toMatch(/^-1\b/);
  const [arrowBox, buttonBox] = [await arrow.boundingBox(), await active.boundingBox()];
  expect(arrowBox!.x - buttonBox!.x, 'the arrow sits at the left edge in Arabic').toBeLessThan(24);
  const region = arabic.page.getByRole('main').locator('label').first();
  const gap = await region.evaluate(node => {
    const [text, list] = [node.querySelector('span')!.getBoundingClientRect(), node.querySelector('select')!.getBoundingClientRect()];
    return text.left - list.right;
  });
  expect(gap).toBeGreaterThanOrEqual(8);
  await shoot(arabic.page, 'ar-content-01-dashboard');
  await navAr.getByRole('button', { name: messages.ar['admin.nav.users'], exact: true }).click();
  await arabic.page.getByRole('button', { name: '详情', exact: true }).first().click();
  await expect(arabic.page.locator('[data-user-form]')).toHaveCount(0);
  await shoot(arabic.page, 'ar-content-02-user-detail');
  await arabic.context.close();
  const direct = await openAdmin(browser, token, 'ar', '#agencies');
  await expect(direct.page.locator('[data-admin-no-access]')).toHaveText(agencyAr['agency.admin.forbidden']);
  await shoot(direct.page, 'ar-content-03-guilds-no-access');
  await direct.context.close();
});
