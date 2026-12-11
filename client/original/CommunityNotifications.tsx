import { useSourceCopy } from '../i18n/sourceCopy';
import { useEffect, useState } from 'react';
import { CheckCheck, Flag } from 'lucide-react';
import type { CommunityReport, SocialNotification } from '@shared/social';
import { useApp } from '../app/AppContext';
import { RelativeEventTime } from '../components/RelativeEventTime';
import { ResilientImage } from '../components/ResilientImage';
import { socialApi } from '../services/socialApi';
import { communityApi } from '../services/communityApi';
import { CommunityDialog } from './CommunityPostMenu';

const actions = {
  FOLLOW: ['followed you.', 'تابعك.'],
  POST_LIKE: ['liked your post.', 'أعجب بمنشورك.'],
  COMMENT: ['commented on your post.', 'علّق على منشورك.'],
  REPLY: ['replied to your comment.', 'ردّ على تعليقك.'],
  COMMENT_LIKE: ['liked your comment.', 'أعجب بتعليقك.'],
};
const reportStatus = { PENDING: ['Pending', 'قيد المراجعة'], RESOLVED: ['Resolved', 'تمت المعالجة'], DISMISSED: ['Dismissed', 'مرفوض'] };

export function CommunityNotifications() {
  const localizeStatic = useSourceCopy();
  const { authToken, navigateTo, openCommunityProfile, notify } = useApp();
  const [events, setEvents] = useState<SocialNotification[]>();
  const [reports, setReports] = useState<CommunityReport[]>([]);
  const [showReports, setShowReports] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const genericError = localizeStatic("Could not complete the action. Try again.", "تعذر إكمال الإجراء. حاول مجددًا.");

  useEffect(() => {
    if (!authToken) return;
    let active = true;
    setFailed(false);
    void socialApi.notifications(authToken).then(rows => { if (active) setEvents(rows); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [authToken, revision]);

  async function markRead(event?: SocialNotification) {
    if (!authToken || busy) return;
    setBusy(true);
    try {
      if (!event?.read) {
        await socialApi.markRead(authToken, event?.id);
        setEvents(rows => rows?.map(row => !event || row.id === event.id ? { ...row, read: true } : row));
      }
      if (event?.kind === 'FOLLOW' && event.actor) await openCommunityProfile(event.actor.id);
      else if (event?.postId) navigateTo('POST_DETAIL', { post: await communityApi.detail(authToken, event.postId), commentId: event.commentId });
    } catch {
      notify(genericError);
    } finally {
      setBusy(false);
    }
  }

  async function openReports() {
    if (!authToken || busy) return;
    setBusy(true);
    try {
      setReports(await socialApi.reports(authToken));
      setShowReports(true);
    } catch {
      notify(genericError);
    } finally {
      setBusy(false);
    }
  }

  return <section aria-label={localizeStatic("Social notifications", "الإشعارات الاجتماعية")} className="px-4">
    <div className="flex flex-wrap justify-end gap-2 py-2 text-sm text-purple-200">
      <button type="button" disabled={busy || !events?.some(row => !row.read)} onClick={() => void markRead()}
        className="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 disabled:opacity-40"><CheckCheck size={17} />{localizeStatic("Mark all as read", "قراءة الكل")}</button>
      <button type="button" disabled={busy} onClick={() => void openReports()} className="inline-flex min-h-11 items-center gap-2 rounded-lg px-2"><Flag size={16} />{localizeStatic("My reports", "بلاغاتي")}</button>
    </div>
    {failed ? <p role="alert" className="px-2 py-4">{genericError} <button type="button" className="min-h-11 underline" onClick={() => setRevision(value => value + 1)}>{localizeStatic("Retry", "إعادة المحاولة")}</button></p>
      : !events ? <p role="status" className="px-2 py-6 text-gray-400">{localizeStatic("Loading notifications…", "جارٍ التحميل…")}</p>
      : events.length === 0 ? <p className="px-2 py-10 text-center text-gray-400">{localizeStatic("No social notifications yet.", "لا توجد إشعارات بعد.")}</p>
      : <ul className="divide-y divide-white/5">{events.map(event => <li key={event.id}>
        <button type="button" disabled={busy} onClick={() => void markRead(event)} className="flex min-h-16 w-full items-center gap-3 rounded-lg px-2 py-3 text-start hover:bg-white/5">
          <ResilientImage kind="avatar" src={event.actor?.avatarUrl ?? ''} className="size-10 shrink-0 rounded-full object-cover" alt="" />
          <span className="min-w-0 flex-1 text-sm">{event.actor ? <><bdi className="font-semibold">{event.actor.name}</bdi>{' '}{localizeStatic(actions[event.kind][0], actions[event.kind][1])}</> : (localizeStatic("This activity is unavailable.", "هذا النشاط غير متاح."))}
            <RelativeEventTime timestamp={event.timestamp} className="block text-xs text-gray-400" />
          </span>
          {!event.read && <span aria-label={localizeStatic("Unread", "غير مقروء")} className="size-2 shrink-0 rounded-full bg-purple-400" />}
        </button>
      </li>)}</ul>}
    {showReports && <CommunityDialog title={localizeStatic("My reports", "بلاغاتي")} onClose={() => setShowReports(false)}>
      {reports.length === 0 ? <p className="text-sm text-gray-400">{localizeStatic("No reports submitted yet.", "لا توجد بلاغات بعد.")}</p>
        : <ul className="divide-y divide-white/10">{reports.map(report => <li key={report.id} className="flex justify-between gap-3 py-3 text-sm">
          <div>{report.targetType === 'COMMUNITY_POST' ? (localizeStatic("Post", "منشور")) : report.targetType === 'COMMUNITY_COMMENT' ? (localizeStatic("Comment", "تعليق")) : (localizeStatic("Account", "حساب"))}
            <RelativeEventTime timestamp={report.createdAt} className="block text-xs text-gray-400" /></div>
          <span className="text-purple-200">{reportStatus[report.status] ? localizeStatic(reportStatus[report.status][0], reportStatus[report.status][1]) : report.status}</span>
        </li>)}</ul>}
      <button type="button" className="mt-3 min-h-11 w-full rounded-xl border border-white/15" onClick={() => setShowReports(false)}>{localizeStatic("Close", "إغلاق")}</button>
    </CommunityDialog>}
  </section>;
}
