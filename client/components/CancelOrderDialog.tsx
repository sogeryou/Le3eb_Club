import { useSourceCopy } from '../i18n/sourceCopy';
import { useEffect, useId, useRef } from 'react';

type Props = {
  open: boolean;
  busy: boolean;
  ar: boolean;
  onDismiss: () => void;
  onConfirm: () => void;
};

export function CancelOrderDialog({ open, busy, ar, onDismiss, onConfirm }: Props) {
  const localizeStatic = useSourceCopy();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const button = 'min-h-11 rounded-xl px-2 py-2 text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c98af8] disabled:opacity-60';

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || open === dialog.open) return;
    if (open) dialog.showModal();
    else dialog.close();
  }, [open]);

  return <dialog ref={ref} aria-labelledby={titleId} aria-describedby={descriptionId} dir={ar ? 'rtl' : 'ltr'}
    onCancel={event => { event.preventDefault(); onDismiss(); }}
    className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-white/10 bg-[#1a0b2e] p-5 text-white backdrop:bg-black/65">
    <form className="space-y-4" onSubmit={event => {
      event.preventDefault();
      if (open && !busy) onConfirm();
    }}>
      <h2 id={titleId} className="text-center text-lg font-bold">{localizeStatic("Cancel Order", "إلغاء الطلب")}</h2>
      <p id={descriptionId} className="text-center text-sm text-gray-300">
        {localizeStatic("The buyer will get all held coins back.", "سيسترد المشتري جميع العملات المجمدة.")}
      </p>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className={`${button} border border-white/15 bg-white/5`} onClick={onDismiss}>{localizeStatic("Back", "رجوع")}</button>
        <button type="submit" disabled={busy || !open} className={`${button} bg-[#c98af8] text-[#241030]`}>{localizeStatic("Confirm", "تأكيد")}</button>
      </div>
    </form>
  </dialog>;
}
