import { expect, it } from 'vitest';
import { ApiResponseError } from '../../shared/apiClient';
import { RECHARGE_CLOSED, rechargeCopy, rechargeFailureText } from '../../client/components/rechargeCopy';

it('never shows a browser network error or an unknown API code as it arrives', () => {
  for (const locale of ['en', 'ar', 'tr'] as const) {
    for (const error of [new TypeError('Failed to fetch'), new ApiResponseError('RECHARGE_ACTION_BLOCKED'), new Error(''), 'text', undefined]) {
      expect(rechargeFailureText(locale, error)).toBe(rechargeCopy[locale].failed);
    }
  }
});

it('explains the failures a user can act on, in their language', () => {
  expect(rechargeFailureText('ar', new Error(RECHARGE_CLOSED))).toBe(rechargeCopy.ar.closed);
  expect(rechargeFailureText('tr', new ApiResponseError('RECHARGE_DAILY_LIMIT_EXCEEDED'))).toBe(rechargeCopy.tr.dailyLimit);
  expect(rechargeFailureText('en', new ApiResponseError('RECHARGE_QUOTE_EXPIRED'))).toBe(rechargeCopy.en.quoteChanged);
});

it('has every message in all three languages, and no English left in the Arabic ones', () => {
  const keys = Object.keys(rechargeCopy.en).sort();
  expect(Object.keys(rechargeCopy.ar).sort()).toEqual(keys);
  expect(Object.keys(rechargeCopy.tr).sort()).toEqual(keys);
  for (const text of Object.values(rechargeCopy.ar)) expect(text).not.toMatch(/[A-Za-z]/);
});
