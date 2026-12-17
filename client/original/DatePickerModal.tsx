import { intlLocale } from '../i18n/format';
import { useI18n } from '../i18n/I18nProvider';
import { useSourceCopy } from '../i18n/sourceCopy';
import { useContext, useEffect, useRef, useState } from 'react';
import { BottomSheet, SheetAction } from '../components/ui/BottomSheet';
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
  // Five 44px rows are visible; the padding lets the first and last row reach the middle one.
  const item = (selected: boolean) => `flex h-11 cursor-pointer snap-center items-center justify-center text-[15px] ${
    selected ? 'font-bold text-ink' : 'text-ink-2'
  }`;
  const column = 'no-scrollbar relative h-full flex-1 snap-y snap-mandatory overflow-y-auto py-[88px] text-center';

  return (
    <BottomSheet open={isOpen} onClose={onClose} label={title} dir={language === 'Arabic' ? 'rtl' : 'ltr'} initialFocus="sheet">
          <div className="flex flex-col">
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-2">
              <button type="button" onClick={onClose} className="min-h-11 min-w-11 justify-self-start px-2 text-[15px] font-semibold text-ink-2">{t_local('Cancel', 'إلغاء')}</button>
              <h3 className="min-w-0 truncate text-[17px] font-bold text-ink">{title}</h3>
              <span />
            </div>

            <div className="relative flex h-[220px] shrink-0 gap-2 overflow-hidden px-4">
              <div className="pointer-events-none absolute inset-x-4 top-1/2 h-11 -translate-y-1/2 rounded-xl bg-surface-1" />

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

            <div className="px-4 pt-1">
              <p role="alert" className="min-h-9 pb-2 text-center text-sm font-semibold text-rose-300">
                {invalid && t_local("Start date can’t be later than end date.", "لا يمكن أن يكون تاريخ البداية بعد تاريخ النهاية.")}
              </p>
              <SheetAction disabled={invalid}
                onClick={() => {
                  if (invalid) return;
                  onChange(draft);
                  onClose();
                }}>
                {t_local('Confirm', 'تأكيد')}
              </SheetAction>
            </div>
          </div>
    </BottomSheet>
  );
};
