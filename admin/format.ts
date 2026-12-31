import { formatOrderTime } from '../client/lib/orderTime';

/**
 * One time and one number form for the whole console, the same in every language:
 * 2026/12/13 21:04 and digits 0–9. The isolate keeps them in order inside a right-to-left line.
 */
export const adminTime = (value?: number | null) => value ? `\u2066${formatOrderTime(value)}\u2069` : '—';
export const adminNumber = (value: number, options?: Intl.NumberFormatOptions) => new Intl.NumberFormat('en-US', options).format(value);

import { formatCurrency } from '../client/i18n/format';
import type { AdminLocale } from './adminLocale';
/** Money keeps each app language's own form; Chinese uses the English one. */
export const adminMoney = (value: number, currency: string, locale: AdminLocale) => formatCurrency(value, currency, locale === 'zh' ? 'en' : locale);
