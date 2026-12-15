import { useId, useLayoutEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';

const ROW = 44;

/**
 * Bottom sheet with a one-column wheel. The centred row is the selection;
 * Confirm commits it, and Cancel, Escape or the dimmed backdrop close without changes.
 */
export function ApplyPlatformSheet({ title, options, value, cancelLabel, confirmLabel, onClose, onConfirm }: {
  title: string;
  options: readonly { value: string; label: string }[];
  value: string;
  cancelLabel: string;
  confirmLabel: string;
  onClose: () => void;
  onConfirm: (value: string) => void;
}) {
  const id = useId();
  const column = useRef<HTMLDivElement>(null);
  const initial = Math.max(0, options.findIndex(option => option.value === value));
  const [index, setIndex] = useState(initial);
  useLayoutEffect(() => {
    if (!column.current) return;
    column.current.scrollTop = initial * ROW;
    column.current.focus({ preventScroll: true });
    // Position once on open; later scrolling belongs to the person choosing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const select = (next: number) => {
    const clamped = Math.min(options.length - 1, Math.max(0, next));
    setIndex(clamped);
    column.current?.scrollTo({ top: clamped * ROW });
  };
  return (
    <div className="fixed inset-0 z-[100] flex items-end bg-black/60" onClick={onClose}>
      <motion.section
        role="dialog" aria-modal="true" aria-labelledby={id}
        initial={{ y: '100%' }} animate={{ y: 0 }} transition={{ duration: 0.28, ease: [0.32, 0.72, 0, 1] }}
        onClick={event => event.stopPropagation()}
        onKeyDown={event => { if (event.key === 'Escape') onClose(); }}
        className="w-full rounded-t-[20px] bg-[#1a102a] pb-[calc(18px+env(safe-area-inset-bottom))]"
      >
        <div className="grid grid-cols-[1fr_auto_1fr] items-center px-2 pt-2">
          <button type="button" onClick={onClose} className="min-h-11 justify-self-start px-3 text-gray-400">{cancelLabel}</button>
          <h2 id={id} className="font-bold text-white">{title}</h2>
          <span />
        </div>
        <div className="relative mx-4 mb-3.5 mt-1.5 h-[220px] overflow-hidden">
          <i aria-hidden="true" className="absolute inset-x-0 top-[88px] h-11 rounded-[10px] bg-white/10" />
          <div
            ref={column} role="listbox" tabIndex={0} aria-labelledby={id} aria-activedescendant={`${id}-${index}`}
            onScroll={event => setIndex(Math.min(options.length - 1, Math.max(0, Math.round(event.currentTarget.scrollTop / ROW))))}
            onKeyDown={event => {
              if (event.key === 'ArrowDown') { event.preventDefault(); select(index + 1); }
              if (event.key === 'ArrowUp') { event.preventDefault(); select(index - 1); }
              if (event.key === 'Enter') { event.preventDefault(); onConfirm(options[index].value); }
            }}
            className="relative h-full snap-y snap-mandatory overflow-y-auto overscroll-contain py-[88px] text-center outline-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {options.map((option, position) => (
              <div
                key={option.value} id={`${id}-${position}`} role="option" aria-selected={position === index}
                onClick={() => select(position)}
                className={`h-11 cursor-pointer snap-center text-[17px] leading-[44px] ${position === index ? 'font-bold text-white' : 'text-gray-400'}`}
              >
                {option.label}
              </div>
            ))}
          </div>
        </div>
        <div className="px-4">
          <button type="button" onClick={() => onConfirm(options[index].value)}
            className="h-12 w-full rounded-[14px] bg-purple-600 font-bold text-white transition-transform active:scale-[0.97]">
            {confirmLabel}
          </button>
        </div>
      </motion.section>
    </div>
  );
}
