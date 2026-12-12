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
  if (locale !== 'ar' && locale !== 'tr') return unit;
  const normalized = unit.trim().toLowerCase();
  const minuteCount = /^(\d+)\s*min(?:ute)?s?$/.exec(normalized);
  if (locale === 'tr') {
    if (minuteCount) return `${new Intl.NumberFormat('tr-TR').format(Number(minuteCount[1]))} dakika`;
    return ({ hour: 'saat', game: 'oyun', match: 'maç', session: 'oturum', time: 'kez', minute: 'dakika' } as Record<string, string>)[normalized] ?? unit;
  }
  if (minuteCount) return `${minuteCount[1]} دقيقة`;
  return arabicUnits[normalized] ?? unit;
}
