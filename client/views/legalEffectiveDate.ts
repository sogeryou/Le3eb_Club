import type { LegalLanguage } from './legalCopy';

/** Set at build time to the official launch day (YYYY-MM-DD). Unset or invalid shows "takes effect on launch". */
export const configuredEffectiveDate: string | undefined =
  (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env?.VITE_LEGAL_EFFECTIVE_DATE;

export function formatEffectiveDate(value: string | undefined, language: LegalLanguage): string | null {
  const raw = value?.trim();
  if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const date = new Date(raw + 'T00:00:00Z');
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== raw) return null;
  return new Intl.DateTimeFormat(language, { dateStyle: 'long', timeZone: 'UTC' }).format(date);
}
