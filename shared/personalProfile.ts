import { countryCodes } from './regions.js';
import type { Playlink } from './types.js';

export const profileBioLimit = 160;
export const playlinkNicknameLimit = 48;
export const profileCountries = countryCodes;

export { cleanPlayStyle, playStyleLength, playStyleLimit } from './gameOptions.js';

/** `birthDate` is YYYY-MM-DD and must make the user at least 18. */
export type ProfileChanges = { username?: string; bio?: string; country?: string; birthDate?: string };
export type PlaylinkFields = Pick<Playlink, 'nickname' | 'platform' | 'server' | 'rank' | 'role' | 'style'> & { nickname: string };

export type PersonalProfile = {
  id: string;
  username: string;
  avatarUrl: string | null;
  bio: string;
  country: string | null;
  birthDate: string | null;
  gender: 'M' | 'F' | 'U' | null;
  playlinks: Playlink[];
};
