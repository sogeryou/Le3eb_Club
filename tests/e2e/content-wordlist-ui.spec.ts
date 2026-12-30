/**
 * What the reader sees when the server refuses text for its wording (CONTENT_WORDLIST_BLOCKED):
 * a message under the field that has to change, never the word itself, with everything typed and
 * every chosen image kept so the corrected text can be sent again. English, Arabic (right to left)
 * and Turkish at phone width.
 *
 * Everything runs against a disposable server loaded with made-up test words.
 *
 * WORDLIST_SHOTS=<dir> also writes screenshots there.
 */
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { messages } from '../../client/i18n/messages';
import type { Locale } from '../../client/i18n/locale';
import { wordlistMessage } from '../../client/i18n/wordlistCopy';
import { communityCopy } from '../../client/original/communityCopy';
import { welcomeCopy } from '../../client/components/auth/welcomeCopy';
import { sourceCopy } from '../../client/i18n/sourceCopy';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';
import { latestBirthDate } from '../../shared/registration';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { sampleCoverPng } from '../helpers/agencyMock';
import { isolatedApp } from '../helpers/isolatedApp';

const LOCALES: Locale[] = ['en', 'ar', 'tr'];
// Made-up words, one per language list. Nothing here is a real term.
const BAD: Record<Locale, string> = { en: 'zorkblat', ar: 'زوركبلات', tr: 'yasakornek' };
const shotDir = process.env.WORDLIST_SHOTS ? path.resolve(process.env.WORDLIST_SHOTS) : null;
const tabs: Record<Locale, string> = { en: 'Community', ar: 'المجتمع', tr: 'Topluluk' };
const turkishCommunity = { newPost: 'Yeni gönderi', publish: 'Yayımla', send: 'Gönder' };

let app: Awaited<ReturnType<typeof isolatedApp>>;

test.beforeAll(async () => {
  test.setTimeout(180_000);
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'le3eb-wordlist-')), 'wordlist.json');
  writeFileSync(file, JSON.stringify({ version: 1, en: [BAD.en], ar: [BAD.ar], tr: [BAD.tr] }));
  app = await isolatedApp({ client: true, startupTimeoutMs: 120_000, env: { CONTENT_WORDLIST_PATH: file } });
  if (shotDir) mkdirSync(shotDir, { recursive: true });
});
test.afterAll(async () => { await app?.stop(); });

async function signIn(name: string) {
  const response = await fetch(app.origin + '/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: name + '@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD }),
  });
  const token = (await response.json()).token as string;
  expect(token, name).toBeTruthy();
  return token;
}

async function phone(browser: Browser, locale: Locale, token?: string) {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 } });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  await page.addInitScript(({ value, key, locale }) => {
    if (value) localStorage.setItem(key, value);
    localStorage.setItem('le3eb_locale', locale);
  }, { value: token, key: BUSINESS_TOKEN_KEY, locale });
  await page.goto(app.origin);
  await expect(page.locator('html')).toHaveAttribute('lang', locale);
  await expect(page.locator('html')).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
  return { context, page };
}

async function shot(page: Page, name: string, locale: Locale) {
  if (!shotDir) return;
  await page.mouse.move(187, 2);
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(shotDir, `${name}-${locale}.png`), animations: 'disabled' });
}

/** The message sits right under its field, names no word, reads in the page direction and does not widen the page. */
async function expectUnder(page: Page, field: Locator, alert: Locator, text: string, locale: Locale) {
  await expect(alert).toHaveText(text, { timeout: 20_000 });
  for (const word of Object.values(BAD)) await expect(alert).not.toContainText(word);
  await expect(field).toHaveAttribute('aria-invalid', 'true');
  await expect(alert).toHaveCSS('direction', locale === 'ar' ? 'rtl' : 'ltr');
  const [input, message] = [await field.boundingBox(), await alert.boundingBox()];
  expect(message!.y, 'message is below the field').toBeGreaterThanOrEqual(input!.y + input!.height - 1);
  expect(message!.y - (input!.y + input!.height), 'message is next to the field').toBeLessThan(48);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
}

for (const locale of LOCALES) {
  const s = (text: string, arabic?: string) => sourceCopy(locale, text, arabic);
  const m = messages[locale];

  test(`post and comment: the refused text and images stay and can be sent again (${locale})`, async ({ browser }) => {
    test.setTimeout(90_000);
    const token = await signIn('buyer1');
    const { context, page } = await phone(browser, locale, token);
    const copy = communityCopy[locale === 'ar' ? 'Arabic' : 'English'];
    const c = locale === 'tr' ? { ...copy, ...turkishCommunity } : copy;
    try {
      await page.getByRole('button', { name: tabs[locale], exact: true }).first().click();
      await page.getByRole('button', { name: c.newPost, exact: true }).first().click();
      const composer = page.getByRole('dialog', { name: c.newPost });
      const text = composer.locator('#community-post-text');
      await text.fill(`Ranked tonight ${BAD[locale]} anyone`);
      await composer.locator('input[type="file"]').setInputFiles({ name: 'clip.jpg', mimeType: 'image/jpeg', buffer: readFileSync('client/public/game-pubg.jpg') });
      await expect(composer.locator('ul img')).toHaveCount(1);
      const publish = composer.getByRole('button', { name: c.publish, exact: true });
      await publish.click();
      const alert = composer.locator('#community-post-text-error');
      await expectUnder(page, text, alert, wordlistMessage(locale, 'post'), locale);
      // Nothing is lost: the text, the picture and the open composer.
      await expect(text).toHaveValue(`Ranked tonight ${BAD[locale]} anyone`);
      await expect(composer.locator('ul img')).toHaveCount(1);
      await shot(page, 'post', locale);
      // Changing the text clears the message; the same draft then publishes with its picture.
      await text.fill(`Ranked tonight anyone ${locale}`);
      await expect(alert).toHaveCount(0);
      await publish.click();
      await expect(composer).toBeHidden();
      await expect(page.locator('article').filter({ hasText: `Ranked tonight anyone ${locale}` }).first()).toBeVisible();
      await expect(page.locator('article').filter({ hasText: `Ranked tonight anyone ${locale}` }).locator('img').last()).toBeVisible();

      // The comment box on that post.
      const reply = page.locator('#community-reply-text');
      await reply.fill(`Count me ${BAD[locale]} in`);
      await page.locator('#community-reply').getByRole('button', { name: c.send, exact: true }).click();
      const replyAlert = page.locator('#community-reply-error');
      await expectUnder(page, reply, replyAlert, wordlistMessage(locale, 'comment'), locale);
      await expect(reply).toHaveValue(`Count me ${BAD[locale]} in`);
      await shot(page, 'comment', locale);
      await reply.fill(`Count me in ${locale}`);
      await expect(replyAlert).toHaveCount(0);
      await page.locator('#community-reply').getByRole('button', { name: c.send, exact: true }).click();
      await expect(page.locator('#community-comments').getByText(`Count me in ${locale}`)).toBeVisible();
      await expect(reply).toHaveValue('');
    } finally { await context.close(); }
  });

  test(`profile: a refused nickname or bio is said under that field and the rest of the form stays (${locale})`, async ({ browser }) => {
    test.setTimeout(90_000);
    const token = await signIn('buyer2');
    const { context, page } = await phone(browser, locale, token);
    try {
      await page.getByRole('button', { name: m['nav.me'], exact: true }).first().click();
      await page.getByRole('main').getByRole('button', { name: s('My profile', 'ملفي الشخصي') }).click();
      await page.getByRole('button', { name: s('Edit Profile', 'تعديل الملف الشخصي') }).click();
      const nickname = page.locator('input[name="nickname"]');
      const bio = page.locator('textarea[name="bio"]');
      const save = page.getByRole('button', { name: s('Save', 'حفظ'), exact: true });
      const original = await nickname.inputValue();
      await nickname.fill(`${BAD[locale]} QA`);
      await bio.fill('Calm duo partner');
      await save.click();
      await expectUnder(page, nickname, page.locator('#profile-nickname-error'), wordlistMessage(locale, 'username'), locale);
      await expect(nickname).toHaveValue(`${BAD[locale]} QA`);
      await expect(bio).toHaveValue('Calm duo partner');
      await expect(page.locator('#profile-bio-error')).toHaveCount(0);
      await shot(page, 'profile-nickname', locale);
      // Nothing was saved: the server still has the old nickname.
      const stored = await (await fetch(app.origin + '/api/profile/me', { headers: { Authorization: 'Bearer ' + token } })).json();
      expect(stored.username).toBe(original);

      await nickname.fill(`Wordlist ${locale}`);
      await expect(page.locator('#profile-nickname-error')).toHaveCount(0);
      await bio.fill(`Calm duo ${BAD[locale]} partner`);
      await save.click();
      await expectUnder(page, bio, page.locator('#profile-bio-error'), wordlistMessage(locale, 'bio'), locale);
      await expect(nickname).toHaveValue(`Wordlist ${locale}`);
      await shot(page, 'profile-bio', locale);
      await bio.fill('Calm duo partner');
      await expect(page.locator('#profile-bio-error')).toHaveCount(0);
      await save.click();
      await expect(save).toBeDisabled();
      const saved = await (await fetch(app.origin + '/api/profile/me', { headers: { Authorization: 'Bearer ' + token } })).json();
      expect(saved).toMatchObject({ username: `Wordlist ${locale}`, bio: 'Calm duo partner' });
    } finally { await context.close(); }
  });

  test(`registration: a refused nickname keeps the photo and every answer, and the next nickname finishes (${locale})`, async ({ browser }) => {
    test.setTimeout(90_000);
    const { context, page } = await phone(browser, locale);
    const w = welcomeCopy[locale];
    const email = `wordlist-${locale}-${randomUUID().slice(0, 8)}@local.le3eb.invalid`;
    try {
      await page.getByRole('button', { name: w.register, exact: true }).click();
      await page.getByRole('textbox', { name: w.email }).fill(email);
      await page.getByRole('button', { name: w.send }).click();
      let code = '';
      await expect.poll(() => {
        try {
          const entry = readFileSync(path.join(app.root, 'logs/dev.log'), 'utf8').split('\n')
            .find(line => line.includes('auth_email_code') && line.includes(email));
          code = entry ? JSON.parse(entry).code : '';
        } catch { /* wait for the local mail log */ }
        return code;
      }).toMatch(/^\d{6}$/);
      await page.getByRole('textbox', { name: w.code }).fill(code);
      await page.getByRole('button', { name: w.verify, exact: true }).click();
      const nickname = page.locator('input.laeeb-nickname');
      await expect(nickname).toBeVisible();
      await nickname.fill(`${BAD[locale]} New`);
      await page.locator('select').nth(0).selectOption('M');
      await page.locator('select').nth(1).selectOption('AE');
      await page.locator('button[aria-haspopup="dialog"]').last().click();
      await page.getByRole('dialog').getByRole('button').last().click();
      const chooser = page.waitForEvent('filechooser');
      await page.getByRole('button', { name: w.chooseOrChangePhoto }).click();
      await (await chooser).setFiles({ name: 'avatar.png', mimeType: 'image/png', buffer: sampleCoverPng });
      const crop = page.getByRole('dialog');
      await crop.getByRole('button', { name: w.applyCrop }).click();
      const avatar = page.getByRole('button', { name: w.chooseOrChangePhoto }).locator('img');
      await expect(avatar).toHaveAttribute('src', /^blob:/);
      const finish = page.getByRole('button', { name: w.finish });
      // Gender is confirmed in a dialog before each attempt.
      const confirm = page.getByRole('button', { name: w.confirmProfile, exact: true });
      await finish.click();
      await confirm.click();
      await expectUnder(page, nickname, page.locator('#wa-nickname-error'), wordlistMessage(locale, 'username'), locale);
      // Still on the profile step with the photo, gender, country and date of birth as chosen.
      await expect(nickname).toHaveValue(`${BAD[locale]} New`);
      await expect(avatar).toHaveAttribute('src', /^blob:/);
      await expect(page.locator('select').nth(0)).toHaveValue('M');
      await expect(page.locator('select').nth(1)).toHaveValue('AE');
      await expect(finish).toBeEnabled();
      expect(latestBirthDate()).toBeTruthy();
      await shot(page, 'registration', locale);
      await nickname.fill(`Newcomer ${locale}`);
      await expect(page.locator('#wa-nickname-error')).toHaveCount(0);
      await finish.click();
      await confirm.click();
      await expect(page.getByRole('button', { name: m['nav.me'], exact: true }).first()).toBeVisible();
      const me = await page.evaluate(async key => (await fetch('/api/profile/me', { headers: { Authorization: 'Bearer ' + localStorage.getItem(key) } })).json(), BUSINESS_TOKEN_KEY);
      expect(me.username).toBe(`Newcomer ${locale}`);
      expect(me.avatarUrl).not.toMatch(/default-companion/);
    } finally { await context.close(); }
  });

  test(`playlink, player application and service forms say a refusal under the named field (${locale})`, async ({ browser }) => {
    test.setTimeout(120_000);
    const token = await signIn('pubg');
    const { context, page } = await phone(browser, locale, token);
    try {
      // --- Playlink: in-game nickname and play style ---
      await page.getByRole('button', { name: m['nav.me'], exact: true }).first().click();
      await page.getByRole('main').getByRole('button', { name: s('My profile', 'ملفي الشخصي') }).click();
      await page.getByRole('button', { name: s('Edit Profile', 'تعديل الملف الشخصي') }).click();
      await page.getByRole('button', { name: s('Manage Playlinks', 'إدارة روابط اللعب') }).click();
      await page.getByRole('button', { name: s('Add First Playlink', 'أضف أول رابط لعب') }).or(page.getByRole('button', { name: s('Add Playlink', 'إضافة رابط لعب') })).first().click();
      await page.getByRole('searchbox').fill('pubg');
      await page.getByRole('button', { name: 'PUBG Mobile', exact: true }).click();
      const linkName = page.locator('#playlink-nickname');
      const linkStyle = page.locator('#playlink-style');
      await linkName.fill(`Sami ${BAD[locale]}`);
      await linkStyle.fill('Sniper');
      const saveLink = page.getByRole('button', { name: s('Save', 'حفظ'), exact: true });
      await saveLink.click();
      await expectUnder(page, linkName, page.locator('#playlink-nickname-error'), wordlistMessage(locale, 'field'), locale);
      await expect(linkName).toHaveValue(`Sami ${BAD[locale]}`);
      await expect(linkStyle).toHaveValue('Sniper');
      await shot(page, 'playlink-nickname', locale);
      await linkName.fill('SamiPUBG2');
      await expect(page.locator('#playlink-nickname-error')).toHaveCount(0);
      await linkStyle.fill(BAD[locale]);
      await saveLink.click();
      await expect(page.locator('#playlink-style-error')).toHaveText(wordlistMessage(locale, 'field'));
      await expect(linkStyle).toHaveAttribute('aria-invalid', 'true');
      await expect(linkName).toHaveValue('SamiPUBG2');
      await shot(page, 'playlink-style', locale);
      await expect(linkStyle).toHaveValue(BAD[locale]);
      // With the wording changed the same form saves.
      await linkStyle.fill('Support');
      await expect(page.locator('#playlink-style-error')).toHaveCount(0);
      await saveLink.click();
      await expect(linkName).toHaveCount(0);

      // --- Player application (editing the approved PUBG game): introduction and cover caption ---
      await page.goto(app.origin);
      await page.getByRole('button', { name: m['nav.me'], exact: true }).first().click();
      await page.getByRole('button', { name: /Player Center|مركز اللاعب|Oyuncu Merkezi/ }).first().click();
      await page.getByRole('button', { name: /Game Services|خدمات الألعاب|Oyun Hizmetleri/ }).first().click();
      const game = page.locator('[data-player-game="pubg"]');
      await game.getByRole('button', { name: m['player.games.edit'] }).click();
      const form = page.locator('[data-player-apply="pubg"]');
      const intro = form.getByLabel(m['player.apply.intro']);
      const caption = form.getByLabel(m['player.apply.coverIntro']);
      await intro.fill(`Calm PUBG player, ${BAD[locale]} rotations and callouts.`);
      for (const select of await form.locator('select').all()) {
        if (await select.inputValue()) continue;
        await select.selectOption((await select.locator('option').nth(1).getAttribute('value'))!);
      }
      await form.getByLabel(m['player.apply.addScreenshot']).setInputFiles({ name: 'rank.png', mimeType: 'image/png', buffer: sampleCoverPng });
      await expect(form.locator('[data-player-screenshots] img')).toHaveCount(1);
      await form.getByLabel(m['player.apply.coverImage']).setInputFiles({ name: 'cover.png', mimeType: 'image/png', buffer: sampleCoverPng });
      await caption.fill('Rank push partner');
      const rules = form.getByRole('checkbox');
      if (await rules.count() && !(await rules.first().isChecked())) await rules.first().check();
      const submit = form.getByRole('button', { name: m['player.apply.submit'] });
      await submit.click();
      const introAlert = form.getByRole('alert').filter({ hasText: m['player.error.wordlist'] });
      // Submitting saves the draft first, so the answer can take a few seconds on a busy machine.
      await expect(introAlert).toHaveCount(1, { timeout: 20_000 });
      await expectUnder(page, intro, introAlert, m['player.error.wordlist'], locale);
      await expect(intro).toHaveValue(`Calm PUBG player, ${BAD[locale]} rotations and callouts.`);
      await expect(caption).toHaveValue('Rank push partner');
      await expect(form.locator('img[src^="blob:"], img[src*="/api/player/"]').first()).toBeVisible();
      await shot(page, 'player-intro', locale);
      await intro.fill('Calm PUBG player, good at rotations.');
      await expect(introAlert).toHaveCount(0);
      await caption.fill(`Rank ${BAD[locale]} partner`);
      await submit.click();
      await expect(introAlert).toHaveCount(1, { timeout: 20_000 });
      await expectUnder(page, caption, introAlert, m['player.error.wordlist'], locale);
      await expect(caption).toHaveValue(`Rank ${BAD[locale]} partner`);
      await expect(intro).toHaveValue('Calm PUBG player, good at rotations.');
      await shot(page, 'player-cover-caption', locale);
      // Play style, typed freely, is said under its own field too.
      await caption.fill('Rank push partner');
      const style = form.locator('input[id$="style"]');
      await style.fill(BAD[locale]);
      await submit.click();
      await expect(introAlert).toHaveCount(1, { timeout: 20_000 });
      await expectUnder(page, style, introAlert, m['player.error.wordlist'], locale);
      await expect(caption).toHaveValue('Rank push partner');
      await shot(page, 'player-style', locale);

      // --- Service editing: name and description ---
      await page.goto(app.origin);
      await page.getByRole('button', { name: m['nav.me'], exact: true }).first().click();
      await page.getByRole('button', { name: /Player Center|مركز اللاعب|Oyuncu Merkezi/ }).first().click();
      await page.getByRole('button', { name: /Game Services|خدمات الألعاب|Oyun Hizmetleri/ }).first().click();
      await page.locator('[data-player-game="pubg"] [data-player-service]').first().getByRole('button').first().click();
      const edit = page.locator('[data-player-service-form="edit"]');
      const name = edit.getByLabel(m['player.apply.serviceName']);
      const description = edit.getByLabel(m['player.apply.serviceDescription']);
      await name.fill(`Ranked ${BAD[locale]} duo`);
      await description.fill('One hour of ranked duo with voice callouts.');
      const saveService = edit.getByRole('button', { name: m['player.service.save'] });
      await saveService.click();
      const serviceAlert = edit.getByRole('alert').filter({ hasText: m['player.error.wordlist'] });
      await expectUnder(page, name, serviceAlert, m['player.error.wordlist'], locale);
      await expect(name).toHaveValue(`Ranked ${BAD[locale]} duo`);
      await expect(description).toHaveValue('One hour of ranked duo with voice callouts.');
      await shot(page, 'service-name', locale);
      await name.fill('Ranked duo');
      await expect(serviceAlert).toHaveCount(0);
      await description.fill(`One hour of ${BAD[locale]} with voice callouts.`);
      await saveService.click();
      await expectUnder(page, description, serviceAlert, m['player.error.wordlist'], locale);
      await expect(name).toHaveValue('Ranked duo');
      await expect(description).toHaveValue(`One hour of ${BAD[locale]} with voice callouts.`);
      await shot(page, 'service-description', locale);
    } finally { await context.close(); }
  });

  test(`agency form: a refused name or introduction is said under that field and the cover stays (${locale})`, async ({ browser }) => {
    test.setTimeout(120_000);
    const token = await signIn('fc');
    const { context, page } = await phone(browser, locale, token);
    try {
      await page.getByRole('button', { name: m['nav.me'], exact: true }).first().click();
      await page.getByRole('button', { name: m['agency.center'], exact: true }).click();
      await page.getByRole('button', { name: m['agency.create'], exact: true }).click();
      const name = page.getByLabel(m['agency.form.name'], { exact: true });
      const intro = page.getByLabel(m['agency.form.intro'], { exact: true });
      await name.fill(`${BAD[locale]} club`);
      await intro.fill('A calm home for evening squads.');
      await page.getByLabel(m['agency.form.cover'], { exact: true }).setInputFiles({ name: 'cover.png', mimeType: 'image/png', buffer: sampleCoverPng });
      await expect(page.getByText(m['agency.form.coverChange'])).toBeVisible();
      const submit = page.getByRole('button', { name: m['agency.create.submit'], exact: true });
      await submit.click();
      await expectUnder(page, name, page.getByRole('alert').filter({ hasText: m['agency.error.wordlistName'] }), m['agency.error.wordlistName'], locale);
      await expect(name).toHaveValue(`${BAD[locale]} club`);
      await expect(intro).toHaveValue('A calm home for evening squads.');
      await expect(page.getByText(m['agency.form.coverChange'])).toBeVisible();
      await shot(page, 'agency-name', locale);
      await name.fill('Evening Squads');
      await expect(page.getByRole('alert').filter({ hasText: m['agency.error.wordlistName'] })).toHaveCount(0);
      await intro.fill(`A calm home for ${BAD[locale]} squads.`);
      await submit.click();
      await expectUnder(page, intro, page.getByRole('alert').filter({ hasText: m['agency.error.wordlistIntro'] }), m['agency.error.wordlistIntro'], locale);
      await expect(name).toHaveValue('Evening Squads');
      await expect(intro).toHaveValue(`A calm home for ${BAD[locale]} squads.`);
      await expect(page.getByText(m['agency.form.coverChange'])).toBeVisible();
      await shot(page, 'agency-intro', locale);
    } finally { await context.close(); }
  });

  test(`order review: refused text is said under the box, the stars and text stay, and no review is saved (${locale})`, async ({ browser, request }) => {
    test.setTimeout(120_000);
    const [buyer, player] = await Promise.all([signIn('buyer1'), signIn('pubg')]);
    const call = async (url: string, token: string, data?: unknown, headers: Record<string, string> = {}) => {
      const response = await request.post(app.origin + url, { headers: { Authorization: 'Bearer ' + token, ...headers }, data });
      expect(response.ok(), url).toBeTruthy();
      return response.json();
    };
    const policy = await (await request.get(app.origin + '/api/money/policy')).json();
    const recharge = await call('/api/recharge/create', buyer, { packageId: 'usd_1', paymentMethod: 'GOOGLE_PAY', policyId: policy.policyId });
    await call('/api/recharge/verify', buyer, { orderId: recharge.id, transactionId: 'wordlist-review-' + locale, receipt: 'sandbox-ok', status: 'SUCCESS' });
    const { id } = await call('/api/orders', buyer, { companionId: 'local_cp_pubg', quantity: 1 });
    for (const [action, token] of [['accept', player], ['start', player], ['start', buyer]] as const) await call(`/api/orders/${id}/${action}`, token);
    const proof = await call(`/api/orders/${id}/submit-completion`, player, sampleCoverPng, { 'Content-Type': 'image/png' });
    // English reviews straight after confirming completion; the others come back to an order completed earlier.
    if (locale !== 'en') await call(`/api/orders/${id}/complete`, buyer, { proofId: proof.completionProof.id });
    const reviews = async () => (await (await request.get(app.origin + '/api/reviews', { headers: { Authorization: 'Bearer ' + buyer } })).json())
      .filter((review: { orderId: string }) => review.orderId === id);

    const text = {
      en: { history: 'Purchase History', done: 'Service Completed', confirm: 'Confirm', rate: 'Rate this service', submit: 'Submit Review', feedback: 'Your feedback', four: '4 out of 5' },
      ar: { history: 'سجل المشتريات', done: 'اكتملت الخدمة', confirm: 'تأكيد', rate: 'تقييم الخدمة', submit: 'إرسال التقييم', feedback: 'تعليقك', four: '4 من 5' },
      tr: { history: 'Satın Alma Geçmişi', done: 'Hizmet Tamamlandı', confirm: 'Onayla', rate: 'Bu hizmeti değerlendir', submit: 'Değerlendirmeyi Gönder', feedback: 'Görüşünüz', four: '5 üzerinden 4' },
    }[locale];
    const { context, page } = await phone(browser, locale, buyer);
    try {
      await page.getByRole('button', { name: m['nav.me'], exact: true }).first().click();
      await page.getByRole('button', { name: text.history, exact: true }).click();
      await page.locator('article').first().getByRole('button').click();
      await expect(page.locator('dl > div').first().locator('dd')).toHaveText(id);
      const sheet = page.getByRole('dialog', { name: text.rate, exact: true });
      if (locale === 'en') {
        await page.getByRole('button', { name: text.done, exact: true }).click();
        await page.getByRole('dialog').getByRole('button', { name: text.confirm, exact: true }).click();
      } else {
        await page.getByRole('button', { name: text.rate, exact: true }).click();
      }
      await expect(sheet).toBeVisible();
      const four = sheet.getByRole('radio', { name: text.four, exact: true });
      await sheet.locator('label').filter({ has: page.getByRole('radio', { name: text.four, exact: true }) }).click();
      await expect(four).toBeChecked();
      const box = sheet.getByLabel(text.feedback, { exact: true });
      await box.fill(`Friendly but ${BAD[locale]} at times`);
      const send = sheet.getByRole('button', { name: text.submit, exact: true });
      await send.click();
      await expectUnder(page, box, sheet.getByRole('alert'), wordlistMessage(locale, 'review'), locale);
      await expect(sheet).toBeVisible();
      await expect(four).toBeChecked();
      await expect(box).toHaveValue(`Friendly but ${BAD[locale]} at times`);
      expect(await reviews()).toHaveLength(0);
      await page.waitForTimeout(500);
      await shot(page, 'review-text', locale);

      // Changing the text clears the message, and the same sheet then saves the review with the chosen stars.
      await box.fill('Friendly and on time');
      await expect(sheet.getByRole('alert')).toHaveCount(0);
      await send.click();
      await expect(sheet).toBeHidden();
      await expect(page.getByText('Friendly and on time', { exact: true })).toBeVisible();
      expect(await reviews()).toMatchObject([{ orderId: id, rating: 4, content: 'Friendly and on time' }]);
    } finally { await context.close(); }
  });
}
