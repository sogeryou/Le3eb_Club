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
