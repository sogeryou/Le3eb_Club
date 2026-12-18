




















import React from 'react';
import { PageHeader } from '../../components/PageHeader';
import { motion } from 'motion/react';
import { useSourceCopy } from '../../i18n/sourceCopy';
import { CompanionRow } from '../companionCards';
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
              {!newEPals.length && <p className="px-4 py-14 text-center text-ink-2">{localizeStatic("No new companions yet.", "لا يوجد لاعبون جدد بعد.")}</p>}
              <div className="divide-y divide-surface-2 px-4">
                {newEPals.slice(0, 15).map(epal => (
                  <CompanionRow
                    key={`new_epals-page-epal-${epal.id}`}
                    epal={epal}
                    orders
                    onProfileClick={() => navigateTo('PROFILE', epal)}
                    onOrderClick={() => navigateTo('ORDER_CONFIRM', { epal })}
                    orderLabel={localizeStatic("Book {0}", "احجز مع {0}", {0: epal.name})}
                    isPlaying={playingEPalId === epal.id}
                    onPlayToggle={(e) => handlePlayToggle(epal.id, e)}
                  />
                ))}
              </div>
            </motion.div>
  );
}
