import { expect, it } from 'vitest';
import { bannerHref } from '../../mobile/src/lib/banners';

it('opens a game or a companion from a banner and leaves the rest untappable', () => {
  expect(bannerHref({ type: 'game', id: 'fc' })).toEqual({ pathname: '/game/[id]', params: { id: 'fc' } });
  expect(bannerHref({ type: 'companion', id: 'c1' })).toEqual({ pathname: '/companion/[id]', params: { id: 'c1' } });
  expect(bannerHref({ type: 'category', id: 'GAMES' })).toBeUndefined();
  expect(bannerHref({ type: 'none' })).toBeUndefined();
});
