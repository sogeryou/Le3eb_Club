import type { Locale } from './locale';
import { useI18n } from './I18nProvider';
import { useSourceCopy } from './sourceCopy';

const turkishCountNouns = {
  Followers: 'Takipçi', Fans: 'Takipçi', Following: 'Takip',
  Orders: 'Sipariş', Ratings: 'Değerlendirme', reviews: 'Değerlendirme',
} as const;
type CountNoun = keyof typeof turkishCountNouns;

/** Turkish nouns following a quantity stay singular, including zero. */
export function countNoun(locale: Locale, noun: CountNoun): string {
  return locale === 'tr' ? turkishCountNouns[noun] : noun;
}

export function CountLabel({ noun, arabic }: { noun: CountNoun; arabic?: string }) {
  const { locale } = useI18n();
  const copy = useSourceCopy();
  return copy(countNoun(locale, noun), arabic);
}
