import { useEffect, useState } from 'react';
import { formatRelativeEventTime, nextRelativeEventTimeUpdate } from '../lib/relativeEventTime';

export function RelativeEventTime({ timestamp, language, className }: {
  timestamp: number;
  language: 'en' | 'ar';
  className?: string;
}) {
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
