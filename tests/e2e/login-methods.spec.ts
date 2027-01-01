import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import jwt from 'jsonwebtoken';
import { expect as baseExpect, test, type Browser, type Page } from '@playwright/test';
import { BUSINESS_TOKEN_KEY } from '../../client/router/routes';
import { loginMethodsCopy } from '../../client/original/loginMethodsCopy';
import { welcomeCopy } from '../../client/components/auth/welcomeCopy';
import { LANGUAGES_DATA } from '../../client/original/languages';
import { messages } from '../../client/i18n/messages';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { isolatedApp } from '../helpers/isolatedApp';

// Settings > Login methods against the real backend. Google is the only fake: a local key signs
// the ID tokens and the Google button is a stub that hands one to the page.
const expect = baseExpect.configure({ timeout: 15_000 });
const clientId = 'login-methods-e2e.apps.googleusercontent.com';
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwks = JSON.stringify({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'lm-e2e', alg: 'RS256', use: 'sig' }] });
const googleToken = (nonce: string, email: string, sub: string) => jwt.sign(
  { nonce, email, sub, email_verified: true }, privateKey,
  { algorithm: 'RS256', keyid: 'lm-e2e', issuer: 'https://accounts.google.com', audience: clientId, expiresIn: 300 },
);
const gsiStub = `window.google={accounts:{id:{initialize(o){window.__gsi=o},renderButton(host){const b=document.createElement('button');b.type='button';b.textContent='Google test account';b.onclick=()=>window.__signGoogle(window.__gsi.nonce).then(c=>window.__gsi.callback({credential:c}));host.append(b);}}}};`;

const shotDir = process.env.LOGIN_METHODS_SCREENSHOTS ?? '';
if (shotDir) mkdirSync(shotDir, { recursive: true });
const shot = async (page: Page, name: string) => {
  if (shotDir) await page.screenshot({ path: path.join(shotDir, name + '.png'), animations: 'disabled' });
};

const codeLines = (root: string) => {
  try { return readFileSync(path.join(root, 'logs/dev.log'), 'utf8').split('\n').filter(Boolean); } catch { return []; }
};
async function emailCode(root: string, email: string, purpose: string, after: number) {
  let found = '';
  await expect.poll(() => {
    for (const line of codeLines(root).slice(after).reverse()) {
      if (!line.includes('auth_email_code') || !line.includes(email)) continue;
      const parsed = JSON.parse(line);
      if (parsed.purpose === purpose) { found = parsed.code; break; }
    }
    return found;
  }).toMatch(/^\d{6}$/);
  return found;
}

let stub: Server;
test.beforeAll(async () => {
  stub = createServer((req, res) => {
    if (req.url === '/certs') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(jwks); return; }
    res.writeHead(404); res.end();
  });
  await new Promise<void>(resolve => stub.listen(0, '127.0.0.1', resolve));
});
test.afterAll(async () => { await new Promise<void>(resolve => stub.close(() => resolve())); });

test('Settings login methods: link Google, turn on email login and unlink Google with a 6-digit code, in en and ar', async ({ browser }) => {
  test.setTimeout(360_000);
  const address = stub.address();
  if (!address || typeof address === 'string') throw new Error('stub did not bind');
  const app = await isolatedApp({ client: true, startupTimeoutMs: 120_000, env: {
    GOOGLE_AUTH_CLIENT_ID: clientId,
    GOOGLE_TEST_STUB_ORIGIN: `http://127.0.0.1:${address.port}`,
    NODE_OPTIONS: `--import=${pathToFileURL(path.resolve('tests/helpers/googleOAuthStub.mjs')).href}`,
  } });
  const api = async (route: string, body?: unknown, token?: string, method = 'POST') => {
    const res = await fetch(app.origin + route, {
      method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      ...(method === 'GET' ? {} : { body: JSON.stringify(body ?? {}) }),
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  const login = async (email: string) => {
    const res = await api('/api/auth/login', { email, password: LOCAL_SEED_PASSWORD });
    expect(res.status, email).toBe(200);
    return res.body.token as string;
  };
  /** A new account made with Google only: no password and no separate email proof. */
  const googleOnly = async (email: string, sub: string, username: string) => {
    const { body: started } = await api('/api/auth/welcome/google/start');
    const { body: proof } = await api('/api/auth/welcome/google', { credential: googleToken(started.nonce, email, sub), nonce: started.nonce });
    expect(proof.kind).toBe('profile');
    const done = await api('/api/auth/welcome/complete', { username, gender: 'M', genderConfirmed: true, useDefaultAvatar: true, country: 'SA', birthDate: '2000-02-02' }, proof.ticket);
    expect(done.status).toBe(201);
    return done.body.token as string;
  };

  const open = async (browser: Browser, token: string, locale: 'en' | 'ar', google: { email: string; sub: string }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: locale === 'ar' ? 'ar-SA' : 'en-US' });
    await context.route('https://accounts.google.com/gsi/client**', route => route.fulfill({ contentType: 'application/javascript', body: gsiStub }));
    await context.exposeFunction('__signGoogle', (nonce: string) => googleToken(nonce, google.email, google.sub));
    await context.addInitScript(({ authToken, key, loc }) => {
      localStorage.setItem(key, authToken);
      localStorage.setItem('le3eb_locale', loc);
    }, { authToken: token, key: BUSINESS_TOKEN_KEY, loc: locale });
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    await page.goto(app.origin);
    await expect(page.locator('html')).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
    const nav = LANGUAGES_DATA[locale === 'ar' ? 'Arabic' : 'English'];
    await page.getByRole('button', { name: nav.me, exact: true }).first().click();
    await page.getByRole('button', { name: nav.settings }).first().click();
    // The row and the page keep the v4 name, Linked Accounts.
    const title = messages[locale]['settings.linkedAccounts'];
    await expect(page.getByRole('button', { name: title })).toBeVisible();
    await shot(page, `${locale}-00-settings`);
    await page.getByRole('button', { name: title }).click();
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    return { context, page };
  };

  try {
    for (const [locale, account] of [['en', 'buyer1'], ['ar', 'buyer2']] as const) {
      const copy = loginMethodsCopy(locale);
      const email = `${account}@local.le3eb.invalid`;
      const google = { email, sub: 'google-' + account };
      const token = await login(email);
      const { context, page } = await open(browser, token, locale, google);
      try {
        // A password account: email login is on, Google is not linked.
        await expect(page.getByText(copy.on, { exact: true })).toBeVisible();
        await expect(page.getByRole('button', { name: copy.link, exact: true })).toBeVisible();
        await expect(page.getByText(copy.linked, { exact: true })).toHaveCount(0);
        await shot(page, `${locale}-01-overview`);

        // Picking a Google account with another email is explained and changes nothing.
        await page.getByRole('button', { name: copy.link, exact: true }).click();
        await expect(page.getByText(copy.chooseGoogle(email))).toBeVisible();
        google.email = `someone-${locale}@gmail.com`;
        await page.getByRole('button', { name: 'Google test account' }).click();
        await expect(page.getByRole('alert')).toHaveText(copy.differentEmail(email));
        await shot(page, `${locale}-02-google-other-email`);
        expect((await api('/api/auth/login-methods', undefined, token, 'GET')).body.googleLinked).toBe(false);

        // The right Google account leads to the code step; a wrong code sends it back to Google.
        google.email = email;
        let mark = codeLines(app.root).length;
        await page.getByRole('button', { name: 'Google test account' }).click();
        await expect(page.getByText(copy.codeSent(email))).toBeVisible();
        const linkCode = await emailCode(app.root, email, 'link_google', mark);
        await shot(page, `${locale}-03-code-step`);
        await page.getByLabel(copy.codeLabel).fill(linkCode === '000000' ? '111111' : '000000');
        await page.getByRole('button', { name: copy.confirm, exact: true }).click();
        await expect(page.getByRole('alert')).toHaveText(copy.codeInvalidGoogle);
        await expect(page.getByText(copy.chooseGoogle(email))).toBeVisible();
        await page.getByRole('button', { name: 'Google test account' }).click();
        await page.getByLabel(copy.codeLabel).fill(linkCode);
        await page.getByRole('button', { name: copy.confirm, exact: true }).click();
        await expect(page.getByText(copy.linked, { exact: true })).toBeVisible();
        await expect(page.getByRole('button', { name: copy.unlink, exact: true })).toBeVisible();
        await shot(page, `${locale}-04-google-linked`);

        // Unlink: confirm first, then the code, then every session ends and the login opens.
        await page.getByRole('button', { name: copy.unlink, exact: true }).click();
        const confirm = page.getByRole('dialog', { name: copy.unlinkTitle });
        await expect(confirm).toContainText(copy.unlinkBody);
        await shot(page, `${locale}-05-unlink-confirm`);
        mark = codeLines(app.root).length;
        await confirm.getByRole('button', { name: copy.unlink, exact: true }).click();
        const unlinkCode = await emailCode(app.root, email, 'unlink_google', mark);
        await page.getByLabel(copy.codeLabel).fill(unlinkCode);
        await page.getByRole('button', { name: copy.confirm, exact: true }).click();
        await expect(page.getByRole('status')).toHaveText(welcomeCopy[locale].googleUnlinked);
        await expect(page.getByRole('heading', { name: welcomeCopy[locale].login })).toBeVisible();
        await expect.poll(() => page.evaluate(key => localStorage.getItem(key), BUSINESS_TOKEN_KEY)).toBeNull();
        await shot(page, `${locale}-06-signed-out`);
        expect((await api('/api/auth/login-methods', undefined, token, 'GET')).status).toBe(401);
      } finally {
        await context.close();
      }

      // A Google-only account: email login is off and Google cannot be unlinked yet.
      const onlyEmail = `google-only-${locale}@gmail.com`;
      const onlyToken = await googleOnly(onlyEmail, 'google-only-' + locale, 'GoogleOnly' + locale.toUpperCase() + randomUUID().slice(0, 4));
      const second = await open(browser, onlyToken, locale, { email: onlyEmail, sub: 'google-only-' + locale });
      try {
        const p = second.page;
        await expect(p.getByText(copy.linked, { exact: true })).toBeVisible();
        await expect(p.getByRole('button', { name: copy.unlink, exact: true })).toHaveCount(0);
        await expect(p.getByText(copy.lastMethod)).toBeVisible();
        await shot(p, `${locale}-07-google-only`);
        const mark = codeLines(app.root).length;
        await p.getByRole('button', { name: copy.turnOn, exact: true }).click();
        const code = await emailCode(app.root, onlyEmail, 'link_email', mark);
        await p.getByLabel(copy.codeLabel).fill(code);
        await p.getByRole('button', { name: copy.confirm, exact: true }).click();
        await expect(p.getByText(copy.on, { exact: true })).toBeVisible();
        await expect(p.getByRole('button', { name: copy.unlink, exact: true })).toBeVisible();
        await shot(p, `${locale}-08-email-login-on`);
      } finally {
        await second.context.close();
      }
    }
  } finally {
    await app.stop();
  }
});
