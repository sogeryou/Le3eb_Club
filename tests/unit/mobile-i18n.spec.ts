import { expect, it } from 'vitest';
import { direction, normalizeLocale, translate, formatNumber, formatDate, formatOrderTime, localeUpper } from '../../mobile/src/lib/locale.js';
it('limits mobile languages and switches Arabic RTL back to Turkish/English LTR', () => {
  expect(normalizeLocale('zh-CN')).toBe('en');
  expect(normalizeLocale('ar')).toBe('ar');
  expect(direction('ar')).toBe('rtl');
  expect(direction('tr')).toBe('ltr');
  expect(direction('en')).toBe('ltr');
  expect(translate('tr', 'mobile.me')).toBe('Profilim');
  expect(translate('ar', 'mobile.me')).toBe('أنا');
  expect(localeUpper('tr', 'iletişim')).toBe('İLETİŞİM');
  expect(formatNumber('tr', 1234.5)).toBe('1.234,5');
  expect(formatDate('tr', 0)).toContain('1970');
});
it('writes order times as 2026/12/13 21:04 in every language', () => {
  expect(formatOrderTime(new Date(2026, 11, 13, 21, 4).getTime())).toBe('2026/12/13 21:04');
  expect(formatOrderTime(new Date(2027, 0, 5, 3, 9).getTime())).toBe('2027/01/05 03:09');
  expect(formatOrderTime(null)).toBe('—');
});
