import React, { createContext, useContext, useEffect, useState } from 'react';
import { I18nManager, AppState } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { getLocales } from 'expo-localization';
import { reloadAppAsync } from 'expo';
import { api } from '../lib/runtime';
import { direction, normalizeLocale, translate, type MobileLocale } from '../lib/locale';
import type { MobileMessageKey } from '../../../shared/mobileMessages';
import type { AuthUser } from '../../../shared/contracts';

const localeKey = 'le3eb.mobile.locale.v1';
type State = { locale: MobileLocale; rtl: boolean; t: (key: MobileMessageKey) => string; setLocale: (value: MobileLocale) => Promise<void>;
  user: AuthUser | null; ready: boolean; resumeError: boolean; retrySession: () => Promise<void> };
const Context = createContext<State | null>(null);
export function AppProvider({ children }: { children: React.ReactNode }) {
  const [locale, updateLocale] = useState<MobileLocale>('en');
  const [user, setUser] = useState(api.user);
  const [ready, setReady] = useState(false);
  const [resumeError, setResumeError] = useState(false);
  const retrySession = async () => { try { await api.hydrate(); setResumeError(false); } catch { setResumeError(true); } };
  useEffect(() => {
    const unsubscribe = api.subscribe(() => setUser(api.user));
    let active = true;
    void (async () => {
      const saved = await SecureStore.getItemAsync(localeKey).catch(() => null);
      const next = normalizeLocale(saved ?? getLocales()[0]?.languageCode ?? 'en');
      updateLocale(next);
      const rtl = direction(next) === 'rtl';
      I18nManager.allowRTL(true);
      if (I18nManager.isRTL !== rtl) { I18nManager.forceRTL(rtl); await reloadAppAsync(); return; }
      await retrySession();
      if (active) setReady(true);
    })();
    const subscription = AppState.addEventListener('change', state => { if (state === 'active' && api.user) void retrySession(); });
    return () => { active = false; unsubscribe(); subscription.remove(); };
  }, []);
  const setLocale = async (next: MobileLocale) => {
    await SecureStore.setItemAsync(localeKey, next);
    updateLocale(next);
    const rtl = direction(next) === 'rtl';
    if (I18nManager.isRTL !== rtl) { I18nManager.forceRTL(rtl); setReady(false); await reloadAppAsync(); }
  };
  return <Context.Provider value={{ locale, rtl: locale === 'ar', t: key => translate(locale, key), setLocale, user, ready, resumeError, retrySession }}>{children}</Context.Provider>;
}
export function useApp() { const state = useContext(Context); if (!state) throw new Error('Missing AppProvider'); return state; }
