import { useSourceCopy } from '../i18n/sourceCopy';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Flag, MoreHorizontal, Trash2 } from 'lucide-react';
import { communityReportReasons, type CommunityReportReason } from '@shared/social';
import type { Post } from '@shared/types';
import { socialApi } from '../services/socialApi';
import { useApp } from '../app/AppContext';

const control = 'min-h-11 rounded-xl px-3 text-sm font-semibold';
const field = 'w-full rounded-xl border border-white/15 bg-[#11091d] p-3 text-white';
const reasons = { SPAM: ['Spam', 'محتوى مزعج'], HARASSMENT: ['Harassment', 'مضايقة'], INAPPROPRIATE: ['Inappropriate content', 'محتوى غير لائق'], OTHER: ['Other', 'أخرى'] };

export function CommunityDialog({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return <dialog ref={dialog} aria-label={title} onCancel={event => { event.preventDefault(); onClose(); }}
    className="m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-2xl border border-white/15 bg-[#1a1027] p-5 text-white backdrop:bg-black/70">
    <h2 className="mb-4 text-lg font-bold">{title}</h2>
    {children}
  </dialog>;
}

export function CommunityContentMenu({ post, commentId, commentUserId }: { post: Post; commentId?: string; commentUserId?: string }) {
  const localizeStatic = useSourceCopy();
  const { authUser, authToken, deleteCommunityPost, deleteCommunityComment, notify } = useApp();
  const owner = Boolean(authUser && authUser.id === (commentId ? commentUserId : post.userId));
  const [mode, setMode] = useState<'delete' | 'report' | null>(null);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<CommunityReportReason>('SPAM');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const labels = { delete: commentId ? (localizeStatic("Delete comment", "حذف التعليق")) : (localizeStatic("Delete post", "حذف المنشور")), report: localizeStatic("Report", "إبلاغ") };
  if (!authToken) return null;

  async function submit() {
    if (!authToken || busy) return;
    setError(false);
    setBusy(true);
    try {
      if (mode === 'delete') {
        if (commentId) await deleteCommunityComment(post.id, commentId);
        else await deleteCommunityPost(post.id);
      }
      if (mode === 'report') {
        await socialApi.report(authToken, post.id, reason, details.trim(), commentId);
        notify(localizeStatic("Report submitted.", "تم إرسال البلاغ."));
        setDetails('');
      }
      setMode(null);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return <div className={commentId ? 'shrink-0' : 'relative ms-auto'}>
    {commentId ? <button type="button" aria-label={owner ? labels.delete : (localizeStatic("Report comment", "إبلاغ عن تعليق"))} className="grid size-11 place-items-center rounded-lg text-gray-400 hover:bg-white/5" onClick={() => { setError(false); setMode(owner ? 'delete' : 'report'); }}>{owner ? <Trash2 size={15} /> : <Flag size={15} />}</button>
      : <button type="button" aria-label={localizeStatic("Post options", "خيارات المنشور")} aria-expanded={open} onClick={() => setOpen(value => !value)}
        className="grid size-11 place-items-center rounded-lg hover:bg-white/5"><MoreHorizontal size={22} /></button>}
    {open && <div className="absolute end-0 top-full z-10 grid min-w-36 rounded-xl border border-white/15 bg-[#1a1027] p-1 shadow-lg">
      <button type="button" className={control + ' whitespace-nowrap text-start hover:bg-white/10'} onClick={() => {
        setError(false);
        setMode(owner ? 'delete' : 'report');
        setOpen(false);
      }}>{owner ? labels.delete : labels.report}</button>
    </div>}
    {mode && <CommunityDialog title={labels[mode]} onClose={() => { if (!busy) setMode(null); }}>
      <form className="space-y-4" onSubmit={event => { event.preventDefault(); void submit(); }}>
        {mode === 'delete' && <p>{commentId ? (localizeStatic("Delete this comment?", "هل تريد حذف هذا التعليق؟")) : (localizeStatic("Delete this post from the community?", "هل تريد حذف هذا المنشور؟"))}</p>}
        {mode === 'report' && <>
          <label className="block space-y-1"><span>{localizeStatic("Reason", "السبب")}</span><select className={field} value={reason}
            onChange={event => setReason(event.target.value as CommunityReportReason)}>
            {communityReportReasons.map(value => <option key={value} value={value}>{localizeStatic(reasons[value][0], reasons[value][1])}</option>)}
          </select></label>
          <label className="block space-y-1"><span>{localizeStatic("Additional details (optional)", "تفاصيل إضافية (اختياري)")}</span>
            <textarea className={field} rows={3} maxLength={500} value={details} onChange={event => setDetails(event.target.value)} />
          </label>
        </>}
        {error && <p role="alert" className="text-sm text-red-300">{localizeStatic("Could not complete the action. Try again.", "تعذر إكمال الإجراء. حاول مجددًا.")}</p>}
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className={control + ' border border-white/15'} disabled={busy} onClick={() => setMode(null)}>{localizeStatic("Cancel", "إلغاء")}</button>
          <button className={control + (mode === 'delete' ? ' bg-red-700' : ' bg-purple-700') + ' disabled:opacity-50'} disabled={busy}>
            {mode === 'delete' ? labels.delete : (localizeStatic("Submit report", "إرسال البلاغ"))}
          </button>
        </div>
      </form>
    </CommunityDialog>}
  </div>;
}
