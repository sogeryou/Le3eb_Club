import { expect, test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { deflateSync } from 'node:zlib';
import { isolatedApp } from '../helpers/isolatedApp';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';
import { ticketCopy } from '../../client/original/ticketCopy';

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBytes = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBytes, data])), 0);
  return Buffer.concat([len, typeBytes, data, crc]);
}

function makeTestPng(width: number, height: number, rgb: [number, number, number]): Buffer {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 3 + 1);
    raw[rowStart] = 0;
    for (let x = 0; x < width; x++) {
      const px = rowStart + 1 + x * 3;
      const border = x < 8 || y < 8 || x >= width - 8 || y >= height - 8;
      raw[px] = border ? 255 : Math.min(255, rgb[0] + Math.floor((x / width) * 40));
      raw[px + 1] = border ? 255 : Math.min(255, rgb[1] + Math.floor((y / height) * 40));
      raw[px + 2] = border ? 255 : rgb[2];
    }
  }
  const idat = deflateSync(raw);
  return Buffer.concat([signature, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

const localePlans = [
  {
    locale: 'en' as const,
    email: 'buyer1@local.le3eb.invalid',
    navMe: 'Me',
    navMessages: 'Messages',
    menuFeedback: 'Feedback',
    notifButton: 'Notifications',
    systemTab: 'System',
    issueText: 'My 100-coin top-up succeeded on receipt #TX-8841 but the balance did not update.',
    adminReply: 'We located receipt #TX-8841 and are verifying the settlement with our billing team.',
    followUpText: 'Thank you! Attaching my payment confirmation screen for faster verification.',
    resolveNote: 'Verification complete. Your coins are now credited to your wallet.',
  },
  {
    locale: 'ar' as const,
    email: 'buyer2@local.le3eb.invalid',
    navMe: 'أنا',
    navMessages: 'الرسائل',
    menuFeedback: 'الملاحظات',
    notifButton: 'الإشعارات',
    systemTab: 'النظام',
    issueText: 'تمت عملية الشحن بنجاح برقم الإيصال #TX-9021 لكن رصيد العملات لم يظهر بعد.',
    adminReply: 'لقد عثرنا على الإيصال #TX-9021 ويجري الآن التحقق من المعاملة مع فريق الفوترة.',
    followUpText: 'شكرًا لكم، أرفقت لقطة شاشة لتأكيد الدفع لتسريع المراجعة.',
    resolveNote: 'تم التحقق بنجاح وإضافة العملات إلى محفظتك.',
  },
  {
    locale: 'tr' as const,
    email: 'pubg@local.le3eb.invalid',
    navMe: 'Profilim',
    navMessages: 'Mesajlar',
    menuFeedback: 'Geri Bildirim',
    notifButton: 'Bildirimler',
    systemTab: 'Sistem',
    issueText: '#TX-7712 numaralı yükleme makbuzum onaylandı ancak jeton bakiyem henüz güncellenmedi.',
    adminReply: '#TX-7712 numaralı makbuzu bulduk; ödeme ekibimizle doğrulama yapıyoruz.',
    followUpText: 'Teşekkürler! Hızlı doğrulama için ödeme onay ekranını da ekledim.',
    resolveNote: 'Doğrulama tamamlandı. Jetonlarınız cüzdanınıza tanımlandı.',
  },
];

test('full trilingual support ticket loop with image attachments, notifications, follow-up, and resolution', async ({ browser }, info) => {
  test.setTimeout(240000);
  const app = await isolatedApp({ client: true, startupTimeoutMs: 45000 });
  const screenshotsDir = process.env.TICKETS_CAPTURE_EVIDENCE
    ? path.join(process.cwd(), 'docs/testing/tickets/screenshots')
    : info.outputPath('tickets');
  mkdirSync(screenshotsDir, { recursive: true });

  const initialPng = makeTestPng(240, 140, [110, 50, 210]);
  const followUpPng = makeTestPng(240, 140, [30, 140, 165]);
  const api = await browser.newContext();

  try {
    const login = async (email: string) => {
      const result = await api.request.post(`${app.origin}/api/auth/login`, {
        data: { email, password: LOCAL_SEED_PASSWORD },
      });
      expect(result.ok()).toBe(true);
      return (await result.json()).token as string;
    };

    const adminToken = await login('admin@local.le3eb.invalid');

    for (const plan of localePlans) {
      const c = ticketCopy[plan.locale];
      const userToken = await login(plan.email);
      const context = await browser.newContext({ viewport: { width: 390, height: 844 } });

      try {
        await context.addInitScript(({ key, token, lang }) => {
          localStorage.setItem(key, token);
          localStorage.setItem('le3eb_locale', lang);
        }, { key: BUSINESS_TOKEN_KEY, token: userToken, lang: plan.locale });

        const page = await context.newPage();
        await page.goto(app.origin);
        await expect(page.locator('html')).toHaveAttribute('dir', plan.locale === 'ar' ? 'rtl' : 'ltr');

        // 1. Navigate to Me -> Feedback -> Submit with screenshot
        await page.getByRole('button', { name: plan.navMe, exact: true }).click();
        await page.getByRole('button', { name: plan.menuFeedback, exact: true }).click();
        await expect(page.getByRole('heading', { name: c.pageTitle })).toBeVisible();

        await page.getByRole('button', { name: c.categories.RECHARGE, exact: true }).click();
        await page.getByLabel(c.descriptionLabel).fill(plan.issueText);
        await page.getByLabel(c.screenshotsLabel).setInputFiles({
          name: `receipt-${plan.locale}.png`,
          mimeType: 'image/png',
          buffer: initialPng,
        });
        await expect(page.getByRole('button', { name: c.removeImage })).toBeVisible();
        await page.evaluate(() => window.scrollTo(0, 0));
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        await page.screenshot({ path: path.join(screenshotsDir, `submit-${plan.locale}.png`), fullPage: true });

        await page.getByRole('button', { name: c.submitButton, exact: true }).click();

        // 2. Lands on My Feedback list with Open status & image count
        await expect(page.getByRole('tab', { name: new RegExp(c.myTicketsTab) })).toHaveAttribute('aria-selected', 'true');
        await expect(page.getByText(plan.issueText)).toBeVisible();
        await expect(page.getByText(c.statuses.OPEN, { exact: true })).toBeVisible();
        // Flat row: category, one-line summary, status and time only (no reply/image counters).
        const ticketRow = page.getByRole('region', { name: c.myTicketsTab }).getByRole('button').filter({ hasText: plan.issueText });
        await expect(ticketRow).toContainText(c.categories.RECHARGE);
        await expect(ticketRow).toContainText(c.statuses.OPEN);
        await expect(ticketRow).not.toContainText(/\d+ (reply|replies|image|images)\b|ردود|صورة|yanıt|görsel/);
        await expect(page.locator('div[role="status"].fixed')).toHaveCount(0, { timeout: 6000 });
        await page.evaluate(() => window.scrollTo(0, 0));
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        await page.screenshot({ path: path.join(screenshotsDir, `my-feedback-${plan.locale}.png`), fullPage: true });

        // Fetch ticket ID via user API
        const listRes = await api.request.get(`${app.origin}/api/tickets`, {
          headers: { Authorization: `Bearer ${userToken}` },
        });
        expect(listRes.ok()).toBe(true);
        const userTickets = (await listRes.json()) as Array<{ id: string }>;
        expect(userTickets.length).toBe(1);
        const ticketId = userTickets[0].id;

        // 3. Support replies via admin API
        const replyRes = await api.request.post(`${app.origin}/api/admin/tickets/${ticketId}/reply`, {
          headers: { Authorization: `Bearer ${adminToken}` },
          data: { body: plan.adminReply },
        });
        expect(replyRes.status()).toBe(201);

        // 4. User checks Notifications -> System tab, sees support reply notification, and opens ticket
        await page.goto(app.origin);
        await page.getByRole('button', { name: plan.navMessages, exact: true }).click();
        await page.getByRole('button', { name: plan.notifButton, exact: true }).click();
        await page.getByRole('button', { name: plan.systemTab, exact: true }).click();

        const notifBtn = page.getByRole('button', { name: new RegExp(c.systemNotificationTitles.TICKET_REPLY) }).first();
        await expect(notifBtn).toBeVisible();
        await expect(notifBtn).toContainText(plan.adminReply);
        // No category tag and no "tap to view" hint; the whole row opens the ticket.
        await expect(notifBtn).not.toContainText(c.categories.RECHARGE);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        await page.screenshot({ path: path.join(screenshotsDir, `notifications-${plan.locale}.png`), fullPage: true });

        // 5. Clicking notification opens ticket detail with support reply & private attachment loaded
        await notifBtn.click();
        await expect(page.getByRole('heading', { name: c.detailTitle })).toBeVisible();
        await expect(page.getByText(plan.adminReply)).toBeVisible();
        await expect(page.getByText(c.supportBadge, { exact: true }).first()).toBeVisible();
        await expect(page.getByText(c.statuses.ASSIGNED, { exact: true })).toBeVisible();

        // Confirm initial attached image actually loaded via authenticated blob fetch
        const firstAttachment = page.locator('img[alt*="receipt"]').first();
        await expect(firstAttachment).toBeVisible();
        await expect.poll(async () => firstAttachment.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);

        // 6. User posts follow-up reply with another screenshot
        await page.getByLabel(c.replyLabel).fill(plan.followUpText);
        await page.getByRole('region', { name: c.detailTitle }).getByLabel(c.attachImage).setInputFiles({
          name: `followup-${plan.locale}.png`,
          mimeType: 'image/png',
          buffer: followUpPng,
        });
        await page.getByRole('button', { name: c.sendReply, exact: true }).click();
        await expect(page.getByText(plan.followUpText)).toBeVisible();
        await expect(page.getByText(c.youBadge, { exact: true })).toHaveCount(2);
        const followUpAttachment = page.locator('img[alt*="followup"]').first();
        await expect(followUpAttachment).toBeVisible();
        await expect.poll(async () => followUpAttachment.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
        await expect(page.locator('div[role="status"].fixed')).toHaveCount(0, { timeout: 6000 });
        await page.evaluate(() => window.scrollTo(0, 0));
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        await page.screenshot({ path: path.join(screenshotsDir, `detail-reply-${plan.locale}.png`), fullPage: true });

        // 7. Support resolves ticket via admin API -> user sees Resolved status, resolution note, and locked reply box
        const resolveRes = await api.request.post(`${app.origin}/api/admin/tickets/${ticketId}/resolve`, {
          headers: { Authorization: `Bearer ${adminToken}` },
          data: { note: plan.resolveNote },
        });
        expect(resolveRes.status()).toBe(200);

        await page.getByRole('button', { name: c.refresh, exact: true }).click();
        await expect(page.getByText(c.statuses.RESOLVED, { exact: true })).toBeVisible();
        await expect(page.getByText(plan.resolveNote)).toBeVisible();
        await expect(page.getByText(c.resolvedTitle)).toBeVisible();
        await expect(page.getByRole('button', { name: c.resubmit, exact: true })).toBeVisible();
        await expect(page.getByLabel(c.replyLabel)).toHaveCount(0);
        await page.evaluate(() => window.scrollTo(0, 0));
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        await page.screenshot({ path: path.join(screenshotsDir, `detail-resolved-${plan.locale}.png`), fullPage: true });
      } finally {
        await context.close();
      }
    }
  } finally {
    await api.close();
    await app.stop();
  }
});
