import type { BanModuleKey, UserEntity } from './types.js';

type AccountRestrictions = Pick<UserEntity, 'accountStatus' | 'deletion' | 'banModules'>;

// The caller supplies the route's stable error code. Keep the fallback independent of locale.
export function getBanError(user: AccountRestrictions | undefined, module: BanModuleKey): string | null {
  if (!user) return 'User not found';
  if (user.deletion) return 'Account deletion pending';
  if (user.accountStatus === 'FROZEN') return 'Your account is frozen.';
  if (user.accountStatus === 'RISK_HOLD' && (module === 'RECHARGE' || module === 'WITHDRAW')) {
    return 'Recharges and withdrawals are unavailable during account review.';
  }
  if (user.banModules?.[module]) return 'This action is restricted for your account.';
  return null;
}
