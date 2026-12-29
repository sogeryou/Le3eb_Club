import { expect, it } from 'vitest';
import { getBanError } from '../../backend/domain/banError.js';

it('keeps the freeze ahead of module restrictions and uses English fallback text', () => {
  expect(getBanError({ accountStatus: 'FROZEN', banModules: { ORDER: true } }, 'ORDER')).toBe('Your account is frozen.');
});

it('limits the risk hold message to recharge and withdrawal and respects individual modules', () => {
  const held = { accountStatus: 'RISK_HOLD' } as const;
  for (const action of ['RECHARGE', 'WITHDRAW'] as const) {
    expect(getBanError(held, action)).toBe('Recharges and withdrawals are unavailable during account review.');
  }
  expect(getBanError(held, 'ORDER')).toBeNull();
  expect(getBanError({ banModules: { POST: true } }, 'ORDER')).toBeNull();
  expect(getBanError({ banModules: { POST: true } }, 'POST')).toBe('This action is restricted for your account.');
});
