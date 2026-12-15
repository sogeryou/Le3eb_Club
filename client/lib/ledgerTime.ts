import { intlLocale } from '../i18n/format';

/**
 * When a wallet entry happened, the way the history lists it: `Dec 13, 2026 21:04`.
 * Month name and order follow the reader's language; minutes, no seconds, 24-hour clock,
 * Gregorian calendar and Latin digits in every language, in the device time zone.
 */
export function formatLedgerTime(timestamp: number, locale: string): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '—';
  const tag = intlLocale(locale);
  const shared = { calendar: 'gregory', numberingSystem: 'latn' } as const;
  // en-GB would write "13 Dec 2026"; the history uses the month-first English form.
  const day = new Intl.DateTimeFormat(tag === 'en-GB' ? 'en-US' : tag, { ...shared, year: 'numeric', month: 'short', day: 'numeric' }).format(date);
  const time = new Intl.DateTimeFormat(tag, { ...shared, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date);
  return `${day} ${time}`;
}
