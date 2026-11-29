import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { ImagePlus, Paperclip, X } from 'lucide-react';
import { disputeAttachmentLimit, disputeAttachmentSizes, isDisputeAttachmentMime, maxDisputeVideoMb } from '@shared/disputeAttachments';
import { businessApi, type BusinessOrder } from '../services/businessApi';

type Action = 'confirm' | 'submit' | 'dispute' | 'abort';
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
    confirm: ar ? 'اكتملت الخدمة' : 'Service Completed',
    submit: ar ? 'اكتملت الخدمة' : 'Service Completed',
    dispute: ar ? 'فتح نزاع' : 'Dispute Order',
    abort: ar ? 'إيقاف الخدمة' : 'Stop Service',
  };
  const proofTitle = ar ? 'ارفع إثبات الخدمة' : 'Upload Service Proof';
  const amount = order.totalPrice;
  const description = {
    confirm: ar ? `سيؤدي التأكيد إلى خصم ${amount} عملة وإغلاق الطلب.` : `Confirming spends ${amount} coins and closes the order.`,
    dispute: ar ? 'تبقى العملات مجمّدة بينما يراجع فريق الدعم الطلب.' : 'Coins stay on hold while support reviews the order.',
    abort: ar ? `لن تحصل على أي أرباح. سيسترد المشتري كامل المبلغ (${amount} عملة).` : `You won't earn anything for this service. All ${amount} coins will be refunded to the buyer.`,
  };
  const malformed = ar ? 'اختر صورة JPEG أو PNG أو WebP حتى 5 ميغابايت.' : 'Choose a JPEG, PNG or WebP image up to 5 MB.';

  const attachmentCount = ar ? 'من ملف واحد إلى 3 ملفات' : '1–3 files';
  const attachmentLimits = ar
    ? `الصور JPEG أو PNG أو WebP حتى 5 ميغابايت. الفيديو MP4 أو MOV حتى ${maxDisputeVideoMb} ميغابايت.`
    : `JPEG, PNG or WebP up to 5 MB. MP4 or MOV up to ${maxDisputeVideoMb} MB.`;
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
      setError(ar ? 'يمكن إرفاق 3 ملفات كحد أقصى.' : 'Add up to 3 files.');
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
      setNotice(ar ? 'راجع اللقطة الجديدة قبل التأكيد.' : 'Review the submitted screenshot before confirming.');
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
          setError(ar ? 'تعذر قراءة الصورة. اختر لقطة أخرى.' : 'This image could not be opened. Choose another screenshot.');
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
          ? (ar ? 'راجع اللقطة الجديدة قبل التأكيد.' : 'Review the submitted screenshot before confirming.')
          : (ar ? 'تغيّرت حالة الطلب.' : 'The order status changed.'));
      } else setError(code === 'ORDER_DISPUTE_ATTACHMENTS_INVALID' ? attachmentLimits : code === 'ORDER_PROOF_INVALID' ? malformed : (ar ? 'تعذّر تحديث الطلب. حاول مجدداً.' : 'Could not update the order. Try again.'));
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  const primary = 'w-full rounded-xl bg-purple-600 px-3 py-3 font-bold disabled:opacity-50';
  const secondary = 'w-full rounded-xl border border-white/10 bg-white/5 px-3 py-3 font-bold disabled:opacity-50';
  if (!serving && !awaiting && !proofId) return null;
  return <div className="space-y-3">
    {proofId && <div className="rounded-xl border border-white/10 bg-white/5 p-4">
      <h3 className="text-sm font-bold">{ar ? 'إثبات إكمال الخدمة' : 'Completion screenshot'}</h3>
      {proofUrl && !proofError && <a href={proofUrl} target="_blank" rel="noopener noreferrer" className="mt-2 block rounded-lg focus-visible:outline-2 focus-visible:outline-purple-400">
        <img className="max-h-64 w-full rounded-lg object-contain" src={proofUrl} onLoad={() => setDecodedProofUrl(proofUrl)} onError={() => setProofError(true)} alt={ar ? 'لقطة إكمال الخدمة' : 'Service completion screenshot'} />
      </a>}
      {proofError && <button type="button" onClick={() => setProofRetry(value => value + 1)} className="mt-2 text-sm text-purple-300 underline">{ar ? 'إعادة تحميل اللقطة' : 'Reload screenshot'}</button>}
    </div>}
    {notice && (serving || awaiting) && <p role="status" className="text-sm text-purple-200">{notice}</p>}
    {buyer && (serving || awaiting) && <>
      <button type="button" className={primary} aria-haspopup="dialog" disabled={busy || (awaiting && !proofReady)} onClick={() => open('confirm')}>{title.confirm}</button>
      {awaiting && <button type="button" className={secondary} aria-haspopup="dialog" disabled={busy} onClick={() => open('dispute')}>{title.dispute}</button>}
    </>}
    {companion && serving && <>
      <button type="button" className={primary} aria-haspopup="dialog" disabled={busy} onClick={() => open('submit')}>{title.submit}</button>
      <button type="button" className={secondary} aria-haspopup="dialog" disabled={busy} onClick={() => open('abort')}>{title.abort}</button>
    </>}
    <dialog ref={dialog} aria-labelledby="complete-order-title" dir={ar ? 'rtl' : 'ltr'} onClose={() => { setIntent(null); setFile(undefined); setAttachments([]); }} onCancel={event => { if (locked.current) event.preventDefault(); }}
      className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-sm overflow-y-auto rounded-2xl border border-white/10 bg-[#1a0b2e] p-5 text-white backdrop:bg-black/65">
      {intent && <form className="space-y-4" onSubmit={submit}>
        <h2 id="complete-order-title" className="text-center text-lg font-bold">{intent.action === 'submit' ? proofTitle : title[intent.action]}</h2>
        {intent.action !== 'submit' && <p className="text-center text-sm text-gray-300">{description[intent.action]}</p>}
        {intent.action === 'submit' && <label className="relative flex min-h-36 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-purple-400/45 bg-purple-500/10 p-3 text-center text-sm focus-within:outline-2 focus-within:outline-purple-400">
          {preview && preview.file === file ? <img src={preview.url}
            alt={ar ? 'معاينة إثبات الخدمة' : 'Service proof preview'} className="max-h-48 w-full rounded-lg object-contain"
            onError={() => { setFile(undefined); setError(malformed); }} /> : <>
            <ImagePlus className="size-6 text-purple-300" aria-hidden="true" />
            <span className="font-bold">{ar ? 'أضف لقطة شاشة' : 'Add screenshot'}</span>
            <span className="text-xs text-gray-300">{ar ? 'سجل المباراة، شاشة النتائج أو لوحة النقاط.' : 'Match history, results screen, or in-game scoreboard.'}</span>
            <span className="text-xs text-gray-400">{ar ? 'صورة واحدة · JPEG أو PNG أو WebP · حتى 5 ميغابايت' : '1 image · JPEG, PNG or WebP · Up to 5 MB'}</span>
          </>}
          <input type="file" aria-label={ar ? 'لقطة شاشة' : 'Screenshot'} accept={imageTypes.join(',')} disabled={busy} className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-wait" onChange={event => {
            const selected = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (!selected) return;
            if (isSupportedImage(selected)) { setFile(selected); setError(''); }
            else setError(malformed);
          }} />
        </label>}
        {intent.action === 'dispute' && <><label className="block text-sm">{ar ? 'سبب النزاع' : 'Reason'}{requiredMark}
          <textarea required disabled={busy} maxLength={500} value={reason} onChange={event => setReason(event.target.value)} className="mt-2 block min-h-20 w-full rounded-xl border border-white/10 bg-white/5 p-2" />
        </label>
          <div>
            <label className="relative flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-purple-400/45 bg-purple-500/10 p-3 focus-within:outline-2 focus-within:outline-purple-400">
              <Paperclip className="size-5 shrink-0 text-purple-300" aria-hidden="true" />
              <span className="min-w-0">
                <span className="block text-sm font-bold">{ar ? 'إضافة مرفقات' : 'Add attachments'}{requiredMark}</span>
                <span id="dispute-attachment-limits" className="block text-xs leading-relaxed text-gray-300">{attachmentCount} · {attachmentLimits}</span>
              </span>
              <input type="file" multiple accept={disputeAttachmentAccept} disabled={busy || attachments.length === disputeAttachmentLimit}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-default"
                aria-label={ar ? 'إضافة مرفقات' : 'Add attachments'} aria-required="true" aria-describedby="dispute-attachment-limits" onChange={(event: ChangeEvent<HTMLInputElement>) => {
                  const files = Array.from<File>(event.currentTarget.files ?? []);
                  event.currentTarget.value = '';
                  if (files.length) addAttachments(files);
                }} />
            </label>
            {!!attachments.length && <ul className="mt-2 divide-y divide-white/10">
              {attachments.map((attachment, index) => <li key={`${attachment.name}-${attachment.size}-${attachment.lastModified}`} className="flex items-center gap-2 text-sm">
                <bdi className="min-w-0 flex-1 break-all">{attachment.name}</bdi>
                <button type="button" disabled={busy} className="grid min-h-10 min-w-10 shrink-0 place-items-center rounded-lg text-gray-300 hover:bg-white/10"
                  aria-label={ar ? `حذف ${attachment.name}` : `Remove ${attachment.name}`}
                  onClick={() => { setAttachments(files => files.filter((_, i) => i !== index)); setError(''); }}>
                  <X className="size-4" aria-hidden="true" />
                </button>
              </li>)}
            </ul>}
          </div>
        </>}
        {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className={secondary} disabled={busy} onClick={() => dialog.current?.close()}>{ar ? 'رجوع' : 'Back'}</button>
          <button type="submit" className={primary} disabled={busy || (intent.action === 'submit' && !file) || (intent.action === 'dispute' && !canDispute)}>{busy ? (ar ? 'جارٍ الإرسال…' : 'Submitting…') : (ar ? 'تأكيد' : 'Confirm')}</button>
        </div>
      </form>}
    </dialog>
  </div>;
}
