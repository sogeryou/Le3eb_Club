



























import React from 'react';
import { Star, CheckCircle2 } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useSourceCopy } from '../../i18n/sourceCopy';
import { usePresentation } from '../presentationModel';

export function ReviewFilterModal() {
  const copy = useSourceCopy();
  const {
    reviewSortOrder,
    setReviewSortOrder,
    selectedRatingFilter,
    setSelectedRatingFilter,
    showReviewFilterModal,
    setShowReviewFilterModal,
  } = usePresentation();
  return (
        <AnimatePresence>
          {showReviewFilterModal && (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setShowReviewFilterModal(false)}
                className="fixed inset-0 bg-scrim z-[200]"
              />
              <motion.div
                initial={{ y: '100%' }}
                animate={{ y: 0 }}
                exit={{ y: '100%' }}
                transition={{ type: 'spring', damping: 25, stiffness: 200 }}
                className="fixed bottom-0 left-0 right-0 raised rounded-t-[32px] border-t border-line z-[201] max-w-md mx-auto p-6 pb-12 space-y-8"
              >
                <div className="flex justify-between items-center">
                  <h2 className="text-xl font-bold">{copy('Filter & Sort', 'التصفية والترتيب')}</h2>
                  <button
                    onClick={() => setShowReviewFilterModal(false)}
                    className="min-h-11 px-2 font-bold text-ink-2 hover:text-white"
                  >
                    {copy('Close', 'إغلاق')}
                  </button>
                </div>

                {/* Sort Section */}
                <div className="space-y-4">
                  <h3 className="text-xs font-bold text-ink-2 px-1">{copy('Sort By', 'الترتيب حسب')}</h3>
                  <div className="grid grid-cols-2 gap-3">
                    {([
                      { id: 'DEFAULT', label: copy('Default', 'الافتراضي') },
                      { id: 'NEWEST', label: copy('Newest', 'الأحدث') },
                      { id: 'OLDEST', label: copy('Oldest', 'الأقدم') },
                      { id: 'RATING_HIGH', label: copy('Highest Rating', 'الأعلى تقييمًا') },
                      { id: 'RATING_LOW', label: copy('Lowest Rating', 'الأقل تقييمًا') }
                    ] as const).map((sort) => (
                      <button
                        key={sort.id}
                        onClick={() => setReviewSortOrder(sort.id)}
                        className={`p-4 rounded-2xl border flex items-center justify-between transition-all text-start ${
                          reviewSortOrder === sort.id
                            ? 'bg-brand-soft border-brand/50'
                            : 'bg-surface-1 border-line'
                        }`}
                      >
                        <span className={`text-sm font-bold ${reviewSortOrder === sort.id ? 'text-brand-ink' : 'text-ink-2'}`}>
                          {sort.label}
                        </span>
                        {reviewSortOrder === sort.id && <CheckCircle2 className="w-4 h-4 text-brand-ink" />}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Rating Section */}
                <div className="space-y-4">
                  <h3 className="text-xs font-bold text-ink-2 px-1">{copy('Filter by Rating', 'التصفية حسب التقييم')}</h3>
                  <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                    <button
                      onClick={() => setSelectedRatingFilter(null)}
                      className={`px-5 py-3 rounded-2xl border whitespace-nowrap transition-all flex items-center gap-2 ${
                        selectedRatingFilter === null
                          ? 'bg-brand-soft border-brand/50 text-brand-ink'
                          : 'bg-surface-1 border-line text-ink-2'
                      }`}
                    >
                      <span className="text-sm font-bold">{copy('All', 'الكل')}</span>
                    </button>
                    {[5, 4, 3, 2, 1].map((star) => (
                      <button
                        key={`rating-filter-star-${star}`}
                        onClick={() => setSelectedRatingFilter(star === selectedRatingFilter ? null : star)}
                        className={`px-5 py-3 rounded-2xl border whitespace-nowrap transition-all flex items-center gap-2 ${
                          selectedRatingFilter === star
                            ? 'bg-brand-soft border-brand/50 text-brand-ink'
                            : 'bg-surface-1 border-line text-ink-2'
                        }`}
                      >
                        <span className="text-sm font-bold">{star}</span>
                        <Star className={`w-3.5 h-3.5 ${selectedRatingFilter === star ? 'text-gold fill-current' : 'text-ink-3'}`} />
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  onClick={() => setShowReviewFilterModal(false)}
                  className="w-full py-4 rounded-2xl bg-brand font-bold text-lg active:scale-95 transition-all text-white"
                >
                  {copy('Apply Filters', 'تطبيق الفلاتر')}
                </button>
              </motion.div>
            </>
          )}
        </AnimatePresence>
  );
}
