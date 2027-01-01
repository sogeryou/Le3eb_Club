import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { I18nContext, useI18n } from '../client/i18n/I18nProvider';
import { isLocale, type Locale } from '../client/i18n/locale';
import { messages } from '../client/i18n/messages';
import { zhMessages } from './zhMessages';

/** The console's languages: the app's three and Chinese, which only the console has. */
export const ADMIN_LOCALES = ['zh', 'en', 'ar', 'tr'] as const;
export type AdminLocale = (typeof ADMIN_LOCALES)[number];
export const ADMIN_LOCALE_LABELS: Record<AdminLocale, string> = { zh: '中文', en: 'English', ar: 'العربية', tr: 'Türkçe' };
export const ADMIN_LOCALE_KEY = 'le3eb_admin_locale';

const isAdminLocale = (value: unknown): value is AdminLocale => ADMIN_LOCALES.includes(value as AdminLocale);

/**
 * The choice saved in this browser wins. Without one, a Chinese browser gets Chinese and any
 * other browser gets the language the app is in, which itself follows the browser.
 */
export function resolveAdminLocale(saved: string | null | undefined, browserLanguages: readonly string[], appLocale: Locale): AdminLocale {
  if (isAdminLocale(saved)) return saved;
  const first = browserLanguages[0]?.trim().toLowerCase().split('-')[0];
  return first === 'zh' ? 'zh' : appLocale;
}

type AdminI18n = { locale: AdminLocale; setLocale: (next: AdminLocale) => void; isRtl: boolean };
const AdminI18nContext = createContext<AdminI18n | null>(null);

const applyVars = (template: string, vars?: Record<string, string | number>) =>
  vars ? template.replace(/\{(\w+)\}/g, (_, key: string) => String(vars[key] ?? `{${key}}`)) : template;

/**
 * Puts the console in its own language. Everything below still reads the app's `useI18n()`:
 * `t` answers in the console's language, and `locale` is the nearest app locale (English for
 * Chinese) for code that only knows the app's three. Copy that has Chinese reads `useAdminLocale()`.
 */
export function AdminI18nProvider({ children }: { children: React.ReactNode }) {
  const app = useI18n();
  const [locale, setLocaleState] = useState<AdminLocale>(() => {
    if (typeof window === 'undefined') return app.locale;
    let saved: string | null = null;
    try { saved = window.localStorage.getItem(ADMIN_LOCALE_KEY); } catch { /* The picker still works without storage. */ }
    return resolveAdminLocale(saved, window.navigator.languages?.length ? window.navigator.languages : [window.navigator.language], app.locale);
  });
  const isRtl = locale === 'ar';
  const { setPageLanguage } = app;

  useEffect(() => {
    setPageLanguage({ lang: locale === 'zh' ? 'zh-Hans' : locale, rtl: isRtl });
    return () => setPageLanguage(null);
  }, [locale, isRtl, setPageLanguage]);

  const own = useMemo<AdminI18n>(() => ({
    locale,
    isRtl,
    setLocale: next => {
      setLocaleState(next);
      try { window.localStorage.setItem(ADMIN_LOCALE_KEY, next); } catch { /* Kept for this visit only. */ }
    },
  }), [locale, isRtl]);

  const shared = useMemo(() => {
    const appLocale: Locale = isLocale(locale) ? locale : 'en';
    const dict = messages[appLocale];
    return {
      ...app,
      locale: appLocale,
      isRtl,
      t: (key: Parameters<typeof app.t>[0], vars?: Record<string, string | number>) =>
        applyVars((locale === 'zh' ? zhMessages[key] : undefined) ?? dict[key] ?? messages.en[key], vars),
    };
  }, [app, locale, isRtl]);

  return <AdminI18nContext.Provider value={own}>
    <I18nContext.Provider value={shared}>{children}</I18nContext.Provider>
  </AdminI18nContext.Provider>;
}

export function useAdminLocale(): AdminI18n {
  const context = useContext(AdminI18nContext);
  if (!context) throw new Error('useAdminLocale must be used within AdminI18nProvider');
  return context;
}

/** The language list for the console header. */
export function AdminLanguagePicker({ className }: { className?: string }) {
  const { locale, setLocale } = useAdminLocale();
  return <select data-admin-language aria-label="Language / 语言" value={locale} className={className}
    onChange={event => setLocale(event.target.value as AdminLocale)}>
    {ADMIN_LOCALES.map(value => <option key={value} value={value} lang={value === 'zh' ? 'zh-Hans' : value}>{ADMIN_LOCALE_LABELS[value]}</option>)}
  </select>;
}
