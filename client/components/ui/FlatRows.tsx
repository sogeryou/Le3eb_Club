import type { ReactNode } from 'react';
import { Check, ChevronRight } from 'lucide-react';
import { motion } from 'motion/react';

/**
 * Flat building blocks for list pages (prototype v4): a small group label,
 * divider-separated rows, label/value pairs, a thin progress bar, pill chips
 * and a bottom option sheet. No cards, no borders around single rows.
 */

/** Small grey label above a flat group. */
export function GroupLabel({ children }: { children: ReactNode }) {
  return <h2 className="px-4 pb-1.5 pt-[18px] text-[13px] font-semibold text-gray-400">{children}</h2>;
}

/** Section heading with an optional control at the end edge. */
export function SectionHeading({ title, end, small = false }: { title: ReactNode; end?: ReactNode; small?: boolean }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-2 px-4 pb-1 pt-4">
      <h2 className={`min-w-0 truncate font-bold ${small ? 'text-[15px]' : 'text-[17px]'}`}>{title}</h2>
      {end && <div className="flex shrink-0 items-center gap-1">{end}</div>}
    </div>
  );
}

/** Wrapper that draws a divider between consecutive rows. */
export function FlatRows({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={className}>{children}</div>;
}

const divider = 'relative before:absolute before:end-0 before:top-0 before:h-px before:bg-white/[0.08] first:before:hidden';

/**
 * One row: leading icon or avatar, title, optional second line, trailing control.
 * With `onClick` the whole row is a button and ends in a chevron unless `trailing` is given.
 * `inset="avatar"` starts the divider after a 44px avatar instead of at the page gutter.
 */
export function FlatRow({ leading, title, description, trailing, onClick, inset = 'edge', expanded }: {
  leading?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  trailing?: ReactNode;
  onClick?: () => void;
  inset?: 'edge' | 'avatar';
  expanded?: boolean;
}) {
  const className = `${divider} ${inset === 'avatar' ? 'before:start-[72px]' : 'before:start-4'} flex min-h-[54px] w-full items-center gap-3 px-4 py-2.5 text-start`;
  const body = <>
    {leading}
    <span className="min-w-0 flex-1">
      <span className="block truncate text-[15px] font-semibold text-white">{title}</span>
      {description && <span className="block truncate text-[13.5px] text-gray-400">{description}</span>}
    </span>
    {trailing ?? (onClick && <ChevronRight className="size-[18px] shrink-0 text-gray-500 rtl:rotate-180" aria-hidden="true" />)}
  </>;
  return onClick
    ? <button type="button" onClick={onClick} aria-expanded={expanded} className={`${className} hover:bg-white/5 active:bg-white/10`}>{body}</button>
    : <div className={className}>{body}</div>;
}

/** Label/value pairs separated by full-width dividers. */
export function KeyValues({ children }: { children: ReactNode }) {
  return <dl className="divide-y divide-white/[0.08]">{children}</dl>;
}

export function KeyValue({ label, value, valueClassName = 'text-white', indent = false }: {
  label: ReactNode;
  value: ReactNode;
  valueClassName?: string;
  indent?: boolean;
}) {
  return (
    <div className={`flex justify-between gap-3 py-[11px] pe-4 text-[14.5px] ${indent ? 'ps-8' : 'ps-4'}`}>
      <dt className="min-w-0 text-gray-400">{label}</dt>
      <dd className={`shrink-0 text-end ${valueClassName}`}>{value}</dd>
    </div>
  );
}

export function ProgressBar({ percent, className = '', done = false }: { percent: number; className?: string; done?: boolean }) {
  const width = Number.isFinite(percent) ? Math.min(100, Math.max(0, percent)) : 0;
  return (
    <span aria-hidden="true" className={`block h-1.5 overflow-hidden rounded-full bg-white/10 ${className}`}>
      <span className={`block h-full rounded-full transition-[width] duration-700 ${done ? 'bg-green-500' : 'bg-purple-500'}`} style={{ width: `${width}%` }} />
    </span>
  );
}

/** A 34px pill inside a 44px touch target. `selected` fills it; `highlight` tints it. */
export function Chip({ children, onClick, selected, highlight, pressed, label }: {
  children: ReactNode;
  onClick: () => void;
  selected?: boolean;
  highlight?: boolean;
  /** Set for toggle chips so assistive tech hears the state. */
  pressed?: boolean;
  label?: string;
}) {
  const tone = selected ? 'bg-white text-[#0f071a]' : highlight ? 'bg-purple-500/15 text-purple-300' : 'bg-white/[0.06] text-gray-400';
  return (
    <button type="button" onClick={onClick} aria-pressed={pressed} aria-label={label} className="group inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center">
      <span className={`inline-flex h-[34px] items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-sm font-semibold transition-colors ${tone}`}>{children}</span>
    </button>
  );
}

/** Icon-only header action with a 44px touch target. */
export function HeaderIconButton({ label, onClick, children, active }: { label: string; onClick: () => void; children: ReactNode; active?: boolean }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick}
      className={`inline-grid min-h-11 min-w-11 place-items-center rounded-full hover:bg-white/10 ${active ? 'text-purple-300' : 'text-white'}`}>
      {children}
    </button>
  );
}

/** Bottom sheet with one row per option and a tick on the current one. */
export function OptionSheet<T extends string>({ label, options, selected, onSelect, onClose, closeLabel }: {
  label: string;
  options: readonly { id: T; label: ReactNode; description?: ReactNode; end?: ReactNode }[];
  selected?: T | null;
  onSelect: (id: T) => void;
  onClose: () => void;
  closeLabel: string;
}) {
  return (
    <div className="fixed inset-0 z-[100] flex items-end bg-black/60" onClick={onClose}>
      <motion.section
        role="dialog" aria-modal="true" aria-label={label}
        initial={{ y: '100%' }} animate={{ y: 0 }} transition={{ duration: 0.28, ease: [0.32, 0.72, 0, 1] }}
        onClick={event => event.stopPropagation()}
        onKeyDown={event => { if (event.key === 'Escape') onClose(); }}
        className="mx-auto max-h-[80dvh] w-full max-w-2xl overflow-y-auto rounded-t-[20px] bg-[#1a102a] pb-[calc(12px+env(safe-area-inset-bottom))]"
      >
        <div className="flex items-center justify-between gap-2 pe-2 ps-4 pt-2">
          <h2 className="min-w-0 truncate text-[17px] font-bold text-white">{label}</h2>
          <button type="button" autoFocus onClick={onClose} className="min-h-11 shrink-0 px-2 text-sm font-semibold text-purple-300">{closeLabel}</button>
        </div>
        <FlatRows>
          {options.map(option => (
            <FlatRow key={option.id} title={option.label} description={option.description} onClick={() => onSelect(option.id)}
              trailing={<span className="flex shrink-0 items-center gap-2 text-purple-300">
                {option.end}
                {selected === option.id && <Check className="size-6" aria-hidden="true" />}
              </span>} />
          ))}
        </FlatRows>
      </motion.section>
    </div>
  );
}
