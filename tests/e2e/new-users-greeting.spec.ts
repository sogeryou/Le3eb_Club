import path from 'node:path';
import { expect as baseExpect, test, type Browser, type Page } from '@playwright/test';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { greetingText } from '../../shared/greetings';
import { isolatedApp } from '../helpers/isolatedApp';

const expect = baseExpect.configure({ timeout: 15_000 });
const copy = {
  en: { me: 'Me', messages: 'Messages', settings: 'Settings', newUsers: 'New Users', left: (n: number) => `${n} of 10 greetings left today`,
    greet: (name: string) => `Say hi to ${name}`, send: 'Send greeting', sent: 'Greeting sent.', waiting: 'You can write again once they reply.',
    options: 'Chat options', report: 'Report', block: 'Block', reported: 'Report submitted for review.', message: 'Message', sendMessage: 'Send', allow: 'Greetings from players' },
  ar: { me: 'أنا', messages: 'الرسائل', settings: 'الإعدادات', newUsers: 'مستخدمون جدد', left: (n: number) => `بقي ${n} من 10 تحيات اليوم`,
    greet: (name: string) => `رحّب بـ ${name}`, send: 'إرسال التحية', sent: 'تم إرسال التحية.', waiting: 'يمكنك الكتابة مجدداً بعد أن يرد.',
    options: 'خيارات المحادثة', report: 'إبلاغ', block: 'حظر', reported: 'تم إرسال البلاغ للمراجعة.', message: 'رسالة', sendMessage: 'إرسال', allow: 'تحيات اللاعبين' },
  tr: { me: 'Profilim', messages: 'Mesajlar', settings: 'Ayarlar', newUsers: 'Yeni Kullanıcılar', left: (n: number) => `Bugün 10 selamdan ${n} tanesi kaldı`,
    greet: (name: string) => `${name} adlı kişiye selam ver`, send: 'Selamı gönder', sent: 'Selam gönderildi.', waiting: 'Yanıt verdiğinde tekrar yazabilirsiniz.',
    options: 'Sohbet seçenekleri', report: 'Şikâyet et', block: 'Engelle', reported: 'Şikâyet incelemeye gönderildi.', message: 'Mesaj', sendMessage: 'Gönder', allow: 'Oyunculardan selamlar' },
} as const;

test('an approved companion greets new users once each; the chat opens up when they reply', async ({ page, browser }, info) => {
  test.setTimeout(360_000);
  const app = await isolatedApp({ client: true, startupTimeoutMs: 90_000 });
  const evidence = process.env.QA_CAPTURE ? path.resolve('qa-artifacts/new-users-greeting') : info.outputPath('evidence');
  const contexts: Awaited<ReturnType<Browser['newContext']>>[] = [];
  try {
    const login = async (email: string, password = LOCAL_SEED_PASSWORD) => {
      const result = await page.request.post(app.origin + '/api/auth/login', { data: { email, password } });
      expect(result.ok(), email).toBeTruthy();
      return { Authorization: 'Bearer ' + (await result.json()).token };
    };
    const stamp = Date.now();
    /** A person who has just signed up in the companion's region. */
    async function newcomer(name: string) {
      const data = { email: `${name.toLowerCase().replace(/\W+/g, '-')}-${stamp}@local.invalid`, password: 'local-greeting-test-only' };
      expect((await page.request.post(app.origin + '/api/auth/register', { data: { nationality: 'SA', username: name, ...data } })).status()).toBe(201);
      return login(data.email, data.password);
    }
    const companion = await login('pubg@local.le3eb.invalid');
    const buyer = await login('buyer1@local.le3eb.invalid');
    const get = async (url: string, headers: Record<string, string>) => page.request.get(app.origin + url, { headers });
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
      // A phone-width page never scrolls sideways, in either direction.
      expect(await target.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      await target.screenshot({ path: path.join(evidence, name + '.png'), animations: 'disabled' });
    }
    // The sheet slides in on a JS spring, which Playwright's `animations: 'disabled'` does not stop.
    const settled = (target: Page, name: string) => expect.poll(async () => {
      const box = await target.getByRole('dialog', { name, exact: true }).boundingBox();
      return box ? Math.round(812 - box.y - box.height) : -1;
    }).toBe(0);

    // Someone who is not an approved companion has no entry and gets nothing from the server.
    const buyerPage = await tab(buyer, 'en');
    await buyerPage.getByRole('button', { name: 'Me', exact: true }).click();
    await expect(buyerPage.getByRole('button', { name: 'Settings', exact: true })).toBeVisible();
    await expect(buyerPage.getByRole('button', { name: 'New Users', exact: true })).toHaveCount(0);
    expect((await get('/api/greetings/new-users', buyer)).status()).toBe(403);
    await buyerPage.context().close();

    let used = 0;
    for (const locale of ['en', 'ar', 'tr'] as const) {
      const text = copy[locale];
      const name = `Newcomer ${locale}`;
      const person = await newcomer(name);

      // The list: a picture, a name and one button per person, and what is left for today.
      const sender = await tab(companion, locale);
      await sender.getByRole('button', { name: text.me, exact: true }).click();
      await sender.getByRole('button', { name: text.newUsers, exact: true }).click();
      await expect(sender.getByRole('status').filter({ hasText: text.left(10 - used) })).toBeVisible();
      const row = sender.locator('li').filter({ hasText: name });
      await expect(row).toHaveCount(1);
      await expect(row.locator('img')).toHaveCount(1);
      await expect(row).toHaveText(new RegExp(`^${name}\\S+( \\S+)?$`));
      expect(await sender.evaluate(() => document.documentElement.dir)).toBe(locale === 'ar' ? 'rtl' : 'ltr');
      await shot(sender, 'list-' + locale);

      // One of the fixed lines; there is nowhere to type.
      await row.getByRole('button', { name: text.greet(name), exact: true }).click();
      const sheet = sender.getByRole('dialog', { name: text.greet(name), exact: true });
      await expect(sheet.getByRole('radio')).toHaveCount(4);
      await expect(sheet.getByRole('textbox')).toHaveCount(0);
      const line = greetingText(locale, 'play');
      await settled(sender, text.greet(name));
      await sheet.getByText(line, { exact: true }).click();
      await expect(sheet.getByRole('radio', { name: line, exact: true })).toBeChecked();
      await shot(sender, 'choose-' + locale);
      await sheet.getByRole('button', { name: text.send, exact: true }).click();
      await expect(sender.getByText(text.sent, { exact: true })).toBeVisible();
      used += 1;
      await expect(row).toHaveCount(0);
      await expect(sender.getByRole('status').filter({ hasText: text.left(10 - used) })).toBeVisible();
      await shot(sender, 'sent-' + locale);

      // The companion's side of the chat: the greeting, and no way to write until there is a reply.
      await sender.goto(app.origin);
      await sender.getByRole('button', { name: text.messages, exact: true }).click();
      await sender.getByRole('button', { name: new RegExp(name) }).click();
      await expect(sender.getByText(line, { exact: true })).toBeVisible();
      await expect(sender.getByText(text.waiting, { exact: true })).toBeVisible();
      await expect(sender.getByRole('textbox', { name: text.message, exact: true })).toHaveCount(0);
      await shot(sender, 'chat-waiting-' + locale);
      const conversations = await (await get('/api/conversations', companion)).json() as { id: string; peer: { displayName: string } }[];
      const conversation = conversations.find(item => item.peer.displayName === name)!;
      const forced = await page.request.post(`${app.origin}/api/conversations/${conversation.id}/messages`, { headers: companion, data: { content: 'second line', clientId: crypto.randomUUID() } });
      expect([forced.status(), (await forced.json()).error.code]).toEqual([403, 'CHAT_GREETING_AWAITING_REPLY']);

      // The new user reads it in their own language, can report or block, and answers.
      const reader = await tab(person, locale);
      await reader.getByRole('button', { name: text.messages, exact: true }).click();
      await reader.getByRole('button', { name: /\[LOCAL\] PUBG Player/ }).click();
      await expect(reader.getByText(line, { exact: true })).toBeVisible();
      await reader.getByRole('button', { name: text.options, exact: true }).click();
      const menu = reader.getByRole('dialog', { name: text.options, exact: true });
      await expect(menu.getByRole('button', { name: text.block, exact: true })).toBeVisible();
      await settled(reader, text.options);
      await shot(reader, 'received-options-' + locale);
      if (locale === 'en') {
        await menu.getByRole('button', { name: text.report, exact: true }).click();
        await reader.getByRole('dialog').getByRole('button', { name: text.report, exact: true }).click();
        await expect(reader.getByText(text.reported, { exact: true })).toBeVisible();
        const reports = await (await get('/api/moderation/reports/mine', person)).json().catch(() => null);
        if (Array.isArray(reports)) expect(reports).toHaveLength(1);
      } else await reader.keyboard.press('Escape');
      const reply = 'Hello back ' + locale;
      await reader.getByRole('textbox', { name: text.message, exact: true }).fill(reply);
      await reader.getByRole('button', { name: text.sendMessage, exact: true }).click();
      await expect(reader.getByText(reply, { exact: true })).toBeVisible();

      // Now the companion can write again.
      const box = sender.getByRole('textbox', { name: text.message, exact: true });
      await expect(box).toBeVisible();
      await expect(sender.getByText(reply, { exact: true })).toBeVisible();
      await box.fill('Glad you are here');
      await sender.getByRole('button', { name: text.sendMessage, exact: true }).click();
      await expect(reader.getByText('Glad you are here', { exact: true })).toBeVisible();
      await shot(sender, 'chat-open-' + locale);
      await Promise.all([sender.context().close(), reader.context().close()]);
    }

    // A new user who turns greetings off in Settings leaves the list; back on, they return.
    const shy = await newcomer('Newcomer shy');
    const listed = async () => ((await (await get('/api/greetings/new-users', companion)).json()).users as { name: string }[]).some(user => user.name === 'Newcomer shy');
    expect(await listed()).toBe(true);
    const shyPage = await tab(shy, 'en');
    await shyPage.getByRole('button', { name: 'Me', exact: true }).click();
    await shyPage.getByRole('button', { name: 'Settings', exact: true }).click();
    const allow = shyPage.getByRole('switch', { name: copy.en.allow, exact: true });
    await expect(allow).toHaveAttribute('aria-checked', 'true');
    await allow.click();
    await expect(allow).toHaveAttribute('aria-checked', 'false');
    await expect.poll(listed).toBe(false);
    await shot(shyPage, 'settings-greetings-off-en');
    await allow.click();
    await expect.poll(listed).toBe(true);
  } finally {
    await Promise.all(contexts.map(context => context.close().catch(() => {})));
    await app.stop();
  }
});
