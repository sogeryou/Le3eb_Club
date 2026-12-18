import { useState } from 'react';
import { BottomSheet, SheetAction } from './ui/BottomSheet';
import { FlatRow, FlatRows } from './ui/FlatRows';
import { useSourceCopy } from '../i18n/sourceCopy';
import { formatOrderDate, startsAfterEnd } from '../lib/orderTime';
import { DatePickerModal } from '../original/DatePickerModal';

type Range = { start: string; end: string };

/**
 * Bottom sheet for an inclusive day range. Each end opens the date wheel, which
 * refuses a start date later than the end date.
 */
export function DateRangeSheet({ open, ar, range, onChange, onClose }: {
  open: boolean;
  ar: boolean;
  range: Range;
  onChange: (range: Range) => void;
  onClose: () => void;
}) {
  const localizeStatic = useSourceCopy();
  const [picking, setPicking] = useState<keyof Range | null>(null);
  const title = localizeStatic('Date Range');
  const labels = { start: localizeStatic('Start Date'), end: localizeStatic('End Date') };

  return <>
    <BottomSheet open={open} onClose={onClose} title={title} dir={ar ? 'rtl' : 'ltr'}>
      <FlatRows>
        {(['start', 'end'] as const).map(side => (
          <FlatRow key={side} title={labels[side]} onClick={() => setPicking(side)}
            trailing={<span className="shrink-0 text-[15px] text-ink-2">
              {range[side] ? <bdi dir="ltr">{formatOrderDate(range[side])}</bdi> : localizeStatic('Select Date')}
            </span>} />
        ))}
      </FlatRows>
      <div className="grid grid-cols-2 gap-2.5 px-4 pt-4">
        <SheetAction tone="secondary" onClick={() => { onChange({ start: '', end: '' }); onClose(); }}>{localizeStatic('Reset')}</SheetAction>
        <SheetAction onClick={onClose}>{localizeStatic('Apply')}</SheetAction>
      </div>
    </BottomSheet>
    <DatePickerModal isOpen={!!picking} onClose={() => setPicking(null)} title={picking ? labels[picking] : ''}
      value={picking ? range[picking] : ''} language={ar ? 'Arabic' : 'English'}
      onChange={day => { if (picking) onChange({ ...range, [picking]: day }); }}
      startsAfterEnd={day => picking === 'start' ? startsAfterEnd(day, range.end) : startsAfterEnd(range.start, day)} />
  </>;
}
