import { mobileDictionary, type MobileMessageKey } from '../../../shared/mobileMessages';
export const locales = ['en', 'ar', 'tr'] as const;
export type MobileLocale = typeof locales[number];
export const languageTags = { en: 'en-US', ar: 'ar-SA', tr: 'tr-TR' } as const;
export const normalizeLocale = (value: string | null): MobileLocale => locales.includes(value as MobileLocale) ? value as MobileLocale : 'en';
export const direction = (locale: MobileLocale) => locale === 'ar' ? 'rtl' : 'ltr';
export const translate = (locale: MobileLocale, key: MobileMessageKey) => mobileDictionary[locale][key];
export const formatNumber = (locale: MobileLocale, value: number) => new Intl.NumberFormat(languageTags[locale], { maximumFractionDigits: 2 }).format(value);
// ar-SA defaults to the Hijri calendar; dates are shown in the Gregorian one, as on the web.
const dateTag = (locale: MobileLocale) => languageTags[locale] + '-u-ca-gregory';
export const formatDate = (locale: MobileLocale, value: number) => new Intl.DateTimeFormat(dateTag(locale), { year: 'numeric', month: 'short', day: 'numeric' }).format(value);
export const localeUpper = (locale: MobileLocale, value: string) => value.toLocaleUpperCase(languageTags[locale]);
export const localeLower = (locale: MobileLocale, value: string) => value.toLocaleLowerCase(languageTags[locale]);
export const formatDateTime = (locale: MobileLocale, value: number) => new Intl.DateTimeFormat(dateTag(locale), { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(value);
const pad = (value: number) => String(value).padStart(2, '0');
/** Order times read the same in every language, as on the web: 2026/12/13 21:04, in the device time zone. */
export function formatOrderTime(value?: number | null) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
export const formatTime = (locale: MobileLocale, value: number) => new Intl.DateTimeFormat(languageTags[locale], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(value);

export const formatUsd = (locale: MobileLocale, value: number) => new Intl.NumberFormat(languageTags[locale], { style: 'currency', currency: 'USD' }).format(value);
type DurationUnit = 'day' | 'hour' | 'minute';
const durationWords = {
  en: { day: ['day', 'days'], hour: ['hour', 'hours'], minute: ['minute', 'minutes'] },
  tr: { day: ['gün', 'gün'], hour: ['saat', 'saat'], minute: ['dakika', 'dakika'] },
  // One, two, three to ten, eleven and above.
  ar: { day: ['يوم واحد', 'يومان', 'أيام', 'يومًا'], hour: ['ساعة واحدة', 'ساعتان', 'ساعات', 'ساعة'], minute: ['دقيقة واحدة', 'دقيقتان', 'دقائق', 'دقيقة'] },
} as const;
/** "7 days", "7 gün", "٧ أيام". Written out here because Hermes does not pluralise Intl unit formats. */
export function formatDuration(locale: MobileLocale, value: number, unit: DurationUnit) {
  const count = formatNumber(locale, value);
  if (locale !== 'ar') return count + ' ' + durationWords[locale][unit][value === 1 ? 0 : 1];
  const words = durationWords.ar[unit];
  if (value === 1) return words[0];
  if (value === 2) return words[1];
  const tail = value % 100;
  return count + ' ' + (tail >= 3 && tail <= 10 ? words[2] : words[3]);
}
