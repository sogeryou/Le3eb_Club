import { describe, expect, it } from 'vitest';
import { DEFAULT_LOCALE, SUPPORTED_LOCALES, isLocale, normalizeLocale, resolveInitialLocale, RTL_LOCALES } from '../../client/i18n/locale';
import { countNoun } from '../../client/i18n/count';
import { messages } from '../../client/i18n/messages';

describe('web locale preferences', () => {
  it('supports only English, Arabic and Turkish', () => {
    expect(SUPPORTED_LOCALES).toEqual(['en', 'ar', 'tr']);
    expect(Object.keys(messages).sort()).toEqual(['ar', 'en', 'tr']);
    expect(DEFAULT_LOCALE).toBe('en');
    for (const value of ['zh-CN', 'fr', 'ru', 'de', 'unknown']) {
      expect(isLocale(value)).toBe(false);
      expect(normalizeLocale(value)).toBe('en');
    }
    expect(RTL_LOCALES.has('ar')).toBe(true);
    expect(RTL_LOCALES.has('tr')).toBe(false);
  });
  it('honors stored preferences before the browser, migrating obsolete preferences to English', () => {
    expect(resolveInitialLocale('ar', 'tr-TR')).toBe('ar');
    expect(resolveInitialLocale('tr', 'en-US')).toBe('tr');
    for (const value of ['zh-CN', 'fr', 'ru', 'invalid']) expect(resolveInitialLocale(value, 'tr-TR')).toBe('en');
    expect(resolveInitialLocale(null, 'tr-TR')).toBe('tr');
    expect(resolveInitialLocale(null, 'AR-sa')).toBe('ar');
    expect(resolveInitialLocale(null, 'en-US')).toBe('en');
    for (const value of ['zh-CN', 'fr-FR', 'ru-RU']) expect(resolveInitialLocale(null, value)).toBe('en');
    expect(resolveInitialLocale(null, undefined)).toBe('en');
  });
  it('uses singular Turkish count nouns independently of tab headings', () => {
    for (const quantity of [0, 1, 2, 100]) {
      expect(`${quantity} ${countNoun('tr', 'Followers')}`).toBe(`${quantity} Takipçi`);
      expect(`${quantity} ${countNoun('tr', 'Orders')}`).toBe(`${quantity} Sipariş`);
      expect(`${quantity} ${countNoun('tr', 'Ratings')}`).toBe(`${quantity} Değerlendirme`);
      expect(`${quantity} ${countNoun('tr', 'reviews')}`).toBe(`${quantity} Değerlendirme`);
    }
    expect(countNoun('en', 'Followers')).toBe('Followers');
    expect(messages.tr['contacts.tabFollowers']).toBe('Takipçiler');
    expect(messages.tr['settings.termsOfService']).toBe('Hizmet Şartları');
  });
});
