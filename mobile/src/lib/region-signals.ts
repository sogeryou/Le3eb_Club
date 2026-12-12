import { RegionSignalsSchema, type RegionSignals } from '../../../shared/regions';

/**
 * Advisory #47 region signals from device OS locale and timezone (never the in-app language picker).
 * Invalid or unavailable fields are omitted so server-side placement always validates cleanly.
 */
export function buildMobileRegionSignals(
  os: string,
  systemLanguage?: string | null,
  timezone?: string | null,
): RegionSignals {
  const platform: RegionSignals['platform'] = os === 'ios' ? 'ios' : os === 'android' ? 'android' : 'web';
  const raw: Record<string, unknown> = { platform };
  if (systemLanguage && /^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/.test(systemLanguage) && systemLanguage.length <= 64) {
    raw.systemLanguage = systemLanguage;
  }
  const tz = timezone ?? (() => {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return undefined; }
  })();
  if (tz && tz.length <= 80) {
    try {
      new Intl.DateTimeFormat('en', { timeZone: tz });
      raw.timezone = tz;
    } catch { /* ignore unsupported timezone identifier */ }
  }
  const parsed = RegionSignalsSchema.safeParse(raw);
  return parsed.success ? parsed.data : { platform };
}
