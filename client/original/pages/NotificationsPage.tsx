import React, { useState } from 'react';
import { ArrowLeft, Bell, CheckCheck } from 'lucide-react';
import { motion } from 'motion/react';
import type { SystemNotification } from '@shared/tickets';
import { useSourceCopy } from '../../i18n/sourceCopy';
import { RelativeEventTime } from '../../components/RelativeEventTime';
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
  const {
    backLabel,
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

  return (
    <motion.div
      key="notifications"
      className="min-h-screen pb-20 bg-[#0f071a]"
    >
      {/* Header */}
      <div className="sticky top-0 z-50 bg-[#0f071a]/80 backdrop-blur-md px-6 py-4 flex items-center justify-between border-b border-white/5">
        <div className="flex items-center gap-4">
          <button aria-label={backLabel} onClick={handleBack} className="inline-grid min-h-11 min-w-11 shrink-0 place-items-center p-2 hover:bg-white/10 rounded-full transition-colors">
            <ArrowLeft className="w-6 h-6 rtl:rotate-180" />
          </button>
          <h1 className="text-xl font-bold"><SourceLabel text={"Notifications"} /></h1>
        </div>
        {notificationTab !== 'SOCIAL' && (
          <button
            type="button"
            disabled={notificationTab === 'SYSTEM' && !hasUnreadSystem}
            onClick={() => setIsMarkReadConfirmOpen(true)}
            className="p-2 text-gray-500 hover:text-purple-400 transition-colors disabled:opacity-40"
            title={ticketCopy.markAllRead}
            aria-label={ticketCopy.markAllRead}
          >
            <CheckCheck className="w-6 h-6" />
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex px-6 pt-6 border-b border-white/5">
        {(['ORDER', 'SOCIAL', 'SYSTEM'] as const).map((tab) => {
          const hasUnread = tab === 'SYSTEM'
            ? hasUnreadSystem
            : notifications.some(n => n.type === tab && n.unread);
          return (
            <button
              key={`notif-tab-${tab}`}
              type="button"
              onClick={() => setNotificationTab(tab)}
              className={`flex-1 pb-4 text-xs font-black uppercase tracking-widest relative ${
                notificationTab === tab ? 'text-white' : 'text-gray-500'
              }`}
            >
              {notificationLabels[tab]}
              {hasUnread && (
                <span className="absolute top-0 end-[20%] w-2 h-2 rounded-full bg-red-500 border border-[#0f071a]" />
              )}
              {notificationTab === tab && (
                <div className="absolute bottom-0 left-1/4 right-1/4 h-0.5 bg-purple-500 rounded-full" />
              )}
            </button>
          );
        })}
      </div>

      {/* List */}
      {notificationTab === 'SOCIAL' ? (
        <CommunityNotifications key={authToken ?? 'guest'} />
      ) : notificationTab === 'SYSTEM' ? (
        <section aria-label={ticketCopy.systemNotificationsLabel} className="px-4 py-3">
          {systemNotificationsFailed ? (
            <div role="alert" className="px-2 py-6 text-center text-sm text-gray-300 space-y-2">
              <p>{ticketCopy.genericError}</p>
              <button
                type="button"
                onClick={reloadSystemNotifications}
                className="min-h-11 px-4 rounded-xl bg-white/10 text-purple-200 font-semibold hover:bg-white/15"
              >
                {ticketCopy.retry}
              </button>
            </div>
          ) : systemNotificationsLoading && systemNotifications.length === 0 ? (
            <p role="status" className="px-2 py-8 text-center text-sm text-gray-400">
              {ticketCopy.systemNotificationsLoading}
            </p>
          ) : systemNotifications.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-center space-y-4">
              <div className="w-16 h-16 bg-white/5 rounded-full flex items-center justify-center">
                <Bell className="w-8 h-8 text-gray-600" />
              </div>
              <p className="text-gray-500 font-bold text-xs">{ticketCopy.systemNotificationsEmpty}</p>
            </div>
          ) : (
            <ul className="divide-y divide-white/5">
              {systemNotifications.map(item => {
                const detail = systemDetail(item);
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void handleOpenSystemNotification(item)}
                      className="w-full px-2 py-4 flex items-start gap-3 text-start hover:bg-white/5 active:bg-white/10 transition-colors"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className={`text-sm font-bold leading-snug ${item.read ? 'text-gray-300' : 'text-white'}`}>
                            {ticketCopy.systemNotificationTitles[item.kind]}
                          </h3>
                          <RelativeEventTime timestamp={item.timestamp} className="shrink-0 text-[11px] text-gray-400" />
                        </div>
                        {detail && (
                          <p className="text-xs text-gray-400 line-clamp-2 break-words">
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
      ) : (
        <div className="space-y-1">
          {notifications
            .filter(n => n.type === notificationTab)
            .map((notif) => (
              <div
                key={`notif-item-${notif.id}`}
                onClick={() => unavailable()}
                className="px-6 py-5 relative transition-all active:bg-white/5 cursor-pointer flex gap-4"
              >
                <div className="flex-1 space-y-1">
                  <div className="flex items-center justify-between">
                    <h3 className={`font-bold transition-colors ${notif.unread ? 'text-white' : 'text-gray-400'}`}>{notif.title}</h3>
                    <span className="text-[10px] font-bold text-gray-600">{notif.time}</span>
                  </div>
                  <p className="text-xs leading-relaxed text-gray-500">{notif.content}</p>
                </div>
                {notif.unread && (
                  <div className="shrink-0 flex items-center">
                    <div className="w-2 h-2 rounded-full bg-red-500 shadow-[0_0_10px_rgba(239,68,68,0.5)]" />
                  </div>
                )}
              </div>
            ))}
          {notifications.filter(n => n.type === notificationTab).length === 0 && (
            <div className="flex flex-col items-center justify-center py-20 text-center space-y-4">
              <div className="w-16 h-16 bg-white/5 rounded-full flex items-center justify-center">
                <Bell className="w-8 h-8 text-gray-600" />
              </div>
              <p className="text-gray-500 font-bold uppercase tracking-widest text-xs">{localizeStatic("No notifications yet", "لا توجد إشعارات بعد")}</p>
            </div>
          )}
        </div>
      )}
    </motion.div>
  );
}
