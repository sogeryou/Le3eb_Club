import { gameFields, gameLabel } from '@shared/gameOptions';
import { useI18n } from '../../i18n/I18nProvider';
import { useSourceCopy } from '../../i18n/sourceCopy';

import { ResilientImage } from '../../components/ResilientImage';

import { playsGame } from '../../app/companionDiscovery';

import React from 'react';
import { Search, ArrowLeft, SlidersHorizontal } from 'lucide-react';
import { motion } from 'motion/react';

import { GameCompanionRow } from '../companionCards';
import { EPAL_FILTER_DEFAULTS, epalFiltersActive } from '../modals/EpalFilterModal';

import { usePresentation } from '../presentationModel';
import { useApp } from '../../app/AppContext';

export function GameDetailPage() {
  const { locale } = useI18n();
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
  const { discoveryStatus, reloadDiscovery } = useApp();
  const filtered = epalFiltersActive(epalFilters, epalSortBy);
  const filteredEpals = EPALS
    .filter(e => playsGame(e.game, selectedGame))
    .filter(e => {
      if (epalFilters.status === 'ONLINE' && e.onlineStatus !== 'Online') return false;
      if (epalFilters.gender !== 'ALL' && e.gender !== epalFilters.gender) return false;
      if (e.price < epalFilters.priceRange[0] || e.price > epalFilters.priceRange[1]) return false;

      return gameFields.every(key =>
        epalFilters[key] === 'ALL' || e.gamePreferences?.[key] === epalFilters[key]);
    })
    .sort((a, b) => {
      if (epalSortBy === 'ORDERS') return (Number(b.orderCount) || 0) - (Number(a.orderCount) || 0);
      if (epalSortBy === 'SCORE') return b.rating - a.rating;
      return 0; // Default
    });
  return (
            <motion.div
              key="game_detail"
              className="min-h-screen pb-10"
            >
              {/* Translucent top bar: the cover and the list scroll underneath it. */}
              <div className="sticky top-0 z-50 flex h-[52px] items-center gap-1.5 px-1">
                <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[76px] bg-gradient-to-b from-canvas/95 via-canvas/60 to-transparent backdrop-blur-[8px] [mask-image:linear-gradient(to_bottom,black_55%,transparent)]" />
                <button aria-label={backLabel}
                  onClick={handleBack}
                  className="inline-grid size-11 shrink-0 place-items-center rounded-full text-ink hover:bg-surface-2"
                >
                  <ArrowLeft className="w-6 h-6 rtl:rotate-180" />
                </button>
                <h1 className="min-w-0 flex-1 truncate text-lg font-bold text-ink">{selectedGame?.name}</h1>
                <button
                  aria-label={localizeStatic("Filter", "تصفية")}
                  aria-pressed={filtered}
                  onClick={() => setShowEpalFilterModal(true)}
                  className={`inline-grid size-11 shrink-0 place-items-center rounded-full hover:bg-surface-2 ${filtered ? 'text-brand-ink' : 'text-ink'}`}
                >
                  <SlidersHorizontal className="size-[22px]" aria-hidden="true" />
                </button>
              </div>

              <div className="px-4">
                <div className="h-[230px] overflow-hidden rounded-[20px] bg-surface-1">
                  <ResilientImage
                    src={selectedGame?.imageUrl}
                    alt={selectedGame?.name}
                    className="w-full h-full object-cover object-top"
                    referrerPolicy="no-referrer"
                  />
                </div>
              </div>

              <div className="px-4 pt-1.5">
                {discoveryStatus === 'error' ? (
                  <div role="alert" className="flex flex-col items-center justify-center gap-1 py-16 text-center text-sm text-ink-2">
                    <p className="font-bold">{localizeStatic("Could not load the directory.", "تعذر تحميل الدليل.")}</p>
                    <button type="button" onClick={() => void reloadDiscovery()} className="min-h-11 min-w-11 px-3 font-bold text-brand-ink">
                      {localizeStatic("Retry", "إعادة المحاولة")}
                    </button>
                  </div>
                ) : filteredEpals.length === 0 && discoveryStatus === 'loading' ? (
                  <p role="status" className="py-16 text-center text-sm text-ink-2">{localizeStatic("Loading companions…", "جارٍ التحميل…")}</p>
                ) : filteredEpals.length === 0 ? (
                  <div className="flex flex-col items-center justify-center gap-3 py-16 text-center text-ink-2">
                    <Search className="w-12 h-12 opacity-20" />
                    <p className="font-bold">{filtered ? t('noEPalsFound') : localizeStatic("No companions for this game yet", "لا يوجد رفقاء لهذه اللعبة بعد")}</p>
                    {filtered && (
                      <button
                        onClick={() => {
                          setEpalFilters(EPAL_FILTER_DEFAULTS);
                          setEpalSortBy('DEFAULT');
                        }}
                        className="min-h-11 px-3 text-sm font-bold text-brand-ink"
                      >
                        {localizeStatic("Reset Filters", "إعادة تعيين الفلاتر")}
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="divide-y divide-line">
                    {filteredEpals.map(epal => {
                      const active = gameFields.find(key => epalFilters[key] !== 'ALL');
                      const value = active ? epal.gamePreferences?.[active] : epal.gamePreferences?.rank;

                      return (
                        <GameCompanionRow
                          key={`game-detail-epal-${epal.id}`}
                          epal={epal}
                          onProfileClick={() => navigateTo('PROFILE', epal)}
                          onOrderClick={() => navigateTo('ORDER_CONFIRM', { epal })}
                          orderLabel={localizeStatic("Book {0}", "احجز مع {0}", {0: epal.name})}
                          isPlaying={playingEPalId === epal.id}
                          onPlayToggle={(e) => handlePlayToggle(epal.id, e)}
                          detail={value ? gameLabel(value, locale) : undefined}
                          voiceUrl={selectedGame ? epal.voiceByGame?.[selectedGame.id] : undefined}
                        />
                      );
                    })}
                  </div>
                )}
              </div>
            </motion.div>
  );
}
