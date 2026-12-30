import path from 'node:path';
import { expect as baseExpect, test, type Browser, type Page } from '@playwright/test';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { isolatedApp } from '../helpers/isolatedApp';

// The page polls a disposable server that shares the runner with the browser.
const expect = baseExpect.configure({ timeout: 15_000 });
const copy = {
  en: { me: 'Me', history: 'Purchase History', playerCenter: 'Player Center', customerOrders: 'Customer Orders', done: 'Service Completed', confirm: 'Confirm',
    rate: 'Rate this service', skip: 'Skip', submit: 'Submit Review', feedback: 'Your feedback', review: 'Review', four: '4 out of 5' },
  ar: { me: 'أنا', history: 'سجل المشتريات', playerCenter: 'مركز اللاعب', customerOrders: 'طلبات العملاء', done: 'اكتملت الخدمة', confirm: 'تأكيد',
    rate: 'تقييم الخدمة', skip: 'تخطّي', submit: 'إرسال التقييم', feedback: 'تعليقك', review: 'التقييم', four: '4 من 5' },
  tr: { me: 'Profilim', history: 'Satın Alma Geçmişi', playerCenter: 'Oyuncu Merkezi', customerOrders: 'Müşteri Siparişleri', done: 'Hizmet Tamamlandı', confirm: 'Onayla',
    rate: 'Bu hizmeti değerlendir', skip: 'Atla', submit: 'Değerlendirmeyi Gönder', feedback: 'Görüşünüz', review: 'Değerlendirme', four: '5 üzerinden 4' },
} as const;

test('a buyer who skipped the review can leave it later from the completed order', async ({ page, browser }, info) => {
  test.setTimeout(300_000);
  const app = await isolatedApp({ client: true, startupTimeoutMs: 90_000 });
  const evidence = process.env.QA_CAPTURE ? path.resolve('qa-artifacts/order-review-later') : info.outputPath('evidence');
  const contexts: Awaited<ReturnType<Browser['newContext']>>[] = [];
  try {
    async function headersFor(email: string) {
      const login = await page.request.post(app.origin + '/api/auth/login', { data: { email, password: LOCAL_SEED_PASSWORD } });
      expect(login.ok()).toBeTruthy();
      return { Authorization: 'Bearer ' + (await login.json()).token };
    }
    const buyer = await headersFor('buyer1@local.le3eb.invalid');
    const player = await headersFor('pubg@local.le3eb.invalid');
    const post = async (url: string, headers: Record<string, string>, data?: unknown) => {
      const response = await page.request.post(app.origin + url, { headers, data });
      expect(response.ok(), url).toBeTruthy();
      return response.json();
    };
    const policy = await (await page.request.get(app.origin + '/api/money/policy')).json();
    const recharge = await post('/api/recharge/create', buyer, { packageId: 'usd_1', paymentMethod: 'GOOGLE_PAY', policyId: policy.policyId });
    await post('/api/recharge/verify', buyer, { orderId: recharge.id, transactionId: 'order-review-later', receipt: 'sandbox-ok', status: 'SUCCESS' });

    const proof = await page.goto(app.origin).then(() => page.screenshot({ type: 'png' }));
    /** An order whose completion screenshot is in; `completed` also has the buyer confirm it, with no review. */
    async function order(completed: boolean) {
      const { id } = await post('/api/orders', buyer, { companionId: 'local_cp_pubg', quantity: 1 });
      for (const [action, headers] of [['accept', player], ['start', player], ['start', buyer]] as const) await post(`/api/orders/${id}/${action}`, headers);
      const submitted = await page.request.post(`${app.origin}/api/orders/${id}/submit-completion`, {
        headers: { ...player, 'Content-Type': 'image/png' }, data: proof,
      });
      expect(submitted.ok()).toBeTruthy();
      if (completed) await post(`/api/orders/${id}/complete`, buyer, { proofId: (await submitted.json()).completionProof.id });
      return id as string;
    }
    const reviewsOf = async (id: string) => (await (await page.request.get(app.origin + '/api/reviews', { headers: buyer })).json())
      .filter((review: { orderId: string }) => review.orderId === id);

    async function tab(headers: { Authorization: string }, locale: keyof typeof copy) {
      const context = await browser.newContext({ viewport: { width: 375, height: 812 } });
      contexts.push(context);
      await context.addInitScript(({ token, storageKey, locale }) => {
        localStorage.setItem(storageKey, token);
        localStorage.setItem('le3eb_locale', locale);
      }, { token: headers.Authorization.slice('Bearer '.length), storageKey: BUSINESS_TOKEN_KEY, locale });
      const tabPage = await context.newPage();
      // A click that cannot land fails here, not at the end of the whole test.
      tabPage.setDefaultTimeout(15_000);
      await tabPage.goto(app.origin);
      return tabPage;
    }
    async function shot(target: Page, name: string) {
      // A phone-width page never scrolls sideways, in either direction.
      expect(await target.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      await target.screenshot({ path: path.join(evidence, name + '.png'), animations: 'disabled' });
    }
    // The sheet slides in on a JS spring, which Playwright's `animations: 'disabled'` does not stop.
    const settled = (target: Page, name: string) => expect.poll(async () => {
      const box = await target.getByRole('dialog', { name, exact: true }).boundingBox();
      return box ? Math.round(812 - box.y - box.height) : -1;
    }).toBe(0);
    /** Me > Purchase History > the newest order. */
    async function openNewest(target: Page, locale: keyof typeof copy, id: string) {
      await target.getByRole('button', { name: copy[locale].me, exact: true }).click();
      await target.getByRole('button', { name: copy[locale].history, exact: true }).click();
      await target.locator('article').first().getByRole('button').click();
      await expect(target.locator('dl > div').first().locator('dd')).toHaveText(id);
    }

    for (const locale of ['en', 'ar', 'tr'] as const) {
      const text = copy[locale];
      // English confirms completion on screen and skips the review; the others open an order completed earlier.
      const id = await order(locale !== 'en');
      const buyerPage = await tab(buyer, locale);
      await openNewest(buyerPage, locale, id);
      const entry = buyerPage.getByRole('button', { name: text.rate, exact: true });
      const sheet = buyerPage.getByRole('dialog', { name: text.rate, exact: true });
      if (locale === 'en') {
        await expect(entry).toHaveCount(0);
        await buyerPage.getByRole('button', { name: text.done, exact: true }).click();
        await buyerPage.getByRole('dialog').getByRole('button', { name: text.confirm, exact: true }).click();
        await expect(sheet).toBeVisible();
        await sheet.getByRole('button', { name: text.skip, exact: true }).click();
        await expect(sheet).toBeHidden();
        expect(await reviewsOf(id)).toHaveLength(0);
      }
      // The completed order offers the review, pinned to the bottom like the other order actions.
      await expect(entry).toBeInViewport();
      await expect(buyerPage.getByRole('heading', { name: text.review, exact: true })).toHaveCount(0);
      expect(await buyerPage.evaluate(() => document.documentElement.dir)).toBe(locale === 'ar' ? 'rtl' : 'ltr');
      await shot(buyerPage, 'order-completed-unrated-' + locale);

      await entry.click();
      await expect(sheet).toBeVisible();
      await settled(buyerPage, text.rate);
      // The fourth star: the radio itself is visually hidden, its star is what a finger taps.
      const four = sheet.getByRole('radio', { name: text.four, exact: true });
      await sheet.locator('label').filter({ has: buyerPage.getByRole('radio', { name: text.four, exact: true }) }).click();
      await expect(four).toBeChecked();
      const feedback = 'Friendly and on time ' + locale;
      await sheet.getByLabel(text.feedback, { exact: true }).fill(feedback);
      await settled(buyerPage, text.rate);
      await shot(buyerPage, 'review-sheet-' + locale);
      await sheet.getByRole('button', { name: text.submit, exact: true }).click();
      await expect(sheet).toBeHidden();

      // The review is saved once, shows on the order, and the entry is gone.
      await expect(buyerPage.getByText(feedback, { exact: true })).toBeVisible();
      await expect(buyerPage.getByRole('heading', { name: text.review, exact: true })).toBeVisible();
      await expect(entry).toHaveCount(0);
      expect(await reviewsOf(id)).toMatchObject([{ orderId: id, rating: 4, content: feedback }]);
      await buyerPage.getByText(feedback, { exact: true }).scrollIntoViewIfNeeded();
      await shot(buyerPage, 'order-completed-rated-' + locale);

      // Opening the order again still shows the review and no entry.
      await buyerPage.goto(app.origin);
      await openNewest(buyerPage, locale, id);
      await expect(buyerPage.getByText(feedback, { exact: true })).toBeVisible();
      await expect(entry).toHaveCount(0);
      await buyerPage.context().close();
    }

    // The companion never gets the entry on a customer's completed, unreviewed order.
    const unrated = await order(true);
    const playerPage = await tab(player, 'en');
    await playerPage.getByRole('button', { name: copy.en.me, exact: true }).click();
    await playerPage.getByRole('button', { name: copy.en.playerCenter, exact: true }).click();
    await playerPage.getByRole('button', { name: copy.en.customerOrders, exact: true }).click();
    await playerPage.locator('article').first().getByRole('button').first().click();
    await expect(playerPage.locator('dl > div').first().locator('dd')).toHaveText(unrated);
    await expect(playerPage.locator('dl > div')).toHaveCount(8);
    await expect(playerPage.getByRole('button', { name: copy.en.rate, exact: true })).toHaveCount(0);
  } finally {
    await Promise.all(contexts.map(context => context.close().catch(() => {})));
    await app.stop();
  }
});
