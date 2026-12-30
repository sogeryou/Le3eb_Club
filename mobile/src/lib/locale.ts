import { mobileDictionary, type MobileMessageKey } from '../../../shared/mobileMessages';
export const locales = ['en', 'ar', 'tr'] as const;
export type MobileLocale = typeof locales[number];
export const languageTags = { en: 'en-US', ar: 'ar-SA', tr: 'tr-TR' } as const;
export const normalizeLocale = (value: string | null): MobileLocale => locales.includes(value as MobileLocale) ? value as MobileLocale : 'en';
export const direction = (locale: MobileLocale) => locale === 'ar' ? 'rtl' : 'ltr';
export const translate = (locale: MobileLocale, key: MobileMessageKey) => mobileDictionary[locale][key];
/**
 * Every language shows the digits 0–9, as on the web. Arabic numbers use the Latin pattern outright;
 * dates keep Arabic month names, and whatever digits the platform put in them are turned back to 0–9.
 */
export const latinDigits = (value: string) => value.replace(/[\u0660-\u0669\u06f0-\u06f9]/g, digit => String(digit.charCodeAt(0) & 15)).replace(/\u066c/g, ',').replace(/\u066b/g, '.');
const numberTag = (locale: MobileLocale) => locale === 'ar' ? 'en-US' : languageTags[locale];
/** Keeps a sign or currency symbol on its own side of the digits inside a right-to-left line. */
const isolate = (locale: MobileLocale, value: string) => locale === 'ar' ? '\u2066' + value + '\u2069' : value;
export function formatNumber(locale: MobileLocale, value: number) {
  const text = latinDigits(new Intl.NumberFormat(numberTag(locale), { maximumFractionDigits: 2 }).format(value));
  return value < 0 ? isolate(locale, text) : text;
}
// ar-SA defaults to the Hijri calendar; dates are shown in the Gregorian one, as on the web.
const dateTag = (locale: MobileLocale) => languageTags[locale] + '-u-ca-gregory-nu-latn';
export const formatDate = (locale: MobileLocale, value: number) => latinDigits(new Intl.DateTimeFormat(dateTag(locale), { year: 'numeric', month: 'short', day: 'numeric' }).format(value));
export const localeUpper = (locale: MobileLocale, value: string) => value.toLocaleUpperCase(languageTags[locale]);
export const localeLower = (locale: MobileLocale, value: string) => value.toLocaleLowerCase(languageTags[locale]);
export const formatDateTime = (locale: MobileLocale, value: number) => latinDigits(new Intl.DateTimeFormat(dateTag(locale), { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(value));
const pad = (value: number) => String(value).padStart(2, '0');
/** Order times read the same in every language, as on the web: 2026/12/13 21:04, in the device time zone. */
export function formatOrderTime(value?: number | null) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
/** The same time inside a sentence: kept whole, date first, when the sentence runs right to left. */
export const inlineTime = (value?: number | null) => '\u2066' + formatOrderTime(value) + '\u2069';
export const formatTime = (locale: MobileLocale, value: number) => latinDigits(new Intl.DateTimeFormat(numberTag(locale), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(value));

/** US dollars as the web writes them: US$20.00 in English and Arabic (symbol first, even in a right-to-left line), 20,00 $ in Turkish. */
export const formatUsd = (locale: MobileLocale, value: number) => isolate(locale, latinDigits(new Intl.NumberFormat(locale === 'tr' ? 'tr-TR' : 'en-GB', { style: 'currency', currency: 'USD' }).format(value)));
type DurationUnit = 'day' | 'hour' | 'minute';
const durationWords = {
  en: { day: ['day', 'days'], hour: ['hour', 'hours'], minute: ['minute', 'minutes'] },
  tr: { day: ['gün', 'gün'], hour: ['saat', 'saat'], minute: ['dakika', 'dakika'] },
  // One, two, three to ten, eleven and above.
  ar: { day: ['يوم واحد', 'يومان', 'أيام', 'يومًا'], hour: ['ساعة واحدة', 'ساعتان', 'ساعات', 'ساعة'], minute: ['دقيقة واحدة', 'دقيقتان', 'دقائق', 'دقيقة'] },
} as const;
/** "7 days", "7 gün", "7 أيام". Written out here because Hermes does not pluralise Intl unit formats. */
export function formatDuration(locale: MobileLocale, value: number, unit: DurationUnit) {
  const count = formatNumber(locale, value);
  if (locale !== 'ar') return count + ' ' + durationWords[locale][unit][value === 1 ? 0 : 1];
  const words = durationWords.ar[unit];
  if (value === 1) return words[0];
  if (value === 2) return words[1];
  const tail = value % 100;
  return count + ' ' + (tail >= 3 && tail <= 10 ? words[2] : words[3]);
}

/** Text a user wrote, shown in its own direction line by line, so Latin text keeps its punctuation in place inside an Arabic screen. */
export const userText = (value: string) => value.split('\n').map(line => '\u2068' + line + '\u2069').join('\n');
