import { expect, it } from 'vitest';
import { ApiResponseError } from '../../shared/apiClient';
import { RESTRICTION_CODES, restrictionMessage } from '../../client/i18n/restrictionCopy';
import { RECHARGE_CLOSED, rechargeCopy, rechargeFailureText } from '../../client/components/rechargeCopy';

it('never shows a browser network error or an unknown API code as it arrives', () => {
  for (const locale of ['en', 'ar', 'tr'] as const) {
    for (const error of [new TypeError('Failed to fetch'), new ApiResponseError('SOME_UNKNOWN_CODE'), new Error(''), 'text', undefined]) {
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

it('tells a restricted user what they cannot do, in all three languages', () => {
  expect(RESTRICTION_CODES.slice().sort()).toEqual(['COMMUNITY_RESTRICTED', 'ORDER_ACTION_BLOCKED', 'RECHARGE_ACTION_BLOCKED',
    'REPORT_TARGET_UNAVAILABLE', 'REVIEW_RATING_INVALID']);
  for (const code of RESTRICTION_CODES) {
    const texts = (['en', 'ar', 'tr'] as const).map(locale => restrictionMessage(locale, new ApiResponseError(code)));
    for (const text of texts) expect(text).toBeTruthy();
    expect(new Set(texts).size).toBe(3);
    expect(texts[1]).not.toMatch(/[A-Za-z]/);
  }
  expect(restrictionMessage('en', new ApiResponseError('SOME_UNKNOWN_CODE'))).toBeNull();
  expect(rechargeFailureText('ar', new ApiResponseError('RECHARGE_ACTION_BLOCKED')))
    .toBe(restrictionMessage('ar', new ApiResponseError('RECHARGE_ACTION_BLOCKED')));
});
