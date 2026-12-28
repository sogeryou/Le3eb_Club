import { describe, expect, it } from 'vitest';
import { fill, refundCopy, refundErrorText, refundOutcome } from '../../admin/refundCopy';

const leaves = (value: unknown, prefix = ''): Array<[string, string]> => typeof value === 'string' ? [[prefix, value]]
  : Object.entries(value as Record<string, unknown>).flatMap(([key, child]) => leaves(child, prefix ? prefix + '.' + key : key));
const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort();

describe('admin refund copy', () => {
  it('has the same keys and placeholders in en, ar and tr, with nothing left empty', () => {
    const en = leaves(refundCopy.en);
    for (const locale of ['ar', 'tr'] as const) {
      const other = new Map(leaves(refundCopy[locale]));
      expect([...other.keys()].sort()).toEqual(en.map(([key]) => key).sort());
      for (const [key, text] of en) {
        expect(other.get(key)?.trim(), key).toBeTruthy();
        expect(placeholders(other.get(key)!), key).toEqual(placeholders(text));
      }
    }
  });

  it('translates every sentence; only store names and bare patterns stay the same', () => {
    const same = (key: string) => key.startsWith('channels.') || key === 'purchaseLine';
    for (const locale of ['ar', 'tr'] as const) {
      const other = new Map(leaves(refundCopy[locale]));
      for (const [key, text] of leaves(refundCopy.en)) if (!same(key)) expect(other.get(key), key).not.toBe(text);
    }
  });

  it('gives each outcome its own title and sentence', () => {
    for (const copy of Object.values(refundCopy)) {
      const outcomes = Object.values(copy.outcome);
      expect(new Set(outcomes.map(item => item.title)).size).toBe(outcomes.length);
      expect(new Set(outcomes.map(item => item.text)).size).toBe(outcomes.length);
    }
  });

  it('maps every backend error code to a sentence and anything else to the general one', () => {
    const codes = ['STORE_REFUND_INVALID', 'STORE_REFUND_EXECUTION_REQUIRED', 'STORE_REFUND_ORDER_NOT_FOUND', 'STORE_REFUND_CHANNEL_MISMATCH',
      'STORE_REFUND_EVENT_CONFLICT', 'STORE_REFUND_LEGACY_RECONCILIATION_REQUIRED', 'STORE_REFUND_SAVE_FAILED', 'CHARGEBACK_INVALID',
      'RECHARGE_SUCCESS_ORDER_NOT_FOUND', 'REFUND_RECONCILIATION_REQUIRED', 'DELETION_FUNDS_FROZEN', 'REFUND_SAVE_FAILED', 'REFUND_TRACE_NOT_FOUND',
      'LEDGER_QUERY_INVALID', 'AUTH_PERMISSION_DENIED', 'AUTH_ADMIN_ONLY', 'AUTH_UNAUTHORIZED'];
    for (const copy of Object.values(refundCopy)) {
      for (const code of codes) {
        const text = refundErrorText(copy, new Error(code));
        expect(text, code).not.toBe(copy.errors.FAILED);
        expect(text, code).not.toMatch(/[A-Z]{3,}_[A-Z_]+/);
      }
      expect(refundErrorText(copy, new Error('SOMETHING_NEW'))).toBe(copy.errors.FAILED);
      expect(refundErrorText(copy, new Error('toString'))).toBe(copy.errors.FAILED);
      expect(refundErrorText(copy, 'not an error')).toBe(copy.errors.FAILED);
    }
  });

  it('tells the three outcomes apart and never reads an unclear answer as a deduction', () => {
    expect(refundOutcome({ balanceEffect: 'POSTED', alreadyRecorded: false, reviewRequired: false })).toBe('recovered');
    expect(refundOutcome({ balanceEffect: 'NONE', alreadyRecorded: true, reviewRequired: false })).toBe('recorded');
    expect(refundOutcome({ balanceEffect: 'NONE', alreadyRecorded: false, reviewRequired: true })).toBe('review');
    // A repeated event that still waits for review is a review, not a settled record.
    expect(refundOutcome({ balanceEffect: 'NONE', alreadyRecorded: true, reviewRequired: true })).toBe('review');
    expect(refundOutcome({ balanceEffect: 'NONE', alreadyRecorded: false, reviewRequired: false })).toBe('unknown');
    expect(refundOutcome({ balanceEffect: 'POSTED', alreadyRecorded: true, reviewRequired: false })).toBe('unknown');
    expect(refundOutcome({ balanceEffect: 'POSTED', alreadyRecorded: false, reviewRequired: true })).toBe('unknown');
    expect(refundOutcome({ balanceEffect: 'LATER' as 'NONE', alreadyRecorded: false, reviewRequired: false })).toBe('unknown');
  });

  it('fills placeholders and leaves unknown ones in place', () => {
    expect(fill('{n} coins for {id}', { n: 5 })).toBe('5 coins for {id}');
  });
});
