import { expect, it } from 'vitest';
import { browserAuthExchange, MOBILE_AUTH_REDIRECT } from '../../shared/browserAuth';
import { loginDestination } from '../../mobile/src/lib/login-result';
import { webDestination } from '../../mobile/src/lib/config';
import { mobileDictionary } from '../../shared/mobileMessages';
const state = 'a'.repeat(43), code = 'b'.repeat(43), verifier = 'c'.repeat(64);
const url = MOBILE_AUTH_REDIRECT + '?' + new URLSearchParams({ state, code });
it('only exchanges the exact callback with the locally-held verifier and matching state', () => {
  expect(browserAuthExchange(url, state, verifier)).toEqual({ state, code, verifier, redirectUri: MOBILE_AUTH_REDIRECT });
  for (const bad of [url.replace(state, 'd'.repeat(43)), url.replace('//oauth?', '//other?'), url.replace('//oauth?', '//oauth/extra?'),
    url + '&state=' + state, url + '&token=fixture', url + '#fragment', MOBILE_AUTH_REDIRECT + '?state=' + state]) {
    expect(() => browserAuthExchange(bad, state, verifier)).toThrow();
  }
});
it('routes restricted deletion results to the website without session storage or profile continuation', () => {
  expect(loginDestination({ kind: 'deletion' })).toBe('web');
  expect(loginDestination({ kind: 'deletion', executeAfter: Date.now() + 86_400_000, cancellationToken: 'fixture-cancel' } as never)).toBe('web');
  expect(loginDestination({ kind: 'profile', ticket: 'fixture', email: 'fixture@local.invalid' })).toBe('profile');
  expect(loginDestination({ kind: 'confirm-google', ticket: 'fixture', email: 'fixture@local.invalid' })).toBe('email');
});
it('uses configured legal/web routes and never falls back to a development website in release', () => {
  for (const path of ['/', '/privacy', '/terms'] as const) {
    expect(webDestination('https://web.fixture.invalid', false, 'http://localhost:3000', path)).toBe('https://web.fixture.invalid' + path);
    expect(webDestination(undefined, true, 'http://localhost:3000', path)).toBe('http://localhost:3000' + path);
    expect(() => webDestination(undefined, false, 'http://localhost:3000', path)).toThrow('MOBILE_WEB_UNAVAILABLE');
    expect(() => webDestination('http://localhost:3000', false, 'http://localhost:3000', path)).toThrow();
    expect(() => webDestination('https://web.fixture.invalid/extra', false, 'http://localhost:3000', path)).toThrow();
  }
  for (const locale of ['en', 'ar', 'tr'] as const) {
    for (const key of ['mobile.deletion', 'mobile.openWeb', 'mobile.privacy', 'mobile.terms', 'mobile.webUnavailable'] as const) {
      expect(mobileDictionary[locale][key].length).toBeGreaterThan(4);
    }
  }
  expect(new Set(['en', 'ar', 'tr'].map(l => mobileDictionary[l as 'en' | 'ar' | 'tr']['mobile.privacy'])).size).toBe(3);
  expect(new Set(['en', 'ar', 'tr'].map(l => mobileDictionary[l as 'en' | 'ar' | 'tr']['mobile.terms'])).size).toBe(3);
});
