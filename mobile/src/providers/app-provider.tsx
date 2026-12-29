import React, { createContext, useContext, useEffect, useState } from 'react';
import { I18nManager, AppState } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { getLocales } from 'expo-localization';
import { reloadAppAsync } from 'expo';
import { api } from '../lib/runtime';
import { translate, type MobileLocale } from '../lib/locale';
import { configureDirection, restoreLocale, selectLocale } from '../lib/locale-state';
import type { MobileMessageKey } from '../../../shared/mobileMessages';
import type { AuthUser } from '../../../shared/contracts';

const localeKey = 'le3eb.mobile.locale.v1';
const storage = { get: () => SecureStore.getItemAsync(localeKey), set: (next: MobileLocale) => SecureStore.setItemAsync(localeKey, next) };
const attemptKey = 'le3eb.mobile.direction-attempt.v1';
const attempt = { get: () => SecureStore.getItemAsync(attemptKey), set: (value: string | null) => value === null ? SecureStore.deleteItemAsync(attemptKey) : SecureStore.setItemAsync(attemptKey, value) };
const native = { isRTL: () => I18nManager.isRTL, allowRTL: I18nManager.allowRTL, forceRTL: I18nManager.forceRTL, reload: () => reloadAppAsync(), attempt };
type State = { locale: MobileLocale; rtl: boolean; t: (key: MobileMessageKey) => string; setLocale: (value: MobileLocale) => Promise<void>;
  user: AuthUser | null; ready: boolean; startupError: boolean; resumeError: boolean; retrySession: () => Promise<void> };
const Context = createContext<State | null>(null);
export function AppProvider({ children }: { children: React.ReactNode }) {
  const [locale, updateLocale] = useState<MobileLocale>('en');
  const [user, setUser] = useState(api.user);
  const [ready, setReady] = useState(false);
  const [resumeError, setResumeError] = useState(false);
  const [startupError, setStartupError] = useState(false);
  const retrySession = async () => { try { await api.hydrate(); setResumeError(false); } catch { setResumeError(true); } };
  useEffect(() => {
    const unsubscribe = api.subscribe(() => setUser(api.user));
    let active = true;
    void (async () => {
      const next = await restoreLocale(storage, getLocales()[0]?.languageCode ?? 'en');
      updateLocale(next);
      if (await configureDirection(next, native)) return;
      await retrySession();
      if (active) setReady(true);
    })().catch(() => { if (active) { setStartupError(true); setReady(true); } });
    const subscription = AppState.addEventListener('change', state => { if (state === 'active' && api.user) void retrySession(); });
    return () => { active = false; unsubscribe(); subscription.remove(); };
  }, []);
  const setLocale = async (next: MobileLocale) => {
    await selectLocale(next, { ...storage, set: async value => {
      await storage.set(value);
      updateLocale(value);
      if (I18nManager.isRTL !== (value === 'ar')) setReady(false);
    } }, native).then(reloading => { if (!reloading) setReady(true); }).catch(error => { setStartupError(true); setReady(true); throw error; });
  };
  return <Context.Provider value={{ locale, rtl: locale === 'ar', t: key => translate(locale, key), setLocale, user, ready, startupError, resumeError, retrySession }}>{children}</Context.Provider>;
}
export function useApp() { const state = useContext(Context); if (!state) throw new Error('Missing AppProvider'); return state; }
