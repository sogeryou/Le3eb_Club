import { isAdultBirthDate, isValidNickname, normalizeNickname } from '../../../shared/registration';
import { isStrongPassword } from '../../../shared/passwordPolicy';
import type { MobileMessageKey } from '../../../shared/mobileMessages';

export const bioLimit = 160;
export type ProfileForm = { username: string; bio: string; country: string; birthDate: string };
export type Profile = { username: string; avatarUrl: string | null; bio: string; country: string | null; birthDate: string | null };
export type LoginMethods = { email: string; googleLinked: boolean; emailLinked: boolean; canUnlinkGoogle: boolean };
export type DeletionPreview = { balance: number; diamonds: number; revision?: string; blocker: string | null; reviewRequired: boolean; coolingDays: number };

export const profileForm = (profile: Profile): ProfileForm => ({
  username: profile.username, bio: profile.bio ?? '', country: profile.country ?? '', birthDate: profile.birthDate ?? '',
});

/** Only the fields the user changed; an untouched profile sends nothing. */
export function profileChanges(profile: Profile, form: ProfileForm): Partial<ProfileForm> {
  const before = profileForm(profile);
  const next: ProfileForm = { username: normalizeNickname(form.username), bio: form.bio.trim(), country: form.country.trim().toUpperCase(), birthDate: form.birthDate.trim() };
  const changes: Partial<ProfileForm> = {};
  for (const key of Object.keys(next) as (keyof ProfileForm)[]) if (next[key] !== before[key] && !(key !== 'username' && key !== 'bio' && !next[key])) changes[key] = next[key];
  return changes;
}

export function profileProblem(changes: Partial<ProfileForm>): MobileMessageKey | undefined {
  if (changes.username !== undefined && !isValidNickname(changes.username)) return 'mobile.profileEditInvalid';
  if (changes.bio !== undefined && changes.bio.length > bioLimit) return 'mobile.profileEditInvalid';
  if (changes.country !== undefined && !/^[A-Z]{2}$/.test(changes.country)) return 'mobile.profileEditInvalid';
  if (changes.birthDate !== undefined && !(changes.birthDate >= '1900-01-01' && isAdultBirthDate(changes.birthDate))) return 'mobile.birthInvalid';
  return undefined;
}

export function passwordProblem(input: { current: string; next: string; confirm: string }, hasPassword: boolean): MobileMessageKey | undefined {
  if (hasPassword && !input.current) return 'mobile.invalid';
  if (!isStrongPassword(input.next)) return 'mobile.passwordRule';
  if (input.next !== input.confirm) return 'mobile.passwordMismatch';
  return undefined;
}

/** Six ASCII digits, whatever keyboard typed them. */
export const cleanCode = (value: string) => value.replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) % 16)).replace(/\D/g, '').slice(0, 6);

export function deletionReady(preview: DeletionPreview | undefined, coins: boolean, diamonds: boolean, code: string) {
  return Boolean(preview && !preview.blocker && coins && (preview.diamonds <= 0 || diamonds) && /^\d{6}$/.test(code));
}

export type DeletionBlocker = 'debt' | 'agencyOwner' | 'reviewRequired' | 'pendingRegionChange' | 'blocked';
export function deletionBlocker(preview: DeletionPreview | undefined): DeletionBlocker | undefined {
  if (!preview?.blocker) return undefined;
  if (preview.blocker === 'DELETION_BLOCKED_BY_DEBT') return 'debt';
  if (preview.blocker === 'DELETION_AGENCY_OWNER') return 'agencyOwner';
  if (preview.reviewRequired) return 'reviewRequired';
  return preview.blocker === 'DELETION_PENDING_REGION_CHANGE' ? 'pendingRegionChange' : 'blocked';
}

const errors: Record<string, MobileMessageKey> = {
  PROFILE_INVALID: 'mobile.profileEditInvalid', PROFILE_BIRTHDATE_INVALID: 'mobile.birthInvalid',
  UPLOAD_MIME_INVALID: 'mobile.proofInvalid', AVATAR_UPLOAD_UNVERIFIED: 'mobile.proofInvalid', UPLOAD_INVALID: 'mobile.proofInvalid',
  AUTH_PASSWORD_WEAK: 'mobile.passwordRule', AUTH_PASSWORD_MISMATCH: 'mobile.passwordMismatch',
  AUTH_CURRENT_PASSWORD_INVALID: 'mobile.passwordWrong', AUTH_LOGIN_RATE_LIMITED: 'mobile.passwordLocked',
  AUTH_ACCOUNT_UNAVAILABLE: 'mobile.accountBlocked',
};
export const accountError = (failure: unknown): MobileMessageKey => errors[failure instanceof Error ? failure.message : ''] ?? 'mobile.error';
