import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../helpers/legacyE2e';

/** How wide a field's placeholder is drawn, next to the room the field has for it. */
const placeholderFit = (field: Locator) => field.evaluate((input: HTMLInputElement) => {
  const style = getComputedStyle(input);
  const context = document.createElement('canvas').getContext('2d')!;
  context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  const room = input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  return { text: input.placeholder, needed: Math.ceil(context.measureText(input.placeholder).width), room: Math.floor(room) };
});

const openWizard = async (page: Page, token: string, locale: 'en' | 'ar') => {
  await page.addInitScript(([value, language]) => {
    localStorage.setItem('le3eb_locale', language);
    localStorage.setItem('business_workbench_token', value);
  }, [token, locale]);
  await page.goto('/');
};

test('application wizard: platform sheet, typed play style, one-line recording, service form priced per hour or per match', async ({ page, request }) => {
  page.setDefaultTimeout(10_000);
  const data = { email: `apply-${Date.now()}@local.invalid`, password: 'local-b4-test-only' };
  expect((await request.post('/api/auth/register', { data: { nationality: 'SA', ...data, username: `Apply test ${Date.now()}` } })).status()).toBe(201);
  const token = (await (await request.post('/api/auth/login', { data })).json()).token as string;
  await openWizard(page, token, 'en');
  await page.getByRole('button', { name: 'Me', exact: true }).click();
  await page.getByRole('button', { name: /Become a Player/i }).click();
  const next = page.getByRole('button', { name: 'Next Step', exact: true });

  // Step 1: the standard back arrow and the step counter share the header.
  await expect(page.getByRole('heading', { level: 1, name: 'Become a Player' })).toBeVisible();
  await expect(page.getByText('Step 1 of 4', { exact: true })).toBeVisible();
  await expect(next).toBeDisabled();
  // An empty list says why instead of leaving the page blank.
  const search = page.getByPlaceholder('Search games...');
  await search.fill('zzzz no such game');
  await expect(page.getByText('No games found for "zzzz no such game"', { exact: true })).toBeVisible();
  await search.fill('');
  await page.getByRole('button', { name: 'Chill', exact: true }).click();
  await expect(page.getByText('No games here yet', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Games', exact: true }).click();
  await expect(page.getByText('No games here yet', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Valorant', exact: true }).click();
  await next.click();

  // Step 2: Platform is one row that opens a bottom sheet; nothing changes until Confirm.
  await expect(page.getByText('Step 2 of 4', { exact: true })).toBeVisible();
  const platform = page.locator('#application-platform');
  await expect(platform).toContainText('—');
  await platform.click();
  const sheet = page.getByRole('dialog', { name: 'Platform' });
  await expect(sheet.getByRole('option')).toHaveText(['PC', 'Console']);
  await sheet.getByRole('option', { name: 'Console' }).click();
  await sheet.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(sheet).toBeHidden();
  await expect(platform).toContainText('—');
  await platform.click();
  await sheet.getByRole('option', { name: 'Console' }).click();
  await expect(sheet.getByRole('option', { name: 'Console' })).toHaveAttribute('aria-selected', 'true');
  await sheet.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(sheet).toBeHidden();
  await expect(platform).toContainText('Console');
  // The other fields stay pickers.
  await expect(page.locator('#application-role option')).toHaveText(['—', 'Duelist', 'Initiator', 'Controller', 'Sentinel']);

  // Play style is typed and capped at 20 characters.
  const style = page.getByPlaceholder('Enter play style');
  // The cap counts characters the way the server does and never cuts an emoji in half.
  await style.fill('🎮'.repeat(15));
  await expect(style).toHaveValue('🎮'.repeat(15));
  await style.fill('abcdefghijklmnopqrs🔥');
  await expect(style).toHaveValue('abcdefghijklmnopqrs🔥');
  await style.fill('👨‍👩‍👧‍👦'.repeat(3));
  await expect(style).toHaveValue('👨‍👩‍👧‍👦'.repeat(2));
  await style.fill('');
  await style.pressSequentially('abcdefghijklmnopqrstuvwxyz');
  await expect(style).toHaveValue('abcdefghijklmnopqrst');
  await style.fill('Calm shot-caller who never tilts');
  await expect(style).toHaveValue('Calm shot-caller who');
  await expect(page.locator('#application-style')).toHaveValue('Calm shot-caller who');

  // The screenshot box spans the content width.
  const width = page.viewportSize()!.width;
  const screenshotBox = await page.getByRole('button', { name: 'Add Game Screenshot' }).boundingBox();
  expect(screenshotBox!.width).toBeGreaterThanOrEqual(width - 32 - 1);
  await expect(next).toBeDisabled();
  await page.getByRole('textbox', { name: 'Tell users about your skills and playstyle...' }).fill('Patient duo partner');
  await next.click();

  // Step 3: recording is one row and the cover box spans the content width.
  const record = page.getByRole('button', { name: 'Start Recording', exact: true });
  const recordBox = (await record.boundingBox())!;
  expect(Math.min(recordBox.width, recordBox.height)).toBeGreaterThanOrEqual(44);
  const hint = (await page.getByText('Record a greeting · max 30s', { exact: true }).boundingBox())!;
  expect(hint.y + hint.height / 2).toBeGreaterThan(recordBox.y);
  expect(hint.y + hint.height / 2).toBeLessThan(recordBox.y + recordBox.height);
  await expect(page.getByText(/Max 30 seconds|Record your greeting/)).toHaveCount(0);
  const cover = (await page.getByRole('button', { name: /Upload Cover/ }).boundingBox())!;
  expect(cover.width).toBeGreaterThanOrEqual(width - 32 - 1);
  // Recording is not available yet and says so; this toast is still up when the form opens below.
  await record.click();
  await expect(page.getByText('This feature is not available yet. No changes were saved.', { exact: true })).toBeVisible();
  const earlierToastAt = Date.now();
  await next.click();

  // Step 4 and the service form: price with a unit beside it, no promotion section.
  const submit = page.getByRole('button', { name: 'Submit Application', exact: true });
  await expect(submit).toBeDisabled();
  await page.getByRole('button', { name: 'Add Service', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'New Service' })).toBeVisible();
  await expect(page.getByText(/Promotion/)).toHaveCount(0);
  // A service is priced per hour (the default) or per match.
  const unit = page.getByRole('combobox', { name: 'Unit' });
  await expect(unit.locator('option')).toHaveText(['hour', 'match']);
  await expect(unit).toHaveValue('hour');
  const price = page.getByPlaceholder('Hourly price in coins');
  const priceBox = (await price.boundingBox())!;
  const unitBox = (await unit.boundingBox())!;
  expect(unitBox.x).toBeGreaterThan(priceBox.x + priceBox.width - 1);
  expect(unitBox.y + unitBox.height / 2).toBeGreaterThan(priceBox.y);
  expect(unitBox.y + unitBox.height / 2).toBeLessThan(priceBox.y + priceBox.height);
  expect(Math.min(unitBox.width, unitBox.height)).toBeGreaterThanOrEqual(44);
  // Saving an incomplete form keeps the form open and says why. The message stays readable
  // even when it replaces an earlier toast whose own time is nearly up.
  await page.waitForTimeout(Math.max(0, 2600 - (Date.now() - earlierToastAt)));
  await page.getByRole('button', { name: 'Add Service', exact: true }).click();
  const required = page.getByText('Please fill in all required fields', { exact: true });
  await expect(required).toBeVisible();
  await page.waitForTimeout(2000); // the earlier toast's timer has fired by now
  await expect(required).toBeVisible();
  await expect(required).toBeHidden({ timeout: 3000 });
  await page.getByRole('textbox', { name: 'e.g. Pro Carry Service' }).fill('Ranked duo');
  await price.fill('7');
  await page.getByRole('button', { name: 'Add Service', exact: true }).click();

  // The saved service shows its unit; the row has a pencil (edit) and a delete button.
  await expect(page.getByText('Step 4 of 4', { exact: true })).toBeVisible();
  const row = page.getByText('Ranked duo', { exact: true }).locator('xpath=ancestor::div[.//button][1]');
  await expect(row).toContainText('7');
  await expect(row).toContainText('/ hour');
  const edit = row.getByRole('button', { name: 'Edit Service', exact: true });
  await expect(edit.locator('svg.lucide-pencil')).toBeVisible();
  for (const button of [edit, row.getByRole('button', { name: 'Delete Service', exact: true })]) {
    const box = (await button.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  }
  await edit.click();
  await expect(page.getByRole('heading', { level: 1, name: 'Edit Service' })).toBeVisible();
  await page.getByRole('textbox', { name: 'e.g. Pro Carry Service' }).fill('Ranked duo carry');
  // Switching the unit rewords the price field and keeps the price; the saved row shows the new unit.
  await expect(unit).toHaveValue('hour');
  await unit.selectOption('match');
  const englishFit = await placeholderFit(page.getByPlaceholder('Price per match in coins'));
  expect(englishFit.needed).toBeLessThanOrEqual(englishFit.room);
  await expect(page.getByPlaceholder('Price per match in coins')).toHaveValue('7');
  await expect(page.getByPlaceholder('Hourly price in coins')).toHaveCount(0);
  await page.getByRole('button', { name: 'Save Changes', exact: true }).click();
  await expect(page.getByText('Ranked duo carry', { exact: true })).toBeVisible();
  const editedRow = page.getByText('Ranked duo carry', { exact: true }).locator('xpath=ancestor::div[.//button][1]');
  await expect(editedRow).toContainText('/ match');
  await expect(editedRow).not.toContainText('/ hour');
  // Reopening the service shows the unit it was saved with; switching back works the same way.
  await editedRow.getByRole('button', { name: 'Edit Service', exact: true }).click();
  await expect(unit).toHaveValue('match');
  await unit.selectOption('hour');
  await page.getByRole('button', { name: 'Save Changes', exact: true }).click();
  await expect(editedRow).toContainText('/ hour');

  // Deleting asks first.
  await page.getByRole('button', { name: 'Delete Service', exact: true }).click();
  const confirm = page.getByRole('alertdialog', { name: 'Delete Service' });
  await confirm.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByText('Ranked duo carry', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Delete Service', exact: true }).click();
  await confirm.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByText('Ranked duo carry', { exact: true })).toHaveCount(0);
  await expect(submit).toBeDisabled();

  // Submitting sends the game, introduction, price and the unit the price is charged per.
  await page.getByRole('button', { name: 'Add Service', exact: true }).click();
  await page.getByRole('textbox', { name: 'e.g. Pro Carry Service' }).fill('Ranked duo');
  await unit.selectOption('match');
  await page.getByPlaceholder('Price per match in coins').fill('7');
  await page.getByRole('button', { name: 'Add Service', exact: true }).click();
  await expect(page.getByText('Ranked duo', { exact: true }).locator('xpath=ancestor::div[.//button][1]')).toContainText('/ match');
  const applied = page.waitForRequest(req => req.url().endsWith('/api/companions/apply') && req.method() === 'POST');
  await submit.click();
  expect((await applied).postDataJSON()).toEqual({ gameName: 'Valorant', intro: 'Patient duo partner', hourlyRate: 7, serviceUnit: 'match' });
  await expect(page.getByRole('heading', { name: 'Application Pending' })).toBeVisible();
  await expect(page.getByText(/Step \d of 4/)).toHaveCount(0);
  // The server saved the unit with the application.
  const mine = await (await request.get('/api/companions/me', { headers: { Authorization: `Bearer ${token}` } })).json();
  expect(mine).toMatchObject({ hourlyRate: 7, serviceUnit: 'match', status: 'PENDING_REVIEW' });
});

test('application wizard in Arabic keeps the RTL layout inside the screen', async ({ page, request }) => {
  page.setDefaultTimeout(10_000);
  const data = { email: `apply-ar-${Date.now()}@local.invalid`, password: 'local-b4-test-only' };
  expect((await request.post('/api/auth/register', { data: { nationality: 'SA', ...data, username: `Apply ar ${Date.now()}` } })).status()).toBe(201);
  const token = (await (await request.post('/api/auth/login', { data })).json()).token as string;
  await openWizard(page, token, 'ar');
  const noOverflow = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  const next = page.getByRole('button', { name: 'الخطوة التالية', exact: true });
  await page.getByRole('button', { name: 'أنا', exact: true }).click();
  await page.getByRole('button', { name: /انضم كلاعب/ }).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByText('الخطوة 1 من 4', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Valorant', exact: true }).click();
  await next.click();

  // Labels sit at the start (right) edge and values at the end (left) edge.
  const platform = page.locator('#application-platform');
  const label = (await platform.getByText('المنصة', { exact: true }).boundingBox())!;
  const style = page.getByPlaceholder('أدخل أسلوب اللعب');
  const styleBox = (await style.boundingBox())!;
  const styleLabel = (await page.getByText('أسلوب اللعب', { exact: true }).boundingBox())!;
  expect(label.x).toBeGreaterThan(page.viewportSize()!.width / 2);
  expect(styleBox.x + styleBox.width).toBeLessThanOrEqual(styleLabel.x);
  await expect(style).toHaveCSS('text-align', 'end');
  await noOverflow();
  await platform.click();
  const sheet = page.getByRole('dialog', { name: 'المنصة' });
  await expect(sheet.getByRole('option')).toHaveText(['حاسوب', 'جهاز ألعاب']);
  await sheet.getByRole('option', { name: 'جهاز ألعاب' }).click();
  await sheet.getByRole('button', { name: 'تأكيد', exact: true }).click();
  await expect(platform).toContainText('جهاز ألعاب');
  await page.getByRole('textbox', { name: 'أخبر المستخدمين' }).fill('شريك هادئ');
  await next.click();
  await expect(page.getByText('سجّل تحية · 30 ثانية كحد أقصى', { exact: true })).toBeVisible();
  await noOverflow();
  await next.click();
  await page.getByRole('button', { name: 'إضافة خدمة', exact: true }).click();
  const price = (await page.getByPlaceholder('سعر الساعة بالعملات').boundingBox())!;
  const unit = (await page.getByRole('combobox', { name: 'الوحدة' }).boundingBox())!;
  // In RTL the unit follows the price on its left.
  expect(unit.x + unit.width).toBeLessThanOrEqual(price.x + 1);
  expect(Math.min(unit.width, unit.height)).toBeGreaterThanOrEqual(44);
  const unitPicker = page.getByRole('combobox', { name: 'الوحدة' });
  await expect(unitPicker.locator('option')).toHaveText(['ساعة', 'مباراة']);
  // Per match: the price field is reworded, the longer unit still follows the price on its left.
  await unitPicker.selectOption('match');
  const arabicFit = await placeholderFit(page.getByPlaceholder('سعر المباراة بالعملات'));
  expect(arabicFit.needed).toBeLessThanOrEqual(arabicFit.room);
  const matchPrice = (await page.getByPlaceholder('سعر المباراة بالعملات').boundingBox())!;
  const matchUnit = (await unitPicker.boundingBox())!;
  expect(matchUnit.x + matchUnit.width).toBeLessThanOrEqual(matchPrice.x + 1);
  expect(matchUnit.x).toBeGreaterThanOrEqual(0);
  await noOverflow();
  await page.getByRole('textbox', { name: 'مثال: خدمة لعب احترافية' }).fill('ثنائي مصنف');
  await page.getByPlaceholder('سعر المباراة بالعملات').fill('7');
  await page.getByRole('button', { name: 'إضافة خدمة', exact: true }).click();
  await expect(page.getByText('ثنائي مصنف', { exact: true }).locator('xpath=ancestor::div[.//button][1]')).toContainText('/ مباراة');
  await noOverflow();
});

test('Turkish at 360px: the cover intro placeholder fits its field and the unit picker is a full touch target', async ({ page, request }) => {
  page.setDefaultTimeout(10_000);
  await page.setViewportSize({ width: 360, height: 780 });
  const data = { email: `apply-tr-${Date.now()}@local.invalid`, password: 'local-b4-test-only' };
  expect((await request.post('/api/auth/register', { data: { nationality: 'TR', ...data, username: `Apply tr ${Date.now()}` } })).status()).toBe(201);
  const token = (await (await request.post('/api/auth/login', { data })).json()).token as string;
  await page.addInitScript(([value]) => {
    localStorage.setItem('le3eb_locale', 'tr');
    localStorage.setItem('business_workbench_token', value);
  }, [token]);
  await page.goto('/');
  const next = page.getByRole('button', { name: 'Sonraki Adım', exact: true });
  await page.getByRole('button', { name: 'Profilim', exact: true }).click();
  await page.getByRole('button', { name: /Oyuncu Ol/ }).click();
  await page.getByRole('button', { name: 'Valorant', exact: true }).click();
  await next.click();
  await page.locator('textarea:visible').first().fill('Sabırlı bir ikili ortağı');
  await next.click();
  await expect(page.getByText('Adım 3 / 4', { exact: true })).toBeVisible();
  const fits = await placeholderFit(page.locator('input[type="text"]').last());
  expect(fits.text.length).toBeGreaterThan(10);
  expect(fits.needed).toBeLessThanOrEqual(fits.room);
  await next.click();
  await page.getByRole('button', { name: 'Hizmet Ekle', exact: true }).click();
  const unitPicker = page.getByRole('combobox', { name: 'Birim' });
  const unit = (await unitPicker.boundingBox())!;
  expect(Math.min(unit.width, unit.height)).toBeGreaterThanOrEqual(44);
  const noOverflow = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await noOverflow();
  // Both units are offered, and either wording of the price field fits beside the unit at 360px.
  await expect(unitPicker.locator('option')).toHaveText(['saat', 'maç']);
  const hourly = await placeholderFit(page.getByPlaceholder('Jeton cinsinden saatlik fiyat'));
  expect(hourly.needed).toBeLessThanOrEqual(hourly.room);
  await unitPicker.selectOption('match');
  const perMatch = await placeholderFit(page.getByPlaceholder('Maç başı jeton fiyatı'));
  expect(perMatch.needed).toBeLessThanOrEqual(perMatch.room);
  await noOverflow();
});
