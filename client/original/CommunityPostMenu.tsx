import { useSourceCopy } from '../i18n/sourceCopy';
import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { Flag, ImagePlus, MoreHorizontal, Trash2, X } from 'lucide-react';
import { communityReportReasons, type CommunityReportReason } from '@shared/social';
import { REPORT_ATTACHMENT_MAX_BYTES, REPORT_MAX_ATTACHMENTS, reportAttachmentMimes, type ReportAttachmentInput } from '@shared/moderation';
import type { Post } from '@shared/types';
import { businessApi } from '../services/businessApi';
import { socialApi } from '../services/socialApi';
import { useApp } from '../app/AppContext';
import { restrictionMessage } from '../i18n/restrictionCopy';
import { reportAttachmentErrors, useModerationCopy } from './moderationCopy';

const control = 'min-h-11 rounded-xl px-3 text-sm font-semibold';
const field = 'w-full rounded-xl border border-line bg-surface-1 p-3 text-ink';

type UploadedEvidence = {
  key: string;
  name?: string;
  previewUrl: string;
};

export function CommunityDialog({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return <dialog ref={dialog} aria-label={title} onCancel={event => { event.preventDefault(); onClose(); }}
    className="m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-2xl border border-line raised p-5 text-ink backdrop:bg-scrim">
    <h2 className="mb-4 text-lg font-bold">{title}</h2>
    {children}
  </dialog>;
}

export function CommunityContentMenu({ post, commentId, commentUserId }: { post: Post; commentId?: string; commentUserId?: string }) {
  const localizeStatic = useSourceCopy();
  const modCopy = useModerationCopy();
  const { authUser, authToken, deleteCommunityPost, deleteCommunityComment, shareCommunityPost, notify, locale } = useApp();
  const owner = Boolean(authUser && authUser.id === (commentId ? commentUserId : post.userId));
  const [mode, setMode] = useState<'delete' | 'report' | null>(null);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<CommunityReportReason>('SPAM');
  const [details, setDetails] = useState('');
  const [evidence, setEvidence] = useState<UploadedEvidence[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | false>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const labels = {
    delete: commentId ? localizeStatic('Delete comment', 'حذف التعليق') : localizeStatic('Delete post', 'حذف المنشور'),
    report: localizeStatic('Report', 'إبلاغ'),
  };

  useEffect(() => {
    return () => {
      for (const item of evidence) URL.revokeObjectURL(item.previewUrl);
    };
  }, [evidence]);

  if (!authToken) return null;

  function clearEvidence() {
    for (const item of evidence) URL.revokeObjectURL(item.previewUrl);
    setEvidence([]);
    setUploadError(null);
  }

  function closeModal() {
    if (busy || uploading) return;
    clearEvidence();
    setMode(null);
  }

  async function handleSelectImages(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (!files.length || !authToken) return;
    setUploadError(null);
    if (evidence.length + files.length > REPORT_MAX_ATTACHMENTS) {
      setUploadError(modCopy.evidenceInvalidType);
      return;
    }
    for (const file of files) {
      if (!(reportAttachmentMimes as readonly string[]).includes(file.type) || !file.size || file.size > REPORT_ATTACHMENT_MAX_BYTES) {
        setUploadError(modCopy.evidenceInvalidType);
        return;
      }
    }
    setUploading(true);
    try {
      const uploaded: UploadedEvidence[] = [];
      for (const file of files) {
        const attachment = await businessApi.uploadReportAttachment(authToken, file);
        uploaded.push({
          key: attachment.key,
          name: attachment.name,
          previewUrl: URL.createObjectURL(file),
        });
      }
      setEvidence(previous => [...previous, ...uploaded]);
    } catch {
      setUploadError(modCopy.evidenceUploadError);
    } finally {
      setUploading(false);
    }
  }

  function removeEvidence(index: number) {
    setEvidence(previous => {
      const removed = previous[index];
      if (removed) URL.revokeObjectURL(removed.previewUrl);
      return previous.filter((_, idx) => idx !== index);
    });
    setUploadError(null);
  }

  async function submit() {
    if (!authToken || busy || uploading) return;
    setError(false);
    setBusy(true);
    try {
      if (mode === 'delete') {
        if (commentId) await deleteCommunityComment(post.id, commentId);
        else await deleteCommunityPost(post.id);
      }
      if (mode === 'report') {
        const attachments: ReportAttachmentInput[] = evidence.map(item => ({
          key: item.key,
          ...(item.name ? { name: item.name } : {}),
        }));
        await socialApi.report(authToken, post.id, reason, details.trim(), commentId, attachments.length ? attachments : undefined);
        notify(localizeStatic('Report submitted.', 'تم إرسال البلاغ.'));
        setDetails('');
        clearEvidence();
      }
      setMode(null);
    } catch (failure) {
      if (mode === 'report' && reportAttachmentErrors.includes((failure as Error).message)) setUploadError(modCopy.evidenceRejected);
      else setError(restrictionMessage(locale, failure) ?? localizeStatic('Could not complete the action. Try again.', 'تعذر إكمال الإجراء. حاول مجددًا.'));
    } finally {
      setBusy(false);
    }
  }

  return <div className={commentId ? 'shrink-0' : 'relative ms-auto'}>
    {commentId ? <button type="button" aria-label={owner ? labels.delete : localizeStatic('Report comment', 'إبلاغ عن تعليق')} className="grid size-11 place-items-center rounded-lg text-ink-2 hover:bg-surface-1" onClick={() => { setError(false); setUploadError(null); setMode(owner ? 'delete' : 'report'); }}>{owner ? <Trash2 aria-hidden="true" size={18} /> : <Flag aria-hidden="true" size={18} />}</button>
      : <button type="button" aria-label={localizeStatic('Post options', 'خيارات المنشور')} aria-expanded={open} onClick={() => setOpen(value => !value)}
        className="grid size-11 place-items-center rounded-full hover:bg-surface-2"><MoreHorizontal aria-hidden="true" size={22} /></button>}
    {open && <div className="absolute end-0 top-full z-10 grid min-w-36 rounded-xl raised-2 p-1 shadow-lg">
      {post.moderation?.status !== 'TAKEN_DOWN' && <button type="button" className={control + ' whitespace-nowrap text-start hover:bg-surface-2'} onClick={() => {
        setOpen(false);
        void shareCommunityPost(post);
      }}>{localizeStatic('Share', 'مشاركة')}</button>}
      <button type="button" className={control + ' whitespace-nowrap text-start hover:bg-surface-2'} onClick={() => {
        setError(false);
        setUploadError(null);
        setMode(owner ? 'delete' : 'report');
        setOpen(false);
      }}>{owner ? labels.delete : labels.report}</button>
    </div>}
    {mode && <CommunityDialog title={labels[mode]} onClose={closeModal}>
      <form className="space-y-4" onSubmit={event => { event.preventDefault(); void submit(); }}>
        {mode === 'delete' && <p>{commentId ? localizeStatic('Delete this comment?', 'هل تريد حذف هذا التعليق؟') : localizeStatic('Delete this post from the community?', 'هل تريد حذف هذا المنشور؟')}</p>}
        {mode === 'report' && <>
          <label className="block space-y-1"><span>{localizeStatic('Reason', 'السبب')}</span><select className={field} value={reason}
            onChange={event => setReason(event.target.value as CommunityReportReason)}>
            {communityReportReasons.map(value => <option key={value} value={value}>{modCopy.reportReasons[value]}</option>)}
          </select></label>
          <label className="block space-y-1"><span>{localizeStatic('Additional details (optional)', 'تفاصيل إضافية (اختياري)')}</span>
            <textarea dir="auto" className={field} rows={3} maxLength={500} value={details} onChange={event => setDetails(event.target.value)} />
          </label>
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs text-ink-2">
              <span>{modCopy.evidenceTitle}</span>
              <span>{modCopy.evidenceCount(evidence.length, REPORT_MAX_ATTACHMENTS)}</span>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              disabled={evidence.length >= REPORT_MAX_ATTACHMENTS}
              aria-label={modCopy.evidenceAdd}
              className="sr-only"
              onChange={event => { void handleSelectImages(event); }}
            />
            <div className="grid grid-cols-4 gap-2">
              {evidence.map((item, index) => (
                <div key={item.key} className="relative aspect-square overflow-hidden rounded-xl border border-line bg-surface-1">
                  <img src={item.previewUrl} alt="" className="size-full object-cover" />
                  <button
                    type="button"
                    aria-label={modCopy.evidenceRemove(index + 1)}
                    onClick={() => removeEvidence(index)}
                    className="absolute end-1 top-1 grid size-6 place-items-center rounded-full bg-black/75 text-white hover:bg-black"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
              ))}
              {evidence.length < REPORT_MAX_ATTACHMENTS && (
                <button
                  type="button"
                  disabled={uploading || busy}
                  onClick={() => fileInputRef.current?.click()}
                  className="flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-surface-3 bg-surface-1 text-xs font-semibold text-ink-2 hover:border-brand/60 hover:text-brand-ink disabled:opacity-50"
                >
                  <ImagePlus aria-hidden="true" className="size-5" />
                  <span className="px-1 text-center text-[11px] leading-tight">{modCopy.evidenceAdd}</span>
                </button>
              )}
            </div>
            <p className="text-xs text-ink-2">{uploading ? modCopy.evidenceUploading : modCopy.evidenceHint}</p>
            {uploadError && <p role="alert" className="text-xs text-red-300">{uploadError}</p>}
          </div>
        </>}
        {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className={control + ' border border-line'} disabled={busy || uploading} onClick={closeModal}>{localizeStatic('Cancel', 'إلغاء')}</button>
          <button className={control + (mode === 'delete' ? ' bg-red-700 text-white' : ' bg-brand text-white') + ' disabled:opacity-50'} disabled={busy || uploading}>
            {mode === 'delete' ? labels.delete : (busy ? modCopy.reportSubmitting : modCopy.reportSubmit)}
          </button>
        </div>
      </form>
    </CommunityDialog>}
  </div>;
}
