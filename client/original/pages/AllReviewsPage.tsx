import { CountLabel } from '../../i18n/count';
import { LocalizedNumber } from '../../i18n/LocalizedNumber';
import { useSourceCopy } from '../../i18n/sourceCopy';
import { PageHeader } from '../../components/PageHeader';
import { ResilientImage } from '../../components/ResilientImage';

import React from 'react';
import { Star, SlidersHorizontal } from 'lucide-react';
import { motion } from 'motion/react';

import { usePresentation } from '../presentationModel';
import { accountDeletionCopy } from '../../components/accountDeletionCopy';

const stars = (id: string, value: number, size: string) => [0, 1, 2, 3, 4].map(i => (
  <Star key={`${id}-star-${i}`} className={`${size} ${i < value ? 'fill-current text-yellow-500' : 'fill-current text-white/15'}`} aria-hidden="true" />
));

export function AllReviewsPage() {
  const copy = useSourceCopy();
  const {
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
  const sorted = selectedRatingFilter || reviewSortOrder !== 'DEFAULT';
  const reset = () => {
    setSelectedReviewTag(null);
    setSelectedRatingFilter(null);
    setReviewSortOrder('DEFAULT');
  };
  const sortLabel = {
    DEFAULT: '',
    NEWEST: copy('Newest', 'الأحدث'),
    OLDEST: copy('Oldest', 'الأقدم'),
    RATING_HIGH: copy('Highest Rating', 'الأعلى تقييمًا'),
    RATING_LOW: copy('Lowest Rating', 'الأقل تقييمًا'),
  }[reviewSortOrder];

  let filtered = [...(selectedEPal.reviews || [])];
  if (selectedReviewTag) filtered = filtered.filter(r => r.tags?.includes(selectedReviewTag));
  if (selectedRatingFilter) filtered = filtered.filter(r => r.rating === selectedRatingFilter);
  if (reviewSortOrder === 'NEWEST') filtered.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
  else if (reviewSortOrder === 'OLDEST') filtered.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
  else if (reviewSortOrder === 'RATING_HIGH') filtered.sort((a, b) => b.rating - a.rating);
  else if (reviewSortOrder === 'RATING_LOW') filtered.sort((a, b) => a.rating - b.rating);

  const chip = 'inline-flex min-h-11 items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold transition-colors';
  return (
            <motion.div
              key="all_reviews"
              className="min-h-screen pb-10"
            >
              <PageHeader title={copy('All Reviews', 'كل التقييمات')} onBack={handleBack} sticky />

              <div className="px-4">
                {/* Rating summary */}
                <div className="flex items-center gap-4 pb-1 pt-2">
                  <span className="text-[44px] font-extrabold leading-none tracking-tight text-white">
                    <LocalizedNumber value={selectedEPal.rating} options={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }} />
                  </span>
                  <div>
                    <div className="flex gap-0.5">{stars(`summary-${selectedEPal.id}`, Math.floor(selectedEPal.rating), 'size-[15px]')}</div>
                    <div className="mt-0.5 text-[13px] text-gray-400">
                      <LocalizedNumber value={selectedEPal.reviews?.length ?? 0} /> <CountLabel noun="reviews" arabic="تقييمات" />
                    </div>
                  </div>
                </div>

                {/* Tags and filters */}
                <div className="flex items-center justify-between gap-2 pt-3">
                  <h3 className="text-[15px] font-bold">{copy('Filter by Tag', 'التصفية حسب الوسم')}</h3>
                  <div className="flex items-center gap-1">
                    {(selectedReviewTag || sorted) && (
                      <button onClick={reset} className="min-h-11 px-2 text-sm font-semibold text-purple-300">
                        {copy('Reset', 'إعادة تعيين')}
                      </button>
                    )}
                    <button
                      onClick={() => setShowReviewFilterModal(true)}
                      className={`${chip} ${sorted ? 'bg-purple-500/15 text-purple-300' : 'bg-white/[0.06] text-gray-300'}`}
                    >
                      <SlidersHorizontal className="size-3.5" aria-hidden="true" />
                      {copy('Filter', 'تصفية')}
                    </button>
                  </div>
                </div>
                {((selectedEPal.reviewTags?.length ?? 0) > 0 || sorted) && (
                  <div className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 no-scrollbar">
                    {selectedEPal.reviewTags?.map((tag, idx) => (
                      <button
                        key={`${tag.name}-${idx}`}
                        aria-pressed={selectedReviewTag === tag.name}
                        onClick={() => setSelectedReviewTag(tag.name === selectedReviewTag ? null : tag.name)}
                        className={`${chip} shrink-0 ${selectedReviewTag === tag.name ? 'bg-white text-[#0f071a]' : 'bg-white/[0.06] text-gray-300'}`}
                      >
                        <bdi>{tag.name}</bdi> <span className="opacity-70">{tag.count}</span>
                      </button>
                    ))}
                    {selectedRatingFilter && (
                      <span className={`${chip} shrink-0 bg-purple-500/15 text-purple-300`}>
                        <LocalizedNumber value={selectedRatingFilter} /> {copy('Stars', 'نجوم')}
                      </span>
                    )}
                    {reviewSortOrder !== 'DEFAULT' && (
                      <span className={`${chip} shrink-0 bg-purple-500/15 text-purple-300`}>{sortLabel}</span>
                    )}
                  </div>
                )}

                {/* Review list */}
                {filtered.length === 0 ? (
                  <div className="py-14 text-center">
                    <p className="font-bold text-white">{copy('No reviews found', 'لا توجد تقييمات')}</p>
                    {(selectedReviewTag || sorted) && <>
                      <p className="mt-1 text-sm text-gray-400">{copy('Try selecting a different filter or tag', 'جرّب فلترًا أو وسمًا آخر')}</p>
                      <button onClick={reset} className="mt-2 min-h-11 px-3 text-sm font-bold text-purple-300">
                        {copy('Reset all filters', 'إعادة تعيين كل الفلاتر')}
                      </button>
                    </>}
                  </div>
                ) : (
                  <div className="pt-1">
                    {filtered.map(review => {
                      const reviewer = review.accountDeleted ? undefined : EPALS.find(ep => ep.name === review.userName);
                      return (
                        <div key={review.id} className="flex gap-2.5 pt-3">
                          <ResilientImage kind="avatar" src={review.userAvatar} className="size-9 shrink-0 rounded-full object-cover" referrerPolicy="no-referrer" />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline justify-between gap-2">
                              {reviewer ? (
                                <button onClick={() => navigateTo('PROFILE', reviewer)} className="min-w-0 truncate text-start text-[15px] font-semibold">
                                  <bdi>{review.userName}</bdi>
                                </button>
                              ) : (
                                <span className="min-w-0 truncate text-[15px] font-semibold">
                                  <bdi>{review.accountDeleted ? deletionCopy.deletedAccount : review.userName}</bdi>
                                </span>
                              )}
                              <span className="shrink-0 text-xs text-gray-500">{review.date}</span>
                            </div>
                            <div className="flex gap-0.5 py-0.5">{stars(`review-${review.id}`, review.rating, 'size-3')}</div>
                            <p dir="auto" className="text-[15px] leading-snug text-gray-100 [overflow-wrap:anywhere]">
                              {review.accountDeleted ? deletionCopy.deletedReview : `“${review.comment}”`}
                            </p>
                            {review.tags && review.tags.length > 0 && (
                              <p className="mt-1 text-xs text-gray-400">{review.tags.join(' · ')}</p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </motion.div>
  );
}
