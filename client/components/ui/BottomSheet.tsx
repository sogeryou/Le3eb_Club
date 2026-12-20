import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type PointerEvent, type ReactNode } from 'react';

/** Height the on-screen keyboard takes from the bottom of the layout viewport, in px. */
function useKeyboardInset(active: boolean) {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!active || !viewport) return;
    const measure = () => setInset(Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop)));
    viewport.addEventListener('resize', measure);
    viewport.addEventListener('scroll', measure);
    measure();
    return () => {
      viewport.removeEventListener('resize', measure);
      viewport.removeEventListener('scroll', measure);
      setInset(0);
    };
  }, [active]);
  return inset;
}

/**
 * Bottom sheet (prototype v4 `.sheet`): a grab bar, an optional title, then the content.
 *
 * It is a modal `<dialog>`, so it sits in the top layer above the tab bar and every other
 * overlay, keeps focus inside, and closes on Escape. Tapping the dimmed area or dragging the
 * grab bar down also closes it, and focus goes back to the control that opened it. The content
 * scrolls inside the sheet, which stays above the on-screen keyboard, so the last button can
 * always be reached on a small screen.
 */
export function BottomSheet({ open, onClose, label, title, titleEnd, children, dir, initialFocus = 'first' }: {
  open: boolean;
  onClose: () => void;
  /** Accessible name when there is no visible `title`. */
  label?: string;
  title?: ReactNode;
  /** A control at the end edge of the title row, such as Close. */
  titleEnd?: ReactNode;
  children: ReactNode;
  dir?: 'ltr' | 'rtl';
  /** `sheet` puts focus on the sheet itself, for content that starts with a text field or a destructive key. */
  initialFocus?: 'first' | 'sheet';
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<Element | null>(null);
  const drag = useRef<{ id: number; start: number } | null>(null);
  const [offset, setOffset] = useState(0);
  const titleId = useId();
  const inset = useKeyboardInset(open);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || !open) return;
    opener.current = document.activeElement;
    if (!dialog.open) dialog.showModal();
    if (initialFocus === 'sheet') dialog.focus({ preventScroll: true });
    return () => {
      if (dialog.open) dialog.close();
      setOffset(0);
      const previous = opener.current;
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, [open, initialFocus]);

  // When the focused control leaves the sheet (a step changes, a row is removed), focus stays inside it.
  useEffect(() => {
    const dialog = ref.current;
    if (open && dialog?.open && !dialog.contains(document.activeElement)) dialog.focus({ preventScroll: true });
  });

  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.id !== event.pointerId) return;
    const distance = event.clientY - drag.current.start;
    drag.current = null;
    if (distance > 72) onClose();
    else setOffset(0);
  };

  return (
    <dialog ref={ref} dir={dir} tabIndex={-1} aria-label={title ? undefined : label} aria-labelledby={title ? titleId : undefined}
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}
      style={{ bottom: inset, maxHeight: inset ? `calc(100dvh - ${inset}px - 12px)` : undefined, transform: offset ? `translateY(${offset}px)` : undefined }}
      className="fixed inset-x-0 top-auto m-0 mx-auto hidden max-h-[88dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-[20px] raised p-0 text-start text-ink outline-none backdrop:bg-scrim open:flex motion-safe:open:animate-sheet-up">
      {open && <>
        <div aria-hidden="true" className="grid h-[22px] shrink-0 cursor-grab touch-none place-items-center"
          onPointerDown={event => { drag.current = { id: event.pointerId, start: event.clientY }; event.currentTarget.setPointerCapture(event.pointerId); }}
          onPointerMove={event => { if (drag.current?.id === event.pointerId) setOffset(Math.max(0, event.clientY - drag.current.start)); }}
          onPointerUp={endDrag} onPointerCancel={endDrag}>
          <span className="h-[5px] w-9 rounded-full bg-surface-3" />
        </div>
        {(title || titleEnd) && (
          <div className="flex shrink-0 items-center justify-between gap-2 pe-2 ps-4">
            {title && <h2 id={titleId} className="min-w-0 pb-2 pt-0.5 text-lg font-bold [overflow-wrap:anywhere]">{title}</h2>}
            {/* With no title the control sits at the start edge, as in the prototype's untitled pick list. */}
            {titleEnd && <div className={`flex shrink-0 items-center ${title ? '-mt-1.5' : '-ms-2'}`}>{titleEnd}</div>}
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[calc(18px+env(safe-area-inset-bottom))]">{children}</div>
      </>}
    </dialog>
  );
}

/** The text button at the end of a sheet's title row (prototype `.sec .a`). */
export function SheetClose({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return <button type="button" onClick={onClick} className="min-h-11 shrink-0 px-2 text-sm font-semibold text-brand-ink">{children}</button>;
}

/** Full-width 48px action at the foot of a sheet or dialog (prototype `.btn`, `.btn.sec2`, `.btn.bad`). */
export function SheetAction({ tone = 'primary', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: 'primary' | 'secondary' | 'danger' }) {
  const fill = tone === 'primary' ? 'bg-brand text-white' : tone === 'danger' ? 'bg-bad text-white' : 'bg-surface-1 text-ink';
  return <button type="button" {...props}
    className={`flex min-h-12 w-full items-center justify-center gap-2 rounded-[14px] px-3 text-center font-bold transition-transform active:scale-[0.97] disabled:pointer-events-none disabled:opacity-35 ${fill} ${className}`} />;
}
