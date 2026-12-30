import type { Href } from 'expo-router';
import type { BannerTarget } from '../../../shared/homeBanners';

/** Where a banner leads in the app. A category banner has no page of its own here, so it is shown but not tappable. */
export function bannerHref(target: BannerTarget): Href | undefined {
  if (target.type === 'game') return { pathname: '/game/[id]', params: { id: target.id } };
  if (target.type === 'companion') return { pathname: '/companion/[id]', params: { id: target.id } };
  return undefined;
}
