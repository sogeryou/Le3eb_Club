import { useI18n } from './I18nProvider';
import { intlLocale } from './format';

export function LocalizedNumber({ value, options }: { value: number | string; options?: Intl.NumberFormatOptions }) {
  const { locale } = useI18n();
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) ? new Intl.NumberFormat(intlLocale(locale), options).format(number) : String(value);
}

// Keep the sign and digits in one box when an Arabic label precedes the amount.
export function LtrAmount({ children }: { children: import('react').ReactNode }) {
  return <bdi dir="ltr" className="inline-block whitespace-nowrap [unicode-bidi:isolate]">{children}</bdi>;
}
