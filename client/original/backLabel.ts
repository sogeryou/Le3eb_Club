import { useI18n } from '../i18n/I18nProvider';

/** Accessible name for icon-only back buttons, in the current UI language. */
export function useBackLabel() {
  return useI18n().locale === 'ar' ? 'رجوع' : 'Back';
}
