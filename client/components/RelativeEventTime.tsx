import { useEffect, useState } from 'react';
import { eventLanguage, formatRelativeEventTime, nextRelativeEventTimeUpdate } from '../lib/relativeEventTime';
import { useI18n } from '../i18n/I18nProvider';

export function RelativeEventTime({ timestamp, className }: {
  timestamp: number;
  className?: string;
}) {
  const language = eventLanguage(useI18n().locale);
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    let timeout: number | undefined;
    const refresh = () => {
      window.clearTimeout(timeout);
      if (document.hidden) return;
      const current = Date.now();
      setNow(current);
      timeout = window.setTimeout(refresh, nextRelativeEventTimeUpdate(timestamp, current));
    };
    refresh();
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      window.clearTimeout(timeout);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [timestamp]);

  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return <span className={className}>—</span>;
  return <time className={className} dateTime={date.toISOString()}>
    {formatRelativeEventTime(timestamp, now, language)}
  </time>;
}
