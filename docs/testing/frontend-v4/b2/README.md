# Frontend v4, batch 2: screenshots

Phone width (390 x 844), English and Arabic (RTL). Taken against a disposable
local backend with seed accounts; no real data.

Regenerate with:

    pnpm exec playwright test -c scripts/frontend-v4/b2.playwright.config.ts

| Page | English | Arabic (RTL) |
| --- | --- | --- |
| Home: banner carousel, Trending Realms, Available Companions | ![](01-home-en.png) | ![](01-home-ar.png) |
| Search (input focused after the transition) | ![](02-search-en.png) | ![](02-search-ar.png) |
| Game page | ![](03-game-en.png) | ![](03-game-ar.png) |
| Filters with "Sort by", no Play style | ![](04-filters-en.png) | ![](04-filters-ar.png) |
| Companion profile | ![](05-profile-en.png) | ![](05-profile-ar.png) |
| Profile: service cards, Service Types, reviews link | ![](06-profile-services-en.png) | ![](06-profile-services-ar.png) |
| Unfollow confirmation | ![](07-unfollow-confirm-en.png) | ![](07-unfollow-confirm-ar.png) |
| All reviews | ![](08-reviews-en.png) | ![](08-reviews-ar.png) |
| Own profile (Followers / Following are links) | ![](09-own-profile-en.png) | ![](09-own-profile-ar.png) |
| Edit profile | ![](10-edit-profile-en.png) | ![](10-edit-profile-ar.png) |
| Country sheet | ![](11-country-sheet-en.png) | ![](11-country-sheet-ar.png) |

The second service card and the reviews in these shots come from fixture data:
the fixture gives one companion two services, which the backend already supports.
The home header (brand + Search) is unchanged in this batch.
