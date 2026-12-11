




















import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { motion } from 'motion/react';





import { LegendEPalCard } from '../companionCards';


import { usePresentation } from '../presentationModel';

export function LegendListPage() {
  const {
    backLabel,
    playingEPalId,
    navigateTo,
    handleBack,
    handlePlayToggle,
    EPALS,
    t,
  } = usePresentation();
  return (
            <motion.div
              key="legend_list"
              className="min-h-screen pb-20"
            >
              {/* Header */}
              <div className="sticky top-0 z-50 bg-[#0f071a]/80 backdrop-blur-md px-6 py-4 flex items-center gap-4 border-b border-white/5 mb-6">
                <button aria-label={backLabel} onClick={handleBack} className="inline-grid min-h-11 min-w-11 shrink-0 place-items-center p-2 hover:bg-white/10 rounded-full transition-colors">
                  <ArrowLeft className="w-6 h-6 rtl:rotate-180" />
                </button>
                <h2 className="text-lg font-bold">{t('legendEPals')}</h2>
              </div>

              <div className="px-6 grid grid-cols-2 gap-4">
                {EPALS.filter(e => e.isLegend).map(epal => (
                  <LegendEPalCard
                    key={`legend-list-epal-${epal.id}`}
                    epal={epal}
                    onProfileClick={() => navigateTo('PROFILE', epal)}
                    isPlaying={playingEPalId === epal.id}
                    onPlayToggle={(e) => handlePlayToggle(epal.id, e)}
                    variant="stacked"
                  />
                ))}
              </div>
            </motion.div>
  );
}
