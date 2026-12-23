import type { Locale } from './locale';

export function intlLocale(locale: string): string {
  return locale === 'tr' ? 'tr-TR' : locale === 'en' ? 'en-GB' : locale;
}
/** For display and local search only; account identifiers keep their existing normalization. */
export const displayLower = (value: string, locale: Locale) => value.toLocaleLowerCase(intlLocale(locale));
export const displayUpper = (value: string, locale: Locale) => value.toLocaleUpperCase(intlLocale(locale));
export const formatNumber = (value: number, locale: Locale, options?: Intl.NumberFormatOptions) => new Intl.NumberFormat(intlLocale(locale), options).format(value);
/**
 * A money amount. Arabic gets the symbol-first Latin form inside a left-to-right isolate
 * ("US$18.00"): the Arabic pattern puts the code after the digits, and in a right-to-left line
 * that reads as "$US 18.00".
 */
export function formatMoney(value: number, locale: string, options: Intl.NumberFormatOptions): string {
  if (locale !== 'ar') return new Intl.NumberFormat(intlLocale(locale), options).format(value);
  return '\u2066' + new Intl.NumberFormat('en-GB', options).format(value) + '\u2069';
}
export const formatCurrency = (value: number, currency: string, locale: Locale) => formatMoney(value, locale, { style: 'currency', currency });
