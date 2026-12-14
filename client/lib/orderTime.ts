const pad = (value: number) => String(value).padStart(2, '0');

/** Order times read the same in every language: 2026/12/13 21:04, in the device time zone. */
export function formatOrderTime(timestamp?: number | null): string {
  if (!timestamp) return '—';
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '—';
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * When the service ended. Servers that record the moment send `serviceEndedAt` (null while the
 * service is still running); older ones only know when the order was completed.
 */
export function serviceEndTime(order: { serviceEndedAt?: number | null; completedAt?: number | null }): number | null {
  return order.serviceEndedAt !== undefined ? order.serviceEndedAt : order.completedAt ?? null;
}

/**
 * The calendar day (YYYY-MM-DD) on the user's own clock. `toISOString()` gives the UTC day, which
 * east of UTC is still yesterday for the first hours after local midnight.
 */
export function localDay(date: Date = new Date()): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** True when a picked day (YYYY-MM-DD) is after the user's own today. */
export function isFutureDay(day: string, now: Date = new Date()): boolean {
  return day > localDay(now);
}

/** A picked day (YYYY-MM-DD) in the same style as order times: 2026/12/13. */
export function formatOrderDate(day: string): string {
  return day.split('-').join('/');
}

/** True when both ends of a day range are set and the start falls after the end. */
export function startsAfterEnd(start: string, end: string): boolean {
  return !!start && !!end && start > end;
}

/** Whether a timestamp falls inside an inclusive day range; an empty end leaves that side open. */
export function withinDayRange(timestamp: number | undefined, start: string, end: string): boolean {
  if (!start && !end) return true;
  if (!timestamp) return false;
  if (start && timestamp < new Date(`${start}T00:00:00`).getTime()) return false;
  if (end && timestamp > new Date(`${end}T23:59:59.999`).getTime()) return false;
  return true;
}
