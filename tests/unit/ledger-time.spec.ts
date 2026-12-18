import { describe, expect, it } from 'vitest';
import { formatLedgerTime } from '../../client/lib/ledgerTime';

describe('wallet history time', () => {
  // Local-time parts, so the expectation does not depend on the machine's zone.
  const moment = new Date(2026, 11, 13, 21, 4, 30).getTime();

  it('writes the month first in English, with a 24-hour time', () => {
    expect(formatLedgerTime(moment, 'en')).toBe('Dec 13, 2026 21:04');
    expect(formatLedgerTime(new Date(2026, 11, 1, 9, 0).getTime(), 'en')).toBe('Dec 1, 2026 09:00');
    expect(formatLedgerTime(new Date(2026, 0, 5, 0, 7).getTime(), 'en')).toBe('Jan 5, 2026 00:07');
  });

  it('uses the Gregorian calendar and Latin digits in Arabic and Turkish', () => {
    expect(formatLedgerTime(moment, 'ar')).toBe('13 ديسمبر 2026 21:04');
    expect(formatLedgerTime(moment, 'tr')).toBe('13 Ara 2026 21:04');
  });

  it('shows a dash for a time it cannot read', () => {
    expect(formatLedgerTime(Number.NaN, 'en')).toBe('—');
  });
});
