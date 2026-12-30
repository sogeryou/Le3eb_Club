import type { MobileLocale } from './locale';

/**
 * A signed-out read carries the interface language, so a visitor browses the region of that language.
 * A signed-in read is left as it is: the server uses the account's own region.
 */
export const browsePath = (path: string, signedIn: boolean, locale: MobileLocale) =>
  signedIn ? path : path + (path.includes('?') ? '&' : '?') + 'lang=' + locale;
