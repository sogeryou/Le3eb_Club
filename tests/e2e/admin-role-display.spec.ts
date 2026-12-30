import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type APIRequestContext, type Browser } from '@playwright/test';
import { dashboardCopy } from '../../admin/dashboardCopy';
import { supportCopy } from '../../admin/supportCopy';
import { agencyAr, agencyEn } from '../../client/i18n/agencyMessages';
import { messages } from '../../client/i18n/messages';
import { BUSINESS_TOKEN_KEY, BUSINESS_UI_AUTH_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { ADMIN_TEXTS, type AdminText } from '../../admin/text';
import { isolatedApp } from '../helpers/isolatedApp';

/** The console's older pages keep their text under its Chinese form; these give the English and Arabic ones. */
const txEn = (text: AdminText) => ADMIN_TEXTS[text][0];
const txAr = (text: AdminText) => ADMIN_TEXTS[text][1];

/**
 * What each of the five admin roles is shown, clicked through in a browser against a real,
 * disposable backend: the sidebar lists only the role's pages, every listed page loads without a
 * refused request and without an empty value, Data Reports offers only the role's tabs, the user
 * detail draws only what the role is sent and can submit, and a page opened by its address without
 * the permission says so and loads nothing. Support lands on tickets, asks for nothing else, and
 * works a ticket with an image from start to finish. A super admin gives another admin a role
 * from the user detail, after a confirmation, and never to itself.
 *
 * Set ADMIN_ROLE_SCREENSHOTS=<dir> to also write English and Arabic screenshots of this run.
 */
const shotDir = process.env.ADMIN_ROLE_SCREENSHOTS ? path.resolve(process.env.ADMIN_ROLE_SCREENSHOTS) : null;
const en = messages.en;
const dash = dashboardCopy.en;
const photo = new Uint8Array(readFileSync('client/public/game-pubg.jpg'));
const label = {
  dashboard: en['admin.nav.dashboard'], users: en['admin.nav.users'], withdrawals: en['admin.nav.withdrawals'],
  diamondPolicy: en['admin.nav.diamondPolicy'], reports: en['admin.nav.reports'], tickets: en['admin.nav.tickets'],
  data: en['admin.nav.data'], companions: en['admin.nav.companions'], playerApplications: en['admin.nav.playerApplications'],
  orders: en['admin.nav.orders'], banners: en['admin.nav.banners'], reviews: en['admin.nav.reviews'], risks: en['admin.nav.risks'],
  finance: en['admin.nav.finance'], agencies: agencyEn['agency.admin.title'], refunds: en['admin.nav.refunds'], audit: en['admin.nav.audit'],
};
type Page = keyof typeof label;
type Role = 'SUPER_ADMIN' | 'FINANCE_ADMIN' | 'RISK_ADMIN' | 'CONTENT_ADMIN' | 'SUPPORT_ADMIN';
// Written out by hand: what each role is expected to see, in sidebar order.
const roles: Array<{ role: Role; pages: Page[]; forms: string[]; reportTabs: string[] }> = [
  { role: 'SUPER_ADMIN', forms: ['walletAdjust', 'voucher', 'accountStatus', 'profile'], reportTabs: ['overview', 'recharges', 'orders', 'withdrawals', 'companions', 'recharge_risk'],
    pages: ['dashboard', 'users', 'withdrawals', 'diamondPolicy', 'reports', 'tickets', 'data', 'companions', 'playerApplications', 'orders', 'banners', 'reviews', 'risks', 'finance', 'agencies', 'refunds', 'audit'] },
  { role: 'FINANCE_ADMIN', forms: ['walletAdjust', 'voucher'], reportTabs: ['overview', 'recharges', 'orders', 'withdrawals', 'companions'], pages: ['dashboard', 'users', 'withdrawals', 'data', 'finance', 'refunds', 'audit'] },
  { role: 'RISK_ADMIN', forms: ['accountStatus', 'profile'], reportTabs: ['recharge_risk'], pages: ['dashboard', 'users', 'data', 'orders', 'risks', 'audit'] },
  { role: 'CONTENT_ADMIN', forms: [], reportTabs: [], pages: ['dashboard', 'users', 'reports', 'companions', 'playerApplications', 'banners', 'reviews', 'audit'] },
  { role: 'SUPPORT_ADMIN', forms: [], reportTabs: [], pages: ['tickets'] },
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
async function api(request: APIRequestContext, method: 'GET' | 'POST', url: string, token: string, data?: object) {
  const response = await request.fetch(app.origin + url, { method, data, headers: { Authorization: 'Bearer ' + token, 'Idempotency-Key': randomUUID() } });
  const body = await response.json().catch(() => null);
  expect(response.status(), `${method} ${url} ${JSON.stringify(body)}`).toBeLessThan(300);
  return body;
}
async function upload(request: APIRequestContext, token: string, purpose: string): Promise<string> {
  const signed = await api(request, 'POST', '/api/uploads/signed', token, { purpose, mime: 'image/jpeg' });
  const put = await request.put(signed.url.startsWith('http') ? signed.url : app.origin + signed.url,
    { headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'image/jpeg', ...(signed.headers ?? {}) }, data: Buffer.from(photo) });
  expect(put.status()).toBeLessThan(300);
  return signed.key as string;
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
    if (url.pathname.startsWith('/api/admin/') || url.pathname.startsWith('/api/player/applications')) calls.push({ url: url.pathname, status: response.status() });
  });
  await page.goto(app.origin + '/admin' + hash);
  await expect(page.getByRole('navigation').getByRole('button').first()).toBeVisible();
  return { page, context, calls };
}
type Opened = Awaited<ReturnType<typeof openAdmin>>;
const shoot = async (page: Opened['page'], name: string) => {
  if (!shotDir) return;
  mkdirSync(shotDir, { recursive: true });
  await page.mouse.move(0, 0);
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(shotDir, `${name}.png`), fullPage: true });
};
/** No value that was never sent is drawn as text. */
const noEmptyValues = async (page: Opened['page'], where: string) => {
  const text = await page.getByRole('main').innerText();
  expect(text.match(/\bundefined\b|\bnull\b|\bNaN\b|\[object Object\]/g) ?? [], where).toEqual([]);
};

test('each admin role is shown only the pages, tabs, fields and forms it can use', async ({ browser, request }) => {
  test.setTimeout(480_000);
  const superAdmin = await signIn(request, 'admin');
  const [buyer, other, player] = await Promise.all(['buyer1', 'buyer2', 'pubg'].map(name => signIn(request, name)));

  // Something on every review page: a finished and reviewed order, a reported post, and a ticket with an image.
  const policy = await (await request.get(app.origin + '/api/money/policy')).json();
  const recharge = await api(request, 'POST', '/api/recharge/create', buyer, { packageId: 'usd_1', paymentMethod: 'GOOGLE_PAY', policyId: policy.policyId });
  await api(request, 'POST', '/api/recharge/verify', buyer, { orderId: recharge.id, transactionId: 'role-display-test', receipt: 'sandbox-ok', status: 'SUCCESS' });
  const order = await api(request, 'POST', '/api/orders', buyer, { companionId: 'local_cp_pubg', quantity: 1 });
  await api(request, 'POST', `/api/orders/${order.id}/accept`, player);
  await api(request, 'POST', `/api/orders/${order.id}/start`, player);
  await api(request, 'POST', `/api/orders/${order.id}/start`, buyer);
  await api(request, 'POST', `/api/orders/${order.id}/complete`, buyer);
  await api(request, 'POST', '/api/reviews', buyer, { orderId: order.id, rating: 5, content: 'Friendly and on time' });
  const form = new FormData();
  form.set('metadata', JSON.stringify({ clientId: randomUUID(), content: 'Ranked squad tonight', gameId: 'pubg' }));
  const posted = await fetch(app.origin + '/api/community/posts', { method: 'POST', headers: { Authorization: 'Bearer ' + buyer }, body: form });
  expect(posted.status).toBe(201);
  await api(request, 'POST', `/api/community/posts/${(await posted.json()).id}/report`, other, { reason: 'SPAM', details: 'Looks like an advert' });
  const receipt = await upload(request, other, 'ticket_attachment');
  const ticket = await api(request, 'POST', '/api/tickets', other, { subject: 'RECHARGE', body: 'My recharge did not arrive.', attachments: [{ key: receipt, name: 'receipt.jpg' }] });

  await api(request, 'POST', '/api/player/applications', other, {
    type: 'FIRST_PLAYER', gameId: 'ludo', rulesAccepted: true, rulesVersion: 'v1', policyVersion: 'pol_v1',
    gameDetails: { introduction: 'A detailed introduction', screenshotKeys: [await upload(request, other, 'player_game_screenshot')] },
    presentation: { coverIntro: 'Welcome', coverImageKey: await upload(request, other, 'player_cover') },
    services: [{ name: 'Duo', description: 'Friendly games', unit: 'hour', unitPrice: 10 }],
  });
  // One logged action, so the log page has a line for every role.
  await api(request, 'POST', '/api/admin/users/local_content_admin/role-template', superAdmin, { roleTemplate: 'CONTENT_ADMIN' });

  for (const { role, pages, forms, reportTabs } of roles) {
    let token = superAdmin;
    if (role === 'SUPPORT_ADMIN') {
      // The super admin gives the role from the user detail, after a confirmation.
      const owner = await openAdmin(browser, superAdmin, 'en', '#users');
      const detail = owner.page.getByRole('dialog');
      await owner.page.locator('[data-user-row="local_admin"]').getByRole('button', { name: txEn('详情'), exact: true }).click();
      await expect(detail.locator('[data-user-form]')).toHaveCount(4);
      await expect(detail.locator('[data-role-assign]'), 'never its own role').toHaveCount(0);
      await detail.getByRole('button', { name: txEn('关闭'), exact: true }).click();
      await owner.page.locator('[data-user-row="local_buyer_1"]').getByRole('button', { name: txEn('详情'), exact: true }).click();
      await expect(detail.locator('[data-user-form]')).toHaveCount(4);
      await expect(detail.locator('[data-role-assign]'), 'not for an ordinary user').toHaveCount(0);
      await detail.getByRole('button', { name: txEn('关闭'), exact: true }).click();
      await owner.page.locator('[data-user-row="local_content_admin"]').getByRole('button', { name: txEn('详情'), exact: true }).click();
      const assign = detail.locator('[data-role-assign]');
      await expect(assign.getByRole('combobox').locator('option')).toHaveCount(6);
      expect((await assign.getByRole('combobox').locator('option').allInnerTexts()).sort()).toEqual([dash.assign.choose, ...Object.values(dash.roles)].sort());
      await expect(assign.getByRole('button', { name: dash.assign.change, exact: true })).toBeDisabled();
      await assign.getByRole('combobox').selectOption('SUPPORT_ADMIN');
      await assign.getByRole('button', { name: dash.assign.change, exact: true }).click();
      await expect(assign.locator('[data-role-confirm]')).toContainText(dash.roles.SUPPORT_ADMIN);
      await shoot(owner.page, 'en-super-05-assign-role-confirm');
      // Nothing is sent before the confirmation.
      expect(owner.calls.filter(call => call.url.endsWith('/role-template'))).toEqual([]);
      await assign.getByRole('button', { name: dash.assign.yes, exact: true }).click();
      await expect.poll(() => owner.calls.filter(call => call.url.endsWith('/role-template')).map(call => call.status)).toEqual([200]);
      await expect(assign.locator('[data-role-confirm]')).toHaveCount(0);
      await owner.context.close();
      token = await signIn(request, 'content-admin');
    } else if (role !== 'SUPER_ADMIN') {
      await api(request, 'POST', '/api/admin/users/local_content_admin/role-template', superAdmin, { roleTemplate: role });
      token = await signIn(request, 'content-admin');
    }
    const slug = role.toLowerCase().replace('_admin', '');
    const { page, context, calls } = await openAdmin(browser, token, 'en');
    const nav = page.getByRole('navigation');

    // Sidebar: exactly the role's pages.
    await expect(nav.getByRole('button')).toHaveText(pages.map(id => label[id]));

    if (role === 'SUPPORT_ADMIN') {
      // Tickets open at once, and nothing else of the console is asked for.
      const tickets = page.locator('[data-admin-tickets]');
      await expect(tickets.locator('[data-ticket]')).toHaveCount(1);
      await expect(tickets.locator('[data-ticket]')).toContainText('[LOCAL] Buyer 2');
      await expect(tickets.locator('[data-ticket]')).toContainText('local_buyer_2');
      await shoot(page, 'en-support-01-tickets');
      // One ticket, with its image, from open to resolved.
      await tickets.locator('[data-ticket]').click();
      const open = tickets.locator('[data-ticket-detail]');
      await expect(open).toContainText('My recharge did not arrive.');
      await expect(open).toContainText('[LOCAL] Buyer 2');
      await expect(open).toContainText('local_buyer_2');
      await expect(open.locator('img')).toHaveAttribute('src', /^blob:/);
      await open.getByRole('button', { name: supportCopy.en.tickets.assignMe, exact: true }).click();
      await expect(open).toContainText('local_content_admin');
      await expect(open.getByRole('button', { name: supportCopy.en.tickets.assignMe, exact: true })).toHaveCount(0);
      await open.getByRole('textbox', { name: supportCopy.en.tickets.reply }).fill('We found the payment and added the coins.');
      await open.getByRole('button', { name: supportCopy.en.tickets.send, exact: true }).click();
      await expect(open.locator('[data-ticket-thread] li')).toHaveCount(1);
      await shoot(page, 'en-support-02-ticket-replied');
      await open.getByRole('button', { name: supportCopy.en.tickets.resolve, exact: true }).click();
      const resolve = open.locator('[data-ticket-resolve]');
      await resolve.getByRole('textbox').fill('Closing this.');
      await resolve.getByRole('button', { name: supportCopy.en.confirm, exact: true }).click();
      await expect(tickets.getByRole('status').filter({ hasText: supportCopy.en.tickets.resolved })).toBeVisible();
      await expect(open.getByRole('textbox')).toHaveCount(0);
      await noEmptyValues(page, 'support tickets');
      const seen = await api(request, 'GET', `/api/tickets/${ticket.id}`, other);
      expect(seen.status).toBe('RESOLVED');
      expect(seen.responses.map((row: { body: string }) => row.body)).toEqual(['We found the payment and added the coins.', 'Closing this.']);
      await shoot(page, 'en-support-03-ticket-resolved');
      await page.waitForLoadState('networkidle');
      expect(calls.filter(call => !call.url.startsWith('/api/admin/tickets')), 'support asks for tickets only').toEqual([]);
      expect(calls.filter(call => call.status >= 400), 'support: refused requests').toEqual([]);
    } else {
      // Dashboard: the role is text, not a control, and every metric has a name and a value.
      await expect(page.locator('[data-admin-role]')).toHaveText(dash.roles[role]);
      await expect(page.getByRole('main').locator('select').filter({ hasText: dash.roles.FINANCE_ADMIN })).toHaveCount(0);
      await noEmptyValues(page, `${role} dashboard`);
      await shoot(page, `en-${slug}-01-dashboard`);

      // Every listed page opens without a refused request or an empty value.
      for (const id of pages) {
        await nav.getByRole('button', { name: label[id], exact: true }).click();
        await expect(page.locator('[data-admin-no-access]'), `${role} ${id}`).toHaveCount(0);
        await page.waitForLoadState('networkidle');
        await noEmptyValues(page, `${role} ${id}`);
        if (id === 'audit') {
          await expect(page.locator('[data-admin-row]').first()).toBeVisible();
          await expect(page.locator('[data-audit-export]')).toHaveCount(role === 'SUPER_ADMIN' ? 1 : 0);
          await shoot(page, `en-${slug}-06-audit`);
        }
        if (id === 'playerApplications') {
          await page.locator('[data-player-app]').first().click();
          await expect(page.locator('[data-admin-player-detail]')).toContainText('A detailed introduction');
          await expect(page.locator('[data-admin-player-detail] img').first()).toBeVisible();
          await page.waitForLoadState('networkidle');
          await noEmptyValues(page, `${role} application detail`);
        }
        if (id === 'reviews') await expect(page.getByRole('main')).toContainText('Friendly and on time');
        if (id === 'reports') await expect(page.getByRole('main')).toContainText('Looks like an advert');
        if (id === 'reports' || id === 'reviews' || id === 'companions' || id === 'playerApplications') await shoot(page, `en-${slug}-07-${id}`);
        if (id !== 'data') continue;
        // Data Reports: only the tabs this role can load, and each of them loads.
        const tabs = page.locator('[data-report-tab]');
        expect(await tabs.evaluateAll(nodes => nodes.map(node => node.getAttribute('data-report-tab'))), `${role} report tabs`).toEqual(reportTabs);
        for (const tab of reportTabs) {
          await page.locator(`[data-report-tab="${tab}"]`).click();
          await page.waitForLoadState('networkidle');
          await noEmptyValues(page, `${role} report ${tab}`);
        }
        await shoot(page, `en-${slug}-04-data-reports`);
      }
      expect(calls.filter(call => call.status === 403), `${role}: refused requests while browsing its own pages`).toEqual([]);

      // Users: the columns and the detail hold only what this role is sent.
      await nav.getByRole('button', { name: label.users, exact: true }).click();
      await expect(page.getByRole('button', { name: 'Add admin', exact: true })).toHaveCount(role === 'SUPER_ADMIN' ? 1 : 0);
      const table = page.getByRole('main').locator('table:visible');
      const brief = role === 'CONTENT_ADMIN';
      await expect(table.locator('th')).toHaveText(brief ? [txEn('用户'), txEn('操作')] : [txEn('用户'), txEn('状态'), txEn('金币'), txEn('钻石'), txEn('累充 USD'), txEn('陪玩'), txEn('操作')]);
      const row = page.locator('[data-user-row="local_buyer_1"]');
      await expect(row.locator('td')).toHaveCount(brief ? 2 : 7);
      for (const cell of await row.locator('td').all()) expect((await cell.innerText()).trim(), `${role} user cell`).not.toBe('');
      await shoot(page, `en-${slug}-03-users`);
      await row.getByRole('button', { name: txEn('详情'), exact: true }).click();
      const detail = page.getByRole('dialog');
      if (brief) {
        await expect(detail.locator('[data-user-brief]')).toContainText('[LOCAL] Buyer 1');
        await expect(detail.locator('[data-user-brief]')).toContainText('local_buyer_1');
        for (const label of [txEn('邮箱'), txEn('金币'), txEn('钻石'), txEn('最近流水（最多 200 条）')]) await expect(detail.getByText(label)).toHaveCount(0);
      } else {
        await expect(detail.getByText(txEn('最近流水（最多 200 条）'))).toBeVisible();
      }
      expect(await detail.locator('[data-user-form]').evaluateAll(nodes => nodes.map(node => node.getAttribute('data-user-form'))), `${role} forms`).toEqual(forms);
      await expect(detail.locator('[data-role-assign]')).toHaveCount(0);
      expect((await detail.innerText()).match(/\bundefined\b|\bnull\b|\bNaN\b/g) ?? [], `${role} user detail`).toEqual([]);
      await shoot(page, `en-${slug}-02-user-detail`);
    }
    await context.close();

    // A page this role lacks, opened by its address: it says so and asks the server for nothing of that page.
    const missing = (Object.keys(label) as Page[]).filter(id => !pages.includes(id));
    for (const id of missing) {
      const direct = await openAdmin(browser, token, 'en', '#' + id);
      await expect(direct.page.locator('[data-admin-no-access]'), `${role} #${id}`).toHaveText(agencyEn['agency.admin.forbidden']);
      await expect(direct.page.getByRole('navigation').getByRole('button', { name: label[id], exact: true })).toHaveCount(0);
      await direct.page.waitForLoadState('networkidle');
      await direct.page.waitForTimeout(500);
      expect(direct.calls.filter(call => call.status === 403), `${role} #${id}: refused requests`).toEqual([]);
      if (role === 'SUPPORT_ADMIN') expect(direct.calls, `support #${id}: no requests at all`).toEqual([]);
      if (id === 'agencies') {
        expect(direct.calls.filter(call => call.url.startsWith('/api/admin/agencies')), `${role}: guild requests`).toEqual([]);
        await shoot(direct.page, `en-${slug}-08-no-access`);
      }
      await direct.context.close();
    }
    expect(missing.length + pages.length).toBe(Object.keys(label).length);
  }

  // Arabic, right to left. Support first (the role the account now has), then the content role.
  const support = await signIn(request, 'content-admin');
  const arSupport = await openAdmin(browser, support, 'ar');
  await expect(arSupport.page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(arSupport.page.getByRole('navigation').getByRole('button')).toHaveText([messages.ar['admin.nav.tickets']]);
  await arSupport.page.getByRole('combobox', { name: supportCopy.ar.statusFilter }).selectOption('');
  await expect(arSupport.page.locator('[data-admin-tickets] [data-ticket]')).toContainText('[LOCAL] Buyer 2');
  await shoot(arSupport.page, 'ar-support-01-tickets');
  await arSupport.context.close();

  await api(request, 'POST', '/api/admin/users/local_content_admin/role-template', superAdmin, { roleTemplate: 'CONTENT_ADMIN' });
  const token = await signIn(request, 'content-admin');
  const arabic = await openAdmin(browser, token, 'ar');
  await expect(arabic.page.locator('html')).toHaveAttribute('dir', 'rtl');
  const navAr = arabic.page.getByRole('navigation');
  await expect(navAr.getByRole('button', { name: agencyAr['agency.admin.title'], exact: true })).toHaveCount(0);
  await expect(arabic.page.locator('[data-admin-role]')).toHaveText(dashboardCopy.ar.roles.CONTENT_ADMIN);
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
  await arabic.page.locator('[data-user-row="local_buyer_1"]').getByRole('button', { name: txAr('详情'), exact: true }).click();
  await expect(arabic.page.locator('[data-user-brief]')).toContainText('local_buyer_1');
  await shoot(arabic.page, 'ar-content-02-user-detail');
  await arabic.context.close();

  // The role names of the assignment list, in Arabic.
  const owner = await openAdmin(browser, superAdmin, 'ar', '#users');
  await owner.page.locator('[data-user-row="local_content_admin"]').getByRole('button', { name: txAr('详情'), exact: true }).click();
  const assign = owner.page.locator('[data-role-assign]');
  await expect(assign).toContainText(dashboardCopy.ar.assign.title);
  await expect(assign.getByRole('combobox').locator('option')).toContainText([dashboardCopy.ar.assign.choose, dashboardCopy.ar.roles.SUPPORT_ADMIN]);
  await shoot(owner.page, 'ar-super-01-assign-role');
  await owner.context.close();
});
