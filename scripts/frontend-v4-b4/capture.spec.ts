/**
 * Screenshot evidence for frontend v4, batch 4 (application wizard and service form):
 * docs/testing/frontend-v4-b4, 390px phone width, English, Arabic (RTL) and Turkish.
 *
 *   pnpm exec playwright test -c scripts/frontend-v4-b4/playwright.config.ts
 *
 * Runs against a disposable local backend with a freshly registered account per language.
 */
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';
import { sourceCopy } from '../../client/i18n/sourceCopy';
import { applyArabic, applyCopy } from '../../client/original/applyCopy';
import { gameLabel } from '../../shared/gameOptions';
import { isolatedApp } from '../../tests/helpers/isolatedApp';
import { LOCAL_SEED_PASSWORD } from '../seed-local';

type Locale = 'en' | 'ar' | 'tr';
const LOCALES: Locale[] = ['en', 'ar', 'tr'];
const outDir = path.resolve('docs/testing/frontend-v4-b4');
const meTab: Record<Locale, string> = { en: 'Me', ar: 'أنا', tr: 'Profilim' };
const browserLocale: Record<Locale, string> = { en: 'en-US', ar: 'ar-SA', tr: 'tr-TR' };
const sample: Record<Locale, { style: string; intro: string; cover: string; service: string }> = {
  en: { style: 'Calm shot-caller', intro: 'Patient duo partner. I call rotations and keep the mood light.', cover: 'Ranked duo, calm comms', service: 'Ranked duo' },
  ar: { style: 'قائد هادئ', intro: 'شريك ثنائي صبور. أنسّق التحركات وأحافظ على أجواء ممتعة.', cover: 'ثنائي مصنّف بتواصل هادئ', service: 'ثنائي مصنّف' },
  tr: { style: 'Sakin lider', intro: 'Sabırlı bir ikili ortağı. Rotasyonları yönetir, havayı keyifli tutarım.', cover: 'Sakin iletişimle dereceli ikili', service: 'Dereceli ikili' },
};

test('capture frontend v4 batch 4 screenshots', async ({ browser }) => {
  mkdirSync(outDir, { recursive: true });
  const app = await isolatedApp({ client: true, seeded: false, startupTimeoutMs: 120_000 });
  const shot = async (page: Page, name: string, locale: Locale) => {
    // Show each screen from its top, without a focused field.
    await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); window.scrollTo(0, 0); });
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(outDir, `${name}-${locale}.png`), animations: 'disabled' });
  };
  try {
    for (const locale of LOCALES) {
      const label = (text: string) => sourceCopy(locale, text, applyArabic[text]);
      const copy = applyCopy(locale);
      const credentials = { email: `b4-${locale}-${Date.now()}@local.invalid`, password: 'local-b4-capture-only' };
      const registered = await fetch(app.origin + '/api/auth/register', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nationality: locale === 'tr' ? 'TR' : 'SA', ...credentials, username: { en: 'Layla Haddad', ar: 'ليلى حداد', tr: 'Elif Kaya' }[locale] }),
      });
      expect(registered.status).toBe(201);
      const login = await fetch(app.origin + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(credentials) });
      const token = (await login.json()).token as string;
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: browserLocale[locale], baseURL: app.origin });
      await context.addInitScript(([key, value, language]) => {
        localStorage.setItem('le3eb_locale', language);
        localStorage.setItem(key, value);
      }, [BUSINESS_TOKEN_KEY, token, locale]);
      const page = await context.newPage();
      page.setDefaultTimeout(30_000);
      await page.goto('/');
      await page.getByRole('button', { name: meTab[locale], exact: true }).click();
      await page.getByRole('button', { name: new RegExp(label('Become a Player')) }).click();
      const next = page.getByRole('button', { name: label('Next Step'), exact: true });

      // An empty search result says so instead of leaving the list blank.
      await page.getByRole('textbox').first().fill('zzzz');
      await expect(page.getByRole('status').filter({ hasText: 'zzzz' })).toBeVisible();
      await shot(page, '10-apply-step1-no-results', locale);
      await page.getByRole('textbox').first().fill('val');
      await page.getByRole('button', { name: 'Valorant', exact: true }).click();
      await shot(page, '01-apply-step1-game', locale);
      await next.click();

      await page.locator('#application-rank').selectOption('Diamond');
      await page.locator('#application-platform').click();
      const sheet = page.getByRole('dialog', { name: gameLabel('platform', locale) });
      await sheet.getByRole('option', { name: gameLabel('Console', locale) }).click();
      await shot(page, '03-apply-platform-sheet', locale);
      await sheet.getByRole('button', { name: label('Confirm'), exact: true }).click();
      // The 20-character cap counts like the server and keeps combined emoji whole:
      // three family emoji are 21 code points, so two stay and none is cut in half.
      await page.getByPlaceholder(copy.stylePlaceholder).fill('👨‍👩‍👧‍👦👨‍👩‍👧‍👦👨‍👩‍👧‍👦');
      await expect(page.getByPlaceholder(copy.stylePlaceholder)).toHaveValue('👨‍👩‍👧‍👦👨‍👩‍👧‍👦');
      await shot(page, '11-apply-play-style-emoji', locale);
      await page.getByPlaceholder(copy.stylePlaceholder).fill(sample[locale].style);
      await page.getByRole('textbox', { name: label('Tell users about your skills and playstyle...') }).fill(sample[locale].intro);
      await shot(page, '02-apply-step2-config', locale);
      await next.click();

      await page.getByPlaceholder(copy.coverIntroPlaceholder).fill(sample[locale].cover);
      await shot(page, '04-apply-step3-voice-cover', locale);
      // Raise the "not available" toast, so the required-fields toast below has to replace it.
      await page.getByRole('button', { name: label('Start Recording'), exact: true }).click();
      const earlierToastAt = Date.now();
      await next.click();

      await page.getByRole('button', { name: label('Add Service'), exact: true }).click();
      await page.waitForTimeout(Math.max(0, 2600 - (Date.now() - earlierToastAt)));
      await page.getByRole('button', { name: label('Add Service'), exact: true }).click();
      // Two seconds later the earlier toast's timer has long fired; the new toast is still up.
      await page.waitForTimeout(2000);
      await expect(page.getByText(copy.requiredFields, { exact: true })).toBeVisible();
      await page.screenshot({ path: path.join(outDir, `12-service-form-required-toast-${locale}.png`), animations: 'disabled' });
      await expect(page.getByText(copy.requiredFields, { exact: true })).toBeHidden();
      await shot(page, '05-service-form-new', locale);
      await page.getByRole('textbox', { name: label('e.g. Pro Carry Service') }).fill(sample[locale].service);
      await page.getByPlaceholder(copy.pricePlaceholder).fill('7');
      await shot(page, '06-service-form-filled', locale);
      await page.getByRole('button', { name: label('Add Service'), exact: true }).click();
      await expect(page.getByText(sample[locale].service, { exact: true })).toBeVisible();
      await shot(page, '07-apply-step4-services', locale);

      await page.getByRole('button', { name: copy.deleteService, exact: true }).click();
      await shot(page, '08-apply-delete-service', locale);
      await page.getByRole('alertdialog').getByRole('button', { name: label('Cancel'), exact: true }).click();

      await page.getByRole('button', { name: label('Submit Application'), exact: true }).click();
      await expect(page.getByRole('heading', { name: label('Application Pending') })).toBeVisible();
      await shot(page, '09-apply-pending', locale);
      await context.close();
    }
  } finally {
    await app.stop();
  }
});

test('capture the player pages an approved companion sees', async ({ browser }) => {
  mkdirSync(outDir, { recursive: true });
  // The local seed has an approved companion with a service; nothing here is real data.
  const app = await isolatedApp({ client: true, startupTimeoutMs: 120_000 });
  try {
    const login = await fetch(app.origin + '/api/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'pubg@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD }),
    });
    const token = (await login.json()).token as string;
    for (const locale of LOCALES) {
      const label = (text: string, arabic?: string) => sourceCopy(locale, text, arabic);
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: browserLocale[locale], baseURL: app.origin });
      await context.addInitScript(([key, value, language]) => {
        localStorage.setItem('le3eb_locale', language);
        localStorage.setItem(key, value);
      }, [BUSINESS_TOKEN_KEY, token, locale]);
      const page = await context.newPage();
      page.setDefaultTimeout(30_000);
      await page.goto('/');
      await page.getByRole('button', { name: meTab[locale], exact: true }).click();
      await page.getByRole('button', { name: label('Player Center', 'مركز اللاعب'), exact: true }).click();
      await expect(page.getByRole('heading', { level: 1, name: label('Player Center', 'مركز اللاعب') })).toBeVisible();
      await page.waitForTimeout(500);
      await page.screenshot({ path: path.join(outDir, `13-player-center-${locale}.png`), animations: 'disabled' });
      await page.getByRole('button', { name: label('Game Services', 'خدمات الألعاب'), exact: true }).click();
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.waitForTimeout(800);
      const small = await page.locator('button:visible').evaluateAll(buttons => buttons
        .map(button => button.getBoundingClientRect())
        .filter(box => box.width > 0 && (box.width < 44 || box.height < 44)).length);
      expect(small).toBe(0);
      await page.screenshot({ path: path.join(outDir, `14-game-services-${locale}.png`), animations: 'disabled' });
      await context.close();
    }
  } finally {
    await app.stop();
  }
});
