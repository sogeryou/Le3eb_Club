import { useNotificationPreferences } from '../../stores/notificationPreferences';
import { inboxNotificationMuted } from '@shared/notificationPreferences';
import { useState } from 'react';
import { CheckCheck } from 'lucide-react';
import { motion } from 'motion/react';
import type { InboxNotification, SystemFeedItem } from '@shared/tickets';
import { isAgencyNotificationKind } from '@shared/agency';
import { useI18n } from '../../i18n/I18nProvider';
import { useSourceCopy } from '../../i18n/sourceCopy';
import { RelativeEventTime } from '../../components/RelativeEventTime';
import { PageHeader } from '../../components/PageHeader';
import { EqualTabs } from '../../components/SectionNavigation';
import { CommunityNotifications } from '../CommunityNotifications';
import { SourceLabel } from '../SourceLabel';
import { useTicketCopy } from '../ticketCopy';
import { useModerationCopy } from '../moderationCopy';
import { communityApi } from '../../services/communityApi';
import { usePresentation } from '../presentationModel';
import { agencyApi, agencyErrorStatus } from '../../services/agencyApi';
import { useReviewTabRequest } from '../agency/agencyState';
import type { AgencyMessageKey } from '../../i18n/agencyMessages';
import {
  agencyNoticeTarget, isPlayerNoticeKind, playerResultTarget, playerSubmittedTarget, type NoticeTarget,
} from '../notifications/systemNotice';
import { useApp } from '../../app/AppContext';

/** 401/403/404 on the fresh read mean the notice no longer applies to this reader. */
const lostAccess = (error: unknown) => [401, 403, 404].includes(agencyErrorStatus(error));

async function noticeTarget(token: string, item: SystemFeedItem): Promise<NoticeTarget> {
  try {
    if (item.kind === 'PLAYER_APPLICATION_APPROVED' || item.kind === 'PLAYER_APPLICATION_REJECTED') {
      const applicationId = item.playerApplication?.applicationId;
      if (!applicationId) return { kind: 'noAccess' };
      return playerResultTarget(await agencyApi.playerApplicationDetail(token, applicationId));
    }
    const entry = await agencyApi.entry(token);
    return item.kind === 'PLAYER_APPLICATION_SUBMITTED' ? playerSubmittedTarget(item, entry) : agencyNoticeTarget(item, entry);
  } catch (error) {
    if (lostAccess(error)) return { kind: 'noAccess' };
    throw error;
  }
}

export function NotificationsPage() {
  const localizeStatic = useSourceCopy();
  const ticketCopy = useTicketCopy();
  const moderation = useModerationCopy();
  const { notify } = useApp();
  const { t } = useI18n();
  const {
    authToken,
    handleBack,
    navigateTo,
    notificationLabels,
    notificationTab,
    setNotificationTab,
    setIsMarkReadConfirmOpen,
    systemNotifications,
    systemNotificationsLoading,
    systemNotificationsFailed,
    reloadSystemNotifications,
    markSystemNotificationsRead,
    socialUnread,
    setSelectedOrder,
  } = usePresentation();
  const [busyId, setBusyId] = useState<string | null>(null);

  // One inbox feeds two tabs: order events on Order, ticket and moderation results on System.
  type OrderNotification = Extract<InboxNotification, { kind: 'ORDER_CHANGED' }>;
  const orderRows = systemNotifications.filter((item): item is OrderNotification => item.kind === 'ORDER_CHANGED');
  const systemRows = systemNotifications.filter((item): item is SystemFeedItem => item.kind !== 'ORDER_CHANGED');
  const hasUnreadSystem = systemRows.some(item => !item.read);
  const preferences = useNotificationPreferences(authToken);

  const handleOpenOrderNotification = async (item: OrderNotification) => {
    if (busyId) return;
    setBusyId(item.id);
    try {
      if (!item.read) await markSystemNotificationsRead(item.id);
    } catch {
      // Opening the order matters more than the dot; it clears on the next visit.
    } finally {
      setBusyId(null);
    }
    // The order page loads the order by id and says so if it is no longer visible to this account.
    setSelectedOrder({ id: item.orderId, epalId: '', serviceName: '', status: 'PENDING', price: 0, timestamp: item.timestamp });
    navigateTo('ORDER_DETAIL');
  };

  const handleOpenSystemNotification = async (item: SystemFeedItem) => {
    if (busyId) return;
    setBusyId(item.id);
    try {
      if (authToken && (isAgencyNotificationKind(item.kind) || isPlayerNoticeKind(item.kind))) {
        // The notice may be old: read the current state now and follow it only if it still applies.
        // The server stops listing a notice once it no longer applies, so marking it read may then
        // fail; that must not hide the answer.
        const target = await noticeTarget(authToken, item);
        if (!item.read) await markSystemNotificationsRead(item.id).catch(() => undefined);
        if (target.kind === 'noAccess') {
          notify(t('agency.notice.noAccess'));
          reloadSystemNotifications();
        } else {
          useReviewTabRequest.getState().request(target.reviewTab ?? null);
          navigateTo(target.view);
        }
        return;
      }
      if (!item.read) {
        await markSystemNotificationsRead(item.id);
      }
      if (item.content && authToken) {
        // Removal and appeal results open the author's own content, where they can appeal.
        const { postId, targetType, targetId } = item.content;
        navigateTo('POST_DETAIL', {
          post: await communityApi.detail(authToken, postId),
          ...(targetType === 'COMMUNITY_COMMENT' ? { commentId: targetId } : {}),
        });
      } else if (item.ticketId) {
        navigateTo('FEEDBACK', { tab: 'MY_TICKETS', ticketId: item.ticketId });
      } else if (item.kind === 'PLAYER_VOICE_REMOVED') {
        // The player's own games, where a new greeting can be recorded and sent for review.
        navigateTo('PLAYER_SERVICES');
      }
    } catch {
      notify(ticketCopy.genericError);
    } finally {
      setBusyId(null);
    }
  };

  // One line under the title: the reason or the content for moderation results, the reply for tickets.
  const systemDetail = (item: SystemFeedItem) => {
    if (item.content) {
      const reason = item.kind === 'CONTENT_REMOVED' && item.content.reasonCode
        ? `${moderation.reasonLabel}: ${moderation.takedownReasons[item.content.reasonCode]}`
        : '';
      return [reason, item.content.excerpt].filter(Boolean).join(' · ');
    }
    if (item.agency?.agencyName) return item.agency.agencyName;
    return item.preview ?? '';
  };

  const systemTitle = (item: SystemFeedItem) => {
    if (isAgencyNotificationKind(item.kind) || isPlayerNoticeKind(item.kind)) {
      return t(`agency.notice.${item.kind}` as AgencyMessageKey);
    }
    return ticketCopy.systemNotificationTitles[item.kind] ?? '';
  };

  const tabUnread = {
    ORDER: orderRows.some(item => !item.read),
    SOCIAL: socialUnread,
    SYSTEM: hasUnreadSystem,
  };
  // A switched-off category keeps its rows and shows no dot, on the tab or on the row.
  const dotted = (item: InboxNotification) => !item.read && !inboxNotificationMuted(preferences, item);
  const tabDot = {
    ORDER: orderRows.some(dotted),
    SOCIAL: socialUnread && preferences.post,
    SYSTEM: systemRows.some(dotted),
  };
  const emptyLine = 'px-[30px] py-14 text-center font-bold text-ink';
  // Failed and first-load states are shared by the Order and System tabs, which read the same inbox.
  const inboxState = systemNotificationsFailed ? (
    <div role="alert" className="space-y-2 px-4 py-6 text-center text-sm text-ink-2">
      <p>{ticketCopy.genericError}</p>
      <button
        type="button"
        onClick={reloadSystemNotifications}
        className="min-h-11 rounded-xl bg-surface-2 px-4 font-semibold text-brand-ink hover:bg-surface-3"
      >
        {ticketCopy.retry}
      </button>
    </div>
  ) : systemNotificationsLoading && systemNotifications.length === 0 ? (
    <p role="status" className="px-4 py-8 text-center text-sm text-ink-2">
      {ticketCopy.systemNotificationsLoading}
    </p>
  ) : null;

  return (
    <motion.div
      key="notifications"
      className="mx-auto min-h-screen max-w-2xl bg-canvas pb-20"
    >
      <div className="sticky top-0 z-50 bg-canvas/95 backdrop-blur-md">
        <PageHeader title={<SourceLabel text={"Notifications"} />} onBack={handleBack} end={
          <button
            type="button"
            disabled={!tabUnread[notificationTab]}
            onClick={() => setIsMarkReadConfirmOpen(true)}
            className="grid size-11 place-items-center rounded-full hover:bg-surface-2 disabled:opacity-40"
            title={ticketCopy.markAllRead}
            aria-label={ticketCopy.markAllRead}
          >
            <CheckCheck aria-hidden="true" className="size-6" />
          </button>
        } />
        <EqualTabs label={localizeStatic("Notifications")} selected={notificationTab} onSelect={setNotificationTab}
          options={(['ORDER', 'SOCIAL', 'SYSTEM'] as const).map(tab => ({ id: tab, label: notificationLabels[tab], unread: tabDot[tab] }))} />
      </div>

      {notificationTab === 'SOCIAL' ? (
        <CommunityNotifications key={authToken ?? 'guest'} />
      ) : notificationTab === 'SYSTEM' ? (
        <section aria-label={ticketCopy.systemNotificationsLabel}>
          {inboxState ?? (systemRows.length === 0 ? (
            <p className={emptyLine}>{ticketCopy.systemNotificationsEmpty}</p>
          ) : (
            <ul className="divide-y divide-line">
              {systemRows.map(item => {
                const detail = systemDetail(item);
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void handleOpenSystemNotification(item)}
                      className="flex min-h-16 w-full items-start gap-3 px-4 py-3 text-start transition-colors hover:bg-surface-1 active:bg-surface-2 sm:px-6"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-baseline justify-between gap-2">
                          <h3 className="text-[15px] font-semibold leading-snug text-ink">
                            {systemTitle(item)}
                          </h3>
                          <RelativeEventTime timestamp={item.timestamp} className="shrink-0 text-xs text-ink-2" />
                        </div>
                        {detail && (
                          <p className="line-clamp-2 break-words text-[13.5px] text-ink-2">
                            <bdi>{detail}</bdi>
                          </p>
                        )}
                      </div>
                      {dotted(item) && (
                        <span aria-label={ticketCopy.unreadLabel} className="mt-1.5 size-2 shrink-0 rounded-full bg-red-500" />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          ))}
        </section>
      ) : (
        <section aria-label={ticketCopy.orderNotificationsLabel}>
          {inboxState ?? (orderRows.length === 0 ? (
            <p className={emptyLine}>{ticketCopy.orderNotificationsEmpty}</p>
          ) : (
            <ul className="divide-y divide-line">
              {orderRows.map(item => (
                <li key={item.id}>
                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => void handleOpenOrderNotification(item)}
                    className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-start transition-colors hover:bg-surface-1 active:bg-surface-2 sm:px-6"
                  >
                    <span className="flex min-w-0 flex-1 items-baseline justify-between gap-2">
                      <span className="min-w-0 truncate text-[15px] font-semibold leading-snug text-ink">
                        {ticketCopy.orderNotificationTitles[item.orderEvent]}
                      </span>
                      <RelativeEventTime timestamp={item.timestamp} className="shrink-0 text-xs text-ink-2" />
                    </span>
                    {dotted(item) && (
                      <span aria-label={ticketCopy.unreadLabel} className="size-2 shrink-0 rounded-full bg-red-500" />
                    )}
                  </button>
                </li>
              ))}
            </ul>
          ))}
        </section>
      )}
    </motion.div>
  );
}
