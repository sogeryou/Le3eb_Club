import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { formatOrderDate, formatOrderTime, isFutureDay, localDay, dayRangeBounds, startsAfterEnd } from '../../client/lib/orderTime';

describe('order times', () => {
  it('formats every order time as YYYY/MM/DD HH:mm in local time', () => {
    expect(formatOrderTime(new Date(2026, 11, 13, 21, 4, 59).getTime())).toBe('2026/12/13 21:04');
    expect(formatOrderTime(new Date(2026, 0, 2, 3, 5).getTime())).toBe('2026/01/02 03:05');
  });

  it('shows a dash for a time that has not happened', () => {
    for (const missing of [undefined, null, 0, Number.NaN]) expect(formatOrderTime(missing)).toBe('—');
  });

  it('formats a picked day the same way', () => {
    expect(formatOrderDate('2026-12-13')).toBe('2026/12/13');
  });
});

describe('order date range', () => {
  it('rejects only a start that is later than the end', () => {
    expect(startsAfterEnd('2026-12-14', '2026-12-13')).toBe(true);
    expect(startsAfterEnd('2026-12-13', '2026-12-13')).toBe(false);
    expect(startsAfterEnd('2026-12-12', '2026-12-13')).toBe(false);
    expect(startsAfterEnd('2026-12-14', '')).toBe(false);
    expect(startsAfterEnd('', '2026-12-13')).toBe(false);
  });

  it('sends the server the first and last millisecond of the picked days, and leaves an unset side open', () => {
    expect(dayRangeBounds('2026-12-13', '2026-12-14')).toEqual({
      from: new Date(2026, 11, 13, 0, 0, 0, 0).getTime(),
      to: new Date(2026, 11, 14, 23, 59, 59, 999).getTime(),
    });
    expect(dayRangeBounds('2026-12-13', '')).toEqual({ from: new Date(2026, 11, 13).getTime() });
    expect(dayRangeBounds('', '2026-12-13')).toEqual({ to: new Date(2026, 11, 13, 23, 59, 59, 999).getTime() });
    expect(dayRangeBounds('', '')).toEqual({});
  });
});

// East of UTC the first hours of the local day still fall on the previous UTC day.
describe.each([
  { zone: 'Asia/Riyadh', offset: '+03:00', instant: '2026-12-14T22:30:00Z', clock: '01:30' },
  { zone: 'Asia/Shanghai', offset: '+08:00', instant: '2026-12-14T23:37:00Z', clock: '07:37' },
])('today in $zone (UTC$offset) at $clock local time', ({ zone, offset, instant }) => {
  const original = process.env.TZ;
  beforeAll(() => { process.env.TZ = zone; });
  afterAll(() => { if (original === undefined) delete process.env.TZ; else process.env.TZ = original; });
  const now = new Date(instant);

  it('runs in that time zone, where UTC is still on the day before', () => {
    expect(now.getTimezoneOffset()).toBe(-Number(offset.slice(1, 3)) * 60);
    expect(now.toISOString().slice(0, 10)).toBe('2026-12-14');
  });

  it('is the local calendar day, so today can be picked and tomorrow cannot', () => {
    expect(localDay(now)).toBe('2026-12-15');
    expect(isFutureDay('2026-12-15', now)).toBe(false);
    expect(isFutureDay('2026-12-14', now)).toBe(false);
    expect(isFutureDay('2026-12-16', now)).toBe(true);
  });

  // The same moments the server compares `createdAt` with (both ends inclusive).
  const inside = (time: number, start: string, end: string) => {
    const { from = -Infinity, to = Infinity } = dayRangeBounds(start, end);
    return time >= from && time <= to;
  };

  it('keeps an order placed just now inside a range that ends today', () => {
    expect(inside(now.getTime(), '2026-12-15', '2026-12-15')).toBe(true);
    expect(inside(now.getTime(), '', localDay(now))).toBe(true);
    expect(inside(now.getTime(), '2026-12-14', '2026-12-14')).toBe(false);
  });

  it('bounds a day range by local midnight on both ends', () => {
    const at = (time: string) => new Date(`${time}${offset}`).getTime();
    expect(dayRangeBounds('2026-12-15', '2026-12-15')).toEqual({ from: at('2026-12-15T00:00:00'), to: at('2026-12-15T23:59:59.999') });
    expect(inside(at('2026-12-15T23:59:59'), '2026-12-15', '2026-12-15')).toBe(true);
    expect(inside(at('2026-12-14T23:59:59'), '2026-12-15', '2026-12-15')).toBe(false);
    expect(inside(at('2026-12-16T00:00:00'), '2026-12-15', '2026-12-15')).toBe(false);
  });
});
