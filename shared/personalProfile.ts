import type { Playlink } from './types.js';

export const profileBioLimit = 160;
export const playlinkNicknameLimit = 48;
export const profileCountries = 'SA AE KW QA BH OM EG JO IQ LB PS YE SY TR IR IL MA DZ TN LY SD'.split(' ');

export type ProfileChanges = { username?: string; bio?: string; country?: string };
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
