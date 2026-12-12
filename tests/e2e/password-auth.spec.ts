import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { isolatedApp } from '../helpers/isolatedApp';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';
import { accountDeletionCopy } from '../../client/components/accountDeletionCopy';

const LOCALE_EXPECTATIONS = {
  en: {
    dir: 'ltr',
    login: 'Log in',
    emailCodeTab: 'Email code',
    passwordTab: 'Password',
    email: /^Email/,
    password: /^Password/,
    forgotPassword: 'Forgot password?',
    sendResetCode: 'Send reset code',
    code: 'Verification code',
    newPassword: /^New password/,
    confirmNewPassword: /^Confirm new password/,
    resetSubmit: 'Reset password',
    passwordResetDone: 'Password updated. Log in with your new password.',
    me: 'Me',
    settings: 'Settings',
    setPassword: 'Set Password',
    changePassword: 'Change Password',
    currentPasswordLabel: 'Current Password',
    newPasswordLabel: 'New Password',
    confirmPasswordLabel: 'Confirm New Password',
    updatePasswordBtn: 'Update Password',
    homeHeading: 'Trending Realms',
    googleLabel: 'Continue with Google',
  },
  ar: {
    dir: 'rtl',
    login: 'تسجيل الدخول',
    emailCodeTab: 'رمز البريد',
    passwordTab: 'كلمة المرور',
    email: /^البريد الإلكتروني/,
    password: /^كلمة المرور/,
    forgotPassword: 'نسيت كلمة المرور؟',
    sendResetCode: 'إرسال رمز إعادة التعيين',
    code: 'رمز التحقق',
    newPassword: /^كلمة المرور الجديدة/,
    confirmNewPassword: /^تأكيد كلمة المرور الجديدة/,
    resetSubmit: 'إعادة تعيين كلمة المرور',
    passwordResetDone: 'تم تحديث كلمة المرور. سجّل الدخول بكلمة المرور الجديدة.',
    me: 'أنا',
    settings: 'الإعدادات',
    setPassword: 'تعيين كلمة المرور',
    changePassword: 'تغيير كلمة المرور',
    currentPasswordLabel: 'كلمة المرور الحالية',
    newPasswordLabel: 'كلمة المرور الجديدة',
    confirmPasswordLabel: 'تأكيد كلمة المرور الجديدة',
    updatePasswordBtn: 'تحديث كلمة المرور',
    homeHeading: 'العوالم الشائعة',
    googleLabel: 'المتابعة باستخدام Google',
  },
  tr: {
    dir: 'ltr',
    login: 'Giriş yap',
    emailCodeTab: 'E-posta kodu',
    passwordTab: 'Şifre',
    email: /^E-posta/,
    password: /^Şifre/,
    forgotPassword: 'Şifreni mi unuttun?',
    sendResetCode: 'Sıfırlama kodu gönder',
    code: 'Doğrulama kodu',
    newPassword: /^Yeni şifre/,
    confirmNewPassword: /^Yeni şifreyi onayla/,
    resetSubmit: 'Şifreyi sıfırla',
    passwordResetDone: 'Şifreniz güncellendi. Yeni şifrenizle giriş yapın.',
    me: 'Profilim',
    settings: 'Ayarlar',
    setPassword: 'Şifre Belirle',
    changePassword: 'Şifreyi Değiştir',
    currentPasswordLabel: 'Mevcut Şifre',
    newPasswordLabel: 'Yeni Şifre',
    confirmPasswordLabel: 'Yeni Şifreyi Onayla',
    updatePasswordBtn: 'Şifreyi Güncelle',
    homeHeading: 'Popüler Oyunlar',
    googleLabel: 'Google ile devam et',
  },
} as const;

type LocaleKey = keyof typeof LOCALE_EXPECTATIONS;

function readLogLines(root: string): string[] {
  try {
    return readFileSync(path.join(root, 'logs/dev.log'), 'utf8').split('\n').filter(Boolean);
  } catch {
    return [];
  }
}

async function pollEmailCode(root: string, email: string, purpose: 'login' | 'reset_password', afterLines: number) {
  let found = '';
  await expect.poll(() => {
    const lines = readLogLines(root).slice(afterLines);
    for (let i = lines.length - 1; i >= 0; i -= 1) {
      const line = lines[i];
      if (!line.includes('auth_email_code') || !line.includes(email)) continue;
      const parsed = JSON.parse(line);
      if (parsed.purpose === purpose) {
        found = parsed.code;
        break;
      }
    }
    return found;
  }, { timeout: 6000 }).toMatch(/^\d{6}$/);
  return found;
}

async function assertNoHorizontalOverflow(page: Page, expectedDir: 'ltr' | 'rtl', expectedLang: LocaleKey) {
  const viewport = page.viewportSize()!;
  await expect(page.locator('html')).toHaveAttribute('dir', expectedDir);
  await expect(page.locator('html')).toHaveAttribute('lang', expectedLang);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
}

test('password login, lockout, set/change password, forgot/reset password, and cross-device revocation', async ({ browser }) => {
  test.setTimeout(90_000);
  const app = await isolatedApp({
    client: true,
    env: { GOOGLE_AUTH_CLIENT_ID: 'fixture-client.apps.googleusercontent.com' },
  });
  const deviceAContext = await browser.newContext({ viewport: { width: 375, height: 812 } });
  const deviceBContext = await browser.newContext({ viewport: { width: 375, height: 812 } });
  const mockGoogle = async (context: typeof deviceAContext) => {
    await context.route(/^https?:\/\/(?!127\.0\.0\.1:)/, route => {
      if (route.request().url().startsWith('https://accounts.google.com/gsi/client')) {
        return route.fulfill({
          contentType: 'application/javascript',
          body: `window.google={accounts:{id:{initialize(){},renderButton(host){const b=document.createElement('button');b.type='button';b.textContent='Continue with Google';b.style.cssText='width:100%;min-height:44px;border-radius:999px;background:#1f1630;color:#fff;border:1px solid #40305a;font-weight:700;';host.append(b);}}}};`,
        });
      }
      return route.abort();
    });
  };
  await mockGoogle(deviceAContext);
  await mockGoogle(deviceBContext);

  const pageA = await deviceAContext.newPage();
  const pageB = await deviceBContext.newPage();
  pageA.setDefaultTimeout(15_000);
  pageB.setDefaultTimeout(15_000);

  try {
    // 1. Register a passwordless user via API welcome flow so Device A and Device B both hold active sessions.
    const email = 'e2e-passwordless@local.le3eb.invalid';
    const beforeReg = readLogLines(app.root).length;
    expect((await pageA.request.post(app.origin + '/api/auth/email-code/send', { data: { email, purpose: 'login' } })).ok()).toBe(true);
    const regCode = await pollEmailCode(app.root, email, 'login', beforeReg);
    const proof = await (await pageA.request.post(app.origin + '/api/auth/welcome/email', { data: { email, code: regCode } })).json();
    const sessionA = await (await pageA.request.post(app.origin + '/api/auth/welcome/complete', {
      headers: { Authorization: `Bearer ${proof.ticket}` },
      data: { username: 'NoPassPlayer', gender: 'M', genderConfirmed: true, useDefaultAvatar: true, country: 'SA', birthDate: '2000-02-02' },
    })).json();
    const sessionB = await (await pageB.request.post(app.origin + '/api/auth/refresh', {
      data: { refreshToken: sessionA.refreshToken },
    })).json();

    await pageA.goto(app.origin);
    await pageA.evaluate(({ key, token }) => {
      localStorage.setItem('le3eb_locale', 'en');
      localStorage.setItem(key, token);
    }, { key: BUSINESS_TOKEN_KEY, token: sessionA.token });
    await pageA.reload();
    await expect(pageA.getByRole('heading', { name: 'Trending Realms' })).toBeVisible();

    await pageB.goto(app.origin);
    await pageB.evaluate(({ key, token }) => {
      localStorage.setItem('le3eb_locale', 'en');
      localStorage.setItem(key, token);
    }, { key: BUSINESS_TOKEN_KEY, token: sessionB.token });
    await pageB.reload();
    await expect(pageB.getByRole('heading', { name: 'Trending Realms' })).toBeVisible();

    // 2. Device A navigates to Me -> Settings -> Set Password (passwordless mode).
    await pageA.getByRole('button', { name: 'Me', exact: true }).click();
    await pageA.getByRole('button', { name: 'Settings', exact: true }).click();
    await expect(pageA.getByRole('button', { name: 'Set Password', exact: true })).toBeVisible();
    await pageA.getByRole('button', { name: 'Set Password', exact: true }).click();
    await expect(pageA.getByRole('heading', { name: 'Set Password' })).toBeVisible();
    await expect(pageA.getByLabel('Current Password')).toHaveCount(0);

    await pageA.getByLabel('New Password', { exact: true }).fill('FirstPass2026!');
    await pageA.getByLabel('Confirm New Password', { exact: true }).fill('FirstPass2026!');
    await pageA.getByRole('button', { name: 'Set Password', exact: true }).click();
    await expect(pageA.locator('p[role="status"]')).toContainText('Password set.');

    // Page transitions to Change Password mode automatically and keeps Device A signed in.
    await expect(pageA.getByRole('heading', { name: 'Change Password' })).toBeVisible();
    await expect(pageA.getByLabel('Current Password')).toBeVisible();

    // Device B's old session is immediately revoked on reload.
    await pageB.reload();
    await expect(pageB.getByRole('heading', { name: 'Find your next teammate' })).toBeVisible();

    // 3. Device A changes password (wrong current rejected first, then valid change).
    await pageA.getByLabel('Current Password').fill('WrongCurrent99!');
    await pageA.getByLabel('New Password', { exact: true }).fill('SecondPass2026!');
    await pageA.getByLabel('Confirm New Password', { exact: true }).fill('SecondPass2026!');
    await pageA.getByRole('button', { name: 'Update Password', exact: true }).click();
    await expect(pageA.getByRole('alert')).toContainText('current password is incorrect');

    await pageA.getByLabel('Current Password').fill('FirstPass2026!');
    await pageA.getByRole('button', { name: 'Update Password', exact: true }).click();
    await expect(pageA.locator('p[role="status"]')).toContainText('Password updated.');

    // 4. Device B signs in with the new password on the WelcomeAuth password tab (keeping Email code, Google, legal links).
    await pageB.getByRole('button', { name: 'Log in', exact: true }).click();
    await expect(pageB.getByRole('tab', { name: 'Email code' })).toHaveAttribute('aria-selected', 'true');
    await expect(pageB.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
    await expect(pageB.getByRole('link', { name: 'Privacy Policy' })).toBeVisible();
    await expect(pageB.getByRole('link', { name: 'Terms of Service' })).toBeVisible();

    await pageB.getByRole('tab', { name: 'Password' }).click();
    await pageB.getByRole('textbox', { name: /^Email/ }).fill(email);
    await pageB.getByLabel(/^Password/).fill('SecondPass2026!');
    await pageB.getByRole('button', { name: 'Log in', exact: true }).click();
    await expect(pageB.getByRole('heading', { name: 'Trending Realms' })).toBeVisible();

    // 5. Sign out Device A and test Forgot Password -> Email verification code -> Reset -> Login.
    await pageA.evaluate(() => { localStorage.removeItem('business_workbench_token'); sessionStorage.clear(); });
    await pageA.goto(app.origin);
    await pageA.getByRole('button', { name: 'Log in', exact: true }).click();
    await pageA.getByRole('tab', { name: 'Password' }).click();
    await pageA.getByRole('textbox', { name: /^Email/ }).fill(email);
    await pageA.getByRole('button', { name: 'Forgot password?' }).click();
    await expect(pageA.getByRole('heading', { name: 'Reset password' })).toBeVisible();

    const beforeReset = readLogLines(app.root).length;
    await pageA.getByRole('button', { name: 'Send reset code' }).click();
    await expect(pageA.getByRole('heading', { name: 'Set a new password' })).toBeVisible();
    const resetCode = await pollEmailCode(app.root, email, 'reset_password', beforeReset);

    await pageA.getByRole('textbox', { name: 'Verification code' }).fill(resetCode);
    await pageA.getByLabel(/^New password/).fill('ResetPass2026!');
    await pageA.getByLabel(/^Confirm new password/).fill('ResetPass2026!');
    await pageA.getByRole('button', { name: 'Reset password', exact: true }).click();
    await expect(pageA.getByRole('status')).toContainText('Password updated. Log in with your new password.');

    // Device B (which signed in earlier) must be kicked out after Device A reset the password!
    await pageB.reload();
    await expect(pageB.getByRole('heading', { name: 'Find your next teammate' })).toBeVisible();

    // Device A logs in with the newly reset password.
    await pageA.getByLabel(/^Password/).fill('ResetPass2026!');
    await pageA.getByRole('button', { name: 'Log in', exact: true }).click();
    await expect(pageA.getByRole('heading', { name: 'Trending Realms' })).toBeVisible();

    // 6. Verify cooling-period password login enters restricted cancellation screen (no business token) and can cancel.
    const coolingEmail = 'buyer1@local.le3eb.invalid';
    const buyer1Login = await (await pageA.request.post(app.origin + '/api/auth/login', {
      data: { email: coolingEmail, password: LOCAL_SEED_PASSWORD },
    })).json();
    const beforeDel = readLogLines(app.root).length;
    expect((await pageA.request.post(app.origin + '/api/account/deletion/code', {
      headers: { Authorization: `Bearer ${buyer1Login.token}` },
      data: {},
    })).ok()).toBe(true);
    let delCode = '';
    await expect.poll(() => {
      const lines = readLogLines(app.root).slice(beforeDel);
      const row = [...lines].reverse().find(line => line.includes('auth_email_code') && line.includes(`delete:${buyer1Login.user.id}`));
      delCode = row ? JSON.parse(row).code : '';
      return delCode;
    }, { timeout: 6000 }).toMatch(/^\d{6}$/);
    const delPreview = await (await pageA.request.get(app.origin + '/api/account/deletion', {
      headers: { Authorization: `Bearer ${buyer1Login.token}` },
    })).json();
    expect((await pageA.request.post(app.origin + '/api/account/deletion', {
      headers: { Authorization: `Bearer ${buyer1Login.token}` },
      data: {
        code: delCode,
        confirmCoins: true,
        abandonDiamonds: true,
        diamondBalance: delPreview.diamonds,
        assetRevision: delPreview.revision,
      },
    })).status()).toBe(202);

    await pageB.getByRole('button', { name: 'Log in', exact: true }).click();
    await pageB.getByRole('tab', { name: 'Password' }).click();
    await pageB.getByRole('textbox', { name: /^Email/ }).fill(coolingEmail);
    await pageB.getByLabel(/^Password/).fill(LOCAL_SEED_PASSWORD);
    await pageB.getByRole('button', { name: 'Log in', exact: true }).click();
    const enDelCopy = accountDeletionCopy('en');
    await expect(pageB.getByRole('heading', { name: enDelCopy.pending })).toBeVisible();
    expect(await pageB.evaluate(key => localStorage.getItem(key), BUSINESS_TOKEN_KEY)).toBeNull();
    await pageB.getByRole('button', { name: enDelCopy.cancel }).click();
    await expect(pageB.getByRole('heading', { name: enDelCopy.cancelled })).toBeVisible();
    await pageB.getByRole('button', { name: enDelCopy.exit }).click();

    // 7. Verify password login rate-limit lockout error alert in browser on a seeded account.
    await pageB.getByRole('button', { name: 'Log in', exact: true }).click();
    await pageB.getByRole('tab', { name: 'Password' }).click();
    await pageB.getByRole('textbox', { name: /^Email/ }).fill('buyer2@local.le3eb.invalid');
    for (let i = 1; i <= 5; i += 1) {
      await pageB.getByLabel(/^Password/).fill(`WrongPass${i}!`);
      await pageB.getByRole('button', { name: 'Log in', exact: true }).click();
      if (i < 5) {
        await expect(pageB.getByRole('alert')).toContainText('Incorrect email or password.');
      } else {
        await expect(pageB.getByRole('alert')).toContainText('Too many failed login attempts.');
      }
    }
  } finally {
    await deviceAContext.close();
    await deviceBContext.close();
    await app.stop();
  }
});

test('trilingual (en/ar/tr) password screens, RTL layout, responsive widths, and acceptance screenshots', async ({ browser }, info) => {
  test.setTimeout(120_000);
  const app = await isolatedApp({
    client: true,
    env: { GOOGLE_AUTH_CLIENT_ID: 'fixture-client.apps.googleusercontent.com' },
  });
  const screenshotDir = process.env.PASSWORD_SCREENSHOTS
    ? 'docs/testing/password/screenshots'
    : info.outputPath('password-screenshots');
  mkdirSync(screenshotDir, { recursive: true });

  try {
    // Prepare one password-bearing account (seeded buyer1) and one passwordless account.
    const noPassEmail = 'trilingual-nopass@local.le3eb.invalid';
    const beforeReg = readLogLines(app.root).length;
    const apiContext = await browser.newContext();
    const apiPage = await apiContext.newPage();
    expect((await apiPage.request.post(app.origin + '/api/auth/email-code/send', { data: { email: noPassEmail, purpose: 'login' } })).ok()).toBe(true);
    const code = await pollEmailCode(app.root, noPassEmail, 'login', beforeReg);
    const proof = await (await apiPage.request.post(app.origin + '/api/auth/welcome/email', { data: { email: noPassEmail, code } })).json();
    const noPassSession = await (await apiPage.request.post(app.origin + '/api/auth/welcome/complete', {
      headers: { Authorization: `Bearer ${proof.ticket}` },
      data: { username: 'TriPlayer', gender: 'F', genderConfirmed: true, useDefaultAvatar: true, country: 'TR', birthDate: '1998-06-15' },
    })).json();
    const withPassSession = await (await apiPage.request.post(app.origin + '/api/auth/login', {
      data: { email: 'buyer1@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD },
    })).json();
    await apiContext.close();

    for (const locale of ['en', 'ar', 'tr'] as const) {
      const exp = LOCALE_EXPECTATIONS[locale];
      const context = await browser.newContext({ viewport: { width: 375, height: 812 } });
      await context.route(/^https?:\/\/(?!127\.0\.0\.1:)/, route => {
        if (route.request().url().startsWith('https://accounts.google.com/gsi/client')) {
          return route.fulfill({
            contentType: 'application/javascript',
            body: `window.google={accounts:{id:{initialize(){},renderButton(host){const b=document.createElement('button');b.type='button';b.textContent=${JSON.stringify(exp.googleLabel)};b.style.cssText='width:100%;min-height:44px;border-radius:999px;background:#1f1630;color:#fff;border:1px solid #40305a;font-weight:700;';host.append(b);}}}};`,
          });
        }
        return route.abort();
      });
      await context.route('**/api/auth/email-code/send', route => route.fulfill({
        json: { ok: true, purpose: 'reset_password', expiresInSec: 300, cooldownSec: 60 },
      }));

      const page = await context.newPage();
      page.setDefaultTimeout(15_000);
      try {
        // A. Welcome -> Password Login (375px mobile + 1280px desktop width check)
        await page.addInitScript(lang => localStorage.setItem('le3eb_locale', lang), locale);
        await page.goto(app.origin);
        await page.getByRole('button', { name: exp.login, exact: true }).click();
        await page.getByRole('tab', { name: exp.passwordTab, exact: true }).click();
        await expect(page.getByRole('button', { name: exp.forgotPassword, exact: true })).toBeVisible();
        // The language picker lives on the welcome screen and in Settings only.
        await expect(page.getByRole('combobox')).toHaveCount(0);
        await expect(page.getByRole('button', { name: exp.googleLabel, exact: true })).toBeVisible();
        await assertNoHorizontalOverflow(page, exp.dir, locale);
        await page.screenshot({ path: path.join(screenshotDir, `login-password-${locale}.png`), animations: 'disabled', fullPage: true });

        // Check desktop width (1280x800) has zero overflow too.
        await page.setViewportSize({ width: 1280, height: 800 });
        await assertNoHorizontalOverflow(page, exp.dir, locale);
        await page.setViewportSize({ width: 375, height: 812 });

        // B. Forgot Password -> Reset Verify screen (375px mobile)
        await page.getByRole('textbox', { name: exp.email }).fill('player@example.com');
        await page.getByRole('button', { name: exp.forgotPassword, exact: true }).click();
        await page.getByRole('button', { name: exp.sendResetCode, exact: true }).click();
        await expect(page.getByRole('textbox', { name: exp.code })).toBeVisible();
        await expect(page.getByRole('combobox')).toHaveCount(0);
        if (locale === 'ar') {
          await expect(page.getByLabel(exp.newPassword)).toHaveAttribute('placeholder', '8 إلى 20 حرفًا');
        }
        await assertNoHorizontalOverflow(page, exp.dir, locale);
        await page.screenshot({ path: path.join(screenshotDir, `reset-password-${locale}.png`), animations: 'disabled', fullPage: true });

        // C. Settings -> Change Password page (account WITH password)
        await page.evaluate(({ key, token, lang }) => {
          localStorage.setItem('le3eb_locale', lang);
          localStorage.setItem(key, token);
        }, { key: BUSINESS_TOKEN_KEY, token: withPassSession.token, lang: locale });
        await page.goto(app.origin);
        await expect(page.getByRole('heading', { name: exp.homeHeading })).toBeVisible();
        await page.getByRole('button', { name: exp.me, exact: true }).click();
        await page.getByRole('button', { name: exp.settings, exact: true }).click();
        await page.getByRole('button', { name: exp.changePassword, exact: true }).click();
        await expect(page.getByRole('heading', { name: exp.changePassword })).toBeVisible();
        await expect(page.getByLabel(exp.currentPasswordLabel, { exact: true })).toBeVisible();
        await assertNoHorizontalOverflow(page, exp.dir, locale);
        await page.screenshot({ path: path.join(screenshotDir, `change-password-${locale}.png`), animations: 'disabled', fullPage: true });

        // Check desktop width on Change Password page.
        await page.setViewportSize({ width: 1280, height: 800 });
        await assertNoHorizontalOverflow(page, exp.dir, locale);
        await page.setViewportSize({ width: 375, height: 812 });

        // D. Settings -> Set Password page (account WITHOUT password)
        await page.evaluate(({ key, token, lang }) => {
          localStorage.setItem('le3eb_locale', lang);
          localStorage.setItem(key, token);
        }, { key: BUSINESS_TOKEN_KEY, token: noPassSession.token, lang: locale });
        await page.goto(app.origin);
        await expect(page.getByRole('heading', { name: exp.homeHeading })).toBeVisible();
        await page.getByRole('button', { name: exp.me, exact: true }).click();
        await page.getByRole('button', { name: exp.settings, exact: true }).click();
        await page.getByRole('button', { name: exp.setPassword, exact: true }).click();
        await expect(page.getByRole('heading', { name: exp.setPassword })).toBeVisible();
        await expect(page.getByLabel(exp.currentPasswordLabel, { exact: true })).toHaveCount(0);
        if (locale === 'ar') {
          await expect(page.getByLabel(exp.newPasswordLabel, { exact: true })).toHaveAttribute('placeholder', '8 إلى 20 حرفًا');
        }
        await assertNoHorizontalOverflow(page, exp.dir, locale);
        await page.screenshot({ path: path.join(screenshotDir, `set-password-${locale}.png`), animations: 'disabled', fullPage: true });
      } finally {
        await page.close();
        await context.close();
      }
    }
  } finally {
    await app.stop();
  }
});
