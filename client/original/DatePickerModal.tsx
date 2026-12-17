import { intlLocale } from '../i18n/format';
import { useI18n } from '../i18n/I18nProvider';
import { useSourceCopy } from '../i18n/sourceCopy';
import { useContext, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { PresentationContext } from './presentationModel';
import { isFutureDay, localDay } from '../lib/orderTime';

const daysInMonth = (year: number, month: number) => new Date(year, month, 0).getDate();

export const DatePickerModal = ({
  isOpen,
  onClose,
  value,
  onChange,
  title,
  mode = 'PAST',
  language = 'English',
  startsAfterEnd,
}: {
  isOpen: boolean,
  onClose: () => void,
  value: string,
  /** Called once, with the day the user confirmed. */
  onChange: (date: string) => void,
  title: string,
  mode?: 'PAST' | 'BIRTHDAY',
  language?: 'English' | 'Arabic',
  /** For one end of a date range: true when this day would put the start after the end. */
  startsAfterEnd?: (date: string) => boolean,
}) => {
  const now = new Date();
  const currentYear = now.getFullYear();
  const eighteenYearsAgoYear = currentYear - 18;

  // With nothing picked yet the wheel opens on today; a birthday opens on the latest day that
  // makes its owner 18, since the year column lists no later year.
  const opening = () => value || (mode === 'BIRTHDAY' ? `${eighteenYearsAgoYear}${localDay().slice(4)}` : localDay());
  // The wheel edits a draft; nothing changes outside until Confirm.
  const [draft, setDraft] = useState(opening);
  const [year, month, day] = draft.split('-');
  const columns = useRef<(HTMLDivElement | null)[]>([]);
  const model = useContext(PresentationContext);
  const invalid = startsAfterEnd ? startsAfterEnd(draft) : model?.dateRangeInvalid(draft) ?? false;

  useEffect(() => {
    if (isOpen) setDraft(opening());
    // Only a fresh opening resets the draft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    for (const column of columns.current) {
      const selected = column?.querySelector<HTMLElement>('[data-selected="true"]');
      if (column && selected) column.scrollTop = selected.offsetTop - (column.clientHeight - selected.offsetHeight) / 2;
    }
  }, [isOpen, draft]);

  const pick = (y: string, m: string, d: string) => {
    const clampedDay = String(Math.min(Number(d), daysInMonth(Number(y), Number(m)))).padStart(2, '0');
    const next = `${y}-${m}-${clampedDay}`;
    setDraft(mode !== 'BIRTHDAY' && isFutureDay(next) ? localDay() : next);
  };

  const t_local = useSourceCopy();
  const { locale: displayLocale } = useI18n();
  const item = (selected: boolean) => `h-14 flex items-center justify-center snap-center transition-all duration-300 cursor-pointer ${
    selected ? 'text-ink text-xl font-black' : 'text-ink-2 text-sm font-bold'
  }`;
  const column = 'relative flex-1 h-full overflow-y-auto no-scrollbar snap-y snap-mandatory py-24 text-center';

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-scrim z-[1000]"
          />
          <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: 'spring', damping: 25, stiffness: 200 }}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className="fixed bottom-0 left-0 right-0 raised border-t border-line rounded-t-[40px] z-[1001] h-[60vh] flex flex-col pt-2 shadow-2xl"
            dir={language === 'Arabic' ? 'rtl' : 'ltr'}
          >
            <div className="w-12 h-1.5 bg-surface-2 rounded-full mx-auto mb-4" />

            <div className="px-8 flex items-center justify-between mb-2">
              <button onClick={onClose} className="min-h-11 min-w-11 text-ink-2 font-bold text-sm transition-colors hover:text-white">{t_local('Cancel', 'إلغاء')}</button>
              <h3 className="text-ink font-black text-sm">{title}</h3>
              <div className="w-10" />
            </div>

            <div className="flex-1 overflow-hidden relative px-8 py-4 flex gap-2">
              <div className="absolute top-1/2 left-8 right-8 h-14 -translate-y-1/2 pointer-events-none bg-surface-1 border-y border-line rounded-2xl" />

              {/* Year */}
              <div ref={node => { columns.current[0] = node; }} className={column}>
                {Array.from({ length: 100 }, (_, i) => {
                  const y = (mode === 'BIRTHDAY' ? eighteenYearsAgoYear - i : currentYear - i).toString();
                  return (
                    <div key={`y-${y}`} data-selected={year === y} onClick={() => pick(y, month, day)} className={item(year === y)}>
                      {y}
                    </div>
                  );
                })}
              </div>

              {/* Month */}
              <div ref={node => { columns.current[1] = node; }} className={column}>
                {Array.from({ length: 12 }, (_, i) => {
                  const m = (i + 1).toString().padStart(2, '0');
                  return (
                    <div key={`m-${m}`} data-selected={month === m} onClick={() => pick(year, m, day)} className={item(month === m)}>
                      {new Date(2000, i).toLocaleString(displayLocale === 'ar' ? 'ar-SA' : intlLocale(displayLocale), { month: 'short', calendar: 'gregory' })}
                    </div>
                  );
                })}
              </div>

              {/* Day */}
              <div ref={node => { columns.current[2] = node; }} className={column}>
                {Array.from({ length: daysInMonth(Number(year), Number(month)) }, (_, i) => {
                  const d = (i + 1).toString().padStart(2, '0');
                  return (
                    <div key={`d-${d}`} data-selected={day === d} onClick={() => pick(year, month, d)} className={item(day === d)}>
                      {d}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="px-8 pb-10 pt-2">
              <p role="alert" className="min-h-9 pb-2 text-center text-sm font-semibold text-rose-300">
                {invalid && t_local("Start date can’t be later than end date.", "لا يمكن أن يكون تاريخ البداية بعد تاريخ النهاية.")}
              </p>
              <button
                disabled={invalid}
                onClick={() => {
                  if (invalid) return;
                  onChange(draft);
                  onClose();
                }}
                className="w-full py-4 bg-brand text-white rounded-2xl font-black active:scale-95 transition-all disabled:opacity-40 disabled:active:scale-100"
              >
                {t_local('Confirm', 'تأكيد')}
              </button>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
};
