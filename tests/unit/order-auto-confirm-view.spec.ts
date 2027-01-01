import { describe, expect, it } from 'vitest';
import { autoConfirmDeadline, autoConfirmRefreshDelay } from '../../shared/orderAutoConfirm.js';
import { sourceCopy } from '../../client/i18n/sourceCopy.js';

describe('the confirmation deadline on the order page', () => {
  const waiting = { status: 'AWAITING_COMPLETION', autoConfirmAt: 90_000, serverTime: 30_000 };
  it('applies only while the buyer\'s confirmation is awaited', () => {
    expect(autoConfirmDeadline(waiting)).toBe(90_000);
    for (const status of ['IN_SERVICE', 'DISPUTED', 'COMPLETED', 'CANCELLED']) expect(autoConfirmDeadline({ ...waiting, status })).toBeUndefined();
    expect(autoConfirmDeadline({ status: 'AWAITING_COMPLETION' })).toBeUndefined();
  });
  it('is read again just after the deadline, counted on the server clock', () => {
    expect(autoConfirmRefreshDelay(waiting)).toBe(61_000);
    // Already due on the server: read again at once, whatever this device's clock says.
    expect(autoConfirmRefreshDelay({ ...waiting, serverTime: 95_000 })).toBe(1_000);
    expect(autoConfirmRefreshDelay({ ...waiting, serverTime: undefined })).toBeUndefined();
    expect(autoConfirmRefreshDelay({ ...waiting, status: 'DISPUTED' })).toBeUndefined();
  });
  it('is worded in Turkish with the time in place', () => {
    for (const text of ['Confirm by {0}. After that the order is confirmed automatically and the companion is paid.',
      'The buyer has until {0} to confirm. After that the order is settled automatically.']) {
      const turkish = sourceCopy('tr', text, undefined, { 0: '2026/12/31 21:04' });
      expect(turkish).not.toBe(text.replace('{0}', '2026/12/31 21:04'));
      expect(turkish).toContain('2026/12/31 21:04');
    }
  });
});
