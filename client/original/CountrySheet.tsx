import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useSourceCopy } from '../i18n/sourceCopy';

const ROW = 40;

/**
 * Bottom sheet with one scrolling wheel. The row resting under the centre band
 * is the current choice; Confirm applies it, Cancel or the backdrop discards it.
 */
export function CountrySheet({ title, options, value, onClose, onConfirm }: {
  title: string;
  options: readonly { code: string; name: string }[];
  value: string;
  onClose: () => void;
  onConfirm: (code: string) => void;
}) {
  const copy = useSourceCopy();
  const wheel = useRef<HTMLDivElement>(null);
  // Row a tap or key press is scrolling to; positions passed on the way there are not choices.
  const heading = useRef<number | null>(null);
  const [index, setIndex] = useState(() => Math.max(0, options.findIndex(option => option.code === value)));

  useLayoutEffect(() => {
    if (wheel.current) wheel.current.scrollTop = index * ROW;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- place the wheel once, on open
  }, []);
  useEffect(() => { wheel.current?.focus({ preventScroll: true }); }, []);

  const moveTo = (next: number) => {
    const target = Math.max(0, Math.min(options.length - 1, next));
    heading.current = target;
    setIndex(target);
    const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    wheel.current?.scrollTo({ top: target * ROW, behavior: smooth ? 'smooth' : 'instant' });
  };

  return (
    <div className="fixed inset-0 z-[300] flex items-end justify-center bg-black/60" onClick={onClose}>
      <section role="dialog" aria-modal="true" aria-label={title}
        onClick={event => event.stopPropagation()}
        onKeyDown={event => { if (event.key === 'Escape') onClose(); }}
        className="w-full max-w-md rounded-t-[20px] bg-[#1a0b2e] pb-[max(1rem,env(safe-area-inset-bottom))] pt-2">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center px-2">
          <button type="button" onClick={onClose} className="min-h-11 justify-self-start px-3 font-semibold text-gray-400">
            {copy('Cancel', 'إلغاء')}
          </button>
          <h2 className="font-bold">{title}</h2>
        </div>
        <div className="relative mx-4 mb-3.5 mt-1.5 h-[200px] overflow-hidden">
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-20 h-10 rounded-[10px] bg-white/[0.08]" />
          <div
            ref={wheel}
            role="listbox"
            tabIndex={0}
            aria-label={title}
            aria-activedescendant={options[index] ? `country-option-${options[index].code}` : undefined}
            onScroll={({ currentTarget }) => {
              const at = Math.max(0, Math.min(options.length - 1, Math.round(currentTarget.scrollTop / ROW)));
              if (heading.current !== null) {
                if (at === heading.current) heading.current = null;
                return;
              }
              setIndex(at);
            }}
            onPointerDown={() => { heading.current = null; }}
            onWheel={() => { heading.current = null; }}
            onKeyDown={event => {
              const step = { ArrowDown: 1, ArrowUp: -1, PageDown: 5, PageUp: -5 }[event.key];
              if (step) { event.preventDefault(); moveTo(index + step); }
              if (event.key === 'Enter') { event.preventDefault(); onConfirm(options[index].code); }
            }}
            className="relative h-full snap-y snap-mandatory overflow-y-auto py-20 text-center outline-none no-scrollbar"
          >
            {options.map((option, position) => (
              <div
                key={option.code}
                id={`country-option-${option.code}`}
                role="option"
                aria-selected={position === index}
                onClick={() => moveTo(position)}
                className={`h-10 cursor-pointer snap-center truncate px-3 text-[17px] leading-10 ${position === index ? 'font-bold text-white' : 'text-gray-400'}`}
              >
                {option.name}
              </div>
            ))}
          </div>
        </div>
        <div className="px-4">
          <button type="button" onClick={() => options[index] && onConfirm(options[index].code)}
            className="h-12 w-full rounded-[14px] bg-purple-600 font-bold text-white">
            {copy('Confirm', 'تأكيد')}
          </button>
        </div>
      </section>
    </div>
  );
}
