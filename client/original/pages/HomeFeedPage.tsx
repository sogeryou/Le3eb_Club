import { useSourceCopy } from '../../i18n/sourceCopy';







import { DiscoveryState } from '../SupportingPages';


import { ResilientImage } from '../../components/ResilientImage';




import { HomeBanners } from '../../views/HomeBanners';



import React from 'react';

import { motion } from 'motion/react';





import { EPalCard, HomeExposureCard } from '../companionCards';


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
  return (
            <motion.div
              key="home"
              className="px-6 space-y-8"
            >
              <DiscoveryState />
              <HomeBanners refreshKey={homeOrderSeed} />

              {/* Trending Realms */}
              <section className="space-y-4">
                <div className="flex justify-between items-center">
                  <h3 className="text-xl font-bold tracking-tight">{t('trendingRealms')}</h3>
                  <button
                    onClick={() => {
                      setSelectedCategory('GAMES');
                      navigateTo('CATEGORY_SERVICES');
                    }}
                    className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center px-2 text-xs text-purple-400 font-bold"
                  >
                    {t('viewAll')}
                  </button>
                </div>
                <div
                  className="flex gap-4 overflow-x-auto no-scrollbar pb-2 snap-x"
                  onScroll={(e) => {
                    const target = e.currentTarget;
                    if (target.scrollLeft + target.offsetWidth >= target.scrollWidth - 10) {
                      setTimeout(() => {
                        setSelectedCategory('GAMES');
                        navigateTo('CATEGORY_SERVICES');
                      }, 100);
                    }
                  }}
                >
                      {GAMES.slice(0, 8).map(game => (
                        <div
                          key={`trending-game-v2-${game.id}`}
                          onClick={() => navigateTo('GAME_DETAIL', game)}
                          className="relative min-w-[180px] h-44 rounded-2xl overflow-hidden group cursor-pointer snap-start"
                        >
                      <ResilientImage
                        src={game.imageUrl}
                        alt={game.name}
                        className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500"
                        referrerPolicy="no-referrer"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent p-4 flex flex-col justify-end">
                        <span className="font-bold text-white">{game.name}</span>
                        <span className="text-[10px] text-purple-400 font-bold uppercase tracking-wider">{typeof game.onlineCompanions === 'number' ? game.onlineCompanions : '—'} {localizeStatic("Online", "متصل")}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {bookableHomeCompanions.length > 0 && (
                <section className="space-y-4">
                  <h3 className="text-xl font-bold tracking-tight">{localizeStatic("Available Companions", "رفقاء متاحون")}</h3>
                  <div className="space-y-4">
                    {bookableHomeCompanions.map((epal, index) => {
                      const placement = { companionId: epal.id, position: index + 1, surface: 'home' as const };
                      return (
                        <HomeExposureCard key={epal.id} companionId={epal.id} position={placement.position} observe={homeExposure.observeImpression}>
                          <EPalCard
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
                            badgeText={epal.game}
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
