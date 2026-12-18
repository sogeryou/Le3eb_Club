import { useI18n } from '../i18n/I18nProvider';
import { sourceCopy } from '../i18n/sourceCopy';

const fill = (text: string, vars?: Record<string, string | number>) =>
  vars ? text.replace(/\{(\w+)\}/g, (match, key: string) => String(vars[key] ?? match)) : text;

/**
 * Copy for the player-centre pages. Arabic is written next to the English text;
 * Turkish comes from the shared dictionary unless a page passes it here.
 */
export function usePlayerCopy() {
  const { locale } = useI18n();
  return (text: string, arabic: string, turkish?: string, vars?: Record<string, string | number>) =>
    locale === 'tr' && turkish !== undefined ? fill(turkish, vars) : sourceCopy(locale, text, arabic, vars);
}

export type PlayerCopy = ReturnType<typeof usePlayerCopy>;

/** Review dates as 2026-12-10, in the viewer's time zone. */
export function isoDay(timestamp: number): string {
  const date = new Date(timestamp);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
