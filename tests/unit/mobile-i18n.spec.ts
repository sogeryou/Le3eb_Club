import { expect, it } from 'vitest';
import { direction, normalizeLocale, translate, formatNumber, formatDate, localeUpper } from '../../mobile/src/lib/locale.js';
it('limits mobile languages and switches Arabic RTL back to Turkish/English LTR', () => {
  expect(normalizeLocale('zh-CN')).toBe('en');
  expect(normalizeLocale('ar')).toBe('ar');
  expect(direction('ar')).toBe('rtl');
  expect(direction('tr')).toBe('ltr');
  expect(direction('en')).toBe('ltr');
  expect(translate('tr', 'mobile.explore')).toBe('Keşfet');
  expect(localeUpper('tr', 'iletişim')).toBe('İLETİŞİM');
  expect(formatNumber('tr', 1234.5)).toBe('1.234,5');
  expect(formatDate('tr', 0)).toContain('1970');
});
