import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { expect as baseExpect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { REPORT_MAX_ATTACHMENTS } from '../../shared/moderation';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';
import { sourceCopy } from '../../client/i18n/sourceCopy';
import { relationshipCopy } from '../../client/lib/relationshipCopy';
import { moderationCopy } from '../../client/original/moderationCopy';
import { LANGUAGES_DATA } from '../../client/original/languages';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { isolatedApp } from '../helpers/isolatedApp';

// Reports take at most three images in every entry; older reports that already hold four still read back.
const expect = baseExpect.configure({ timeout: 15_000 });
const COMPANION = '[LOCAL] PUBG Player';
const locales = ['en', 'ar'] as const;
type Locale = typeof locales[number];
const nav = (locale: Locale) => LANGUAGES_DATA[locale === 'ar' ? 'Arabic' : 'English'];
const images = ['client/public/game-pubg.jpg', 'client/public/game-pubg.jpg', 'client/public/game-pubg.jpg'].map(file => path.resolve(file));

const shotDir = process.env.REPORT_IMAGES_SCREENSHOTS ?? '';
if (shotDir) mkdirSync(shotDir, { recursive: true });
const shot = async (page: Page, name: string) => {
  if (shotDir) await page.screenshot({ path: path.join(shotDir, name + '.png'), animations: 'disabled' });
};

async function openAs(browser: Browser, origin: string, token: string, locale: Locale) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: locale === 'ar' ? 'ar-SA' : 'en-US' });
  await context.addInitScript(({ authToken, key, loc }) => {
    localStorage.setItem(key, authToken);
    localStorage.setItem('le3eb_locale', loc);
  }, { authToken: token, key: BUSINESS_TOKEN_KEY, loc: locale });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  await page.goto(origin);
  await expect(page.locator('html')).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
  return { context, page };
}

/** Adds three images and checks the sheet stops offering a fourth. */
async function addThreeImages(sheet: Locator, locale: Locale) {
  const copy = moderationCopy(locale);
  await expect(sheet.getByText(copy.evidenceHint, { exact: true })).toBeVisible();
  await sheet.locator('input[type="file"]').setInputFiles(images);
  await expect(sheet.getByRole('button', { name: copy.evidenceRemove(3) })).toBeVisible();
  await expect(sheet.getByText(copy.evidenceCount(3, REPORT_MAX_ATTACHMENTS), { exact: true })).toBeVisible();
  // The add tile is gone and the file picker itself is closed off.
  await expect(sheet.locator('button').filter({ hasText: copy.evidenceAdd }).or(sheet.locator(`button[aria-label="${copy.evidenceAdd}"]`))).toHaveCount(0);
  await expect(sheet.locator('input[type="file"]')).toBeDisabled();
}

/** The server refuses the images once; the sheet stays open and says why. */
async function rejectOnce(page: Page, url: RegExp, status: number, code: string) {
  await page.route(url, route => route.request().method() === 'POST'
    ? route.fulfill({ status, contentType: 'application/json', body: JSON.stringify({ error: { code, message: code } }) })
    : route.fallback(), { times: 1 });
}

test('report sheets cap images at three, explain refused images, and older four-image reports still read back in en and ar', async ({ browser }) => {
  test.setTimeout(300_000);
  const app = await isolatedApp({ client: true, startupTimeoutMs: 120_000 });
  try {
    const login = async (email: string) => {
      const res = await fetch(app.origin + '/api/auth/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: LOCAL_SEED_PASSWORD }),
      });
      expect(res.ok, email).toBe(true);
      return (await res.json()).token as string;
    };
    const author = await login('buyer1@local.le3eb.invalid');
    const reporter = await login('buyer2@local.le3eb.invalid');

    const form = new FormData();
    form.set('metadata', JSON.stringify({ clientId: randomUUID(), content: 'Report images limit check post', gameId: 'pubg' }));
    const created = await fetch(app.origin + '/api/community/posts', { method: 'POST', headers: { Authorization: 'Bearer ' + author }, body: form });
    expect(created.status).toBe(201);
    const post = await created.json() as { id: string; content: string };
    const commented = await fetch(app.origin + `/api/community/posts/${encodeURIComponent(post.id)}/comments`, {
      method: 'POST', headers: { Authorization: 'Bearer ' + author, 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientId: randomUUID(), content: 'Comment to report' }),
    });
    expect(commented.ok, 'comment ' + commented.status).toBe(true);

    for (const locale of locales) {
      const copy = moderationCopy(locale);
      const { context, page } = await openAs(browser, app.origin, reporter, locale);
      try {
        // User / companion report: the profile sheet.
        await page.getByRole('heading', { name: COMPANION, exact: true }).first().click();
        await page.getByRole('button', { name: relationshipCopy(locale).profileOptions, exact: true }).click();
        await page.getByRole('button').filter({ has: page.locator('svg.lucide-flag') }).first().click();
        const userSheet = page.getByRole('dialog', { name: sourceCopy(locale, 'Report User'), exact: true });
        await userSheet.getByRole('button', { name: sourceCopy(locale, 'Harassment/Abuse') }).click();
        await addThreeImages(userSheet, locale);
        await shot(page, `${locale}-01-user-report-three-images`);
        await rejectOnce(page, /\/api\/moderation\/reports$/, 400, 'REPORT_ATTACHMENTS_INVALID');
        await userSheet.getByRole('button', { name: copy.reportSubmit, exact: true }).click();
        await expect(userSheet.getByRole('alert')).toHaveText(copy.evidenceRejected);
        await expect(userSheet).toBeVisible();
        await shot(page, `${locale}-02-user-report-images-refused`);
        await userSheet.getByRole('button', { name: copy.reportSubmit, exact: true }).click();
        await expect(userSheet).toBeHidden();

        // Post report.
        await page.goto(app.origin);
        await page.getByRole('button', { name: nav(locale).community, exact: true }).first().click();
        await page.getByText(post.content).first().click();
        await page.getByRole('button', { name: sourceCopy(locale, 'Post options', 'خيارات المنشور'), exact: true }).click();
        await page.getByRole('button', { name: sourceCopy(locale, 'Report', 'إبلاغ'), exact: true }).click();
        const postSheet = page.locator('dialog[open]');
        await addThreeImages(postSheet, locale);
        await shot(page, `${locale}-03-post-report-three-images`);
        await rejectOnce(page, /\/report$/, 409, 'REPORT_ATTACHMENT_DUPLICATE');
        await postSheet.getByRole('button', { name: copy.reportSubmit, exact: true }).click();
        await expect(postSheet.getByRole('alert')).toHaveText(copy.evidenceRejected);
        await shot(page, `${locale}-04-post-report-images-refused`);
        await postSheet.getByRole('button', { name: copy.reportSubmit, exact: true }).click();
        await expect(page.locator('dialog[open]')).toHaveCount(0);

        // Comment report.
        await page.getByRole('button', { name: sourceCopy(locale, 'Report comment', 'إبلاغ عن تعليق'), exact: true }).first().click();
        const commentSheet = page.locator('dialog[open]');
        await addThreeImages(commentSheet, locale);
        await rejectOnce(page, /\/report$/, 403, 'REPORT_ATTACHMENT_FORBIDDEN');
        await commentSheet.getByRole('button', { name: copy.reportSubmit, exact: true }).click();
        await expect(commentSheet.getByRole('alert')).toHaveText(copy.evidenceRejected);
        await commentSheet.getByRole('button', { name: copy.reportSubmit, exact: true }).click();
        await expect(page.locator('dialog[open]')).toHaveCount(0);
      } finally {
        await context.close();
      }
    }

    // A report filed before the limit dropped holds four images: give one of the real reports a fourth.
    const state = app.state();
    const mine = state.moderationReports.filter((row: { reporterUserId: string }) => row.reporterUserId === 'local_buyer_2');
    // One report per target: the Arabic pass re-sends the same three and gets the open reports back.
    expect(mine.length).toBe(3);
    const [older, donor] = mine;
    expect(older.attachments).toHaveLength(3);
    older.attachments.push({ ...donor.attachments[0], id: 'ratt_legacy4th' });
    donor.attachments.shift();
    await app.restart({}, () => writeFile(app.root + '/backend/data/storage.json', JSON.stringify(state)));
    const reporterAfter = await login('buyer2@local.le3eb.invalid');
    const admin = await login('content-admin@local.le3eb.invalid');

    const listed = await fetch(app.origin + '/api/moderation/reports', { headers: { Authorization: 'Bearer ' + reporterAfter } });
    expect(listed.status).toBe(200);
    const rows = await listed.json() as { id: string; attachments?: { id: string }[] }[];
    const legacy = rows.find(row => row.id === older.id);
    expect(legacy?.attachments).toHaveLength(4);
    for (const attachment of legacy!.attachments!) {
      const image = await fetch(app.origin + `/api/moderation/reports/${older.id}/attachments/${attachment.id}`, { headers: { Authorization: 'Bearer ' + reporterAfter } });
      expect(image.status, attachment.id).toBe(200);
      expect(image.headers.get('content-type')).toMatch(/^image\//);
    }
    const adminList = await fetch(app.origin + '/api/admin/operations/reports?pageSize=40', { headers: { Authorization: 'Bearer ' + admin } });
    expect(adminList.status).toBe(200);
    const adminRows = (await adminList.json() as { items: { id: string; attachments?: unknown[] }[] }).items;
    expect(adminRows.find(row => row.id === older.id)?.attachments).toHaveLength(4);

    for (const locale of locales) {
      const { context, page } = await openAs(browser, app.origin, reporterAfter, locale);
      try {
        await page.getByRole('button', { name: nav(locale).me, exact: true }).first().click();
        await page.getByRole('button', { name: sourceCopy(locale, 'My reports') }).first().click();
        const dialog = page.getByRole('dialog', { name: sourceCopy(locale, 'My reports'), exact: true });
        await expect(dialog.getByRole('listitem')).toHaveCount(3);
        await shot(page, `${locale}-05-my-reports-with-older-four-image-report`);
      } finally {
        await context.close();
      }
    }

    const adminContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    try {
      await adminContext.addInitScript(token => {
        localStorage.setItem('le3eb_locale', 'en');
        localStorage.setItem('business_workbench_token', token);
        sessionStorage.setItem('business_ui_authenticated', '1');
      }, admin);
      const adminPage = await adminContext.newPage();
      await adminPage.goto(app.origin + '/admin');
      await adminPage.getByRole('button', { name: 'Report Review', exact: true }).click();
      // The report page shows the reason by its name, not its code.
      await expect(adminPage.getByText((moderationCopy('en').reportReasons as Record<string, string>)[older.reason] ?? older.reason, { exact: true }).first()).toBeVisible();
      if (shotDir) await adminPage.screenshot({ path: path.join(shotDir, 'admin-report-review.png'), animations: 'disabled' });
    } finally {
      await adminContext.close();
    }
  } finally {
    await app.stop();
  }
});
