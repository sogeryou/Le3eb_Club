import { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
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

  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [open, onClose]);

  return <>
    <AnimatePresence>
      {open && <>
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}
          className="fixed inset-0 z-[900] bg-black/60" />
        <motion.div role="dialog" aria-modal="true" aria-label={title} dir={ar ? 'rtl' : 'ltr'}
          initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', damping: 28, stiffness: 260 }}
          className="fixed inset-x-0 bottom-0 z-[901] rounded-t-[20px] bg-[#1a102d] px-4 pb-6 pt-2 text-white shadow-2xl">
          <div aria-hidden="true" className="mx-auto mb-3 h-[5px] w-9 rounded-full bg-white/15" />
          <h2 className="pb-1 text-lg font-bold">{title}</h2>
          {(['start', 'end'] as const).map(side => (
            <button key={side} type="button" onClick={() => setPicking(side)}
              className="flex min-h-14 w-full items-center gap-3 border-b border-white/10 text-start focus-visible:outline-2 focus-visible:outline-purple-400">
              <span className="min-w-0 flex-1 text-[15px] font-semibold">{labels[side]}</span>
              <span className="shrink-0 text-sm text-gray-400">
                {range[side] ? <bdi dir="ltr">{formatOrderDate(range[side])}</bdi> : localizeStatic('Select Date')}
              </span>
              <ChevronRight className="size-4 shrink-0 text-gray-500 rtl:rotate-180" aria-hidden="true" />
            </button>
          ))}
          <div className="mt-4 grid grid-cols-2 gap-2.5">
            <button type="button" onClick={() => { onChange({ start: '', end: '' }); onClose(); }}
              className="min-h-12 rounded-[14px] bg-white/10 font-bold">{localizeStatic('Reset')}</button>
            <button type="button" onClick={onClose}
              className="min-h-12 rounded-[14px] bg-purple-600 font-bold">{localizeStatic('Apply')}</button>
          </div>
        </motion.div>
      </>}
    </AnimatePresence>
    <DatePickerModal isOpen={!!picking} onClose={() => setPicking(null)} title={picking ? labels[picking] : ''}
      value={picking ? range[picking] : ''} language={ar ? 'Arabic' : 'English'}
      onChange={day => { if (picking) onChange({ ...range, [picking]: day }); }}
      startsAfterEnd={day => picking === 'start' ? startsAfterEnd(day, range.end) : startsAfterEnd(range.start, day)} />
  </>;
}
