import { useNotificationPreferences } from '../stores/notificationPreferences';
import { useSourceCopy } from '../i18n/sourceCopy';
import { useEffect, useState } from 'react';
import type { SocialNotification } from '@shared/social';
import { useApp } from '../app/AppContext';
import { RelativeEventTime } from '../components/RelativeEventTime';
import { ResilientImage } from '../components/ResilientImage';
import { socialApi } from '../services/socialApi';
import { communityApi } from '../services/communityApi';
import { usePresentation } from './presentationModel';

const actions = {
  FOLLOW: ['followed you.', 'تابعك.'],
  POST_LIKE: ['liked your post.', 'أعجب بمنشورك.'],
  COMMENT: ['commented on your post.', 'علّق على منشورك.'],
  REPLY: ['replied to your comment.', 'ردّ على تعليقك.'],
  COMMENT_LIKE: ['liked your comment.', 'أعجب بتعليقك.'],
};

/** The Social tab of the notification center. "Mark all as read" lives in the page header. */
export function CommunityNotifications() {
  const localizeStatic = useSourceCopy();
  const { authToken, navigateTo, openCommunityProfile, notify } = useApp();
  const { setSocialUnread, socialMarkAllRead } = usePresentation();
  const [events, setEvents] = useState<SocialNotification[]>();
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

  const unread = Boolean(events?.some(row => !row.read));
  const preferences = useNotificationPreferences(authToken);
  useEffect(() => { setSocialUnread(unread); }, [unread, setSocialUnread]);
  useEffect(() => {
    socialMarkAllRead.current = () => markRead();
    return () => { socialMarkAllRead.current = null; };
  });

  return <section aria-label={localizeStatic("Social notifications", "الإشعارات الاجتماعية")}>
    {failed ? <p role="alert" className="px-4 py-4">{genericError} <button type="button" className="min-h-11 underline" onClick={() => setRevision(value => value + 1)}>{localizeStatic("Retry", "إعادة المحاولة")}</button></p>
      : !events ? <p role="status" className="px-4 py-8 text-center text-sm text-ink-2">{localizeStatic("Loading notifications…", "جارٍ التحميل…")}</p>
      : events.length === 0 ? <p className="px-[30px] py-14 text-center font-bold text-ink">{localizeStatic("No social notifications yet.", "لا توجد إشعارات بعد.")}</p>
      : <ul>{events.map((event, index) => <li key={event.id}>
        <button type="button" disabled={busy} onClick={() => void markRead(event)} className="flex min-h-16 w-full items-center gap-3 px-4 text-start hover:bg-surface-1 active:bg-surface-2 sm:px-6">
          <ResilientImage kind="avatar" src={event.actor?.avatarUrl ?? ''} className="size-11 shrink-0 rounded-full object-cover" alt="" />
          <span className={`flex min-h-16 min-w-0 flex-1 items-center gap-3 py-2.5 ${index ? 'border-t border-line' : ''}`}>
            <span className="min-w-0 flex-1 text-[15px] leading-snug">{event.actor ? <><bdi className="font-semibold">{event.actor.name}</bdi>{' '}{localizeStatic(actions[event.kind][0], actions[event.kind][1])}</> : (localizeStatic("This activity is unavailable.", "هذا النشاط غير متاح."))}
              <RelativeEventTime timestamp={event.timestamp} className="block text-[13px] text-ink-2" />
            </span>
            {!event.read && preferences.post && <span aria-label={localizeStatic("Unread", "غير مقروء")} className="size-2 shrink-0 rounded-full bg-red-500" />}
          </span>
        </button>
      </li>)}</ul>}
  </section>;
}
