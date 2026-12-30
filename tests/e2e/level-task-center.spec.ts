import path from 'node:path';
import { expect as baseExpect, test, type Browser, type Page } from '@playwright/test';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { isolatedApp } from '../helpers/isolatedApp';

const expect = baseExpect.configure({ timeout: 15_000 });
const copy = {
  en: { me: 'Me', playerCenter: 'Player Center', playerLevel: 'Player Level', myLevel: 'My Level', benefits: 'Level Benefits', tasks: 'Task Center',
    first: 'Updates after the first settlement', service: 'Service Tasks', newUsers: 'New Users', find: 'Find New Users to Greet →',
    loading: 'Loading…', failed: 'Could not load your level.', retry: 'Try again', scoreRules: 'Score Rules', estimate: 'Estimated Next Week',
    progress: { login: '1 / 5 days', post: '0 / 3 days', greet: '1 / 10 users', reply: /%\s*\/\s*90%|No incoming messages this week/, accept: 'No incoming orders this week',
      new_users: '0 / 10 users', repeat_users: '0 / 20 users', rating: '0 / 150 stars', revenue: '0 diamonds' },
    gift: /Gift Revenue/, inactivity: 'Each week in a row without a completed order takes points off, 200 pts a week at most.', floor: 'Your score never goes below 0.',
    suspended: /suspend|Disqualif/i, acceptRules: 'Acceptance Rate (5min) rules', noOrders: /A week with no incoming orders gives 0 pts/ },
  ar: { me: 'أنا', playerCenter: 'مركز اللاعب', playerLevel: 'مستوى اللاعب', myLevel: 'مستواي', benefits: 'مزايا المستوى', tasks: 'مركز المهام',
    first: 'يُحدَّث بعد أول تسوية أسبوعية', service: 'مهام الخدمة', newUsers: 'مستخدمون جدد', find: 'ابحث عن مستخدمين جدد للترحيب بهم ←',
    loading: 'جارٍ التحميل…', failed: 'تعذر تحميل مستواك.', retry: 'حاول مجددًا', scoreRules: 'قواعد النقاط', estimate: 'تقدير الأسبوع القادم',
    progress: { login: '1 / 5 أيام', post: '0 / 3 أيام', greet: '1 / 10 مستخدمين', reply: /%|لا رسائل واردة هذا الأسبوع/, accept: 'لا طلبات واردة هذا الأسبوع',
      new_users: '0 / 10 مستخدمين', repeat_users: '0 / 20 مستخدمين', rating: '0 / 150 نجوم', revenue: '0 ماسات' },
    gift: /إيرادات الهدايا/, inactivity: 'كل أسبوع متتالٍ بلا طلب مكتمل يخصم نقاطًا، بحد أقصى 200 نقطة في الأسبوع.', floor: 'لا تنخفض نقاطك عن 0 أبدًا.',
    suspended: /فقدان الأهلية|سيُعلَّق/, acceptRules: 'قواعد معدل القبول (5 دقائق)', noOrders: /الأسبوع الذي لا تصلك فيه طلبات يمنح 0 نقطة/ },
  tr: { me: 'Profilim', playerCenter: 'Oyuncu Merkezi', playerLevel: 'Oyuncu Seviyesi', myLevel: 'Seviyem', benefits: 'Seviye Avantajları', tasks: 'Görev Merkezi',
    first: 'İlk haftalık hesaplamadan sonra güncellenir', service: 'Hizmet Görevleri', newUsers: 'Yeni Kullanıcılar', find: /Selamla/,
    loading: 'Yükleniyor…', failed: 'Seviyeniz yüklenemedi.', retry: 'Tekrar dene', scoreRules: 'Puan Kuralları', estimate: 'Gelecek Hafta Tahmini',
    progress: { login: '1 / 5 gün', post: '0 / 3 gün', greet: '1 / 10 kullanıcı', reply: /%|Bu hafta gelen mesaj yok/, accept: 'Bu hafta gelen sipariş yok',
      new_users: '0 / 10 kullanıcı', repeat_users: '0 / 20 kullanıcı', rating: '0 / 150 yıldız', revenue: '0 elmas' },
    gift: /Hediye Geliri/, inactivity: 'Tamamlanan siparişsiz geçen art arda her hafta puan düşürür; haftada en fazla 200 puan.', floor: "Puanınız hiçbir zaman 0'ın altına düşmez.",
    suspended: /askıya/i, acceptRules: 'Kabul Oranı (5 dk) kuralları', noOrders: /Hiç sipariş gelmeyen hafta 0 puan verir/ },
} as const;
const levelPath = '**/api/companions/me/level';

test('level, benefits and task pages show the companion\'s real numbers in three languages', async ({ page, browser }, info) => {
  test.setTimeout(420_000);
  const app = await isolatedApp({ client: true, startupTimeoutMs: 90_000 });
  const evidence = process.env.QA_CAPTURE ? path.resolve('qa-artifacts/level-task-center') : info.outputPath('evidence');
  const contexts: Awaited<ReturnType<Browser['newContext']>>[] = [];
  try {
    const login = async (email: string, password = LOCAL_SEED_PASSWORD) => {
      const result = await page.request.post(app.origin + '/api/auth/login', { data: { email, password } });
      expect(result.ok(), email).toBeTruthy();
      return { Authorization: 'Bearer ' + (await result.json()).token };
    };
    const companion = await login('pubg@local.le3eb.invalid');
    const buyer = await login('buyer1@local.le3eb.invalid');
    const post = async (url: string, headers: Record<string, string>, data?: unknown) => {
      const response = await page.request.post(app.origin + url, { headers, data });
      expect(response.ok(), url + ' ' + response.status()).toBeTruthy();
      return response.json();
    };
    async function tab(headers: { Authorization: string }, locale: keyof typeof copy) {
      const context = await browser.newContext({ viewport: { width: 375, height: 812 } });
      contexts.push(context);
      await context.addInitScript(({ token, storageKey, locale }) => {
        localStorage.setItem(storageKey, token);
        localStorage.setItem('le3eb_locale', locale);
      }, { token: headers.Authorization.slice('Bearer '.length), storageKey: BUSINESS_TOKEN_KEY, locale });
      const tabPage = await context.newPage();
      tabPage.setDefaultTimeout(15_000);
      await tabPage.goto(app.origin);
      return tabPage;
    }
    async function shot(target: Page, name: string) {
      await target.evaluate(() => window.scrollTo(0, 0));
      // A phone-width page never scrolls sideways, in either direction.
      expect(await target.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      await target.screenshot({ path: path.join(evidence, name + '.png'), animations: 'disabled', fullPage: true });
    }
    /** No page of these three stands in for a missing number with a dash. */
    const noDash = (target: Page) => expect(target.getByText('—', { exact: true })).toHaveCount(0);
    const progress = (target: Page, id: string) => target.locator(`[data-task="${id}"] [data-progress]`);

    // A buyer has no level: no entry on the Me page and nothing from the server.
    const buyerPage = await tab(buyer, 'en');
    await buyerPage.getByRole('button', { name: 'Me', exact: true }).click();
    await expect(buyerPage.getByRole('button', { name: 'Settings', exact: true })).toBeVisible();
    await expect(buyerPage.getByRole('button', { name: 'Player Center' })).toHaveCount(0);
    for (const url of ['/api/companions/me/level', '/api/companions/me/tasks', '/api/companions/local_cp_pubg/level']) {
      expect((await page.request.get(app.origin + url, { headers: buyer })).status(), url).toBe(403);
    }
    await buyerPage.context().close();

    // One new user answers the companion's greeting: that is one counted greeting this week.
    const fresh = { email: `level-newcomer-${Date.now()}@local.invalid`, password: 'local-level-test-only' };
    expect((await page.request.post(app.origin + '/api/auth/register', { data: { nationality: 'SA', username: 'Level Newcomer', ...fresh } })).status()).toBe(201);
    const newcomer = await login(fresh.email, fresh.password);
    const list = await (await page.request.get(app.origin + '/api/greetings/new-users', { headers: companion })).json();
    const target = list.users.find((user: { name: string }) => user.name === 'Level Newcomer');
    const greeting = await post('/api/greetings', companion, { userId: target.id, textId: 'welcome' });
    const before = await (await page.request.get(app.origin + '/api/companions/me/tasks', { headers: companion })).json();
    expect(before.tasks.find((task: { id: string }) => task.id === 'greet')).toMatchObject({ currentValue: 0, earnedPts: 0 });
    await post(`/api/conversations/${greeting.conversationId}/messages`, newcomer, { content: 'Hello!' });

    for (const locale of ['en', 'ar', 'tr'] as const) {
      const text = copy[locale];
      const tabPage = await tab(companion, locale);
      await tabPage.getByRole('button', { name: text.me, exact: true }).click();
      await tabPage.getByRole('button', { name: text.playerCenter }).click();
      // Player Center: no level yet, said in words.
      const card = tabPage.getByRole('button', { name: text.playerLevel });
      await expect(card.getByText(text.first)).toBeVisible();
      await noDash(tabPage);
      await shot(tabPage, `player-center-${locale}`);

      // My Level. The first read fails: a message and a retry, then the page.
      let fail = true;
      await tabPage.route(levelPath, route => fail ? route.abort() : route.continue());
      await card.click();
      await expect(tabPage.getByRole('heading', { name: text.myLevel, exact: true })).toBeVisible();
      await expect(tabPage.getByRole('alert')).toContainText(text.failed);
      await shot(tabPage, `my-level-failed-${locale}`);
      fail = false;
      await tabPage.getByRole('button', { name: text.retry, exact: true }).click();
      await expect(tabPage.getByText(text.first).first()).toBeVisible();
      await expect(tabPage.getByRole('alert')).toHaveCount(0);
      expect(await tabPage.evaluate(() => document.documentElement.dir)).toBe(locale === 'ar' ? 'rtl' : 'ltr');
      await noDash(tabPage);
      await shot(tabPage, `my-level-${locale}`);

      // Score rules: the deduction is capped, the score has a floor, and nothing about suspension.
      await tabPage.getByRole('button', { name: text.estimate }).click();
      const rules = tabPage.getByRole('dialog', { name: text.scoreRules, exact: true });
      await expect(rules.getByText(text.inactivity, { exact: true })).toBeVisible();
      await expect(rules.getByText(text.floor, { exact: true })).toBeVisible();
      await expect(rules.getByText('-200')).toBeVisible();
      await expect(rules.getByText(text.suspended)).toHaveCount(0);
      await tabPage.waitForTimeout(400);
      await shot(tabPage, `score-rules-${locale}`);
      await rules.getByRole('button').first().click();
      await expect(rules).toHaveCount(0);

      // Level Benefits: the table carries the exposure of every level.
      await tabPage.getByRole('button', { name: text.benefits, exact: true }).click();
      await expect(tabPage.getByRole('heading', { name: text.benefits, exact: true })).toBeVisible();
      await expect(tabPage.getByRole('row')).toHaveCount(7);
      await expect(tabPage.getByRole('row').nth(1)).toContainText('×1.00');
      await expect(tabPage.getByRole('row').nth(6)).toContainText('×1.35');
      await expect(tabPage.getByText(text.first).first()).toBeVisible();
      await noDash(tabPage);
      await shot(tabPage, `level-benefits-${locale}`);
      await tabPage.getByRole('button', { name: /Back|رجوع|Geri/ }).first().click();

      // Task Center: targets, not point caps, after the slash; points never above the cap.
      await tabPage.getByRole('button', { name: text.tasks, exact: true }).click();
      await expect(tabPage.getByRole('heading', { name: text.tasks, exact: true })).toBeVisible();
      for (const id of ['login', 'post', 'greet', 'reply', 'accept'] as const) await expect(progress(tabPage, id)).toHaveText(text.progress[id]);
      await expect(tabPage.locator('[data-task="greet"]')).toContainText('+5');
      await expect(tabPage.locator('[data-task="login"]')).toContainText('+3');
      await noDash(tabPage);
      await shot(tabPage, `tasks-activity-${locale}`);
      await tabPage.getByRole('button', { name: text.acceptRules }).click();
      await expect(tabPage.getByRole('dialog').getByText(text.noOrders)).toBeVisible();
      await tabPage.getByRole('dialog').getByRole('button').click();
      await tabPage.getByRole('button', { name: text.service, exact: true }).click();
      for (const id of ['new_users', 'repeat_users', 'rating', 'revenue'] as const) await expect(progress(tabPage, id)).toHaveText(text.progress[id]);
      await expect(tabPage.locator('[data-task]')).toHaveCount(4);
      await expect(tabPage.getByText(text.gift)).toHaveCount(0);
      await expect(tabPage.getByText('∞')).toHaveCount(0);
      await noDash(tabPage);
      // The underline slides to the selected tab; capture once it rests there.
      await expect.poll(async () => {
        const pressed = tabPage.locator('button[aria-pressed="true"]');
        const button = await pressed.boundingBox();
        const line = await pressed.locator('span.bg-brand').boundingBox();
        return !!button && !!line && Math.abs(line.x - button.x) < 1;
      }).toBe(true);
      await shot(tabPage, `tasks-service-${locale}`);

      // The greeting task leads to the New Users list.
      await tabPage.getByRole('button', { name: /Activity Tasks|مهام النشاط|Etkinlik Görevleri|Aktivite Görevleri/ }).click();
      await tabPage.getByRole('button', { name: text.find }).click();
      await expect(tabPage.getByRole('heading', { name: text.newUsers, exact: true })).toBeVisible();
      await tabPage.context().close();
    }

    // A settled level. The disposable app has no finished week to settle, so the answer of the level
    // request is replaced by the same answer with a settled level in it; everything else is the real app.
    for (const locale of ['en', 'ar', 'tr'] as const) {
      const text = copy[locale];
      const tabPage = await tab(companion, locale);
      await tabPage.route(levelPath, async route => {
        const real = await (await route.fetch()).json();
        await route.fulfill({ json: { ...real, isRanked: true, level: 3, levelLabel: 'L3', levelName: 'Gold', score: 450, weeksWithoutOrder: 2,
          nextLevel: { level: 4, label: 'L4', name: 'Platinum', minScore: 700, pointsRemaining: 250 },
          exposure: { pool: 'NORMAL', multiplier: 1.1, isUnrankedDefault: false },
          currentWeek: { ...real.currentWeek, estimate: { ...real.currentWeek.estimate, projectedScore: 336, projectedDecay: 22, projectedPenalty: 100, dropLevelRisk: false } },
          latestBreakdown: { activity: 60, service: 40, totalEarned: 100, decay: 20, penalty: 50, scoreDelta: 30, tasks: {} } } });
      });
      await tabPage.getByRole('button', { name: text.me, exact: true }).click();
      await tabPage.getByRole('button', { name: text.playerCenter }).click();
      const card = tabPage.getByRole('button', { name: text.playerLevel });
      await expect(card).toContainText(/(LV|SV)\.\s*3/);
      await card.click();
      await expect(tabPage.getByRole('heading', { name: text.myLevel, exact: true })).toBeVisible();
      await expect(tabPage.getByText(/^(LV|SV)\.3$/)).toBeVisible();
      await expect(tabPage.getByText('×1.10')).toBeVisible();
      await expect(tabPage.getByText('336')).toBeVisible();
      for (const value of ['+60', '+40', '-20', '-50', '+30']) await expect(tabPage.getByText(value, { exact: true })).toBeVisible();
      await expect(tabPage.getByText(text.first)).toHaveCount(0);
      await noDash(tabPage);
      await shot(tabPage, `my-level-settled-${locale}`);
      // Two weeks without an order: the rules name the streak and its 100 points.
      await tabPage.getByRole('button', { name: text.estimate }).click();
      const rules = tabPage.getByRole('dialog', { name: text.scoreRules, exact: true });
      await expect(rules.getByText(/-100 (pts|نقطة|puan)\./)).toBeVisible();
      await expect(rules.getByText(/-22 /)).toBeVisible();
      await rules.getByRole('button').first().click();
      await tabPage.getByRole('button', { name: text.benefits, exact: true }).click();
      await expect(tabPage.getByRole('row').nth(3)).toHaveAttribute('aria-current', 'true');
      await expect(tabPage.getByText('250', { exact: false }).first()).toBeVisible();
      await expect(tabPage.getByText('×1.15')).toHaveCount(2);
      await noDash(tabPage);
      await shot(tabPage, `level-benefits-settled-${locale}`);
      await tabPage.context().close();
    }
  } finally {
    await Promise.all(contexts.map(context => context.close().catch(() => {})));
    await app.stop();
  }
});
