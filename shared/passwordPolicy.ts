export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

const HAS_LETTER = /\p{L}/u;
const HAS_DIGIT = /[0-9]/;

/**
 * Shared password policy for setting, changing, and resetting passwords.
 * Requires 8-128 characters with at least one letter and one ASCII digit.
 */
export function isStrongPassword(password: string): boolean {
  if (typeof password !== 'string') return false;
  if (password.length < PASSWORD_MIN_LENGTH || password.length > PASSWORD_MAX_LENGTH) return false;
  if (password.trim().length === 0) return false;
  return HAS_LETTER.test(password) && HAS_DIGIT.test(password);
}
