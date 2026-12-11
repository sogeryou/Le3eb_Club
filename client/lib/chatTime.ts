import { intlLocale } from '../i18n/format';
const CHAT_TIME_GAP = 5 * 60_000;

function isSameLocalDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export function formatChatMessageTime(timestamp: number, previousTimestamp?: number, locale = 'en', now = new Date()) {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return null;
  const previousSameDay = previousTimestamp !== undefined && isSameLocalDay(date, new Date(previousTimestamp));
  if (previousSameDay && timestamp - previousTimestamp < CHAT_TIME_GAP) return null;

  const time = date.toLocaleTimeString(intlLocale(locale), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  if (previousSameDay || isSameLocalDay(date, now)) return time;

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (isSameLocalDay(date, yesterday)) {
    const day = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(-1, 'day');
    return `${day.charAt(0).toLocaleUpperCase(locale)}${day.slice(1)} · ${time}`;
  }

  const shortDate = date.toLocaleDateString(intlLocale(locale), {
    month: 'short', day: 'numeric', calendar: 'gregory',
    ...(date.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}),
  });
  return `${shortDate} · ${time}`;
}
