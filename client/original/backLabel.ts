import { useSourceCopy } from '../i18n/sourceCopy';

/** Accessible name for icon-only back buttons, in the current UI language. */
export function useBackLabel() {
  return useSourceCopy()('Back', 'رجوع');
}
