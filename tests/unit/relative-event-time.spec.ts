import { describe, expect, it } from 'vitest';
import { formatRelativeEventTime, nextRelativeEventTimeUpdate } from '../../client/lib/relativeEventTime';

const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;
const now = Date.UTC(2026, 11, 6, 16, 10);
const format = (age: number) => formatRelativeEventTime(now - age, now, 'en', 'Asia/Manila');

describe('relative event time', () => {
  it.each([
    [0, 'Just now'],
    [minute - 1, 'Just now'],
    [minute, '1 minute ago'],
    [hour - 1, '59 minutes ago'],
    [hour, '1 hour ago'],
    [day - 1, '23 hours ago'],
    [day, '1 day ago'],
    [7 * day - 1, '6 days ago'],
    [7 * day, '30 Nov'],
  ])('formats an event aged %i ms as %s', (age, expected) => {
    expect(format(age)).toBe(expected);
  });

  it('uses elapsed time across midnight and the viewer’s date after the cutoff', () => {
    expect(format(20 * minute)).toBe('20 minutes ago');
    expect(formatRelativeEventTime(now - 7 * day, now, 'en', 'Asia/Riyadh')).toBe('29 Nov');
  });

  it('includes the year for older events across a calendar year', () => {
    expect(formatRelativeEventTime(Date.UTC(2025, 11, 31), now, 'en', 'Asia/Manila')).toBe('31 Dec 2025');
  });

  it('localizes Arabic and handles missing or slightly future times', () => {
    expect(formatRelativeEventTime(now, now, 'ar')).toBe('الآن');
    expect(formatRelativeEventTime(now - 2 * hour, now, 'ar')).toBe(new Intl.RelativeTimeFormat('ar').format(-2, 'hour'));
    expect(formatRelativeEventTime(Number.NaN, now, 'en')).toBe('—');
    expect(formatRelativeEventTime(now + 1, now, 'en')).toBe('Just now');
  });

  it('updates at the next visible time boundary', () => {
    expect(nextRelativeEventTimeUpdate(now - minute + 1, now)).toBe(1);
    expect(nextRelativeEventTimeUpdate(now - hour + 500, now)).toBe(500);
    expect(nextRelativeEventTimeUpdate(now - day, now)).toBe(day);
    expect(nextRelativeEventTimeUpdate(now - 7 * day, now)).toBe(day);
  });
});
