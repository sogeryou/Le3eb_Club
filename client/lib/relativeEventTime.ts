const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;

type EventLanguage = 'en' | 'ar';

const relativeFormat = {
  en: new Intl.RelativeTimeFormat('en', { numeric: 'always' }),
  ar: new Intl.RelativeTimeFormat('ar', { numeric: 'always' }),
};

function elapsedUnit(age: number) {
  if (age < HOUR) return { unit: 'minute', duration: MINUTE } as const;
  if (age < DAY) return { unit: 'hour', duration: HOUR } as const;
  return { unit: 'day', duration: DAY } as const;
}

export function formatRelativeEventTime(timestamp: number, now: number, language: EventLanguage, timeZone?: string) {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return '—';

  const age = now - timestamp;
  if (age < MINUTE) return language === 'ar' ? 'الآن' : 'Just now';
  if (age < WEEK) {
    const { unit, duration } = elapsedUnit(age);
    return relativeFormat[language].format(-Math.floor(age / duration), unit);
  }

  const locale = language === 'ar' ? 'ar' : 'en-GB';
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
