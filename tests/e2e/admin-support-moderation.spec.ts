import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { supportCopy } from '../../admin/supportCopy';
import { messages } from '../../client/i18n/messages';
import { moderationCopy } from '../../client/original/moderationCopy';
import { ticketCopy } from '../../client/original/ticketCopy';
import { BUSINESS_TOKEN_KEY, BUSINESS_UI_AUTH_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { isolatedApp } from '../helpers/isolatedApp';

/**
 * Admin support and moderation pages against a real, disposable backend: a report with its evidence
 * image and the reported post, takedown, dismiss, restore, appeal review, and a support ticket
 * read, assigned, answered and resolved. Arabic is checked right-to-left, and an admin without
 * REVIEW_MODERATE does not get the report page.
 *
 * Set ADMIN_SUPPORT_SCREENSHOTS=<dir> to also write English and Arabic screenshots of this run.
 */
const en = supportCopy.en;
const ar = supportCopy.ar;
const shotDir = process.env.ADMIN_SUPPORT_SCREENSHOTS ? path.resolve(process.env.ADMIN_SUPPORT_SCREENSHOTS) : null;
const photo = new Uint8Array(readFileSync('client/public/game-pubg.jpg'));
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
async function createPost(token: string, content: string, withImage = false) {
  const form = new FormData();
  form.set('metadata', JSON.stringify({ clientId: randomUUID(), content, gameId: 'pubg' }));
  if (withImage) form.append('images', new Blob([photo], { type: 'image/jpeg' }), 'highlight.jpg');
  const response = await fetch(app.origin + '/api/community/posts', { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: form });
  expect(response.status).toBe(201);
  return await response.json() as { id: string };
}
const shoot = async (page: Page, name: string) => {
  if (!shotDir) return;
  mkdirSync(shotDir, { recursive: true });
  await page.mouse.move(0, 0);
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(shotDir, `${name}.png`), fullPage: true });
};
async function openAdmin(browser: Browser, token: string, locale: 'en' | 'ar') {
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
  const nav = (key: 'admin.nav.reports' | 'admin.nav.tickets') =>
    page.getByRole('navigation').getByRole('button', { name: messages[locale][key], exact: true });
  return { page, context, nav };
}

test('reports show their evidence and content; takedown, restore, appeals and tickets work end to end', async ({ browser, request }) => {
  test.setTimeout(300_000);
  const [author, reporter, moderator, admin] = await Promise.all(['buyer1', 'buyer2', 'content-admin', 'admin'].map(name => signIn(request, name)));
  const visibleTo = async (token: string, postId: string) =>
    (await request.get(`${app.origin}/api/community/posts/${postId}`, { headers: { Authorization: 'Bearer ' + token } })).status();

  const promo = await createPost(author, 'Promo shoutout check my stream link', true);
  const fair = await createPost(author, 'Squad ready for evening ranked games');
  await api(request, 'POST', `/api/community/posts/${fair.id}/comments`, author, { clientId: randomUUID(), content: 'Add me for the late squad' });
  const comment = (await api(request, 'GET', `/api/community/posts/${fair.id}`, author)).commentsList[0] as { id: string };
  const evidence = await upload(request, reporter, 'report_attachment');
  await api(request, 'POST', `/api/community/posts/${promo.id}/report`, reporter, { reason: 'SPAM', details: 'Advertising a stream', attachments: [{ key: evidence, name: 'proof.jpg' }] });
  await api(request, 'POST', `/api/community/posts/${fair.id}/report`, reporter, { reason: 'OTHER', details: 'Not sure about this one' });
  await api(request, 'POST', `/api/community/posts/${fair.id}/comments/${comment.id}/report`, reporter, { reason: 'HARASSMENT' });

  // --- Reports (English, content admin) ---------------------------------------------------------
  const { page, context, nav } = await openAdmin(browser, moderator, 'en');
  await nav('admin.nav.reports').click();
  const panel = page.locator('[data-admin-moderation]');
  const reports = panel.locator('[data-report]');
  const notice = (text: string) => panel.getByRole('status').filter({ hasText: text });
  const confirm = () => panel.locator('[data-moderation-confirm]').getByRole('button', { name: en.confirm, exact: true });
  const button = (row: ReturnType<typeof reports.filter>, name: string) => row.getByRole('button', { name, exact: true });
  await expect(reports).toHaveCount(3);
  const promoReport = reports.filter({ hasText: 'Advertising a stream' });
  await expect(promoReport).toContainText(moderationCopy('en').reportReasons.SPAM);
  await button(promoReport, en.moderation.showDetails).click();
  const detail = promoReport.locator('[data-report-detail]');
  // The reporter's image and the post's image are private reads with the admin's token.
  await expect(detail.locator('[data-reported-content="shown"]')).toContainText('Promo shoutout check my stream link');
  await expect(detail.locator('img')).toHaveCount(2);
  for (const image of await detail.locator('img').all()) await expect(image).toHaveAttribute('src', /^blob:/);
  await shoot(page, 'en-01-report-detail');

  await button(promoReport, en.moderation.takedown).click();
  await panel.locator('[data-moderation-confirm] select').selectOption('SPAM');
  await panel.locator('[data-moderation-confirm] textarea').fill('Advertising is not allowed.');
  await shoot(page, 'en-02-takedown-confirm');
  expect(await visibleTo(reporter, promo.id)).toBe(200);
  await confirm().click();
  await expect(notice(en.moderation.done.takenDown)).toBeVisible();
  await expect(reports).toHaveCount(2);
  expect(await visibleTo(reporter, promo.id)).toBe(404);

  // A comment report shows the comment; resolving keeps the content.
  const commentReport = reports.filter({ hasText: en.moderation.target.COMMUNITY_COMMENT });
  await button(commentReport, en.moderation.showDetails).click();
  await expect(commentReport.locator('[data-reported-content="shown"]')).toContainText('Add me for the late squad');
  // Only the comment itself is shown, not the post it sits on.
  await expect(commentReport.locator('[data-reported-content="shown"]')).not.toContainText('Squad ready for evening ranked games');
  await button(commentReport, en.moderation.resolveOnly).click();
  await confirm().click();
  await expect(notice(en.moderation.done.resolved)).toBeVisible();
  const fairReport = reports.filter({ hasText: 'Not sure about this one' });
  await button(fairReport, en.moderation.dismiss).click();
  await expect(panel.locator('[data-moderation-confirm="dismiss"]')).toContainText(en.moderation.confirmDismissBody);
  await confirm().click();
  await expect(notice(en.moderation.done.dismissed)).toBeVisible();
  await expect(panel.getByText(en.moderation.emptyReports)).toBeVisible();

  // --- Appeals: approve restores; reject keeps the content down ---------------------------------
  await api(request, 'POST', '/api/community/appeals', author, { targetType: 'COMMUNITY_POST', targetId: promo.id, reason: 'It was my own stream, not an advert.' });
  await panel.getByRole('tab', { name: en.moderation.tabAppeals }).click();
  const appeals = panel.locator('[data-appeal]');
  await expect(appeals).toHaveCount(1);
  await expect(appeals).toContainText('It was my own stream, not an advert.');
  await expect(appeals).toContainText(moderationCopy('en').takedownReasons.SPAM);
  await expect(appeals).toContainText('Advertising is not allowed.');
  // The reviewer reads the taken-down original, with its image, from the appeal itself.
  await appeals.getByRole('button', { name: en.moderation.showDetails, exact: true }).click();
  const appealed = appeals.locator('[data-appeal-detail] [data-reported-content="shown"]');
  await expect(appealed).toHaveAttribute('data-content-state', 'TAKEN_DOWN');
  await expect(appealed).toContainText('Promo shoutout check my stream link');
  await expect(appealed).toContainText('[LOCAL] Buyer 1');
  await expect(appealed.locator('img')).toHaveAttribute('src', /^blob:/);
  await shoot(page, 'en-03-appeal');
  await appeals.getByRole('button', { name: en.moderation.approveAppeal, exact: true }).click();
  await expect(panel.locator('[data-moderation-confirm="approveAppeal"]')).toContainText(en.moderation.confirmApproveAppealBody);
  await confirm().click();
  await expect(notice(en.moderation.done.appealApproved)).toBeVisible();
  expect(await visibleTo(reporter, promo.id)).toBe(200);

  // A closed report still lets the moderator take the content down, and restore it later.
  await panel.getByRole('tab', { name: en.moderation.tabReports }).click();
  await panel.getByRole('combobox', { name: en.statusFilter }).selectOption('');
  await expect(reports).toHaveCount(3);
  const dismissed = reports.filter({ hasText: 'Not sure about this one' });
  await expect(dismissed.locator('[data-content-status="ACTIVE"]')).toBeVisible();
  await button(dismissed, en.moderation.takedownOnly).click();
  await panel.locator('[data-moderation-confirm] select').selectOption('HARASSMENT');
  await confirm().click();
  await expect(notice(en.moderation.done.takenDown)).toBeVisible();
  await expect(dismissed.locator('[data-content-status="TAKEN_DOWN"]')).toBeVisible();
  expect(await visibleTo(reporter, fair.id)).toBe(404);
  // Taken-down content stays readable for review.
  await button(dismissed, en.moderation.showDetails).click();
  await expect(dismissed.locator('[data-reported-content="shown"]')).toHaveAttribute('data-content-state', 'TAKEN_DOWN');
  await expect(dismissed.locator('[data-reported-content="shown"]')).toContainText('Squad ready for evening ranked games');
  await shoot(page, 'en-04-reports-all');

  await api(request, 'POST', '/api/community/appeals', author, { targetType: 'COMMUNITY_POST', targetId: fair.id, reason: 'Nothing here breaks the rules.' });
  await panel.getByRole('tab', { name: en.moderation.tabAppeals }).click();
  await appeals.getByRole('button', { name: en.moderation.rejectAppeal, exact: true }).click();
  await panel.locator('[data-moderation-confirm] textarea').fill('The post stays down.');
  await confirm().click();
  await expect(notice(en.moderation.done.appealRejected)).toBeVisible();
  expect(await visibleTo(reporter, fair.id)).toBe(404);
  expect((await api(request, 'GET', '/api/community/appeals', author)).some((row: { status: string; reviewNote?: string }) => row.status === 'REJECTED' && row.reviewNote === 'The post stays down.')).toBe(true);
  await panel.getByRole('tab', { name: en.moderation.tabReports }).click();
  await panel.getByRole('combobox', { name: en.statusFilter }).selectOption('');
  await button(reports.filter({ hasText: 'Not sure about this one' }), en.moderation.restore).click();
  await confirm().click();
  await expect(notice(en.moderation.done.restored)).toBeVisible();
  expect(await visibleTo(reporter, fair.id)).toBe(200);

  // --- Tickets (any admin) -----------------------------------------------------------------------
  const ticketImage = await upload(request, reporter, 'ticket_attachment');
  const ticket = await api(request, 'POST', '/api/tickets', reporter, { subject: 'RECHARGE', body: 'My coins did not arrive.', attachments: [{ key: ticketImage, name: 'receipt.jpg' }] });
  await nav('admin.nav.tickets').click();
  const tickets = page.locator('[data-admin-tickets]');
  const said = (text: string) => tickets.getByRole('status').filter({ hasText: text });
  await expect(tickets.locator('[data-ticket]')).toHaveCount(1);
  await expect(tickets.locator('[data-ticket]')).toContainText(ticketCopy.en.categories.RECHARGE);
  await tickets.locator('[data-ticket]').click();
  const ticketDetail = tickets.locator('[data-ticket-detail]');
  await expect(ticketDetail).toContainText('My coins did not arrive.');
  await expect(ticketDetail.locator('img')).toHaveAttribute('src', /^blob:/);
  await expect(ticketDetail).toContainText(en.tickets.unassigned);
  await ticketDetail.getByRole('button', { name: en.tickets.assignMe, exact: true }).click();
  await expect(said(en.tickets.assigned)).toBeVisible();
  await expect(ticketDetail).toContainText('local_content_admin');
  await expect(ticketDetail.getByRole('button', { name: en.tickets.assignMe, exact: true })).toHaveCount(0);
  const send = ticketDetail.getByRole('button', { name: en.tickets.send, exact: true });
  await expect(send).toBeDisabled();
  await ticketDetail.getByRole('textbox', { name: en.tickets.reply }).fill('We found the payment and added the coins.');
  await send.click();
  await expect(said(en.tickets.sent)).toBeVisible();
  await expect(ticketDetail.locator('[data-ticket-thread] li')).toHaveCount(1);
  await shoot(page, 'en-05-ticket-thread');
  await ticketDetail.getByRole('button', { name: en.tickets.resolve, exact: true }).click();
  const resolve = ticketDetail.locator('[data-ticket-resolve]');
  await expect(resolve).toContainText(en.tickets.resolveBody);
  await resolve.getByRole('textbox').fill('Closing this, thanks.');
  await shoot(page, 'en-06-ticket-resolve-confirm');
  expect((await api(request, 'GET', `/api/tickets/${ticket.id}`, reporter)).status).toBe('ASSIGNED');
  await resolve.getByRole('button', { name: en.confirm, exact: true }).click();
  await expect(said(en.tickets.resolved)).toBeVisible();
  await expect(ticketDetail.getByRole('textbox')).toHaveCount(0);
  const seen = await api(request, 'GET', `/api/tickets/${ticket.id}`, reporter);
  expect(seen.status).toBe('RESOLVED');
  expect(seen.responses.map((row: { body: string }) => row.body)).toEqual(['We found the payment and added the coins.', 'Closing this, thanks.']);
  await tickets.getByRole('combobox', { name: en.statusFilter }).selectOption('OPEN');
  await expect(tickets.getByText(en.tickets.empty)).toBeVisible();
  await context.close();

  // --- Arabic, right to left ----------------------------------------------------------------------
  const late = await createPost(author, 'منشور للمراجعة باللغة العربية', true);
  const lateEvidence = await upload(request, reporter, 'report_attachment');
  await api(request, 'POST', `/api/community/posts/${late.id}/report`, reporter, { reason: 'INAPPROPRIATE', details: 'محتوى غير مناسب', attachments: [{ key: lateEvidence }] });
  await api(request, 'POST', '/api/tickets', reporter, { subject: 'ORDER', body: 'لم يبدأ الطلب بعد.' });
  const arabic = await openAdmin(browser, moderator, 'ar');
  await expect(arabic.page.locator('html')).toHaveAttribute('dir', 'rtl');
  await arabic.nav('admin.nav.reports').click();
  const arPanel = arabic.page.locator('[data-admin-moderation]');
  await expect(arPanel.locator('[data-report]')).toHaveCount(1);
  await arPanel.getByRole('button', { name: ar.moderation.showDetails, exact: true }).click();
  await expect(arPanel.locator('[data-reported-content="shown"]')).toContainText('منشور للمراجعة باللغة العربية');
  await expect(arPanel.locator('[data-report-detail] img').first()).toHaveAttribute('src', /^blob:/);
  await arPanel.getByRole('button', { name: ar.moderation.takedown, exact: true }).click();
  await expect(arPanel.locator('[data-moderation-confirm]')).toContainText(ar.moderation.confirmTakedownBody);
  await shoot(arabic.page, 'ar-01-report-takedown-confirm');
  await expect(arPanel).not.toContainText(/Reports|Details|Take down|Pending|Reported by/);
  await arabic.nav('admin.nav.tickets').click();
  const arTickets = arabic.page.locator('[data-admin-tickets]');
  await expect(arTickets.locator('[data-ticket]')).toHaveCount(2);
  await arTickets.locator('[data-ticket][data-status="OPEN"]').click();
  await expect(arTickets.locator('[data-ticket-detail]')).toContainText('لم يبدأ الطلب بعد.');
  await arTickets.getByRole('button', { name: ar.tickets.resolve, exact: true }).click();
  await shoot(arabic.page, 'ar-02-ticket-resolve-confirm');
  await expect(arTickets).not.toContainText(/Support tickets|Assign to me|Send reply|Resolve|Open|User /);
  await arabic.context.close();

  // --- Without REVIEW_MODERATE the report page is not offered; tickets still are ------------------
  await api(request, 'POST', '/api/admin/users/local_content_admin/role-template', admin, { roleTemplate: 'FINANCE_ADMIN' });
  const finance = await signIn(request, 'content-admin');
  const limited = await openAdmin(browser, finance, 'en');
  await expect(limited.nav('admin.nav.tickets')).toBeVisible();
  await expect(limited.nav('admin.nav.reports')).toHaveCount(0);
  await limited.nav('admin.nav.tickets').click();
  await expect(limited.page.locator('[data-admin-tickets] [data-ticket]')).toHaveCount(2);
  for (const url of ['/api/admin/operations/reports', '/api/admin/moderation/appeals']) {
    expect((await request.get(app.origin + url, { headers: { Authorization: 'Bearer ' + finance } })).status()).toBe(403);
  }
  await limited.context.close();
});

test('review reads content from another region and after takedown; deleted content is unavailable', async ({ browser, request }) => {
  test.setTimeout(300_000);
  // The moderator's own account sits in the Turkish region; the content is in the Arabic region.
  await app.restart({}, () => {
    const file = path.join(app.root, 'backend/data/storage.json');
    const state = JSON.parse(readFileSync(file, 'utf8'));
    Object.assign(state.users.find((user: { id: string }) => user.id === 'local_content_admin'), { country: 'TR', region: 'tr' });
    writeFileSync(file, JSON.stringify(state));
  });
  const [author, reporter, admin] = await Promise.all(['buyer1', 'buyer2', 'admin'].map(name => signIn(request, name)));
  await api(request, 'POST', '/api/admin/users/local_content_admin/role-template', admin, { roleTemplate: 'CONTENT_ADMIN' });
  const moderator = await signIn(request, 'content-admin');
  const status = async (url: string, token: string) => (await request.get(app.origin + url, { headers: { Authorization: 'Bearer ' + token } })).status();

  const kept = await createPost(author, 'Cross-region original with a picture', true);
  const gone = await createPost(author, 'This one gets deleted by its author');
  await api(request, 'POST', `/api/community/posts/${kept.id}/report`, reporter, { reason: 'SPAM', details: 'Report from another region' });
  await api(request, 'POST', `/api/community/posts/${gone.id}/report`, reporter, { reason: 'OTHER', details: 'Report on a deleted post' });
  // The app's own read refuses the moderator: the post is in a region this account does not browse.
  expect(await status(`/api/community/posts/${kept.id}`, moderator)).toBe(404);
  expect((await request.delete(`${app.origin}/api/community/posts/${gone.id}`, { headers: { Authorization: 'Bearer ' + author } })).status()).toBeLessThan(300);

  const { page, context, nav } = await openAdmin(browser, moderator, 'en');
  const requests: string[] = [];
  page.on('request', sent => { if (/\/api\/community\/posts\//.test(sent.url())) requests.push(sent.url()); });
  await nav('admin.nav.reports').click();
  const panel = page.locator('[data-admin-moderation]');
  const reports = panel.locator('[data-report]');
  const confirm = () => panel.locator('[data-moderation-confirm]').getByRole('button', { name: en.confirm, exact: true });

  // Another region: text, author, state and image all come through the admin read.
  const keptReport = reports.filter({ hasText: 'Report from another region' });
  await keptReport.getByRole('button', { name: en.moderation.showDetails, exact: true }).click();
  const shown = keptReport.locator('[data-reported-content="shown"]');
  await expect(shown).toHaveAttribute('data-content-state', 'ACTIVE');
  await expect(shown).toContainText('Cross-region original with a picture');
  await expect(shown).toContainText('[LOCAL] Buyer 1');
  await expect(shown.locator('img')).toHaveAttribute('src', /^blob:/);
  await shoot(page, 'en-07-cross-region-report');

  // Deleted by its author: unavailable, with no second attempt through the app's read.
  const goneReport = reports.filter({ hasText: 'Report on a deleted post' });
  await goneReport.getByRole('button', { name: en.moderation.showDetails, exact: true }).click();
  await expect(goneReport.locator('[data-reported-content="unavailable"]')).toHaveText(en.moderation.contentUnavailable);
  await shoot(page, 'en-08-content-unavailable');

  // Taken down, then appealed: the appeal shows the original.
  await keptReport.getByRole('button', { name: en.moderation.takedown, exact: true }).click();
  await panel.locator('[data-moderation-confirm] select').selectOption('SPAM');
  await confirm().click();
  await expect(keptReport).toHaveCount(0);
  await api(request, 'POST', '/api/community/appeals', author, { targetType: 'COMMUNITY_POST', targetId: kept.id, reason: 'Please look at the original again.' });
  await panel.getByRole('tab', { name: en.moderation.tabAppeals }).click();
  const appeal = panel.locator('[data-appeal]').filter({ hasText: 'Please look at the original again.' });
  await appeal.getByRole('button', { name: en.moderation.showDetails, exact: true }).click();
  const original = appeal.locator('[data-appeal-detail] [data-reported-content="shown"]');
  await expect(original).toHaveAttribute('data-content-state', 'TAKEN_DOWN');
  await expect(original).toContainText('Cross-region original with a picture');
  await expect(original.locator('img')).toHaveAttribute('src', /^blob:/);
  await shoot(page, 'en-09-appeal-original');
  expect(requests, 'the panel never reads through the app').toEqual([]);
  await context.close();

  // Arabic, right to left.
  const arabic = await openAdmin(browser, moderator, 'ar');
  await arabic.nav('admin.nav.reports').click();
  const arPanel = arabic.page.locator('[data-admin-moderation]');
  await expect(arabic.page.locator('html')).toHaveAttribute('dir', 'rtl');
  await arPanel.locator('[data-report]').filter({ hasText: 'Report on a deleted post' }).getByRole('button', { name: ar.moderation.showDetails, exact: true }).click();
  await expect(arPanel.locator('[data-reported-content="unavailable"]')).toHaveText(ar.moderation.contentUnavailable);
  await shoot(arabic.page, 'ar-03-content-unavailable');
  await arPanel.getByRole('tab', { name: ar.moderation.tabAppeals }).click();
  const arAppeal = arPanel.locator('[data-appeal]').filter({ hasText: 'Please look at the original again.' });
  await arAppeal.getByRole('button', { name: ar.moderation.showDetails, exact: true }).click();
  await expect(arAppeal.locator('[data-reported-content="shown"]')).toContainText(ar.moderation.contentStatus.TAKEN_DOWN);
  await expect(arAppeal.locator('[data-reported-content="shown"] img')).toHaveAttribute('src', /^blob:/);
  await shoot(arabic.page, 'ar-04-appeal-original');
  await arabic.context.close();
});
