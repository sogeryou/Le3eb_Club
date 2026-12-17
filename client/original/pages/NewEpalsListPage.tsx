




















import React from 'react';
import { PageHeader } from '../../components/PageHeader';
import { motion } from 'motion/react';
import { useSourceCopy } from '../../i18n/sourceCopy';
import { EPalCard } from '../companionCards';
import { usePresentation } from '../presentationModel';

export function NewEpalsListPage() {
  const localizeStatic = useSourceCopy();
  const {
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
              <PageHeader sticky title={t('newEPals')} onBack={handleBack} />

              {/* New EPals List */}
              <div className="px-6 space-y-4 pt-6">
                {!newEPals.length && <p className="p-6 text-sm text-ink-2">{localizeStatic("No new companions yet.", "لا يوجد لاعبون جدد بعد.")}</p>}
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
