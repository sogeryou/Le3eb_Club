import { expect, test, type Page } from '@playwright/test';
import { BUSINESS_TOKEN_KEY, BUSINESS_UI_AUTH_KEY } from '../../client/router/routes';
import { LOCAL_SEED_PASSWORD } from '../../scripts/seed-local';
import { isolatedApp } from '../helpers/isolatedApp';

/**
 * Page patrol: a safety net for frontend refactors. The app has no per-page
 * URLs, so the patrol reaches pages the way users do: it opens each bottom tab,
 * clicks every button on it, then a few buttons on the page that opened. After
 * every click no page may crash (React error screen or uncaught exception).
 * It checks that pages open, not what they show; the feature specs do that.
 */
const TABS = ['Home', 'Community', 'Messages', 'Me'];
// Leaves the session or destroys data the rest of the patrol still needs.
const SKIP = /log ?out|sign ?out|delete|remove|deactivate|unbind|block/i;
const CRASH_TEXT = '页面出现异常';
const FOLLOW_UP_CLICKS = 6;
// The Vite dev client's live-reload socket closes when a page is replaced mid-load; that is not an app crash.
const isDevServerNoise = (error: Error) => /WebSocket closed without opened/.test(error.message);

async function buttonNames(page: Page) {
  return page.evaluate(() => {
    const names = new Set<string>();
    for (const button of Array.from(document.querySelectorAll('button'))) {
      const box = button.getBoundingClientRect();
      if (button.disabled || box.width === 0 || box.height === 0) continue;
      const name = (button.getAttribute('aria-label') || button.innerText || '').trim().replace(/\s+/g, ' ');
      if (name && name.length <= 60) names.add(name);
    }
    return [...names];
  });
}

// Icon-only back buttons must still have a name for screen readers (and tests).
async function unnamedBackButtons(page: Page) {
  return page.evaluate(() => Array.from(document.querySelectorAll('button'))
    .filter(button => button.querySelector('svg.lucide-arrow-left, svg.lucide-chevron-left'))
    .filter(button => !(button.getAttribute('aria-label') || button.innerText || button.title || '').trim())
    .map(button => button.outerHTML.slice(0, 120)));
}

async function patrol(page: Page, origin: string, label: string) {
  const crashes: string[] = [];
  const unnamed = new Set<string>();
  page.on('pageerror', error => { if (!isDevServerNoise(error)) crashes.push(`${label}: uncaught ${error.message}`); });
  const assertHealthy = async (where: string) => {
    if (await page.getByText(CRASH_TEXT).count()) crashes.push(`${label}: error screen after ${where}`);
    for (const html of await unnamedBackButtons(page).catch(() => [])) unnamed.add(`${where}: ${html}`);
    expect(crashes, crashes.join('\n')).toEqual([]);
  };
  // Back to a tab through the tab bar; a full reload only when a dialog or page hides it.
  const openTab = async (tab: string, reload = false) => {
    if (!reload) {
      await page.keyboard.press('Escape');
      const clicked = await page.getByRole('button', { name: tab, exact: true }).last()
        .click({ timeout: 1_000 }).then(() => true, () => false);
      if (clicked) return page.waitForTimeout(200);
    }
    await page.goto(origin);
    await page.getByRole('button', { name: tab, exact: true }).last().click();
    await page.waitForTimeout(500);
  };
  let clicks = 0;
  for (const tab of TABS) {
    await openTab(tab, true);
    await assertHealthy(tab);
    const names = (await buttonNames(page)).filter(name => !SKIP.test(name) && !TABS.includes(name));
    if (process.env.PATROL_DEBUG) console.log(label, tab, names.length, JSON.stringify(names));
    for (const name of names) {
      const started = Date.now();
      await openTab(tab);
      const target = page.getByRole('button', { name, exact: true }).first();
      if (!(await target.isVisible())) continue;
      await target.click({ timeout: 800 }).catch(() => undefined);
      clicks += 1;
      await page.waitForTimeout(300);
      await assertHealthy(`${tab} › ${name}`);
      // Only buttons the newly opened page added, not the shared header and tab bar.
      const fresh = (await buttonNames(page)).filter(n => !SKIP.test(n) && !names.includes(n) && !TABS.includes(n));
      for (const next of fresh.slice(0, FOLLOW_UP_CLICKS)) {
        const button = page.getByRole('button', { name: next, exact: true }).first();
        if (!(await button.isVisible().catch(() => false))) continue;
        await button.click({ timeout: 800 }).catch(() => undefined);
        clicks += 1;
        await page.waitForTimeout(200);
        await assertHealthy(`${tab} › ${name} › ${next}`);
      }
      if (process.env.PATROL_DEBUG) console.log(label, tab, name, Date.now() - started, 'ms');
    }
  }
  expect([...unnamed], 'back buttons without an accessible name').toEqual([]);
  return clicks;
}

for (const account of [
  { label: 'buyer', email: 'buyer1@local.le3eb.invalid' },
  { label: 'player', email: 'pubg@local.le3eb.invalid' },
]) {
  test(`every page a ${account.label} can reach opens without crashing`, async ({ page }) => {
    test.setTimeout(300_000);
    const app = await isolatedApp({ client: true });
    try {
      const login = await page.request.post(app.origin + '/api/auth/login', { data: { email: account.email, password: LOCAL_SEED_PASSWORD } });
      expect(login.ok()).toBe(true);
      const { token } = await login.json();
      await page.addInitScript(({ key, token }) => {
        localStorage.setItem(key, token);
        localStorage.setItem('le3eb_locale', 'en');
      }, { key: BUSINESS_TOKEN_KEY, token });
      const clicks = await patrol(page, app.origin, account.label);
      expect(clicks).toBeGreaterThan(20);
    } finally {
      await app.stop();
    }
  });
}

test('every admin console section opens without crashing', async ({ page }) => {
  test.setTimeout(180_000);
  const app = await isolatedApp({ client: true });
  try {
    const login = await page.request.post(app.origin + '/api/auth/login', { data: { email: 'admin@local.le3eb.invalid', password: LOCAL_SEED_PASSWORD } });
    expect(login.ok()).toBe(true);
    const { token } = await login.json();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.addInitScript(({ key, uiKey, token }) => {
      localStorage.setItem(key, token);
      localStorage.setItem('le3eb_locale', 'en');
      sessionStorage.setItem(uiKey, '1');
    }, { key: BUSINESS_TOKEN_KEY, uiKey: BUSINESS_UI_AUTH_KEY, token });
    const crashes: string[] = [];
    page.on('pageerror', error => { if (!isDevServerNoise(error)) crashes.push(`uncaught ${error.message}`); });
    await page.goto(app.origin + '/admin');
    await page.waitForLoadState('networkidle');
    const sections = (await buttonNames(page)).filter(name => !SKIP.test(name));
    expect(sections.length).toBeGreaterThan(5);
    for (const name of sections) {
      await page.goto(app.origin + '/admin');
      const target = page.getByRole('button', { name, exact: true }).first();
      if (!(await target.isVisible())) continue;
      await target.click({ timeout: 2_000 }).catch(() => undefined);
      await page.waitForTimeout(300);
      if (await page.getByText(CRASH_TEXT).count()) crashes.push(`error screen after ${name}`);
      expect(crashes, crashes.join('\n')).toEqual([]);
    }
  } finally {
    await app.stop();
  }
});
