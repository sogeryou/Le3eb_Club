import { useSourceCopy } from '../i18n/sourceCopy';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { SheetAction } from './ui/BottomSheet';

type Props = {
  open: boolean;
  busy?: boolean;
  /** Forces the direction; left out, the dialog follows the page. */
  ar?: boolean;
  title: string;
  description?: string;
  /** Marks the confirm button as a destructive choice. */
  danger?: boolean;
  /** Defaults to Confirm and Back. */
  confirmLabel?: string;
  cancelLabel?: string;
  /** A small icon above the title, for the few dialogs the prototype gives one. */
  icon?: ReactNode;
  /** Confirm above Cancel, full width, instead of side by side. */
  stacked?: boolean;
  /** A notice with one acknowledging button and no Cancel. */
  single?: boolean;
  onDismiss: () => void;
  onConfirm: () => void;
};

/**
 * A second-step confirmation (prototype v4 `.dlg`): start-aligned title and text, Cancel on the
 * start side and Confirm on the end side. It is a modal `<dialog>`: focus stays inside, Escape
 * and the dimmed area dismiss it, and focus returns to the control that opened it.
 */
export function ConfirmDialog({ open, busy = false, ar, title, description, danger, confirmLabel, cancelLabel, icon, stacked, single, onDismiss, onConfirm }: Props) {
  const localizeStatic = useSourceCopy();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || !open) return;
    const opener = document.activeElement;
    if (!dialog.open) dialog.showModal();
    // Focus starts on the safe choice, also when the destructive key comes first.
    dialog.querySelector<HTMLElement>('[data-cancel]')?.focus({ preventScroll: true });
    return () => {
      if (dialog.open) dialog.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, [open]);

  const cancel = <SheetAction data-cancel tone="secondary" onClick={onDismiss}>{cancelLabel ?? localizeStatic("Back", "رجوع")}</SheetAction>;
  const confirm = <SheetAction type="submit" tone={danger ? 'danger' : 'primary'} disabled={busy || !open}>{confirmLabel ?? localizeStatic("Confirm", "تأكيد")}</SheetAction>;

  return <dialog ref={ref} aria-labelledby={titleId} aria-describedby={description ? descriptionId : undefined} dir={ar === undefined ? undefined : ar ? 'rtl' : 'ltr'}
    onCancel={event => { event.preventDefault(); onDismiss(); }}
    onClick={event => { if (event.target === event.currentTarget) onDismiss(); }}
    className="m-auto max-h-[84dvh] w-[calc(100%-48px)] max-w-sm overflow-y-auto rounded-[20px] raised p-0 text-start text-ink backdrop:bg-scrim motion-safe:open:animate-dialog-pop">
    <form className="px-[18px] pb-4 pt-[22px]" onSubmit={event => {
      event.preventDefault();
      if (open && !busy) onConfirm();
    }}>
      {icon && <div className="pb-2">{icon}</div>}
      <h2 id={titleId} className="text-lg font-bold [overflow-wrap:anywhere]">{title}</h2>
      {description && <p id={descriptionId} className="pt-1.5 text-[14.5px] text-ink-2">{description}</p>}
      <div className={`mt-[18px] grid gap-2.5 ${stacked || single ? '' : 'grid-cols-2'}`}>
        {single ? confirm : stacked ? <>{confirm}{cancel}</> : <>{cancel}{confirm}</>}
      </div>
    </form>
  </dialog>;
}
