import { useI18n } from './I18nProvider';
import { intlLocale } from './format';

export function LocalizedNumber({ value, options }: { value: number | string; options?: Intl.NumberFormatOptions }) {
  const { locale } = useI18n();
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) ? new Intl.NumberFormat(intlLocale(locale), options).format(number) : String(value);
}
