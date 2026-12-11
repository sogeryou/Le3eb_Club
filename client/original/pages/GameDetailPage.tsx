import { SourceLabel } from '../SourceLabel';
import { useSourceCopy } from '../../i18n/sourceCopy';










import { ResilientImage } from '../../components/ResilientImage';





import { playsGame } from '../../app/companionDiscovery';


import React from 'react';
import { Search, ArrowLeft, Filter } from 'lucide-react';
import { motion } from 'motion/react';





import { EPalCard } from '../companionCards';


import { usePresentation } from '../presentationModel';

export function GameDetailPage() {
  const localizeStatic = useSourceCopy();
  const {
    backLabel,
    selectedGame,
    playingEPalId,
    epalSortBy,
    setEpalSortBy,
    epalFilters,
    setEpalFilters,
    setShowEpalFilterModal,
    navigateTo,
    handleBack,
    handlePlayToggle,
    EPALS,
    t,
  } = usePresentation();
  return (
            <motion.div
              key="game_detail"
              className="min-h-screen pb-20"
            >
              <div className="relative h-[35vh] w-full">
                <ResilientImage
                  src={selectedGame?.imageUrl}
                  alt={selectedGame?.name}
                  className="w-full h-full object-cover object-top"
                  referrerPolicy="no-referrer"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0f071a] via-transparent to-black/40" />

                {/* Back Button */}
                <button aria-label={backLabel}
                  onClick={handleBack}
                  className="inline-grid min-h-11 min-w-11 shrink-0 place-items-center absolute top-6 left-6 p-2 bg-black/20 backdrop-blur-md border border-white/10 rounded-full text-white hover:bg-black/40 transition-all z-50"
                >
                  <ArrowLeft className="w-6 h-6 rtl:rotate-180" />
                </button>

                <div className="absolute bottom-6 left-6">
                  <h1 className="text-3xl font-bold text-white drop-shadow-lg">{selectedGame?.name}</h1>
                  <div className="flex items-center gap-2 mt-1">
                    <div className="w-2 h-2 rounded-full bg-purple-500 animate-pulse" />
                    <p className="text-purple-400 font-bold text-sm tracking-widest drop-shadow-md">{typeof selectedGame?.onlineCompanions === 'number' ? selectedGame.onlineCompanions : '—'} {localizeStatic("Online", "متصل")}</p>
                  </div>
                </div>
              </div>

              <div className="px-6 mt-6 space-y-4">
                {/* Sort & Filter Controls */}
                <div className="flex items-center justify-between gap-4 py-2">
                  <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                    {[
                      { id: 'DEFAULT', label: 'Default' },
                      { id: 'ORDERS', label: 'Orders' },
                      { id: 'SCORE', label: 'Score' }
                    ].map(option => (
                      <button
                        key={option.id}
                        onClick={() => setEpalSortBy(option.id as any)}
                        className={`px-4 py-2 rounded-full text-xs font-bold whitespace-nowrap transition-all border ${
                          epalSortBy === option.id
                            ? 'bg-purple-600 border-purple-500 text-white shadow-[0_0_15px_rgba(168,85,247,0.3)]'
                            : 'bg-white/5 border-white/10 text-gray-400 hover:bg-white/10'
                        }`}
                      >
                        <SourceLabel text={option.label} />
                      </button>
                    ))}
                  </div>
                  <button
                    onClick={() => setShowEpalFilterModal(true)}
                    className={`flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold transition-all border shrink-0 ${
                      Object.values(epalFilters).some(v => v !== 'ALL' && !Array.isArray(v)) || epalFilters.priceRange[0] !== 0 || epalFilters.priceRange[1] !== 100
                        ? 'bg-purple-600/20 border-purple-500 text-purple-400'
                        : 'bg-white/5 border-white/10 text-gray-400'
                    }`}
                  >
                    <Filter className="w-3.5 h-3.5" />
                    <span><SourceLabel text={"Filter"} /></span>
                  </button>
                </div>

                {(() => {
                  const filteredEpals = EPALS
                    .filter(e => playsGame(e.game, selectedGame))
                    .filter(e => {
                      if (epalFilters.status === 'ONLINE' && e.onlineStatus !== 'Online') return false;
                      if (epalFilters.gender !== 'ALL' && e.gender !== epalFilters.gender) return false;
                      if (e.price < epalFilters.priceRange[0] || e.price > epalFilters.priceRange[1]) return false;

                      // For Server, Platform, Rank, we check playlinks
                      if (epalFilters.server !== 'ALL' || epalFilters.platform !== 'ALL' || epalFilters.rank !== 'ALL') {
                        const matchingPlaylink = e.playlinks?.find(pl =>
                          playsGame(pl.gameName, selectedGame)
                        );
                        if (!matchingPlaylink) return false;
                        if (epalFilters.server !== 'ALL' && matchingPlaylink.server !== epalFilters.server) return false;
                        if (epalFilters.platform !== 'ALL' && matchingPlaylink.platform !== epalFilters.platform) return false;
                        if (epalFilters.rank !== 'ALL' && matchingPlaylink.rank !== epalFilters.rank) return false;
                      }

                      return true;
                    })
                    .sort((a, b) => {
                      if (epalSortBy === 'ORDERS') {
                        const aOrders = parseFloat(a.orderCount.replace('k', '')) * (a.orderCount.includes('k') ? 1000 : 1);
                        const bOrders = parseFloat(b.orderCount.replace('k', '')) * (b.orderCount.includes('k') ? 1000 : 1);
                        return bOrders - aOrders;
                      }
                      if (epalSortBy === 'SCORE') return b.rating - a.rating;
                      return 0; // Default
                    });

                  if (filteredEpals.length === 0) {
                    return (
                      <div className="flex flex-col items-center justify-center py-20 text-gray-500 gap-4">
                        <Search className="w-12 h-12 opacity-20" />
                        <p className="font-bold">{t('noEPalsFound')}</p>
                        <button
                          onClick={() => setEpalFilters({
                            status: 'ALL',
                            gender: 'ALL',
                            priceRange: [0, 100],
                            server: 'ALL',
                            platform: 'ALL',
                            rank: 'ALL',
                          })}
                          className="text-purple-400 font-bold text-sm"
                        >
                          <SourceLabel text={"Reset Filters"} /></button>
                      </div>
                    );
                  }

                  return filteredEpals.map(epal => {
                    const playlink = epal.playlinks?.find(pl =>
                      playsGame(pl.gameName, selectedGame)
                    );

                    let badgeText = undefined;
                    if (selectedGame?.category !== 'CHILLING') {
                      if (epalFilters.rank !== 'ALL') badgeText = playlink?.rank;
                      else if (epalFilters.server !== 'ALL') badgeText = playlink?.server;
                      else if (epalFilters.platform !== 'ALL') badgeText = playlink?.platform;
                      else badgeText = playlink?.rank || playlink?.role || playlink?.server;
                    }

                    return (
                      <EPalCard
                        key={`game-detail-epal-${epal.id}`}
                        epal={epal}
                        onProfileClick={() => navigateTo('PROFILE', epal)}
                        onOrderClick={() => navigateTo('ORDER_CONFIRM', { epal })}
                        isPlaying={playingEPalId === epal.id}
                        onPlayToggle={(e) => handlePlayToggle(epal.id, e)}
                        badgeText={badgeText}
                      />
                    );
                  });
                })()}
              </div>
            </motion.div>
  );
}
