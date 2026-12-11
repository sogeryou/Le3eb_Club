import { messages } from './messages';
import type { Locale } from './locale';
import { useI18n } from './I18nProvider';
import { AR_SOURCE_LABELS } from '../original/source-labels';
import { TR_SOURCE_LABELS } from './source-tr';

const turkishMessages = Object.fromEntries(Object.entries(messages.en).map(([key, value]) => [value, messages.tr[key as keyof typeof messages.en]]));

/** Translate authored interface copy, never user content or persisted enum values. */
export function sourceCopy(locale: Locale, text: string, arabic?: string, vars?: Record<string, string | number>): string {
  const translated = locale === 'ar' ? arabic ?? AR_SOURCE_LABELS[text] ?? text
    : locale === 'tr' ? TR_SOURCE_LABELS[text] ?? turkishMessages[text] ?? text : text;
  return vars ? translated.replace(/\{(\w+)\}/g, (match, key: string) => String(vars[key] ?? match)) : translated;
}

export function useSourceCopy() {
  const { locale } = useI18n();
  return (text: string, arabic?: string, vars?: Record<string, string | number>) => sourceCopy(locale, text, arabic, vars);
}
