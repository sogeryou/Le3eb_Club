import { normalizeLocale, type MobileLocale } from './locale';
export interface LanguageStorage { get(): Promise<string | null>; set(value: MobileLocale): Promise<void> }
export interface DirectionDriver { isRTL(): boolean; allowRTL(value: boolean): void; forceRTL(value: boolean): void; reload(): Promise<void> }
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
  if (native.isRTL() === rtl) return false;
  native.forceRTL(rtl);
  await native.reload();
  return true;
}
