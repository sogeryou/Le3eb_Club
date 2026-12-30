export const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
/**
 * Moves every stored date one week back, which is the same as the clock having moved one week on:
 * what the companion did through the app a moment ago now lies in a week that has ended.
 */
export function oneWeekBack(value: unknown, now: number): unknown {
  const day = (text: string) => new Date(Date.parse(text + 'T00:00:00Z') - WEEK_MS).toISOString().slice(0, 10);
  if (typeof value === 'number') return Math.abs(value - now) < 60 * 24 * 60 * 60 * 1000 ? value - WEEK_MS : value;
  if (typeof value === 'string') return value.replace(/\b20\d\d-\d\d-\d\d\b(?!T)/g, day);
  if (Array.isArray(value)) return value.map(item => oneWeekBack(item, now));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [oneWeekBack(key, now), oneWeekBack(item, now)]));
  return value;
}
