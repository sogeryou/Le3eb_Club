import { CountLabel } from '../../i18n/count';
import { LocalizedNumber } from '../../i18n/LocalizedNumber';
import { SourceLabel } from '../SourceLabel';










import { ResilientImage } from '../../components/ResilientImage';







import React from 'react';
import { Star, MessageSquare, ArrowLeft, SlidersHorizontal } from 'lucide-react';
import { motion } from 'motion/react';






import { GlassCard } from '../presentationPrimitives';
import { usePresentation } from '../presentationModel';
import { accountDeletionCopy } from '../../components/accountDeletionCopy';

export function AllReviewsPage() {
  const {
    backLabel,
    selectedEPal,
    reviewSortOrder,
    setReviewSortOrder,
    selectedReviewTag,
    setSelectedReviewTag,
    selectedRatingFilter,
    setSelectedRatingFilter,
    setShowReviewFilterModal,
    navigateTo,
    handleBack,
    locale,
    EPALS,
  } = usePresentation();
  const deletionCopy = accountDeletionCopy(locale);
  if (!(selectedEPal)) return null;
  return (
            <motion.div
              key="all_reviews"
              className="min-h-screen pb-20"
            >
              {/* Header */}
              <div className="sticky top-0 z-50 bg-[#0f071a]/80 backdrop-blur-md px-6 py-4 flex items-center gap-4 border-b border-white/5 mb-6">
                <button aria-label={backLabel} onClick={handleBack} className="inline-grid min-h-11 min-w-11 shrink-0 place-items-center p-2 hover:bg-white/10 rounded-full transition-colors">
                  <ArrowLeft className="w-6 h-6 rtl:rotate-180" />
                </button>
                <h2 className="text-lg font-bold"><SourceLabel text={"All Reviews"} /></h2>
              </div>

              <div className="px-6 space-y-6">
                {/* Rating Summary */}
                <GlassCard className="p-8 flex items-center justify-between bg-white/[0.03] border-white/5 rounded-[32px] overflow-hidden relative">
                  <div className="absolute inset-0 bg-gradient-to-br from-purple-500/10 via-transparent to-transparent opacity-50" />
                  <div className="relative z-10 flex flex-col gap-3">
                    <div className="flex items-baseline">
                      <span className="text-7xl font-bold text-white tracking-tighter">
                        {<LocalizedNumber value={selectedEPal.rating} options={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }} />}
                      </span>
                    </div>
                    <div className="flex gap-1.5 px-0.5">
                      {[0, 1, 2, 3, 4].map((i) => (
                        <Star key={`profile-summary-star-${selectedEPal.id}-${i}`} className={`w-5 h-5 ${i < Math.floor(selectedEPal.rating) ? 'text-yellow-400 fill-current' : 'text-white/10'}`} />
                      ))}
                    </div>
                  </div>
                  <div className="relative z-10 text-end">
                    <div className="text-white/30 text-lg font-medium tracking-tight">
                      <LocalizedNumber value={selectedEPal.orderCount} /> <CountLabel noun="reviews" /></div>
                  </div>
                </GlassCard>

              {/* Tags & Filters */}
              <div className="space-y-4">
                <div className="flex justify-between items-center px-1">
                  <h3 className="text-[10px] font-bold text-gray-500 uppercase tracking-widest"><SourceLabel text={"Filter by Tag"} /></h3>
                  <div className="flex items-center gap-3">
                    {(selectedReviewTag || selectedRatingFilter || reviewSortOrder !== 'DEFAULT') && (
                      <button
                        onClick={() => {
                          setSelectedReviewTag(null);
                          setSelectedRatingFilter(null);
                          setReviewSortOrder('DEFAULT');
                        }}
                        className="text-[10px] font-bold text-purple-400 uppercase tracking-widest hover:text-purple-300 transition-colors"
                      >
                        <SourceLabel text={"Reset"} /></button>
                    )}
                    <button
                      onClick={() => setShowReviewFilterModal(true)}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border transition-all ${
                        selectedRatingFilter || reviewSortOrder !== 'DEFAULT'
                          ? 'bg-purple-600/20 border-purple-500/50 text-purple-400'
                          : 'bg-white/5 border-white/10 text-gray-400'
                      }`}
                    >
                      <SlidersHorizontal className="w-3 h-3" />
                      <span className="text-[10px] font-bold uppercase tracking-wider"><SourceLabel text={"Filter"} /></span>
                    </button>
                  </div>
                </div>
                {selectedEPal.reviewTags && (
                  <div className="flex flex-wrap gap-2">
                    {selectedEPal.reviewTags.map((tag, idx) => (
                      <button
                        key={`${tag.name}-${idx}`}
                        onClick={() => setSelectedReviewTag(tag.name === selectedReviewTag ? null : tag.name)}
                        className={`px-4 py-2 rounded-2xl border transition-all flex items-center gap-2 ${
                          selectedReviewTag === tag.name
                            ? 'bg-purple-600/20 border-purple-500/50'
                            : 'bg-white/5 border-white/10 hover:bg-white/10'
                        }`}
                      >
                        <span className={`text-xs font-bold ${selectedReviewTag === tag.name ? 'text-purple-400' : 'text-gray-300'}`}>
                          {tag.name}
                        </span>
                        <span className="text-xs font-bold text-gray-500">{tag.count}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Active Filters Display */}
              {(selectedRatingFilter || reviewSortOrder !== 'DEFAULT') && (
                <div className="flex flex-wrap gap-2 px-1">
                  {selectedRatingFilter && (
                    <div className="px-3 py-1 rounded-lg bg-purple-500/10 border border-purple-500/20 flex items-center gap-1.5">
                      <Star className="w-2.5 h-2.5 text-yellow-500 fill-current" />
                      <span className="text-[10px] font-bold text-purple-400">{selectedRatingFilter} <SourceLabel text={"Stars"} /></span>
                    </div>
                  )}
                  {reviewSortOrder !== 'DEFAULT' && (
                    <div className="px-3 py-1 rounded-lg bg-purple-500/10 border border-purple-500/20">
                      <span className="text-[10px] font-bold text-purple-400">
                        {reviewSortOrder === 'NEWEST' ? <SourceLabel text={"Newest"} /> :
                         reviewSortOrder === 'OLDEST' ? <SourceLabel text={"Oldest"} /> :
                         reviewSortOrder === 'RATING_HIGH' ? <SourceLabel text={"Highest Rating"} /> : <SourceLabel text={"Lowest Rating"} />}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Review List */}
              <div className="space-y-4">
                {(() => {
                  let filtered = [...(selectedEPal.reviews || [])];

                  // Filter by tag
                  if (selectedReviewTag) {
                    filtered = filtered.filter(r => r.tags?.includes(selectedReviewTag));
                  }

                  // Filter by rating
                  if (selectedRatingFilter) {
                    filtered = filtered.filter(r => r.rating === selectedRatingFilter);
                  }

                  // Sort
                  if (reviewSortOrder === 'NEWEST') {
                    filtered.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
                  } else if (reviewSortOrder === 'OLDEST') {
                    filtered.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
                  } else if (reviewSortOrder === 'RATING_HIGH') {
                    filtered.sort((a, b) => b.rating - a.rating);
                  } else if (reviewSortOrder === 'RATING_LOW') {
                    filtered.sort((a, b) => a.rating - b.rating);
                  }

                  if (filtered.length === 0) {
                    return (
                      <div className="py-20 text-center space-y-4">
                        <div className="w-16 h-16 bg-white/5 rounded-full flex items-center justify-center mx-auto border border-white/5">
                          <MessageSquare className="w-8 h-8 text-gray-700" />
                        </div>
                        <div className="space-y-1">
                          <p className="text-white font-bold"><SourceLabel text={"No reviews found"} /></p>
                          <p className="text-xs text-gray-500"><SourceLabel text={"Try selecting a different filter or tag"} /></p>
                        </div>
                        <button
                          onClick={() => {
                            setSelectedReviewTag(null);
                            setSelectedRatingFilter(null);
                            setReviewSortOrder('DEFAULT');
                          }}
                          className="text-xs font-bold text-purple-400"
                        >
                          <SourceLabel text={"Reset all filters"} /></button>
                      </div>
                    );
                  }

                  return filtered.map(review => (
                    <div key={review.id}>
                      <GlassCard className="p-5 space-y-4">
                        <div className="flex justify-between items-start">
                          <div
                            className="flex items-center gap-3 cursor-pointer group"
                            onClick={() => {
                              const epal = EPALS.find(ep => ep.name === review.userName);
                              if (epal) navigateTo('PROFILE', epal);
                            }}
                          >
                            <ResilientImage kind="avatar"
                              src={review.userAvatar}
                              className="w-12 h-12 rounded-full object-cover border-2 border-white/5 group-hover:border-purple-500/50 transition-all"
                              referrerPolicy="no-referrer"
                            />
                            <div>
                              <p className="text-sm font-bold group-hover:text-purple-400 transition-colors">{review.accountDeleted ? deletionCopy.deletedAccount : review.userName}</p>
                              <div className="flex gap-0.5">
                                {[0, 1, 2, 3, 4].map((i) => (
                                  <Star key={`profile-review-${review.id}-star-${i}`} className={`w-3 h-3 ${i < review.rating ? 'text-yellow-500 fill-current' : 'text-gray-700'}`} />
                                ))}
                              </div>
                            </div>
                          </div>
                          <span className="text-[10px] text-gray-600 font-bold">{review.date}</span>
                        </div>
                        <p dir="auto" className="text-sm text-gray-300 leading-relaxed italic">{review.accountDeleted ? deletionCopy.deletedReview : `"${review.comment}"`}</p>
                        {review.tags && review.tags.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {review.tags.map((t, i) => (
                              <span key={`tag-${review.id}-${i}`} className="text-[9px] font-bold text-gray-500 uppercase tracking-tight bg-white/5 px-2 py-0.5 rounded border border-white/5">
                                {t}
                              </span>
                            ))}
                          </div>
                        )}
                      </GlassCard>
                    </div>
                  ));
                })()}
              </div>
              </div>
            </motion.div>
  );
}
