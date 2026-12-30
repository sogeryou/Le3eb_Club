import { onlineCopy, sortedDirectory, type DirectorySort } from '@shared/onlineDirectory';
import { useApp } from '../../app/AppContext';
import { useSourceCopy } from '../../i18n/sourceCopy';







import { DiscoveryState } from '../SupportingPages';


import { ResilientImage } from '../../components/ResilientImage';




import { HomeBanners } from '../../views/HomeBanners';



import React from 'react';

import { motion } from 'motion/react';





import { CompanionRow, HomeExposureCard } from '../companionCards';


import { usePresentation } from '../presentationModel';

export function HomeFeedPage() {
  const localizeStatic = useSourceCopy();
  const {
    setSelectedCategory,
    playingEPalId,
    navigateTo,
    handlePlayToggle,
    GAMES,
    homeExposure,
    homeOrderSeed,
    bookableHomeCompanions,
    t,
  } = usePresentation();
  const { locale, discoveryStatus, reloadDiscovery } = useApp();
  const copy = onlineCopy[locale];
  const [gameFilter, setGameFilter] = React.useState('');
  const [sort, setSort] = React.useState<DirectorySort>('default');
  const games = [...new Set(bookableHomeCompanions.map(row => row.game))];
  const visible = sortedDirectory(bookableHomeCompanions.filter(row => !gameFilter || row.game === gameFilter),
    sort, row => Number(row.orderCount));
  const openAllGames = () => {
    setSelectedCategory('GAMES');
    navigateTo('CATEGORY_SERVICES');
  };
  return (
            <motion.div
              key="home"
              className="space-y-5 px-4 pb-4 pt-1.5"
            >
              <DiscoveryState />
              <HomeBanners refreshKey={homeOrderSeed} />

              {/* Trending Realms */}
              <section className="space-y-1">
                <div className="flex justify-between items-center">
                  <h3 className="text-[17px] font-bold tracking-tight">{t('trendingRealms')}</h3>
                  <button
                    onClick={openAllGames}
                    className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center ps-2 text-sm font-semibold text-brand-ink"
                  >
                    {t('viewAll')}
                  </button>
                </div>
                <div className="-mx-4 flex snap-x scroll-px-4 gap-2.5 overflow-x-auto px-4 no-scrollbar">
                      {GAMES.slice(0, 8).map(game => (
                        <div
                          key={`trending-game-v2-${game.id}`}
                          onClick={() => navigateTo('GAME_DETAIL', game)}
                          className="relative size-[150px] shrink-0 cursor-pointer snap-start overflow-hidden rounded-[14px]"
                        >
                      <ResilientImage
                        src={game.imageUrl}
                        alt={game.name}
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                      <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/85 via-black/15 to-transparent p-2.5">
                        <span className="font-bold leading-tight text-ink">{game.name}</span>
                        <span className="mt-0.5 text-[11.5px] font-semibold text-ink">{typeof game.onlineCompanions === 'number' ? game.onlineCompanions : '—'} {localizeStatic("Online", "متصل")}</span>
                      </div>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={openAllGames}
                    className="grid h-[150px] w-[100px] shrink-0 snap-start place-items-center rounded-[14px] bg-surface-1 px-2 text-center text-sm font-bold text-brand-ink"
                  >
                    {t('viewAll')}
                  </button>
                </div>
              </section>

              {discoveryStatus === 'ready' && (
                <section>
                  <h3 className="pb-1 text-[17px] font-bold tracking-tight">{localizeStatic("Available Companions", "رفقاء متاحون")}</h3>
                  <div className="my-2 flex gap-2 text-sm">
                    <select aria-label={copy.game} value={gameFilter} onChange={event => setGameFilter(event.target.value)}
                      className="min-h-11 min-w-0 flex-1 rounded-xl bg-surface-1 px-3 text-ink">
                      <option value="">{copy.game}</option>
                      {gameFilter && !games.includes(gameFilter) && <option value={gameFilter}>{gameFilter}</option>}
                      {games.map(game => <option value={game} key={game}>{game}</option>)}
                    </select>
                    <select aria-label={copy.sort} value={sort} onChange={event => setSort(event.target.value as DirectorySort)}
                      className="min-h-11 min-w-0 flex-1 rounded-xl bg-surface-1 px-3 text-ink">
                      {(['default', 'rating', 'orders'] as const).map(key => <option key={key} value={key}>{copy[key]}</option>)}
                    </select>
                  </div>
                  {!visible.length && <div role="status" className="py-6 text-center text-sm text-ink-2">
                    <p>{copy.empty}</p>
                    <button type="button" className="min-h-11 font-semibold text-brand-ink" onClick={() => gameFilter ? setGameFilter('') : void reloadDiscovery()}>
                      {gameFilter ? copy.reset : copy.retry}
                    </button>
                  </div>}
                  <div className="divide-y divide-line">
                    {visible.map((epal, index) => {
                      const placement = { companionId: epal.id, position: index + 1, surface: 'home' as const };
                      return (
                        <HomeExposureCard key={epal.id} companionId={epal.id} position={placement.position} observe={homeExposure.observeImpression}>
                          <CompanionRow
                            epal={epal}
                            onProfileClick={() => {
                              homeExposure.enqueue({ ...placement, type: 'click', action: 'profile' });
                              navigateTo('PROFILE', epal);
                            }}
                            onOrderClick={() => {
                              homeExposure.enqueue({ ...placement, type: 'click', action: 'book' });
                              navigateTo('ORDER_CONFIRM', { epal });
                            }}
                            orderLabel={localizeStatic("Book {0}", "احجز مع {0}", {0: epal.name})}
                            isPlaying={playingEPalId === epal.id}
                            onPlayToggle={(event) => handlePlayToggle(epal.id, event)}
                            game={epal.game}
                          />
                        </HomeExposureCard>
                      );
                    })}
                  </div>
                </section>
              )}
            </motion.div>
  );
}
