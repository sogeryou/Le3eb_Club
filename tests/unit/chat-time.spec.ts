import { describe, expect, it } from 'vitest';
import { formatChatMessageTime } from '../../client/lib/chatTime';

const at = (day: number, hour: number, minute: number, year = 2026) =>
  new Date(year, 11, day, hour, minute).getTime();
const now = new Date(at(6, 14, 0));
const label = (timestamp: number, previous?: number) => formatChatMessageTime(timestamp, previous, 'en', now);

describe('chat time markers', () => {
  it('shows a 24-hour time for the first message', () => {
    expect(label(at(6, 13, 5))).toBe('13:05');
  });

  it('suppresses timestamps during continuous conversation and shows one at five minutes', () => {
    const first = at(6, 13, 0);
    expect(label(first + 5 * 60_000 - 1, first)).toBeNull();
    expect(label(first + 5 * 60_000, first)).toBe('13:05');
    expect(label(at(6, 13, 9), at(6, 13, 5))).toBeNull();
  });

  it('starts a new group across midnight even when the gap is under five minutes', () => {
    expect(label(at(5, 0, 1), at(4, 23, 59))).toBe('Yesterday · 00:01');
    expect(label(at(6, 0, 1), at(5, 23, 59))).toBe('00:01');
  });

  it('uses the date once per day and includes the year for earlier years', () => {
    expect(label(at(3, 13, 5))).toBe('3 Dec · 13:05');
    expect(label(at(3, 13, 5), at(3, 13, 0))).toBe('13:05');
    expect(label(at(3, 13, 5, 2025))).toBe('3 Dec 2025 · 13:05');
  });

  it('localizes yesterday in Arabic and ignores invalid timestamps', () => {
    expect(formatChatMessageTime(at(5, 0, 1), undefined, 'ar', now)).toMatch(/^أمس · /);
    expect(label(Number.NaN)).toBeNull();
  });
});
