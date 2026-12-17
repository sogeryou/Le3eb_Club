import { useId, type ReactNode } from 'react';
import { motion } from 'motion/react';

/** Top of a root tab (prototype .hd.rt): 52px tall, a 22px extra-bold title at the 16px gutter, 44px icon buttons at the end edge. */
export function SectionTitleBar({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex h-[52px] w-full min-w-0 items-center justify-between gap-3">
      <h1 className="min-w-0 truncate text-[22px] font-extrabold tracking-tight">{title}</h1>
      <div className="flex shrink-0 items-center">{children}</div>
    </div>
  );
}

export function SectionTabs<T extends string>({ label, options, selected, onSelect }: {
  label: string;
  // NoInfer: take T only from `selected` (a literal union). Option ids would
  // widen it to string, and a setState setter also accepts an updater function.
  options: readonly { id: NoInfer<T>; label: string; activity?: string }[];
  selected: T;
  onSelect: (id: NoInfer<T>) => void;
}) {
  const indicator = useId();
  return (
    <div role="group" aria-label={label} className="flex items-stretch gap-[clamp(0.75rem,5vw,2rem)]">
      {options.map(option => (
        <button key={option.id} type="button" aria-pressed={selected === option.id}
          onClick={() => onSelect(option.id)}
          className={`relative inline-flex min-h-12 min-w-11 items-center justify-center gap-1.5 rounded-md px-1 text-center text-[15px] font-semibold focus-visible:outline-2 focus-visible:outline-brand-ink ${selected === option.id ? 'text-ink' : 'text-ink-2 hover:text-white'}`}>
          {option.label}
          {option.activity && <>
            <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-brand" />
            <span className="sr-only">{option.activity}</span>
          </>}
          {selected === option.id && <motion.span aria-hidden="true" layoutId={indicator}
            className="pointer-events-none absolute bottom-0.5 left-1/2 h-[3px] w-5 -translate-x-1/2 rounded-full bg-brand" />}
        </button>
      ))}
    </div>
  );
}

/**
 * Tabs that share the full width equally, with an underline on the selected one.
 * A label wider than its share keeps its full text and the other tabs split what is left.
 */
export function EqualTabs<T extends string>({ label, options, selected, onSelect }: {
  label: string;
  options: readonly { id: NoInfer<T>; label: string; unread?: boolean }[];
  selected: T;
  onSelect: (id: NoInfer<T>) => void;
}) {
  const indicator = useId();
  return (
    <div role="group" aria-label={label} className="flex overflow-x-clip border-b border-line px-4 sm:px-6">
      {options.map(option => (
        <button key={option.id} type="button" aria-pressed={selected === option.id}
          onClick={() => onSelect(option.id)}
          className={`relative flex h-11 min-w-max flex-1 items-center justify-center px-1 text-center text-[length:clamp(0.875rem,4vw,0.9375rem)] font-bold focus-visible:outline-2 focus-visible:outline-brand-ink ${selected === option.id ? 'text-ink' : 'text-ink-3 hover:text-ink-2'}`}>
          <span className="relative">
            <span className="block whitespace-nowrap">{option.label}</span>
            {option.unread && <span aria-hidden="true" className="absolute -end-2.5 top-0 size-1.5 rounded-full bg-red-500" />}
          </span>
          {selected === option.id && <motion.span aria-hidden="true" layoutId={indicator}
            className="pointer-events-none absolute inset-x-0 -bottom-px h-[3px] rounded-t-full bg-brand" />}
        </button>
      ))}
    </div>
  );
}
