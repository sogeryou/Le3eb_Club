import type { Locale } from './locale';

const arabicUnits: Record<string, string> = {
  hour: 'ساعة',
  game: 'لعبة',
  match: 'مباراة',
  session: 'جلسة',
  time: 'مرة',
  minute: 'دقيقة',
};

export function localizeServiceUnit(unit: string, locale: Locale): string {
  if (locale !== 'ar') return unit;
  const normalized = unit.trim().toLowerCase();
  const minuteCount = /^(\d+)\s*min(?:ute)?s?$/.exec(normalized);
  if (minuteCount) return `${minuteCount[1]} دقيقة`;
  return arabicUnits[normalized] ?? unit;
}
