import { GameFields } from '../GameFields';

import { LocalizedNumber } from '../../i18n/LocalizedNumber';
import { useSourceCopy } from '../../i18n/sourceCopy';
import { PageHeader } from '../../components/PageHeader';

import React from 'react';
import { motion, AnimatePresence } from 'motion/react';

import { usePresentation, type PresentationModel } from '../presentationModel';

type EpalFilters = PresentationModel['epalFilters'];
type EpalSort = PresentationModel['epalSortBy'];

export const EPAL_FILTER_DEFAULTS: EpalFilters = {
  status: 'ALL',
  gender: 'ALL',
  priceRange: [0, 100],
  server: 'ALL',
  platform: 'ALL',
  role: 'ALL', style: 'ALL', rank: 'ALL',
};

/** True when the game list is narrowed or re-ordered by anything on the Filters page. */
export function epalFiltersActive(filters: EpalFilters, sort: EpalSort) {
  return sort !== 'DEFAULT' || Object.values(filters).some(value => !Array.isArray(value) && value !== 'ALL') ||
    filters.priceRange[0] !== 0 || filters.priceRange[1] !== 100;
}

const chip = (on: boolean) => `min-h-11 rounded-full px-4 text-sm font-semibold transition-colors ${
  on ? 'bg-white text-[#0f071a]' : 'bg-white/[0.06] text-gray-300'}`;
const label = 'pb-1.5 pt-5 text-[13px] font-semibold text-gray-400';

export function EpalFilterModal() {
  const copy = useSourceCopy();
  const {
    selectedGame,
    selectedLanguage,
    epalSortBy,
    setEpalSortBy,
    epalFilters,
    setEpalFilters,
    showEpalFilterModal,
    setShowEpalFilterModal,
  } = usePresentation();
  // Play style is not a filter; the remaining attributes come from the game itself.
  const filterGame = selectedGame && { ...selectedGame, options: { ...selectedGame.options, style: undefined } };
  const hasGameFields = Boolean(filterGame?.options && Object.values(filterGame.options).some(options => options?.length));
  const enterFrom = selectedLanguage === 'Arabic' ? '-100%' : '100%';
  return (
        <AnimatePresence>
          {showEpalFilterModal && (
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label={copy('Filters', 'الفلاتر')}
              initial={{ x: enterFrom }}
              animate={{ x: 0 }}
              exit={{ x: enterFrom }}
              transition={{ type: 'tween', duration: 0.22, ease: 'easeOut' }}
              className="fixed inset-0 bg-[#0f071a] z-[401] flex flex-col"
            >
              <PageHeader title={copy('Filters', 'الفلاتر')} onBack={() => setShowEpalFilterModal(false)} />

              {/* Scrollable Body */}
              <div className="flex-1 overflow-y-auto no-scrollbar px-4 pb-6">
                <h3 className={label + ' pt-2'}>{copy('Sort by', 'الترتيب حسب')}</h3>
                <div className="flex flex-wrap gap-2">
                  {([['ORDERS', copy('Orders', 'الطلبات')], ['SCORE', copy('Rating', 'التقييم')]] as const).map(([id, text]) => (
                    <button
                      key={`epal-sort-${id}`}
                      type="button"
                      aria-pressed={epalSortBy === id}
                      onClick={() => setEpalSortBy(epalSortBy === id ? 'DEFAULT' : id)}
                      className={chip(epalSortBy === id)}
                    >
                      {text}
                    </button>
                  ))}
                </div>

                <h3 className={label}>{copy('Status', 'الحالة')}</h3>
                <div className="flex flex-wrap gap-2">
                  {(['ALL', 'ONLINE'] as const).map(s => (
                    <button
                      key={`epal-status-filter-${s}`}
                      type="button"
                      aria-pressed={epalFilters.status === s}
                      onClick={() => setEpalFilters(prev => ({ ...prev, status: s }))}
                      className={chip(epalFilters.status === s)}
                    >
                      {s === 'ALL' ? copy('All', 'الكل') : copy('Online Only', 'المتصلون فقط')}
                    </button>
                  ))}
                </div>

                <h3 className={label}>{copy('Gender', 'الجنس')}</h3>
                <div className="flex flex-wrap gap-2">
                  {(['ALL', 'Male', 'Female'] as const).map(g => (
                    <button
                      key={`epal-gender-filter-${g}`}
                      type="button"
                      aria-pressed={epalFilters.gender === g}
                      onClick={() => setEpalFilters(prev => ({ ...prev, gender: g }))}
                      className={chip(epalFilters.gender === g)}
                    >
                      {g === 'ALL' ? copy('All', 'الكل') : g === 'Male' ? copy('Male', 'ذكر') : copy('Female', 'أنثى')}
                    </button>
                  ))}
                </div>

                <div className={label + ' flex items-center justify-between gap-3'}>
                  <h3 id="epal-price-label">{copy('Price Range', 'نطاق السعر')}</h3>
                  <span className="text-sm text-white">
                    <bdi><LocalizedNumber value={epalFilters.priceRange[0]} /> - <LocalizedNumber value={epalFilters.priceRange[1]} /></bdi> {copy('Coins', 'العملات')}
                  </span>
                </div>
                <input
                  type="range"
                  aria-labelledby="epal-price-label"
                  min="0"
                  max="100"
                  value={epalFilters.priceRange[1]}
                  onChange={(e) => setEpalFilters(prev => ({ ...prev, priceRange: [prev.priceRange[0], parseInt(e.target.value)] }))}
                  className="h-11 w-full cursor-pointer accent-purple-500"
                />

                {hasGameFields && <h3 className={label}><bdi>{selectedGame?.name}</bdi></h3>}
                <GameFields prefix="filter" game={filterGame} values={epalFilters} empty="ALL"
                  onChange={(key, value) => setEpalFilters(prev => ({ ...prev, [key]: value }))} />
              </div>

              {/* Fixed Footer */}
              <div className="flex shrink-0 gap-2.5 border-t border-white/[0.08] bg-[#0f071a] px-4 pb-4 pt-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setEpalFilters(EPAL_FILTER_DEFAULTS);
                    setEpalSortBy('DEFAULT');
                  }}
                  className="h-12 flex-1 rounded-[14px] bg-white/[0.08] font-bold text-white"
                >
                  {copy('Reset All', 'إعادة تعيين الكل')}
                </button>
                <button
                  type="button"
                  onClick={() => setShowEpalFilterModal(false)}
                  className="h-12 flex-1 rounded-[14px] bg-purple-600 font-bold text-white"
                >
                  {copy('Apply Filters', 'تطبيق الفلاتر')}
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
  );
}
