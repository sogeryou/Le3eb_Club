const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;

export type EventLanguage = 'en' | 'ar' | 'tr';

const relativeFormat = {
  en: new Intl.RelativeTimeFormat('en', { numeric: 'always' }),
  ar: new Intl.RelativeTimeFormat('ar', { numeric: 'always' }),
  tr: new Intl.RelativeTimeFormat('tr-TR', { numeric: 'always' }),
};
const justNow: Record<EventLanguage, string> = { en: 'Just now', ar: 'الآن', tr: 'Şimdi' };
const dateLocale: Record<EventLanguage, string> = { en: 'en-GB', ar: 'ar', tr: 'tr-TR' };

/** Locales without their own relative-time copy fall back to English. */
export const eventLanguage = (locale: string): EventLanguage => locale === 'ar' || locale === 'tr' ? locale : 'en';

function elapsedUnit(age: number) {
  if (age < HOUR) return { unit: 'minute', duration: MINUTE } as const;
  if (age < DAY) return { unit: 'hour', duration: HOUR } as const;
  return { unit: 'day', duration: DAY } as const;
}

export function formatRelativeEventTime(timestamp: number, now: number, language: EventLanguage, timeZone?: string) {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return '—';

  const age = now - timestamp;
  if (age < MINUTE) return justNow[language];
  if (age < WEEK) {
    const { unit, duration } = elapsedUnit(age);
    return relativeFormat[language].format(-Math.floor(age / duration), unit);
  }

  const locale = dateLocale[language];
  const calendar = 'gregory';
  const yearFormat = new Intl.DateTimeFormat(locale, { year: 'numeric', calendar, timeZone });
  const includeYear = yearFormat.format(date) !== yearFormat.format(now);
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric', month: 'short', year: includeYear ? 'numeric' : undefined, calendar, timeZone,
  }).format(date);
}

export function nextRelativeEventTimeUpdate(timestamp: number, now: number) {
  const age = now - timestamp;
  if (!Number.isFinite(new Date(timestamp).getTime()) || age >= WEEK) return DAY;
  if (age < 0) return Math.min(DAY, MINUTE - age);
  const { duration } = elapsedUnit(age);
  return duration - age % duration;
}
