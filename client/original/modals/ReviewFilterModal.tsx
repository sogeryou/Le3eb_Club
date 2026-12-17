import { Check } from 'lucide-react';
import { useSourceCopy } from '../../i18n/sourceCopy';
import { BottomSheet, SheetAction, SheetClose } from '../../components/ui/BottomSheet';
import { Chip, FlatRow, FlatRows, GroupLabel } from '../../components/ui/FlatRows';
import { usePresentation } from '../presentationModel';

/** Review sort and star filter (prototype `revFilter`): sort rows with a tick, then star chips. */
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
  const close = () => setShowReviewFilterModal(false);
  const sorts = [
    { id: 'DEFAULT', label: copy('Default', 'الافتراضي') },
    { id: 'NEWEST', label: copy('Newest', 'الأحدث') },
    { id: 'OLDEST', label: copy('Oldest', 'الأقدم') },
    { id: 'RATING_HIGH', label: copy('Highest Rating', 'الأعلى تقييمًا') },
    { id: 'RATING_LOW', label: copy('Lowest Rating', 'الأقل تقييمًا') },
  ] as const;
  return (
    <BottomSheet open={showReviewFilterModal} onClose={close} title={copy('Filter & Sort', 'التصفية والترتيب')}
      titleEnd={<SheetClose onClick={close}>{copy('Close', 'إغلاق')}</SheetClose>}>
      <div className="[&>h2]:pt-1"><GroupLabel>{copy('Sort By', 'الترتيب حسب')}</GroupLabel></div>
      <FlatRows>
        {sorts.map(sort => (
          <FlatRow key={sort.id} title={sort.label} current={reviewSortOrder === sort.id} onClick={() => setReviewSortOrder(sort.id)}
            trailing={reviewSortOrder === sort.id ? <Check aria-hidden="true" className="size-6 shrink-0 text-brand-ink" /> : <span />} />
        ))}
      </FlatRows>
      <GroupLabel>{copy('Filter by Rating', 'التصفية حسب التقييم')}</GroupLabel>
      <div className="no-scrollbar flex gap-x-1.5 overflow-x-auto px-4">
        <Chip selected={selectedRatingFilter === null} pressed={selectedRatingFilter === null} onClick={() => setSelectedRatingFilter(null)}>{copy('All', 'الكل')}</Chip>
        {[5, 4, 3, 2, 1].map(star => (
          <Chip key={star} selected={selectedRatingFilter === star} pressed={selectedRatingFilter === star}
            label={copy('{0} stars', '{0} نجوم', { 0: star })}
            onClick={() => setSelectedRatingFilter(star === selectedRatingFilter ? null : star)}>
            <bdi>{star}★</bdi>
          </Chip>
        ))}
      </div>
      <div className="px-4 pt-3">
        <SheetAction onClick={close}>{copy('Apply Filters', 'تطبيق الفلاتر')}</SheetAction>
      </div>
    </BottomSheet>
  );
}
