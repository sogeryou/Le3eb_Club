export const SUPPORTED_LOCALES = ['en', 'ar', 'tr'] as const;

export type Locale = (typeof SUPPORTED_LOCALES)[number];

export const DEFAULT_LOCALE: Locale = 'en';

export const RTL_LOCALES: ReadonlySet<Locale> = new Set(['ar']);

export function isLocale(value: string): value is Locale {
  return SUPPORTED_LOCALES.includes(value as Locale);
}

export function normalizeLocale(value: string | null | undefined): Locale {
  if (!value) return DEFAULT_LOCALE;
  const language = value.trim().toLowerCase().split('-')[0];
  return isLocale(language) ? language : DEFAULT_LOCALE;
}

/** A saved preference wins, including obsolete values that migrate to English. */
export function resolveInitialLocale(saved: string | null | undefined, browserLanguage?: string): Locale {
  return normalizeLocale(saved?.trim() ? saved : browserLanguage);
}
