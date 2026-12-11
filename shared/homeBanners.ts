export const bannerImageTypes = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const bannerMaxBytes = 5 * 1024 * 1024;
export const bannerCategories = ['FAVOURITE', 'GAMES', 'CHILLING'] as const;

export type BannerTarget =
  | { type: 'none' }
  | { type: 'game' | 'companion'; id: string }
  | { type: 'category'; id: typeof bannerCategories[number] };

export interface BannerSettings {
  title: string;
  order: number;
  target: BannerTarget;
  startsAt: number | null;
  endsAt: number | null;
  /** 'ar' | 'tr' | 'en'; missing/null = withheld until assigned by operations. */
  region?: 'ar' | 'tr' | 'en' | null;
}

export interface PublicBanner {
  id: string;
  title: string;
  imageUrl: string;
  target: BannerTarget;
  endsAt: number | null;
}

export interface AdminBanner extends BannerSettings {
  id: string;
  published: boolean;
  revision: number;
}
