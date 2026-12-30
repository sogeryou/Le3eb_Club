import { describe, expect, it } from 'vitest';
import { accountError, cleanCode, deletionBlocker, deletionReady, passwordProblem, profileChanges, profileProblem, type DeletionPreview, type Profile } from '../../mobile/src/lib/account';
import { accountDeletionCopy } from '../../shared/accountDeletionCopy';
import { loginMethodsCopy } from '../../shared/loginMethodsCopy';

const profile: Profile = { username: 'Sami', avatarUrl: null, bio: 'hello', country: 'SA', birthDate: '1995-04-02' };
const form = { username: 'Sami', bio: 'hello', country: 'SA', birthDate: '1995-04-02' };
const preview = (patch: Partial<DeletionPreview> = {}): DeletionPreview => ({ balance: 10, diamonds: 0, blocker: null, reviewRequired: false, coolingDays: 7, ...patch });

describe('profile edit', () => {
  it('sends only what changed', () => {
    expect(profileChanges(profile, form)).toEqual({});
    expect(profileChanges(profile, { ...form, username: ' Sami K ', country: 'tr' })).toEqual({ username: 'Sami K', country: 'TR' });
    expect(profileChanges(profile, { ...form, bio: '' })).toEqual({ bio: '' });
  });
  it('never clears a country or a birth date, which the server would refuse', () => {
    expect(profileChanges(profile, { ...form, country: '', birthDate: ' ' })).toEqual({});
  });
  it('checks each changed field before sending', () => {
    expect(profileProblem({})).toBeUndefined();
    expect(profileProblem({ username: 'a' })).toBe('mobile.profileEditInvalid');
    expect(profileProblem({ country: 'SAU' })).toBe('mobile.profileEditInvalid');
    expect(profileProblem({ bio: 'x'.repeat(161) })).toBe('mobile.profileEditInvalid');
    expect(profileProblem({ birthDate: '2020-01-01' })).toBe('mobile.birthInvalid');
    expect(profileProblem({ birthDate: '1990-02-30' })).toBe('mobile.birthInvalid');
    expect(profileProblem({ username: 'Sami K', birthDate: '1990-02-03' })).toBeUndefined();
  });
});

describe('password', () => {
  it('needs the current password only when one is set', () => {
    expect(passwordProblem({ current: '', next: 'abcd1234', confirm: 'abcd1234' }, true)).toBe('mobile.invalid');
    expect(passwordProblem({ current: '', next: 'abcd1234', confirm: 'abcd1234' }, false)).toBeUndefined();
  });
  it('applies the 8–20 letter-and-digit rule and the confirmation', () => {
    expect(passwordProblem({ current: 'x', next: 'abcdefgh', confirm: 'abcdefgh' }, true)).toBe('mobile.passwordRule');
    expect(passwordProblem({ current: 'x', next: 'a1'.repeat(11), confirm: 'a1'.repeat(11) }, true)).toBe('mobile.passwordRule');
    expect(passwordProblem({ current: 'x', next: 'abcd1234', confirm: 'abcd1235' }, true)).toBe('mobile.passwordMismatch');
  });
  it('maps server answers to a line of copy', () => {
    expect(accountError(new Error('AUTH_CURRENT_PASSWORD_INVALID'))).toBe('mobile.passwordWrong');
    expect(accountError(new Error('AUTH_LOGIN_RATE_LIMITED'))).toBe('mobile.passwordLocked');
    expect(accountError(new Error('whatever'))).toBe('mobile.error');
  });
});

describe('account deletion', () => {
  it('keeps six ASCII digits from any keyboard', () => {
    expect(cleanCode('١٢٣ 45-6789')).toBe('123456');
    expect(cleanCode('۴۵۶abc')).toBe('456');
  });
  it('needs the coin confirmation, the code, and the diamond confirmation when diamonds remain', () => {
    expect(deletionReady(preview(), true, false, '123456')).toBe(true);
    expect(deletionReady(preview(), false, false, '123456')).toBe(false);
    expect(deletionReady(preview(), true, false, '12345')).toBe(false);
    expect(deletionReady(preview({ diamonds: 5 }), true, false, '123456')).toBe(false);
    expect(deletionReady(preview({ diamonds: 5 }), true, true, '123456')).toBe(true);
    expect(deletionReady(undefined, true, true, '123456')).toBe(false);
  });
  it('is blocked by a debt, an owned agency or a review', () => {
    expect(deletionReady(preview({ blocker: 'DELETION_BLOCKED_BY_DEBT' }), true, true, '123456')).toBe(false);
    expect(deletionBlocker(preview())).toBeUndefined();
    expect(deletionBlocker(preview({ blocker: 'DELETION_BLOCKED_BY_DEBT' }))).toBe('debt');
    expect(deletionBlocker(preview({ blocker: 'DELETION_AGENCY_OWNER' }))).toBe('agencyOwner');
    expect(deletionBlocker(preview({ blocker: 'DELETION_MANUAL_REVIEW_REQUIRED', reviewRequired: true }))).toBe('reviewRequired');
    expect(deletionBlocker(preview({ blocker: 'DELETION_PENDING_REGION_CHANGE' }))).toBe('pendingRegionChange');
    expect(deletionBlocker(preview({ blocker: 'DELETION_ACTIVE_ORDERS' }))).toBe('blocked');
  });
  it('has copy for every blocker and login-method step in each language', () => {
    for (const locale of ['en', 'ar', 'tr'] as const) {
      const copy = accountDeletionCopy(locale);
      for (const key of ['debt', 'agencyOwner', 'reviewRequired', 'pendingRegionChange', 'blocked', 'cancel', 'cancelled'] as const) expect(copy[key]).toBeTruthy();
      expect(loginMethodsCopy(locale).stepTitle.unlink_google).toBeTruthy();
    }
  });
});
