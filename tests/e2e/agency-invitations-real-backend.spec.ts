import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type APIRequestContext, type Browser, type Locator, type Page } from '@playwright/test';
import { messages } from '../../client/i18n/messages';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { isolatedApp } from '../helpers/isolatedApp';

/**
 * The invited user's own invitation list against a real, disposable backend: two agencies invite
 * the same user, who sees both pending, declines one and accepts the other, and lands on the member
 * page. Walked once in English and once in Arabic, by two different users.
 *
 * Set INVITE_SCREENSHOTS=<dir> to also write the 390×844 phone screenshots of this run.
 */
const shotDir = process.env.INVITE_SCREENSHOTS ? path.resolve(process.env.INVITE_SCREENSHOTS) : null;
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

const button = (scope: Page | Locator, name: string) => scope.getByRole('button', { name, exact: true });

async function approvedAgency(request: APIRequestContext, ownerToken: string, adminToken: string, name: string): Promise<string> {
  const created = await api(request, 'POST', '/api/agencies/applications', ownerToken, { name, intro: `${name} plays every night.` });
  await api(request, 'POST', `/api/admin/agencies/create-applications/${created.applicationId}/decision`, adminToken, { action: 'APPROVE', expectedVersion: created.version });
  return (await api(request, 'GET', '/api/agencies/me', ownerToken)).agency.id as string;
}

async function openAgency(browser: Browser, token: string, locale: 'en' | 'ar') {
  const m = messages[locale];
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Riyadh' });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  await page.route(/^https?:\/\/(?!127\.0\.0\.1:)/, route => route.abort());
  await page.addInitScript(({ value, key, lang }) => {
    localStorage.setItem(key, value);
    localStorage.setItem('le3eb_locale', lang);
  }, { value: token, key: BUSINESS_TOKEN_KEY, lang: locale });
  await page.goto(app.origin);
  await button(page, m['nav.me']).first().click();
  await button(page, m['agency.center']).click();
  await expect(page.locator('[data-agency-page]')).toBeVisible();
  const shoot = async (name: string) => {
    if (!shotDir) return;
    mkdirSync(shotDir, { recursive: true });
    await page.mouse.move(0, 0);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(shotDir, `${locale}-${name}.png`) });
  };
  return { page, context, shoot };
}

test('the invited user sees pending invitations, declines one and accepts the other (en and ar)', async ({ browser, request }) => {
  test.setTimeout(300_000);
  const [firstOwner, secondOwner, adminToken, enUser, arUser] = await Promise.all(['buyer1', 'pubg', 'admin', 'buyer2', 'fc'].map(name => signIn(request, name)));
  const falcons = await approvedAgency(request, firstOwner, adminToken, 'Falcon Guild');
  const owls = await approvedAgency(request, secondOwner, adminToken, 'Night Owls');

  for (const [locale, token, userId, declined, accepted] of [
    ['en', enUser, 'local_buyer_2', { id: owls, name: 'Night Owls' }, { id: falcons, name: 'Falcon Guild' }],
    ['ar', arUser, 'local_player_fc', { id: falcons, name: 'Falcon Guild' }, { id: owls, name: 'Night Owls' }],
  ] as const) {
    const m = messages[locale];
    await api(request, 'POST', `/api/agencies/${falcons}/invitations`, firstOwner, { userId });
    await api(request, 'POST', `/api/agencies/${owls}/invitations`, secondOwner, { userId });
    // The list the page reads answers the invited user (it used to answer 403).
    expect((await api(request, 'GET', '/api/agencies/me/invitations', token)).items).toHaveLength(2);

    const { page, context, shoot } = await openAgency(browser, token, locale);
    const summary = page.locator('[data-agency-invitations]');
    await expect(summary).toContainText(m['agency.invitations']);
    await expect(summary).toContainText('2');
    await shoot('01-home-invited');
    await summary.click();

    const rows = page.locator('[data-agency-invitation]');
    await expect(rows).toHaveCount(2);
    for (const name of ['Falcon Guild', 'Night Owls']) {
      const row = rows.filter({ hasText: name });
      await expect(row).toContainText(m['agency.expiresAt']);
      await expect(button(row, m['agency.invitation.accept'])).toBeVisible();
      await expect(button(row, m['agency.invitation.decline'])).toBeVisible();
    }
    await shoot('02-invitations-pending');

    // Decline: the invitation stays listed with its outcome and nothing left to press.
    const declinedRow = rows.filter({ hasText: declined.name });
    await button(declinedRow, m['agency.invitation.decline']).click();
    await expect(page.getByRole('status').filter({ hasText: m['agency.invitation.declined'] })).toBeVisible();
    await expect(declinedRow.locator('[data-agency-status]')).toHaveText(m['agency.invite.declined']);
    await expect(declinedRow.getByRole('button')).toHaveCount(0);
    await shoot('03-declined');

    // Accept, after a confirmation: the user joins and lands on the member page.
    await button(rows.filter({ hasText: accepted.name }), m['agency.invitation.accept']).click();
    const dialog = page.getByRole('dialog', { name: m['agency.invitation.confirm'] });
    await expect(dialog).toContainText(accepted.name);
    await shoot('04-accept-confirm');
    await dialog.locator('button:not([data-cancel])').last().click();
    await expect(page.getByRole('status').filter({ hasText: m['agency.invitation.joined'] })).toBeVisible();
    await expect(page.getByRole('heading', { name: m['agency.information'], exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: accepted.name, exact: true })).toBeVisible();
    await expect(button(page, m['agency.create'])).toHaveCount(0);
    await shoot('05-joined');
    await context.close();

    const entry = await api(request, 'GET', '/api/agencies/me', token);
    expect(entry.agency.id).toBe(accepted.id);
    const statuses = (await api(request, 'GET', '/api/agencies/me/invitations', token)).items
      .map((row: { agency: { id: string }; status: string }) => [row.agency.id, row.status]);
    expect(statuses).toEqual(expect.arrayContaining([[declined.id, 'DECLINED'], [accepted.id, 'ACCEPTED']]));
  }
});
