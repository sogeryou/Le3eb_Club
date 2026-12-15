import { normalizeServiceUnit, type ServiceUnit } from '@shared/serviceUnits';
import { intlLocale } from './format';
import type { Locale } from './locale';

type UnitCopy = {
  /** The unit on its own, after a spelled-out slash: "7 / match". */
  name: string;
  /** Tight suffix beside a price on a card: "7 /h". */
  suffix: string;
  /** Caption under a price: "per hour". */
  per: string;
  /** Placeholder of the price field on the service form. */
  pricePlaceholder: string;
  /** Counted forms by plural category; `other` is the fallback. */
  count: Partial<Record<Intl.LDMLPluralRule, string>> & { other: string };
};

const copy: Record<ServiceUnit, Record<Locale, UnitCopy>> = {
  hour: {
    en: { name: 'hour', suffix: '/h', per: 'per hour', pricePlaceholder: 'Hourly price in coins', count: { one: '{n} hour', other: '{n} hours' } },
    ar: { name: 'ساعة', suffix: '/س', per: 'لكل ساعة', pricePlaceholder: 'سعر الساعة بالعملات',
      count: { one: 'ساعة واحدة', two: 'ساعتان', few: '{n} ساعات', other: '{n} ساعة' } },
    tr: { name: 'saat', suffix: '/sa', per: 'saat başına', pricePlaceholder: 'Jeton cinsinden saatlik fiyat', count: { other: '{n} saat' } },
  },
  match: {
    en: { name: 'match', suffix: '/match', per: 'per match', pricePlaceholder: 'Price per match in coins', count: { one: '{n} match', other: '{n} matches' } },
    ar: { name: 'مباراة', suffix: '/مباراة', per: 'لكل مباراة', pricePlaceholder: 'سعر المباراة بالعملات',
      count: { one: 'مباراة واحدة', two: 'مباراتان', few: '{n} مباريات', other: '{n} مباراة' } },
    tr: { name: 'maç', suffix: '/maç', per: 'maç başına', pricePlaceholder: 'Maç başı jeton fiyatı', count: { other: '{n} maç' } },
  },
};

// A service is priced per hour or per match. Like the server, anything else reads as per hour.
const unitCopy = (unit: unknown, locale: Locale) => copy[normalizeServiceUnit(unit)][locale] ?? copy[normalizeServiceUnit(unit)].en;

/** "hour" / "match" in the reader's language. */
export function localizeServiceUnit(unit: unknown, locale: Locale): string {
  return unitCopy(unit, locale).name;
}

/** "/h" / "/match": the short form beside a price on a companion card. */
export function serviceUnitSuffix(unit: unknown, locale: Locale): string {
  return unitCopy(unit, locale).suffix;
}

/** "per hour" / "per match": the caption under a price. */
export function perServiceUnit(unit: unknown, locale: Locale): string {
  return unitCopy(unit, locale).per;
}

/** Placeholder for the price field while this unit is selected. */
export function servicePricePlaceholder(unit: unknown, locale: Locale): string {
  return unitCopy(unit, locale).pricePlaceholder;
}

/**
 * What an order's quantity counts: "3 matches", "1 hour", "ساعتان", "3 maç".
 * Digits stay as they are everywhere else on the order pages.
 */
export function serviceQuantity(quantity: number, unit: unknown, locale: Locale): string {
  const forms = unitCopy(unit, locale).count;
  const form = forms[new Intl.PluralRules(intlLocale(locale)).select(quantity)] ?? forms.other;
  return form.replace('{n}', String(quantity));
}
