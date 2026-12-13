export const PASSWORD_MIN_LENGTH = 8;
/** Longest password a user can set, change to, or reset to (owner rule, 2026-12-12). */
export const PASSWORD_MAX_LENGTH = 20;
/**
 * Longest password accepted when signing in or confirming the current password.
 * Passwords set before the 8-20 rule could be up to 128 characters and keep working;
 * the new limit applies the next time the user changes their password.
 */
export const PASSWORD_LEGACY_MAX_LENGTH = 128;

const HAS_LETTER = /\p{L}/u;
const HAS_DIGIT = /[0-9]/;

/**
 * Shared password policy for setting, changing, and resetting passwords.
 * Requires 8-20 characters with at least one letter and one ASCII digit.
 */
export function isStrongPassword(password: string): boolean {
  if (typeof password !== 'string') return false;
  if (password.length < PASSWORD_MIN_LENGTH || password.length > PASSWORD_MAX_LENGTH) return false;
  if (password.trim().length === 0) return false;
  return HAS_LETTER.test(password) && HAS_DIGIT.test(password);
}
