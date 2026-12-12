import { expect, it } from 'vitest';
import { browserAuthExchange, MOBILE_AUTH_REDIRECT } from '../../shared/browserAuth';
import { deletionDeadline, loginDestination } from '../../mobile/src/lib/login-result';
import { buildMobileRegionSignals } from '../../mobile/src/lib/region-signals';
import { webDestination } from '../../mobile/src/lib/config';
import { direction } from '../../mobile/src/lib/locale';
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
it('routes restricted #46 deletion and deletion-request results safely without session storage or profile continuation', () => {
  const executeAfter = Date.now() + 7 * 86_400_000;
  const deletionResult = { kind: 'deletion' as const, executeAfter, cancellationToken: 'fixture-cancel' };
  expect(loginDestination(deletionResult)).toBe('web');
  expect(deletionDeadline(deletionResult)).toBe(executeAfter);
  expect(loginDestination({ kind: 'deletion', executeAfter, cancellationToken: null })).toBe('web');
  expect(loginDestination({ kind: 'deletion-request', deletionToken: 'fixture-del-req', accountStatus: 'FROZEN' })).toBe('blocked');
  expect(loginDestination({ kind: 'deletion-request', deletionToken: 'fixture-del-req', accountStatus: 'RISK_HOLD' })).toBe('blocked');
  expect(deletionDeadline({ kind: 'deletion-request', deletionToken: 'fixture-del-req', accountStatus: 'FROZEN' })).toBeUndefined();
  expect(loginDestination({ kind: 'profile', ticket: 'fixture', email: 'fixture@local.invalid' })).toBe('profile');
  expect(loginDestination({ kind: 'confirm-google', ticket: 'fixture', email: 'fixture@local.invalid' })).toBe('email');
  expect(loginDestination({ kind: 'confirm-apple', ticket: 'fixture', email: 'fixture@local.invalid' })).toBe('email');
});
it('builds valid #47 mobile region signals from OS locale and timezone while omitting invalid values', () => {
  expect(buildMobileRegionSignals('ios', 'ar-SA', 'Asia/Riyadh')).toEqual({
    platform: 'ios', systemLanguage: 'ar-SA', timezone: 'Asia/Riyadh',
  });
  expect(buildMobileRegionSignals('android', 'tr-TR', 'Europe/Istanbul')).toEqual({
    platform: 'android', systemLanguage: 'tr-TR', timezone: 'Europe/Istanbul',
  });
  expect(buildMobileRegionSignals('ios', 'invalid_lang!!!', 'Not/A_Zone')).toEqual({
    platform: 'ios',
  });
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
    for (const key of ['mobile.deletion', 'mobile.deletionDeadline', 'mobile.openWeb', 'mobile.privacy', 'mobile.terms', 'mobile.webUnavailable'] as const) {
      expect(mobileDictionary[locale][key].length).toBeGreaterThan(4);
    }
  }
  expect(direction('ar')).toBe('rtl');
  expect(direction('en')).toBe('ltr');
  expect(direction('tr')).toBe('ltr');
  expect(new Set(['en', 'ar', 'tr'].map(l => mobileDictionary[l as 'en' | 'ar' | 'tr']['mobile.deletion'])).size).toBe(3);
  expect(new Set(['en', 'ar', 'tr'].map(l => mobileDictionary[l as 'en' | 'ar' | 'tr']['mobile.deletionDeadline'])).size).toBe(3);
  expect(new Set(['en', 'ar', 'tr'].map(l => mobileDictionary[l as 'en' | 'ar' | 'tr']['mobile.openWeb'])).size).toBe(3);
  expect(new Set(['en', 'ar', 'tr'].map(l => mobileDictionary[l as 'en' | 'ar' | 'tr']['mobile.privacy'])).size).toBe(3);
  expect(new Set(['en', 'ar', 'tr'].map(l => mobileDictionary[l as 'en' | 'ar' | 'tr']['mobile.terms'])).size).toBe(3);
});
