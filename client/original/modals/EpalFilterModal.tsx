



















import { SourceLabel } from '../SourceLabel';






import { playsGame } from '../../app/companionDiscovery';


import React from 'react';
import { ChevronRight, ArrowLeft } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';







import { usePresentation } from '../presentationModel';

export function EpalFilterModal() {
  const {
    backLabel,
    selectedGame,
    epalFilters,
    setEpalFilters,
    showEpalFilterModal,
    setShowEpalFilterModal,
    setShowRankSelectorModal,
    setShowServerSelectorModal,
    setShowPlatformSelectorModal,
    EPALS,
  } = usePresentation();
  return (
        <AnimatePresence>
          {showEpalFilterModal && (
            <motion.div
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="fixed inset-0 bg-[#0f071a] z-[401] flex flex-col"
            >
              {/* Header */}
              <div className="px-6 pt-12 pb-6 flex items-center gap-4 shrink-0 border-b border-white/5">
                <button aria-label={backLabel}
                  onClick={() => setShowEpalFilterModal(false)}
                  className="p-2 rounded-full bg-white/5 border border-white/10 text-white"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <h2 className="text-xl font-black text-white"><SourceLabel text={"Filters"} /></h2>
              </div>

              {/* Scrollable Body */}
              <div className="flex-1 overflow-y-auto no-scrollbar px-6 py-8 space-y-10">
                {/* Status */}
                <div className="space-y-4">
                  <h3 className="text-xs font-black text-gray-500 uppercase tracking-[0.2em]"><SourceLabel text={"Status"} /></h3>
                  <div className="flex gap-3">
                    {['ALL', 'ONLINE'].map(s => (
                      <button
                        key={`epal-status-filter-${s}`}
                        onClick={() => setEpalFilters(prev => ({ ...prev, status: s as any }))}
                        className={`px-6 py-3 rounded-2xl text-xs font-bold transition-all border ${
                          epalFilters.status === s
                            ? 'bg-purple-600 border-purple-500 text-white shadow-[0_0_15px_rgba(168,85,247,0.3)]'
                            : 'bg-white/5 border-white/10 text-gray-400'
                        }`}
                      >
                        {s === 'ALL' ? <SourceLabel text={"All"} /> : <SourceLabel text={"Online Only"} />}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Gender */}
                <div className="space-y-4">
                  <h3 className="text-xs font-black text-gray-500 uppercase tracking-[0.2em]"><SourceLabel text={"Gender"} /></h3>
                  <div className="flex gap-3">
                    {['ALL', 'Male', 'Female'].map(g => (
                      <button
                        key={`epal-gender-filter-${g}`}
                        onClick={() => setEpalFilters(prev => ({ ...prev, gender: g as any }))}
                        className={`px-6 py-3 rounded-2xl text-xs font-bold transition-all border ${
                          epalFilters.gender === g
                            ? 'bg-purple-600 border-purple-500 text-white shadow-[0_0_15px_rgba(168,85,247,0.3)]'
                            : 'bg-white/5 border-white/10 text-gray-400'
                        }`}
                      >
                        <SourceLabel text={g === 'ALL' ? 'All' : g} />
                      </button>
                    ))}
                  </div>
                </div>

                {/* Price Range */}
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-black text-gray-500 uppercase tracking-[0.2em]"><SourceLabel text={"Price Range"} /></h3>
                    <span className="text-xs font-bold text-white">{epalFilters.priceRange[0]} - {epalFilters.priceRange[1]} <SourceLabel text={"Coins"} /></span>
                  </div>
                  <div className="px-2">
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={epalFilters.priceRange[1]}
                      onChange={(e) => setEpalFilters(prev => ({ ...prev, priceRange: [prev.priceRange[0], parseInt(e.target.value)] }))}
                      className="w-full h-1.5 bg-white/10 rounded-lg appearance-none cursor-pointer accent-purple-600"
                    />
                  </div>
                </div>

                {/* Dynamic Filters (Server, Platform, Rank) */}
                {(() => {
                  const gameEpals = EPALS.filter(e => playsGame(e.game, selectedGame));
                  const playlinks = gameEpals.flatMap(e => e.playlinks || []).filter(pl => playsGame(pl.gameName, selectedGame));

                  const servers = Array.from(new Set(playlinks.map(pl => pl.server).filter(Boolean)));
                  const platforms = Array.from(new Set(playlinks.map(pl => pl.platform).filter(Boolean)));
                  const ranks = Array.from(new Set(playlinks.map(pl => pl.rank).filter(Boolean)));

                  return (
                    <div className="space-y-10">
                      {servers.length > 0 && (
                        <div className="space-y-4">
                          <h3 className="text-xs font-black text-gray-500 uppercase tracking-[0.2em]"><SourceLabel text="Server" /></h3>
                          <button
                            onClick={() => setShowServerSelectorModal(true)}
                            className="w-full flex items-center justify-between px-6 py-4 bg-white/5 border border-white/10 rounded-2xl text-sm font-bold text-white transition-all hover:bg-white/10"
                          >
                            <span>{epalFilters.server === 'ALL' ? <SourceLabel text={"All Servers"} /> : epalFilters.server}</span>
                            <ChevronRight className="w-4 h-4 text-gray-500" />
                          </button>
                        </div>
                      )}

                      {platforms.length > 0 && (
                        <div className="space-y-4">
                          <h3 className="text-xs font-black text-gray-500 uppercase tracking-[0.2em]"><SourceLabel text="Platform" /></h3>
                          <button
                            onClick={() => setShowPlatformSelectorModal(true)}
                            className="w-full flex items-center justify-between px-6 py-4 bg-white/5 border border-white/10 rounded-2xl text-sm font-bold text-white transition-all hover:bg-white/10"
                          >
                            <span>{epalFilters.platform === 'ALL' ? <SourceLabel text={"All Platforms"} /> : epalFilters.platform}</span>
                            <ChevronRight className="w-4 h-4 text-gray-500" />
                          </button>
                        </div>
                      )}

                      {ranks.length > 0 && (
                        <div className="space-y-4">
                          <h3 className="text-xs font-black text-gray-500 uppercase tracking-[0.2em]"><SourceLabel text="Rank" /></h3>
                          <button
                            onClick={() => setShowRankSelectorModal(true)}
                            className="w-full flex items-center justify-between px-6 py-4 bg-white/5 border border-white/10 rounded-2xl text-sm font-bold text-white transition-all hover:bg-white/10"
                          >
                            <span>{epalFilters.rank === 'ALL' ? <SourceLabel text={"All Ranks"} /> : epalFilters.rank}</span>
                            <ChevronRight className="w-4 h-4 text-gray-500" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>

              {/* Fixed Footer */}
              <div className="p-6 border-t border-white/5 bg-[#0f071a] flex gap-4 shrink-0">
                <button
                  onClick={() => setEpalFilters({
                    status: 'ALL',
                    gender: 'ALL',
                    priceRange: [0, 100],
                    server: 'ALL',
                    platform: 'ALL',
                    rank: 'ALL',
                  })}
                  className="flex-1 py-5 bg-white/5 border border-white/10 rounded-2xl font-black text-gray-400 uppercase tracking-widest text-xs active:scale-95 transition-all"
                >
                  <SourceLabel text={"Reset All"} />
                </button>
                <button
                  onClick={() => setShowEpalFilterModal(false)}
                  className="flex-[2] py-5 bg-purple-600 rounded-2xl font-black text-white shadow-[0_0_40px_rgba(168,85,247,0.4)] active:scale-95 transition-all uppercase tracking-widest text-xs"
                >
                  <SourceLabel text={"Apply Filters"} />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
  );
}
