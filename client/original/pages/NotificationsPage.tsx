import { useState } from 'react';
import { CheckCheck } from 'lucide-react';
import { motion } from 'motion/react';
import type { SystemNotification } from '@shared/tickets';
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
import { useApp } from '../../app/AppContext';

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
    notifications,
    unavailable,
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
  } = usePresentation();
  const [busyId, setBusyId] = useState<string | null>(null);

  const hasUnreadSystem = systemNotifications.some(item => !item.read);

  const handleOpenSystemNotification = async (item: SystemNotification) => {
    if (busyId) return;
    setBusyId(item.id);
    try {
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
      } else if (isAgencyNotificationKind(item.kind)) {
        // Agency Center re-reads the entry when it opens, so a stale notification cannot show
        // a page the user has since lost access to.
        navigateTo('AGENCY_CENTER');
      }
    } catch {
      notify(ticketCopy.genericError);
    } finally {
      setBusyId(null);
    }
  };

  // One line under the title: the reason or the content for moderation results, the reply for tickets.
  const systemDetail = (item: SystemNotification) => {
    if (item.content) {
      const reason = item.kind === 'CONTENT_REMOVED' && item.content.reasonCode
        ? `${moderation.reasonLabel}: ${moderation.takedownReasons[item.content.reasonCode]}`
        : '';
      return [reason, item.content.excerpt].filter(Boolean).join(' · ');
    }
    return item.preview ?? '';
  };

  const tabUnread = {
    ORDER: notifications.some(n => n.type === 'ORDER' && n.unread),
    SOCIAL: socialUnread || notifications.some(n => n.type === 'SOCIAL' && n.unread),
    SYSTEM: hasUnreadSystem,
  };
  const orderNotifications = notifications.filter(n => n.type === 'ORDER');
  const emptyLine = 'px-7 py-14 text-center text-sm text-ink-2';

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
          options={(['ORDER', 'SOCIAL', 'SYSTEM'] as const).map(tab => ({ id: tab, label: notificationLabels[tab], unread: tabUnread[tab] }))} />
      </div>

      {notificationTab === 'SOCIAL' ? (
        <CommunityNotifications key={authToken ?? 'guest'} />
      ) : notificationTab === 'SYSTEM' ? (
        <section aria-label={ticketCopy.systemNotificationsLabel}>
          {systemNotificationsFailed ? (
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
          ) : systemNotifications.length === 0 ? (
            <p className={emptyLine}>{ticketCopy.systemNotificationsEmpty}</p>
          ) : (
            <ul className="divide-y divide-line">
              {systemNotifications.map(item => {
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
                            {ticketCopy.systemNotificationTitles[item.kind] ?? (isAgencyNotificationKind(item.kind) ? t('agency.notification.title') : '')}
                          </h3>
                          <RelativeEventTime timestamp={item.timestamp} className="shrink-0 text-xs text-ink-2" />
                        </div>
                        {detail && (
                          <p className="line-clamp-2 break-words text-[13.5px] text-ink-2">
                            <bdi>{detail}</bdi>
                          </p>
                        )}
                      </div>
                      {!item.read && (
                        <span aria-label={ticketCopy.unreadLabel} className="mt-1.5 size-2 shrink-0 rounded-full bg-red-500" />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ) : orderNotifications.length === 0 ? (
        <p className={emptyLine}>{localizeStatic("No notifications yet", "لا توجد إشعارات بعد")}</p>
      ) : (
        <ul className="divide-y divide-line">
          {orderNotifications.map(notif => (
            <li key={`notif-item-${notif.id}`}>
              <button type="button" onClick={() => unavailable()} className="flex min-h-16 w-full items-start gap-3 px-4 py-3 text-start hover:bg-surface-1 active:bg-surface-2 sm:px-6">
                <span className="min-w-0 flex-1 space-y-0.5">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="text-[15px] font-semibold text-ink">{notif.title}</span>
                    <span className="shrink-0 text-xs text-ink-2">{notif.time}</span>
                  </span>
                  <span className="block text-[13.5px] text-ink-2">{notif.content}</span>
                </span>
                {notif.unread && <span aria-hidden="true" className="mt-1.5 size-2 shrink-0 rounded-full bg-red-500" />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </motion.div>
  );
}
