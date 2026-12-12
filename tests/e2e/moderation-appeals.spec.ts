import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';
import { sourceCopy } from '../../client/i18n/sourceCopy';
import { ticketCopy } from '../../client/original/ticketCopy';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { isolatedApp } from '../helpers/isolatedApp';

type Locale = 'en' | 'ar' | 'tr';

const localeLabels: Record<Locale, {
  communityTab: string;
  postOptions: string;
  reportAction: string;
  addImage: string;
  submitReport: string;
  removedTitle: string;
  reasonSpam: string;
  reasonNsfw: string;
  supportNoteLabel: string;
  originalPostLabel: string;
  submitAppeal: string;
  sendAppeal: string;
  appealPending: string;
  appealRejected: string;
  messagesTab: string;
  dir: 'ltr' | 'rtl';
  browserLocale: string;
}> = {
  en: {
    communityTab: 'Community',
    postOptions: 'Post options',
    reportAction: 'Report',
    addImage: 'Add image',
    submitReport: 'Submit report',
    removedTitle: 'Removed for policy violation',
    reasonSpam: 'Spam or advertising',
    reasonNsfw: 'Explicit or inappropriate content',
    supportNoteLabel: 'Support note:',
    originalPostLabel: 'Original post',
    submitAppeal: 'Submit appeal',
    sendAppeal: 'Send appeal',
    appealPending: 'Appeal under review',
    appealRejected: 'Appeal rejected',
    messagesTab: 'Messages',
    dir: 'ltr',
    browserLocale: 'en-US',
  },
  ar: {
    communityTab: 'المجتمع',
    postOptions: 'خيارات المنشور',
    reportAction: 'إبلاغ',
    addImage: 'إضافة صورة',
    submitReport: 'إرسال البلاغ',
    removedTitle: 'تمت الإزالة لمخالفة السياسات',
    reasonSpam: 'محتوى مزعج أو إعلانات غير مصرح بها',
    reasonNsfw: 'محتوى غير لائق أو خادش للحياء',
    supportNoteLabel: 'ملاحظة الدعم:',
    originalPostLabel: 'المنشور الأصلي',
    submitAppeal: 'تقديم استئناف',
    sendAppeal: 'إرسال الاستئناف',
    appealPending: 'الاستئناف قيد المراجعة',
    appealRejected: 'تم رفض الاستئناف',
    messagesTab: 'الرسائل',
    dir: 'rtl',
    browserLocale: 'ar-SA',
  },
  tr: {
    communityTab: 'Topluluk',
    postOptions: 'Gönderi seçenekleri',
    reportAction: 'Şikâyet Et',
    addImage: 'Görsel ekle',
    submitReport: 'Şikâyeti gönder',
    removedTitle: 'Politika ihlali nedeniyle kaldırıldı',
    reasonSpam: 'Spam veya izinsiz reklam',
    reasonNsfw: 'Müstehcen veya uygunsuz içerik',
    supportNoteLabel: 'Destek notu:',
    originalPostLabel: 'Orijinal gönderi',
    submitAppeal: 'İtiraz gönder',
    sendAppeal: 'İtirazı gönder',
    appealPending: 'İtiraz inceleniyor',
    appealRejected: 'İtiraz reddedildi',
    messagesTab: 'Mesajlar',
    dir: 'ltr',
    browserLocale: 'tr-TR',
  },
};

async function openAs(
  browser: Browser,
  origin: string,
  token: string,
  locale: Locale,
) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    locale: localeLabels[locale].browserLocale,
  });
  await context.addInitScript(
    ({ authToken, storageKey, loc }) => {
      localStorage.setItem(storageKey, authToken);
      localStorage.setItem('le3eb_locale', loc);
    },
    { authToken: token, storageKey: BUSINESS_TOKEN_KEY, loc: locale },
  );
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  await page.goto(origin);
  await expect(page.locator('html')).toHaveAttribute('lang', locale);
  await expect(page.locator('html')).toHaveAttribute('dir', localeLabels[locale].dir);
  await page.getByRole('button', { name: localeLabels[locale].communityTab, exact: true }).first().click();
  return { context, page };
}


/** Opens the System tab of the notification center, where removals and appeal results arrive. */
async function openSystemNotifications(browser: Browser, origin: string, token: string, locale: Locale) {
  const opened = await openAs(browser, origin, token, locale);
  const { page } = opened;
  await page.getByRole('button', { name: localeLabels[locale].messagesTab, exact: true }).first().click();
  await page.getByRole('button', { name: sourceCopy(locale, 'Notifications') }).first().click();
  await page.getByRole('button', { name: locale === 'ar' ? 'النظام' : sourceCopy(locale, 'System'), exact: true }).first().click();
  return opened;
}

const notificationRow = (page: Page, kindTitle: string, excerpt: string) =>
  page.getByRole('button').filter({ hasText: kindTitle }).filter({ hasText: excerpt });

test('full moderation lifecycle: report with image -> takedown -> hidden from others -> author appeal -> reject & restore in en/ar/tr', async ({ browser }, info) => {
  test.setTimeout(180_000);
  const app = await isolatedApp({ client: true });
  const shotDir = process.env.MODERATION_SCREENSHOTS
    ? 'docs/testing/moderation/screenshots'
    : info.outputPath('moderation-screenshots');
  mkdirSync(shotDir, { recursive: true });
  const shot = async (page: Page, name: string) => {
    await page.screenshot({ path: path.join(shotDir, `${name}.png`), animations: 'disabled', fullPage: false });
  };

  try {
    const login = async (email: string) => {
      const res = await fetch(app.origin + '/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: LOCAL_SEED_PASSWORD }),
      });
      expect(res.ok, email).toBe(true);
      return (await res.json()).token as string;
    };

    const authorToken = await login('buyer1@local.le3eb.invalid');
    const reporterToken = await login('buyer2@local.le3eb.invalid');
    const adminToken = await login('content-admin@local.le3eb.invalid');

    const photoBytes = new Uint8Array(readFileSync('client/public/game-pubg.jpg'));
    const createPost = async (content: string, withImage = false) => {
      const form = new FormData();
      form.set('metadata', JSON.stringify({ clientId: randomUUID(), content, gameId: 'pubg' }));
      if (withImage) {
        form.append('images', new Blob([photoBytes], { type: 'image/jpeg' }), 'highlight.jpg');
      }
      const res = await fetch(app.origin + '/api/community/posts', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + authorToken },
        body: form,
      });
      expect(res.status).toBe(201);
      return res.json() as Promise<{ id: string; content: string }>;
    };

    const baselinePost = await createPost('Squad ready for evening ranked games!');
    const postToReject = await createPost('Promo shoutout check my stream link');
    const postToRestore = await createPost('Tournament highlight clip from last night', true);

    // 1. Reporter opens Post A in en, ar (RTL), and tr, uploads an evidence image, and submits report.
    const evidenceFile = path.resolve('client/public/game-pubg.jpg');
    for (const locale of ['ar', 'tr', 'en'] as const) {
      const { context, page } = await openAs(browser, app.origin, reporterToken, locale);
      try {
        await expect(page.getByText(postToRestore.content)).toBeVisible();
        await page.getByText(postToRestore.content).click();
        await page.getByRole('button', { name: localeLabels[locale].postOptions, exact: true }).click();
        await page.getByRole('button', { name: localeLabels[locale].reportAction, exact: true }).click();
        await page.locator('dialog[open] textarea').fill('Screenshot evidence attached for review.');
        await page.locator('dialog[open] input[type="file"]').setInputFiles(evidenceFile);
        await expect(page.locator('dialog[open] img')).toHaveCount(1);
        await shot(page, `report-with-image-${locale}`);
        if (locale === 'en') {
          await page.getByRole('button', { name: localeLabels[locale].submitReport, exact: true }).click();
          await expect(page.locator('dialog[open]')).toHaveCount(0);
        }
      } finally {
        await context.close();
      }
    }

    // Verify backend persisted the report with its private attachment
    const reportsRes = await fetch(app.origin + '/api/admin/operations/reports', {
      headers: { Authorization: 'Bearer ' + adminToken },
    });
    expect(reportsRes.status).toBe(200);
    const reportsBody = await reportsRes.json() as {
      items: Array<{ id: string; targetId: string; attachments?: Array<{ id: string; url: string }> }>;
    };
    const reportRow = reportsBody.items.find(item => item.targetId === postToRestore.id);
    expect(reportRow).toBeTruthy();
    expect(reportRow?.attachments).toHaveLength(1);

    // 2. Operator takes down Post A (NSFW enum + supportNote) via report resolution and Post B (SPAM enum) directly.
    const takedownA = await fetch(app.origin + `/api/admin/operations/reports/${reportRow!.id}/resolve`, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + adminToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: 'RESOLVED',
        action: 'TAKEDOWN',
        reasonCode: 'NSFW',
        supportNote: 'Pending review of uploaded media.',
        note: 'Taken down pending author appeal',
      }),
    });
    expect(takedownA.status).toBe(200);

    const takedownB = await fetch(app.origin + `/api/admin/moderation/posts/${postToReject.id}/takedown`, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + adminToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        reasonCode: 'SPAM',
        supportNote: 'External promo links are disallowed.',
      }),
    });
    expect(takedownB.status).toBe(200);

    // 3. Other user (reporter) no longer sees either taken-down post (nor original content/thumbnails/image API) in en/ar/tr.
    const otherPostDetailRes = await fetch(app.origin + `/api/community/posts/${postToRestore.id}`, {
      headers: { Authorization: 'Bearer ' + reporterToken },
    });
    expect(otherPostDetailRes.status).toBe(404);
    const otherPostImgRes = await fetch(app.origin + `/api/community/posts/${postToRestore.id}/images/0`, {
      headers: { Authorization: 'Bearer ' + reporterToken },
    });
    expect(otherPostImgRes.status).toBe(404);

    for (const locale of ['en', 'ar', 'tr'] as const) {
      const { context, page } = await openAs(browser, app.origin, reporterToken, locale);
      try {
        await expect(page.getByText(baselinePost.content)).toBeVisible();
        await expect(page.getByText(postToRestore.content)).toHaveCount(0);
        await expect(page.getByText(postToReject.content)).toHaveCount(0);
        await expect(page.getByTestId(`moderation-takedown-${postToRestore.id}`)).toHaveCount(0);
        await expect(page.getByTestId(`moderation-original-preview-${postToRestore.id}`)).toHaveCount(0);
        await shot(page, `other-user-hidden-${locale}`);
      } finally {
        await context.close();
      }
    }

    // 4. The removed posts are not in the author's feed; the author gets a System notification for each
    // (which content, why) and opening it shows the post with the appeal entry. Checked in en/ar/tr.
    const openRemovedPost = async (locale: Locale, content: string) => {
      const opened = await openSystemNotifications(browser, app.origin, authorToken, locale);
      const titles = ticketCopy[locale].systemNotificationTitles;
      const row = notificationRow(opened.page, titles.CONTENT_REMOVED, content);
      await expect(row).toHaveCount(1);
      await row.click();
      await expect(opened.page.getByTestId(/^moderation-takedown-/).first()).toBeVisible();
      return opened;
    };
    for (const locale of ['en', 'ar', 'tr'] as const) {
      const feed = await openAs(browser, app.origin, authorToken, locale);
      try {
        await expect(feed.page.getByText(baselinePost.content)).toBeVisible();
        await expect(feed.page.getByText(postToRestore.content)).toHaveCount(0);
        await expect(feed.page.getByText(postToReject.content)).toHaveCount(0);
        await expect(feed.page.getByTestId(/^moderation-takedown-/)).toHaveCount(0);
      } finally {
        await feed.context.close();
      }
      const { context, page } = await openSystemNotifications(browser, app.origin, authorToken, locale);
      try {
        const titles = ticketCopy[locale].systemNotificationTitles;
        await expect(notificationRow(page, titles.CONTENT_REMOVED, postToRestore.content)).toContainText(localeLabels[locale].reasonNsfw);
        await expect(notificationRow(page, titles.CONTENT_REMOVED, postToReject.content)).toContainText(localeLabels[locale].reasonSpam);
        await shot(page, `author-removal-notifications-${locale}`);
      } finally {
        await context.close();
      }
    }

    {
      const { context, page } = await openRemovedPost('en', postToRestore.content);
      try {
        await expect(page.getByTestId(`moderation-takedown-${postToRestore.id}`)).toContainText(localeLabels.en.removedTitle);
        await page.getByTestId(`moderation-appeal-btn-${postToRestore.id}`).click();
        await page.locator('dialog[open] textarea').fill('This is a clean tournament gameplay highlight.');
        await page.getByRole('button', { name: localeLabels.en.sendAppeal, exact: true }).click();
        await expect(page.getByTestId(`moderation-appeal-status-${postToRestore.id}`)).toContainText(localeLabels.en.appealPending);
      } finally {
        await context.close();
      }
    }

    // Capture the removed post opened from the notification: reason, support note, muted original and appeal entry in en/ar/tr
    for (const locale of ['en', 'ar', 'tr'] as const) {
      {
        const { context, page } = await openRemovedPost(locale, postToReject.content);
        try {
          await expect(page.getByTestId(`moderation-reason-${postToReject.id}`)).toContainText(localeLabels[locale].reasonSpam);
          await expect(page.getByTestId(`moderation-support-note-${postToReject.id}`)).toContainText(localeLabels[locale].supportNoteLabel);
          await expect(page.getByTestId(`moderation-original-preview-${postToReject.id}`)).toContainText(localeLabels[locale].originalPostLabel);
          await expect(page.getByTestId(`moderation-original-preview-${postToReject.id}`)).toContainText(postToReject.content);
          await expect(page.getByTestId(`moderation-takedown-${postToReject.id}`)).toContainText(localeLabels[locale].submitAppeal);
          await shot(page, `author-takedown-appeal-${locale}`);
        } finally {
          await context.close();
        }
      }
      {
        const { context, page } = await openRemovedPost(locale, postToRestore.content);
        try {
          await expect(page.getByTestId(`moderation-reason-${postToRestore.id}`)).toContainText(localeLabels[locale].reasonNsfw);
          await expect(page.getByTestId(`moderation-original-preview-${postToRestore.id}`)).toContainText(postToRestore.content);
          await expect(page.getByTestId(`moderation-original-preview-${postToRestore.id}`).locator('img')).toHaveCount(1);
          await expect(page.getByTestId(`moderation-appeal-status-${postToRestore.id}`)).toContainText(localeLabels[locale].appealPending);
        } finally {
          await context.close();
        }
      }
    }

    // Author now submits appeal for Post B as well
    {
      const { context, page } = await openRemovedPost('en', postToReject.content);
      try {
        await page.getByTestId(`moderation-appeal-btn-${postToReject.id}`).click();
        await page.locator('dialog[open] textarea').fill('Please review my stream post again.');
        await page.getByRole('button', { name: localeLabels.en.sendAppeal, exact: true }).click();
        await expect(page.getByTestId(`moderation-appeal-status-${postToReject.id}`)).toContainText(localeLabels.en.appealPending);
      } finally {
        await context.close();
      }
    }

    // 5. Operator fetches appeal queue, rejects Post B's appeal, and approves/restores Post A.
    const queueRes = await fetch(app.origin + '/api/admin/moderation/appeals?status=PENDING', {
      headers: { Authorization: 'Bearer ' + adminToken },
    });
    expect(queueRes.status).toBe(200);
    const queue = await queueRes.json() as { items: Array<{ id: string; targetId: string }> };
    const appealA = queue.items.find(item => item.targetId === postToRestore.id);
    const appealB = queue.items.find(item => item.targetId === postToReject.id);
    expect(appealA).toBeTruthy();
    expect(appealB).toBeTruthy();

    const rejectRes = await fetch(app.origin + `/api/admin/moderation/appeals/${appealB!.id}/decision`, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + adminToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        decision: 'REJECT',
        note: 'External promotional links remain disallowed.',
      }),
    });
    expect(rejectRes.status).toBe(200);

    // The rejection arrives in the notification center; opening it shows the rejected status and review note in en/ar/tr
    for (const locale of ['en', 'ar', 'tr'] as const) {
      const { context, page } = await openSystemNotifications(browser, app.origin, authorToken, locale);
      try {
        const row = notificationRow(page, ticketCopy[locale].systemNotificationTitles.APPEAL_REJECTED, postToReject.content);
        await expect(row).toHaveCount(1);
        await shot(page, `author-rejected-notification-${locale}`);
        await row.click();
        await expect(page.getByTestId(`moderation-appeal-status-${postToReject.id}`)).toContainText(localeLabels[locale].appealRejected);
        await expect(page.getByTestId(`moderation-appeal-note-${postToReject.id}`)).toContainText(localeLabels[locale].supportNoteLabel);
        await expect(page.getByTestId(`moderation-appeal-note-${postToReject.id}`)).toContainText('External promotional links remain disallowed.');
        await expect(page.getByTestId(`moderation-original-preview-${postToReject.id}`)).toContainText(postToReject.content);
        await shot(page, `author-rejected-${locale}`);
      } finally {
        await context.close();
      }
    }

    // Approve & restore Post A
    const approveRes = await fetch(app.origin + `/api/admin/moderation/appeals/${appealA!.id}/decision`, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + adminToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        decision: 'APPROVE_RESTORE',
        note: 'Gameplay clip confirmed compliant.',
      }),
    });
    expect(approveRes.status).toBe(200);

    // 6. Post A is visible again to other user (and Post B remains hidden), and the author sees it normally plus an approval notification in en/ar/tr.
    for (const locale of ['en', 'ar', 'tr'] as const) {
      const other = await openAs(browser, app.origin, reporterToken, locale);
      try {
        await expect(other.page.getByText(postToRestore.content)).toBeVisible();
        await expect(other.page.getByText(postToReject.content)).toHaveCount(0);
      } finally {
        await other.context.close();
      }

      const author = await openAs(browser, app.origin, authorToken, locale);
      try {
        // The restored post shows normally, with no "appeal approved" badge.
        await expect(author.page.getByText(postToRestore.content)).toBeVisible();
        await expect(author.page.getByTestId(`moderation-restored-${postToRestore.id}`)).toHaveCount(0);
        await expect(author.page.getByTestId(/^moderation-takedown-/)).toHaveCount(0);
        await author.page.locator('article').filter({ hasText: postToRestore.content }).first().scrollIntoViewIfNeeded();
        await shot(author.page, `restored-visible-${locale}`);
      } finally {
        await author.context.close();
      }

      const notices = await openSystemNotifications(browser, app.origin, authorToken, locale);
      try {
        const row = notificationRow(notices.page, ticketCopy[locale].systemNotificationTitles.APPEAL_APPROVED, postToRestore.content);
        await expect(row).toHaveCount(1);
        await row.click();
        await expect(notices.page.getByText(postToRestore.content).first()).toBeVisible();
        await expect(notices.page.getByTestId(`moderation-takedown-${postToRestore.id}`)).toHaveCount(0);
      } finally {
        await notices.context.close();
      }
    }
  } finally {
    await app.stop();
  }
});
