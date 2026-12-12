



























import React from 'react';
import { Star, CheckCircle2 } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { SourceLabel } from '../SourceLabel';
import { usePresentation } from '../presentationModel';

export function ReviewFilterModal() {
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
                className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[200]"
              />
              <motion.div
                initial={{ y: '100%' }}
                animate={{ y: 0 }}
                exit={{ y: '100%' }}
                transition={{ type: 'spring', damping: 25, stiffness: 200 }}
                className="fixed bottom-0 left-0 right-0 bg-[#1a0b2e] rounded-t-[32px] border-t border-white/10 z-[201] max-w-md mx-auto p-6 pb-12 space-y-8"
              >
                <div className="flex justify-between items-center">
                  <h2 className="text-xl font-bold"><SourceLabel text={"Filter & Sort"} /></h2>
                  <button
                    onClick={() => setShowReviewFilterModal(false)}
                    className="text-gray-500 hover:text-white font-bold"
                  >
                    <SourceLabel text={"Close"} />
                  </button>
                </div>

                {/* Sort Section */}
                <div className="space-y-4">
                  <h3 className="text-xs font-bold text-gray-500 uppercase tracking-widest px-1"><SourceLabel text={"Sort By"} /></h3>
                  <div className="grid grid-cols-2 gap-3">
                    {[
                      { id: 'DEFAULT', label: 'Default' },
                      { id: 'NEWEST', label: 'Newest' },
                      { id: 'OLDEST', label: 'Oldest' },
                      { id: 'RATING_HIGH', label: 'Highest Rating' },
                      { id: 'RATING_LOW', label: 'Lowest Rating' }
                    ].map((sort) => (
                      <button
                        key={sort.id}
                        onClick={() => setReviewSortOrder(sort.id as any)}
                        className={`p-4 rounded-2xl border flex items-center justify-between transition-all text-start ${
                          reviewSortOrder === sort.id
                            ? 'bg-purple-600/20 border-purple-500/50'
                            : 'bg-white/5 border-white/10'
                        }`}
                      >
                        <span className={`text-sm font-bold ${reviewSortOrder === sort.id ? 'text-purple-400' : 'text-gray-300'}`}>
                          <SourceLabel text={sort.label} />
                        </span>
                        {reviewSortOrder === sort.id && <CheckCircle2 className="w-4 h-4 text-purple-400" />}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Rating Section */}
                <div className="space-y-4">
                  <h3 className="text-xs font-bold text-gray-500 uppercase tracking-widest px-1"><SourceLabel text={"Filter by Rating"} /></h3>
                  <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                    <button
                      onClick={() => setSelectedRatingFilter(null)}
                      className={`px-5 py-3 rounded-2xl border whitespace-nowrap transition-all flex items-center gap-2 ${
                        selectedRatingFilter === null
                          ? 'bg-purple-600/20 border-purple-500/50 text-purple-400'
                          : 'bg-white/5 border-white/10 text-gray-400'
                      }`}
                    >
                      <span className="text-sm font-bold"><SourceLabel text={"All"} /></span>
                    </button>
                    {[5, 4, 3, 2, 1].map((star) => (
                      <button
                        key={`rating-filter-star-${star}`}
                        onClick={() => setSelectedRatingFilter(star === selectedRatingFilter ? null : star)}
                        className={`px-5 py-3 rounded-2xl border whitespace-nowrap transition-all flex items-center gap-2 ${
                          selectedRatingFilter === star
                            ? 'bg-purple-600/20 border-purple-500/50 text-purple-400'
                            : 'bg-white/5 border-white/10 text-gray-400'
                        }`}
                      >
                        <span className="text-sm font-bold">{star}</span>
                        <Star className={`w-3.5 h-3.5 ${selectedRatingFilter === star ? 'text-yellow-500 fill-current' : 'text-gray-600'}`} />
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  onClick={() => setShowReviewFilterModal(false)}
                  className="w-full py-4 rounded-2xl bg-purple-600 font-bold text-lg shadow-[0_0_30px_rgba(168,85,247,0.4)] active:scale-95 transition-all text-white"
                >
                  <SourceLabel text={"Apply Filters"} />
                </button>
              </motion.div>
            </>
          )}
        </AnimatePresence>
  );
}
