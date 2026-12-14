import { useSourceCopy } from '../i18n/sourceCopy';
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { ImagePlus, Paperclip, X } from 'lucide-react';
import { disputeAttachmentLimit, disputeAttachmentSizes, isDisputeAttachmentMime, maxDisputeVideoMb } from '@shared/disputeAttachments';
import { businessApi, type BusinessOrder } from '../services/businessApi';

type Action = 'confirm' | 'submit' | 'dispute' | 'abort';
/** The order page's action bar: pinned to the bottom of the screen, buttons side by side. */
export const orderActionBar = 'sticky bottom-0 z-30 -mx-4 mt-5 border-t border-white/10 bg-[#0f071a] px-4 pb-4 pt-2.5';
export const orderActionButtons = 'grid grid-flow-col auto-cols-fr gap-2.5';
export const orderActionButton = 'min-h-12 w-full rounded-[14px] px-2 py-2.5 text-[15px] font-bold leading-tight disabled:opacity-50';
const imageTypes = ['image/jpeg', 'image/png', 'image/webp'];
const maxImageBytes = 5 * 1024 * 1024;
const disputeAttachmentAccept = [...Object.keys(disputeAttachmentSizes), '.mov', '.mp4'].join(',');

function isSupportedAttachment(file: File) {
  if (isDisputeAttachmentMime(file.type)) {
    return file.size > 0 && file.size <= disputeAttachmentSizes[file.type];
  }
  if (file.type && file.type !== 'application/octet-stream') return false;
  return file.size > 0 && /\.(mov|mp4)$/i.test(file.name) && file.size <= disputeAttachmentSizes['video/mp4'];
}

function isSupportedImage(file: File) {
  return imageTypes.includes(file.type) && file.size > 0 && file.size <= maxImageBytes;
}

export function OrderCompletionActions({ order, buyer, companion, token, ar, onChange }: {
  key?: string;
  order: BusinessOrder;
  buyer: boolean;
  companion: boolean;
  token: string;
  ar: boolean;
  onChange: (order: BusinessOrder) => void;
}) {
  const localizeStatic = useSourceCopy();
  const dialog = useRef<HTMLDialogElement>(null);
  const locked = useRef(false);
  const [intent, setIntent] = useState<{ action: Action; proofId?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState<{ file: File; url: string }>();
  const [attachments, setAttachments] = useState<File[]>([]);
  const [reason, setReason] = useState('');
  const [proofImage, setProofImage] = useState<{ id: string; url: string }>();
  const [decodedProofUrl, setDecodedProofUrl] = useState<string>();
  const [proofError, setProofError] = useState(false);
  const [proofRetry, setProofRetry] = useState(0);
  const proofId = order.completionProof?.id;
  const proofUrl = proofImage?.id === proofId ? proofImage?.url : undefined;
  const proofReady = !!proofUrl && proofUrl === decodedProofUrl;
  const serving = order.status === 'IN_SERVICE';
  const awaiting = order.status === 'AWAITING_COMPLETION';

  useEffect(() => {
    if (!proofId) return;
    let active = true;
    let url: string | undefined;
    setProofError(false);
    void businessApi.getOrderCompletionProof(token, order.id).then(blob => {
      if (!active) return;
      url = URL.createObjectURL(blob);
      setProofImage({ id: proofId, url });
    }).catch(() => { if (active) setProofError(true); });
    return () => { active = false; if (url) URL.revokeObjectURL(url); };
  }, [order.id, proofId, proofRetry, token]);

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview({ file, url });
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const title = {
    confirm: localizeStatic("Service Completed", "اكتملت الخدمة"),
    submit: localizeStatic("Service Completed", "اكتملت الخدمة"),
    dispute: localizeStatic("Dispute Order", "فتح نزاع"),
    abort: localizeStatic("Stop Service", "إيقاف الخدمة"),
  };
  const proofTitle = localizeStatic("Upload Service Proof", "ارفع إثبات الخدمة");
  const amount = order.totalPrice;
  const description = {
    confirm: localizeStatic("Confirming spends {0} coins and closes the order.", "سيؤدي التأكيد إلى خصم {0} عملة وإغلاق الطلب.", {0: amount}),
    dispute: localizeStatic("Coins stay on hold while support reviews the order.", "تبقى العملات مجمّدة بينما يراجع فريق الدعم الطلب."),
    abort: localizeStatic("You won't earn anything for this service. All {0} coins will be refunded to the buyer.", "لن تحصل على أي أرباح. سيسترد المشتري كامل المبلغ ({0} عملة).", {0: amount}),
  };
  const malformed = localizeStatic("Choose a JPEG, PNG or WebP image up to 5 MB.", "اختر صورة JPEG أو PNG أو WebP حتى 5 ميغابايت.");

  const attachmentCount = localizeStatic("1–3 files", "من ملف واحد إلى 3 ملفات");
  const attachmentLimits = localizeStatic("JPEG, PNG or WebP up to 5 MB. MP4 or MOV up to {0} MB.", "الصور JPEG أو PNG أو WebP حتى 5 ميغابايت. الفيديو MP4 أو MOV حتى {0} ميغابايت.", {0: maxDisputeVideoMb});
  const canDispute = !!reason.trim() && attachments.length > 0;
  const requiredMark = <span aria-hidden="true" className="ms-1 text-xs text-red-400">*</span>;

  function addAttachments(files: File[]) {
    if (files.some(file => !isSupportedAttachment(file))) {
      setError(attachmentLimits);
      return;
    }
    const combined = [...attachments];
    for (const file of files) {
      if (!combined.some(existing => existing.name === file.name && existing.size === file.size && existing.lastModified === file.lastModified)) {
        combined.push(file);
      }
    }
    if (combined.length > disputeAttachmentLimit) {
      setError(localizeStatic("Add up to 3 files.", "يمكن إرفاق 3 ملفات كحد أقصى."));
      return;
    }
    setAttachments(combined);
    setError('');
  }

  function open(action: Action) {
    setIntent({ action, proofId: awaiting ? proofId : undefined });
    setError(''); setNotice(''); setFile(undefined); setAttachments([]); setReason('');
    dialog.current?.showModal();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!intent || locked.current) return;
    const { action } = intent;
    if ((action === 'submit' && !file) || (action === 'dispute' && !canDispute)) return;
    if (action === 'confirm' && (intent.proofId !== proofId || (awaiting && !proofReady))) {
      dialog.current?.close();
      setNotice(localizeStatic("Review the submitted screenshot before confirming.", "راجع اللقطة الجديدة قبل التأكيد."));
      return;
    }
    locked.current = true;
    setBusy(true); setError('');
    try {
      let updated: BusinessOrder;
      if (action === 'confirm') updated = await businessApi.confirmOrderCompletion(token, order.id, intent.proofId);
      else if (action === 'submit' && file) {
        try { (await createImageBitmap(file)).close(); }
        catch {
          setError(localizeStatic("This image could not be opened. Choose another screenshot.", "تعذر قراءة الصورة. اختر لقطة أخرى."));
          return;
        }
        updated = await businessApi.submitOrderCompletion(token, order.id, file);
      }
      else if (action === 'dispute') updated = await businessApi.disputeOrder(token, order.id, reason.trim(), attachments);
      else if (action === 'abort') updated = await businessApi.updateOrder(token, order.id, action);
      else return;
      dialog.current?.close();
      onChange(updated);
    } catch (error) {
      const code = (error as Error).message;
      if (code === 'ORDER_PROOF_REVIEW_REQUIRED' || code === 'ORDER_INVALID_TRANSITION') {
        dialog.current?.close();
        setNotice(code === 'ORDER_PROOF_REVIEW_REQUIRED'
          ? (localizeStatic("Review the submitted screenshot before confirming.", "راجع اللقطة الجديدة قبل التأكيد."))
          : (localizeStatic("The order status changed.", "تغيّرت حالة الطلب.")));
      } else setError(code === 'ORDER_DISPUTE_ATTACHMENTS_INVALID' ? attachmentLimits : code === 'ORDER_PROOF_INVALID' ? malformed : (localizeStatic("Could not update the order. Try again.", "تعذّر تحديث الطلب. حاول مجدداً.")));
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  const primary = `${orderActionButton} bg-purple-600`;
  const secondary = `${orderActionButton} bg-white/10`;
  if (!serving && !awaiting && !proofId) return null;
  const buyerActs = buyer && (serving || awaiting);
  const companionActs = companion && serving;
  const showNotice = !!notice && (serving || awaiting);
  // The screenshot closes the order's details; the actions stay pinned to the bottom of the screen.
  return <>
    {proofId && <section className="pt-5">
      <h2 className="pb-2 text-[13px] font-semibold text-gray-400">{localizeStatic("Completion screenshot", "إثبات إكمال الخدمة")}</h2>
      {proofUrl && !proofError && <a href={proofUrl} target="_blank" rel="noopener noreferrer" className="block rounded-xl focus-visible:outline-2 focus-visible:outline-purple-400">
        <img className="max-h-64 w-full rounded-xl object-contain" src={proofUrl} onLoad={() => setDecodedProofUrl(proofUrl)} onError={() => setProofError(true)} alt={localizeStatic("Service completion screenshot", "لقطة إكمال الخدمة")} />
      </a>}
      {proofError && <button type="button" onClick={() => setProofRetry(value => value + 1)} className="min-h-11 text-sm text-purple-300 underline">{localizeStatic("Reload screenshot", "إعادة تحميل اللقطة")}</button>}
    </section>}
    {(buyerActs || companionActs || showNotice) && <div className={orderActionBar}>
      {showNotice && <p role="status" className="pb-2 text-sm text-purple-200">{notice}</p>}
      <div className={orderActionButtons}>
        {buyerActs && <>
          <button type="button" className={primary} aria-haspopup="dialog" disabled={busy || (awaiting && !proofReady)} onClick={() => open('confirm')}>{title.confirm}</button>
          {awaiting && <button type="button" className={secondary} aria-haspopup="dialog" disabled={busy} onClick={() => open('dispute')}>{title.dispute}</button>}
        </>}
        {companionActs && <>
          <button type="button" className={primary} aria-haspopup="dialog" disabled={busy} onClick={() => open('submit')}>{title.submit}</button>
          <button type="button" className={secondary} aria-haspopup="dialog" disabled={busy} onClick={() => open('abort')}>{title.abort}</button>
        </>}
      </div>
    </div>}
    <dialog ref={dialog} aria-labelledby="complete-order-title" dir={ar ? 'rtl' : 'ltr'} onClose={() => { setIntent(null); setFile(undefined); setAttachments([]); }} onCancel={event => { if (locked.current) event.preventDefault(); }}
      className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-sm overflow-y-auto rounded-2xl border border-white/10 bg-[#1a0b2e] p-5 text-white backdrop:bg-black/65">
      {intent && <form className="space-y-4" onSubmit={submit}>
        <h2 id="complete-order-title" className="text-center text-lg font-bold">{intent.action === 'submit' ? proofTitle : title[intent.action]}</h2>
        {intent.action !== 'submit' && <p className="text-center text-sm text-gray-300">{description[intent.action]}</p>}
        {intent.action === 'submit' && <label className="relative flex min-h-36 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-purple-400/45 bg-purple-500/10 p-3 text-center text-sm focus-within:outline-2 focus-within:outline-purple-400">
          {preview && preview.file === file ? <img src={preview.url}
            alt={localizeStatic("Service proof preview", "معاينة إثبات الخدمة")} className="max-h-48 w-full rounded-lg object-contain"
            onError={() => { setFile(undefined); setError(malformed); }} /> : <>
            <ImagePlus className="size-6 text-purple-300" aria-hidden="true" />
            <span className="font-bold">{localizeStatic("Add screenshot", "أضف لقطة شاشة")}</span>
            <span className="text-xs text-gray-300">{localizeStatic("Match history, results screen, or in-game scoreboard.", "سجل المباراة، شاشة النتائج أو لوحة النقاط.")}</span>
            <span className="text-xs text-gray-400">{localizeStatic("1 image · JPEG, PNG or WebP · Up to 5 MB", "صورة واحدة · JPEG أو PNG أو WebP · حتى 5 ميغابايت")}</span>
          </>}
          <input type="file" aria-label={localizeStatic("Screenshot", "لقطة شاشة")} accept={imageTypes.join(',')} disabled={busy} className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-wait" onChange={event => {
            const selected = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (!selected) return;
            if (isSupportedImage(selected)) { setFile(selected); setError(''); }
            else setError(malformed);
          }} />
        </label>}
        {intent.action === 'dispute' && <><label className="block text-sm">{localizeStatic("Reason", "سبب النزاع")}{requiredMark}
          <textarea required disabled={busy} maxLength={500} value={reason} onChange={event => setReason(event.target.value)} className="mt-2 block min-h-20 w-full rounded-xl border border-white/10 bg-white/5 p-2" />
        </label>
          <div>
            <label className="relative flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-purple-400/45 bg-purple-500/10 p-3 focus-within:outline-2 focus-within:outline-purple-400">
              <Paperclip className="size-5 shrink-0 text-purple-300" aria-hidden="true" />
              <span className="min-w-0">
                <span className="block text-sm font-bold">{localizeStatic("Add attachments", "إضافة مرفقات")}{requiredMark}</span>
                <span id="dispute-attachment-limits" className="block text-xs leading-relaxed text-gray-300">{attachmentCount} · {attachmentLimits}</span>
              </span>
              <input type="file" multiple accept={disputeAttachmentAccept} disabled={busy || attachments.length === disputeAttachmentLimit}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-default"
                aria-label={localizeStatic("Add attachments", "إضافة مرفقات")} aria-required="true" aria-describedby="dispute-attachment-limits" onChange={(event: ChangeEvent<HTMLInputElement>) => {
                  const files = Array.from<File>(event.currentTarget.files ?? []);
                  event.currentTarget.value = '';
                  if (files.length) addAttachments(files);
                }} />
            </label>
            {!!attachments.length && <ul className="mt-2 divide-y divide-white/10">
              {attachments.map((attachment, index) => <li key={`${attachment.name}-${attachment.size}-${attachment.lastModified}`} className="flex items-center gap-2 text-sm">
                <bdi className="min-w-0 flex-1 break-all">{attachment.name}</bdi>
                <button type="button" disabled={busy} className="grid min-h-11 min-w-11 shrink-0 place-items-center rounded-lg text-gray-300 hover:bg-white/10"
                  aria-label={localizeStatic("Remove {0}", "حذف {0}", {0: attachment.name})}
                  onClick={() => { setAttachments(files => files.filter((_, i) => i !== index)); setError(''); }}>
                  <X className="size-4" aria-hidden="true" />
                </button>
              </li>)}
            </ul>}
          </div>
        </>}
        {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className={secondary} disabled={busy} onClick={() => dialog.current?.close()}>{localizeStatic("Back", "رجوع")}</button>
          <button type="submit" className={primary} disabled={busy || (intent.action === 'submit' && !file) || (intent.action === 'dispute' && !canDispute)}>{busy ? (localizeStatic("Submitting…", "جارٍ الإرسال…")) : (localizeStatic("Confirm", "تأكيد"))}</button>
        </div>
      </form>}
    </dialog>
  </>;
}
