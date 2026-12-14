import { describe, expect, it } from 'vitest';
import { formatOrderDate, formatOrderTime, serviceEndTime, startsAfterEnd, withinDayRange } from '../../client/lib/orderTime';

describe('order times', () => {
  it('formats every order time as YYYY/MM/DD HH:mm in local time', () => {
    expect(formatOrderTime(new Date(2026, 11, 13, 21, 4, 59).getTime())).toBe('2026/12/13 21:04');
    expect(formatOrderTime(new Date(2026, 0, 2, 3, 5).getTime())).toBe('2026/01/02 03:05');
  });

  it('shows a dash for a time that has not happened', () => {
    for (const missing of [undefined, null, 0, Number.NaN]) expect(formatOrderTime(missing)).toBe('—');
  });

  it('takes the recorded service end, and falls back to the completion time on older servers', () => {
    expect(serviceEndTime({ serviceEndedAt: 5, completedAt: 9 })).toBe(5);
    expect(serviceEndTime({ serviceEndedAt: null, completedAt: 9 })).toBeNull();
    expect(serviceEndTime({ completedAt: 9 })).toBe(9);
    expect(serviceEndTime({})).toBeNull();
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

  it('includes both end days and leaves an unset side open', () => {
    const at = (day: number, hour: number) => new Date(2026, 11, day, hour).getTime();
    expect(withinDayRange(at(13, 0), '2026-12-13', '2026-12-13')).toBe(true);
    expect(withinDayRange(at(13, 23), '2026-12-13', '2026-12-13')).toBe(true);
    expect(withinDayRange(at(14, 0), '2026-12-13', '2026-12-13')).toBe(false);
    expect(withinDayRange(at(12, 23), '2026-12-13', '')).toBe(false);
    expect(withinDayRange(at(20, 0), '2026-12-13', '')).toBe(true);
    expect(withinDayRange(at(1, 0), '', '2026-12-13')).toBe(true);
    expect(withinDayRange(undefined, '2026-12-13', '')).toBe(false);
    expect(withinDayRange(undefined, '', '')).toBe(true);
  });
});
