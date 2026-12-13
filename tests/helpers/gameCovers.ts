import { expect, type Locator } from '@playwright/test';
import { GAME_CATALOG } from '../../shared/games';

/** Reject fallbacks as well as broken images and covers that exceed their frame. */
export async function expectGameCovers(root: Locator, games = GAME_CATALOG) {
  await expect(root.locator('img')).toHaveCount(games.length);
  const actual = await root.locator('img').evaluateAll(async nodes => Promise.all(nodes.map(async node => {
    const image = node as HTMLImageElement;
    await image.decode();
    const frame = image.parentElement!;
    return {
      url: new URL(image.currentSrc).pathname,
      loaded: image.naturalWidth > 0 && image.naturalHeight > 0,
      contained: image.offsetWidth > 0 && image.offsetHeight > 0 &&
        image.offsetWidth <= frame.clientWidth + 1 && image.offsetHeight <= frame.clientHeight + 1 &&
        getComputedStyle(image).objectFit === 'cover',
    };
  })));
  expect(actual).toEqual(expect.arrayContaining(games.map(game => ({
    url: game.imageUrl, loaded: true, contained: true,
  }))));
}
