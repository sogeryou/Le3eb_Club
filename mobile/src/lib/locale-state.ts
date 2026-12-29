import { normalizeLocale, type MobileLocale } from './locale';
export interface LanguageStorage { get(): Promise<string | null>; set(value: MobileLocale): Promise<void> }
/** `attempt` remembers the direction the last reload asked for, so a host that ignores forceRTL cannot reload forever. */
export interface DirectionDriver { isRTL(): boolean; allowRTL(value: boolean): void; forceRTL(value: boolean): void; reload(): Promise<void>;
  attempt?: { get(): Promise<string | null>; set(value: string | null): Promise<void> } }
export async function restoreLocale(storage: LanguageStorage, deviceLanguage: string) {
  return normalizeLocale(await storage.get() ?? deviceLanguage);
}
/** Persistence must complete before a native reload; callers gate navigation until reload. */
export async function selectLocale(locale: MobileLocale, storage: LanguageStorage, native: DirectionDriver) {
  await storage.set(locale);
  return configureDirection(locale, native);
}
export async function configureDirection(locale: MobileLocale, native: DirectionDriver) {
  const rtl = locale === 'ar';
  native.allowRTL(true);
  if (native.isRTL() === rtl) { await native.attempt?.set(null); return false; }
  // The host already reloaded for this direction and still disagrees (Expo Go does this): keep running, the
  // root view sets the direction itself.
  if (native.attempt && await native.attempt.get() === String(rtl)) return false;
  await native.attempt?.set(String(rtl));
  native.forceRTL(rtl);
  await native.reload();
  return true;
}
