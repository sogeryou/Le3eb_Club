import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { DEFAULT_LOCALE, normalizeLocale, resolveInitialLocale, RTL_LOCALES, SUPPORTED_LOCALES, type Locale } from './locale';
import { LOCALE_LABELS, messages, type MessageKey } from './messages';

type I18nContextValue = {
  locale: Locale;
  setLocale: (next: Locale) => void;
  isRtl: boolean;
  t: (key: MessageKey, vars?: Record<string, string | number>) => string;
  supportedLocales: readonly Locale[];
  getLocaleLabel: (value: Locale) => string;
  /** A screen with its own language list (the admin console) names the page language here; null hands it back. */
  setPageLanguage: (page: PageLanguage | null) => void;
};
export type PageLanguage = { lang: string; rtl: boolean };

export const I18nContext = createContext<I18nContextValue | null>(null);

const STORAGE_KEY = 'le3eb_locale';

function applyVars(template: string, vars?: Record<string, string | number>): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? `{${k}}`));
}

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() => {
    if (typeof window === 'undefined') return DEFAULT_LOCALE;
    const browserLanguage = window.navigator.languages?.[0] ?? window.navigator.language;
    let saved: string | null = null;
    try { saved = window.localStorage.getItem(STORAGE_KEY); } catch { /* Browser preference remains usable when storage is unavailable. */ }
    return resolveInitialLocale(saved, browserLanguage);
  });

  const [page, setPageLanguage] = useState<PageLanguage | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    document.documentElement.lang = page?.lang ?? locale;
    document.documentElement.dir = (page ? page.rtl : RTL_LOCALES.has(locale)) ? 'rtl' : 'ltr';
  }, [locale, page]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try { window.localStorage.setItem(STORAGE_KEY, locale); } catch { /* Keep the accessible picker usable without persistence. */ }
  }, [locale]);

  const value = useMemo<I18nContextValue>(() => {
    const dict = messages[locale] ?? messages[DEFAULT_LOCALE];
    return {
      locale,
      setLocale: next => setLocaleState(normalizeLocale(next)),
      isRtl: RTL_LOCALES.has(locale),
      t: (key, vars) => applyVars(dict[key] ?? messages.en[key], vars),
      supportedLocales: SUPPORTED_LOCALES,
      getLocaleLabel: (value: Locale) => LOCALE_LABELS[value],
      setPageLanguage,
    };
  }, [locale]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const context = useContext(I18nContext);
  if (!context) {
    throw new Error('useI18n must be used within I18nProvider');
  }
  return context;
}
