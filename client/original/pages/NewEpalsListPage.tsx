




















import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { motion } from 'motion/react';
import { useSourceCopy } from '../../i18n/sourceCopy';
import { EPalCard } from '../companionCards';
import { usePresentation } from '../presentationModel';

export function NewEpalsListPage() {
  const localizeStatic = useSourceCopy();
  const {
    backLabel,
    playingEPalId,
    navigateTo,
    handleBack,
    handlePlayToggle,
    newEPals,
    t,
  } = usePresentation();
  return (
            <motion.div
              key="new_epals-page"
              className="min-h-screen pb-20"
            >
              {/* Sticky Header */}
              <div className="sticky top-0 z-50 bg-[#0f071a]/80 backdrop-blur-md border-b border-white/5 px-6 pt-12 pb-6 flex items-center gap-4">
                <button aria-label={backLabel} onClick={handleBack} className="inline-grid min-h-11 min-w-11 shrink-0 place-items-center p-2 bg-white/5 rounded-xl border border-white/10">
                  <ArrowLeft className="w-5 h-5 rtl:rotate-180" />
                </button>
                <h1 className="text-xl font-black text-white italic tracking-tighter uppercase">{t('newEPals')}</h1>
              </div>

              {/* New EPals List */}
              <div className="px-6 space-y-4 pt-6">
                {!newEPals.length && <p className="p-6 text-sm text-gray-500">{localizeStatic("No new companions yet.", "لا يوجد لاعبون جدد بعد.")}</p>}
                {newEPals.slice(0, 15).map(epal => (
                  <EPalCard
                    key={`new_epals-page-epal-${epal.id}`}
                    epal={epal}
                    onProfileClick={() => navigateTo('PROFILE', epal)}
                    onOrderClick={() => navigateTo('ORDER_CONFIRM', { epal })}
                    isPlaying={playingEPalId === epal.id}
                    onPlayToggle={(e) => handlePlayToggle(epal.id, e)}
                  />
                ))}
              </div>
            </motion.div>
  );
}
