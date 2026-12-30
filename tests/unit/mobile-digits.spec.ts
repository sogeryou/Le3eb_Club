import { describe, expect, it } from 'vitest';
import { inlineTime, formatDate, formatDateTime, formatDuration, formatNumber, formatTime, formatUsd, latinDigits, locales } from '../../mobile/src/lib/locale';

const foreignDigits = /[\u0660-\u0669\u06f0-\u06f9\u066b\u066c]/;
const when = Date.UTC(2026, 11, 13, 21, 4);

describe('digits are 0–9 in every language', () => {
  it.each(locales)('%s numbers, money, dates and durations', locale => {
    const shown = [formatNumber(locale, 3000), formatNumber(locale, -1234.5), formatUsd(locale, 20), formatDate(locale, when), formatDateTime(locale, when), formatTime(locale, when),
      formatDuration(locale, 7, 'day'), formatDuration(locale, 12, 'hour')];
    for (const text of shown) { expect(text).not.toMatch(foreignDigits); expect(text).toMatch(/[0-9]/); }
  });
  it('writes Arabic amounts as the web does', () => {
    expect(formatNumber('ar', 3000)).toBe('3,000');
    expect(formatUsd('ar', 20)).toBe('\u2066US$20.00\u2069');
    expect(formatUsd('en', 20)).toBe('US$20.00');
    // The minus stays in front of the digits inside a right-to-left line.
    expect(formatNumber('ar', -200)).toBe('\u2066-200\u2069');
    expect(formatNumber('en', -200)).toBe('-200');
    expect(formatDuration('ar', 7, 'day')).toBe('7 أيام');
  });
  it('keeps a time inside a sentence in one left-to-right piece', () => {
    expect(inlineTime(new Date(2026, 11, 13, 21, 4).getTime())).toBe('\u20662026/12/13 21:04\u2069');
  });
  it('turns Arabic-Indic and Persian digits and separators back', () => {
    expect(latinDigits('٣٬٠٠٠٫٥٠ ۱۲')).toBe('3,000.50 12');
  });
});

it('isolates each line of user text', async () => {
  const { userText } = await import('../../mobile/src/lib/locale');
  expect(userText('Count me in.')).toBe('\u2068Count me in.\u2069');
  expect(userText('a\nb')).toBe('\u2068a\u2069\n\u2068b\u2069');
});
