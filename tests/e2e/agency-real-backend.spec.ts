import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type APIRequestContext, type Browser, type Locator, type Page } from '@playwright/test';
import { accountDeletionCopy } from '../../client/components/accountDeletionCopy';
import { messages } from '../../client/i18n/messages';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { sampleCoverPng } from '../helpers/agencyMock';
import { isolatedApp } from '../helpers/isolatedApp';

/**
 * The agency pages against the real agency backend of a disposable server: nothing here is
 * stubbed. One story is followed through the app's own screens — create with a cover, platform
 * approval, edit under review, invite and revoke, apply and join, leave through both reviews, the
 * cooldown, and the owner's account-deletion notice. Only the platform's decisions are sent straight to the admin
 * routes, because the admin console pages for them are not part of this change.
 *
 * Every single state of every page is covered, against a stand-in, in agency-center.spec.ts.
 * Set AGENCY_SCREENSHOTS=<dir> to also write the 390×844 screenshots of this run.
 */
const m = messages.en;
const shotDir = process.env.AGENCY_SCREENSHOTS ? path.resolve(process.env.AGENCY_SCREENSHOTS) : null;
let app: Awaited<ReturnType<typeof isolatedApp>>;

test.beforeAll(async () => {
  test.setTimeout(180_000);
  // Existing self-service installations retain their application workflow during migration.
  app = await isolatedApp({ env: { AGENCY_CREATION_POLICY: 'self-service' }, client: true, startupTimeoutMs: 120_000 });
});
test.afterAll(async () => { await app?.stop(); });

const button = (scope: Page | Locator, name: string) => scope.getByRole('button', { name, exact: true });
const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true });
const toast = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text });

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
  return { status: response.status(), body: await response.json().catch(() => null) };
}

async function openApp(browser: Browser, token: string) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Riyadh' });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  await page.route(/^https?:\/\/(?!127\.0\.0\.1:)/, route => route.abort());
  await page.addInitScript(({ value, key }) => {
    localStorage.setItem(key, value);
    localStorage.setItem('le3eb_locale', 'en');
  }, { value: token, key: BUSINESS_TOKEN_KEY });
  const enter = async () => {
    await page.goto(app.origin);
    await button(page, 'Me').first().click();
    await button(page, m['agency.center']).click();
    await expect(page.locator('[data-agency-page]')).toBeVisible();
  };
  const shoot = async (name: string) => {
    if (!shotDir) return;
    mkdirSync(shotDir, { recursive: true });
    await page.mouse.move(0, 0);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(shotDir, `real-${name}.png`), fullPage: await page.locator('dialog[open]').count() === 0 });
  };
  return { page, context, enter, shoot };
}

test('real backend: create with a cover, approval, edit under review, invite and revoke, apply and join, leave through both reviews, cooldown, owner deletion notice', async ({ browser, request }) => {
  test.setTimeout(300_000);
  const [ownerToken, memberToken, adminToken] = await Promise.all(['buyer1', 'buyer2', 'admin'].map(name => signIn(request, name)));
  const owner = await openApp(browser, ownerToken);
  const member = await openApp(browser, memberToken);

  // --- Create an agency, with a cover -----------------------------------------------------------
  await owner.enter();
  await expect(button(owner.page, m['agency.create'])).toBeEnabled();
  await button(owner.page, m['agency.create']).click();
  await owner.page.getByLabel(m['agency.form.name'], { exact: true }).fill('Riyadh Legends');
  await owner.page.getByLabel(m['agency.form.intro'], { exact: true }).fill('A new home for Riyadh players.');
  await owner.page.getByLabel(m['agency.form.cover'], { exact: true }).setInputFiles({ name: 'cover.png', mimeType: 'image/png', buffer: sampleCoverPng });
  await expect(owner.page.getByText(m['agency.form.coverChange'])).toBeVisible();
  await button(owner.page, m['agency.create.submit']).click();
  await expect(toast(owner.page, m['agency.create.submitted'])).toBeVisible();

  // Under review: Create is closed, and the application's cover can be read only with the sign-in token.
  const latest = owner.page.locator('[data-agency-application="CREATE_AGENCY"]');
  await expect(latest.locator('[data-agency-status]')).toHaveText(m['agency.status.pending']);
  await expect(button(owner.page, m['agency.create'])).toBeDisabled();
  await button(latest, m['agency.viewDetails']).click();
  const pendingCover = owner.page.locator('[data-agency-page] img');
  await expect(pendingCover).toHaveAttribute('src', /^blob:/);
  expect(await pendingCover.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(320);
  await owner.shoot('01-creation-under-review');
  const pending = (await api(request, 'GET', '/api/agencies/me', ownerToken)).body.latestApplication;
  const coverUrl = pending.profile.coverUrl as string;
  expect(coverUrl).toMatch(/^\/api\/agencies\/covers\//);
  expect((await request.get(app.origin + coverUrl)).status()).toBe(404);
  expect((await request.get(app.origin + coverUrl, { headers: { Authorization: 'Bearer ' + memberToken } })).status()).toBe(404);

  // --- The platform approves --------------------------------------------------------------------
  const approved = await api(request, 'POST', `/api/admin/agencies/create-applications/${pending.applicationId}/decision`, adminToken, { action: 'APPROVE', expectedVersion: pending.version });
  expect(approved.status, JSON.stringify(approved.body)).toBe(200);

  // The applicant is now the owner; the cover became public and loads as a plain image.
  await owner.enter();
  await expect(heading(owner.page, m['agency.overview'])).toBeVisible();
  await expect(heading(owner.page, 'Riyadh Legends')).toBeVisible();
  await expect(owner.page.locator('[data-agency-stats] dd')).toHaveText(['1', '0', '0']);
  const liveCover = owner.page.locator('[data-agency-page] img').first();
  await expect(liveCover).toHaveAttribute('src', coverUrl);
  await expect.poll(() => liveCover.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(320);
  expect((await request.get(app.origin + coverUrl)).status()).toBe(200);
  await owner.shoot('02-owner-overview');

  // --- Edit the agency: under review, the approved profile stays --------------------------------
  await button(owner.page, m['agency.edit']).click();
  await expect(owner.page.getByLabel(m['agency.form.name'], { exact: true })).toHaveValue('Riyadh Legends');
  await owner.page.getByLabel(m['agency.form.name'], { exact: true }).fill('Riyadh Legends Club');
  await button(owner.page, m['agency.edit.submit']).click();
  await expect(toast(owner.page, m['agency.edit.submitted'])).toBeVisible();
  await expect(owner.page.locator('[data-agency-status]')).toHaveText(m['agency.edit.pending']);
  await expect(owner.page.locator('[data-agency-pending-change]')).toContainText('Riyadh Legends Club');
  await owner.shoot('03-edit-under-review');
  await owner.enter();
  await expect(heading(owner.page, 'Riyadh Legends')).toBeVisible();
  await expect(owner.page.locator('[data-agency-edit-status]')).toHaveText(m['agency.edit.pending']);

  // --- Invite a user by ID, after seeing who it is ----------------------------------------------
  await button(owner.page, m['agency.invitations']).click();
  const box = owner.page.getByRole('searchbox', { name: m['agency.invite.placeholder'] });
  await box.fill('nobody_with_this_id');
  await box.press('Enter');
  await expect(owner.page.getByText(m['agency.invite.notFound'])).toBeVisible();
  await box.fill('local_buyer_2');
  await box.press('Enter');
  const candidate = owner.page.locator('[data-agency-invitee]');
  await expect(candidate).toContainText('[LOCAL] Buyer 2');
  await button(candidate, m['agency.invite.send']).click();
  await expect(toast(owner.page, m['agency.invite.sent'])).toBeVisible();
  const sent = owner.page.locator('[data-agency-invitation]');
  await expect(sent).toHaveCount(1);
  await expect(sent.locator('[data-agency-status]')).toHaveText(m['agency.invite.pending']);
  await expect(button(sent, m['agency.invite.revoke'])).toBeVisible();
  await owner.shoot('04-owner-invitations');
  // Take it back: asked first, then shown as revoked with nothing left to press.
  await button(sent, m['agency.invite.revoke']).click();
  await button(owner.page.getByRole('dialog', { name: m['agency.invite.revokeConfirm'] }), 'Confirm').click();
  await expect(toast(owner.page, m['agency.invite.revokeDone'])).toBeVisible();
  await expect(sent.locator('[data-agency-status]')).toHaveText(m['agency.invite.revoked']);
  await expect(button(sent, m['agency.invite.revoke'])).toHaveCount(0);

  // --- Another user finds the agency and applies; the owner approves ----------------------------
  // (Joining by invitation is walked in agency-invitations-real-backend.spec.ts.)
  await member.enter();
  await button(member.page, m['agency.join']).click();
  await member.page.getByRole('searchbox').fill('Riyadh Legends');
  await member.page.getByRole('searchbox').press('Enter');
  const result = member.page.locator('[data-agency-result]');
  await expect(result).toHaveCount(1);
  await expect(result).toContainText('[LOCAL] Buyer 1');
  await expect(result.locator('img')).toHaveAttribute('src', coverUrl);
  await member.shoot('05-join-search');
  await button(result, m['agency.join.apply']).click();
  const joinDialog = member.page.getByRole('dialog', { name: m['agency.join.confirm'] });
  await expect(joinDialog).toContainText('Riyadh Legends');
  await button(joinDialog, 'Confirm').click();
  await expect(toast(member.page, m['agency.join.submitted'])).toBeVisible();
  await expect(result.locator('[data-agency-status]')).toHaveText(m['agency.status.pending']);

  await owner.enter();
  await expect(owner.page.locator('[data-agency-stats] dd')).toHaveText(['1', '0', '1']);
  await owner.page.getByRole('button', { name: m['agency.applications'] }).click();
  const joinRow = owner.page.locator('[data-agency-review="JOIN"]');
  await expect(joinRow).toHaveCount(1);
  for (const text of ['[LOCAL] Buyer 2', 'local_buyer_2']) await expect(joinRow).toContainText(text);
  await owner.shoot('06-owner-join-queue');
  await button(joinRow, m['agency.review.approve']).click();
  await button(owner.page.getByRole('dialog', { name: m['agency.review.approveJoinConfirm'] }), 'Confirm').click();
  await expect(toast(owner.page, m['agency.review.approved'])).toBeVisible();
  await expect(owner.page.getByText(m['agency.review.emptyJoin'])).toBeVisible();

  // The applicant is a member now.
  await member.enter();
  await expect(heading(member.page, m['agency.information'])).toBeVisible();
  await expect(heading(member.page, 'Riyadh Legends')).toBeVisible();
  const members = member.page.locator('[data-agency-members] li');
  await expect(members).toHaveCount(2);
  await expect(members.filter({ hasText: '[LOCAL] Buyer 1' }).locator('[data-agency-tags]')).toContainText(m['agency.tag.owner']);
  await member.shoot('07-member-home');

  // --- The member asks to leave -----------------------------------------------------------------
  await button(member.page, m['agency.leave']).click();
  await member.page.getByRole('radio', { name: m['agency.leave.reason.noTime'] }).check();
  await member.page.getByLabel(m['agency.leave.noteLabel'], { exact: true }).fill('Exams until January.');
  await button(member.page, m['agency.leave.submit']).click();
  await expect(toast(member.page, m['agency.leave.submitted'])).toBeVisible();
  await expect(member.page.locator('[data-agency-status]')).toHaveText(m['agency.leave.waitingOwner']);
  await expect(button(member.page, m['agency.leave.withdraw'])).toBeVisible();
  await member.shoot('08-leave-waiting-owner');

  // The owner sees it in the queue and agrees; that hands it to the platform.
  await owner.enter();
  await expect(owner.page.locator('[data-agency-stats] dd')).toHaveText(['2', '0', '1']);
  await owner.page.getByRole('button', { name: m['agency.applications'] }).click();
  await button(owner.page, m['agency.review.shortLeave']).click();
  const leaveRow = owner.page.locator('[data-agency-review="LEAVE"]');
  await expect(leaveRow).toHaveCount(1);
  for (const text of ['[LOCAL] Buyer 2', m['agency.leave.reason.noTime'], 'Exams until January.']) await expect(leaveRow).toContainText(text);
  await owner.shoot('09-owner-leave-queue');
  await button(leaveRow, m['agency.review.approve']).click();
  await button(owner.page.getByRole('dialog', { name: m['agency.review.approveLeaveConfirm'] }), 'Confirm').click();
  await expect(toast(owner.page, m['agency.review.leaveForwarded'])).toBeVisible();
  await expect(owner.page.getByText(m['agency.review.emptyLeave'])).toBeVisible();

  // Still a member while the platform decides.
  await member.enter();
  const leaveStatus = member.page.locator('[data-agency-leave-status]');
  await expect(leaveStatus).toContainText(m['agency.leave.waitingPlatform']);
  await leaveStatus.click();
  await expect(member.page.getByText(m['agency.leave.platformAfterOwner'])).toBeVisible();
  await expect(member.page.getByText(m['agency.leave.stillMember'])).toBeVisible();

  // --- The platform gives the final approval: out of the agency, cooldown with its end date -----
  const leaving = (await api(request, 'GET', '/api/agencies/me', memberToken)).body.leaveRequest;
  const left = await api(request, 'POST', `/api/admin/agencies/leave-requests/${leaving.requestId}/decision`, adminToken, { action: 'APPROVE', expectedVersion: leaving.version, escalation: leaving.escalation });
  expect(left.status, JSON.stringify(left.body)).toBe(200);
  await member.enter();
  await expect(heading(member.page, m['agency.center'])).toBeVisible();
  const cooldown = member.page.locator('[data-agency-cooldown]');
  await expect(cooldown).toContainText(/\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}/);
  await expect(button(member.page, m['agency.create'])).toBeDisabled();
  await member.shoot('10-cooldown');

  // --- An owner cannot delete the account before handing the agency over -------------------------
  const copy = accountDeletionCopy('en');
  await owner.page.goto(app.origin);
  await button(owner.page, 'Me').first().click();
  await button(owner.page, 'Settings').click();
  await button(owner.page, copy.title).click();
  await expect(owner.page.locator('[data-deletion-blocker="DELETION_AGENCY_OWNER"]')).toContainText(copy.agencyOwner);
  await expect(owner.page.getByRole('button', { name: copy.send })).toBeDisabled();
  await expect(owner.page.getByRole('button', { name: copy.submit })).toBeDisabled();
  await owner.shoot('11-delete-account-owner');

  await owner.context.close();
  await member.context.close();
});
