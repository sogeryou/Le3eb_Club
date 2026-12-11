import type { Locale } from './locale';

export function intlLocale(locale: string): string {
  return locale === 'tr' ? 'tr-TR' : locale === 'en' ? 'en-GB' : locale;
}
/** For display and local search only; account identifiers keep their existing normalization. */
export const displayLower = (value: string, locale: Locale) => value.toLocaleLowerCase(intlLocale(locale));
export const displayUpper = (value: string, locale: Locale) => value.toLocaleUpperCase(intlLocale(locale));
export const formatNumber = (value: number, locale: Locale, options?: Intl.NumberFormatOptions) => new Intl.NumberFormat(intlLocale(locale), options).format(value);
export const formatCurrency = (value: number, currency: string, locale: Locale) =>
  new Intl.NumberFormat(intlLocale(locale), { style: 'currency', currency }).format(value);
