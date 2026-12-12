import React, { useState } from 'react';
import { ArrowLeft, Bell, CheckCheck, ChevronRight, LifeBuoy } from 'lucide-react';
import { motion } from 'motion/react';
import type { SystemNotification } from '@shared/tickets';
import { useSourceCopy } from '../../i18n/sourceCopy';
import { RelativeEventTime } from '../../components/RelativeEventTime';
import { CommunityNotifications } from '../CommunityNotifications';
import { SourceLabel } from '../SourceLabel';
import { formatTicketSubject, useTicketCopy } from '../ticketCopy';
import { usePresentation } from '../presentationModel';
import { useApp } from '../../app/AppContext';

export function NotificationsPage() {
  const localizeStatic = useSourceCopy();
  const ticketCopy = useTicketCopy();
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
      navigateTo('FEEDBACK', { tab: 'MY_TICKETS', ticketId: item.ticketId });
    } catch {
      notify(ticketCopy.genericError);
    } finally {
      setBusyId(null);
    }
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
              {systemNotifications.map(item => (
                <li key={item.id}>
                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => void handleOpenSystemNotification(item)}
                    className="w-full px-3 py-4 flex items-start gap-3 text-start rounded-xl hover:bg-white/5 active:bg-white/10 transition-colors"
                  >
                    <div className={`mt-0.5 size-10 shrink-0 rounded-2xl flex items-center justify-center ${
                      item.kind === 'TICKET_RESOLVED'
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : 'bg-purple-500/15 text-purple-300'
                    }`}>
                      <LifeBuoy className="size-5" />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className={`text-sm font-bold leading-snug ${item.read ? 'text-gray-300' : 'text-white'}`}>
                          {ticketCopy.systemNotificationTitles[item.kind]}
                        </h3>
                        <RelativeEventTime timestamp={item.timestamp} className="shrink-0 text-[11px] text-gray-400" />
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] font-semibold text-purple-200">
                          <bdi>{formatTicketSubject(item.ticketSubject, ticketCopy)}</bdi>
                        </span>
                        <span className="text-[11px] text-gray-500">{ticketCopy.tapToViewTicket}</span>
                      </div>
                      {item.preview && (
                        <p className="text-xs text-gray-400 line-clamp-2 break-words">
                          <bdi>{item.preview}</bdi>
                        </p>
                      )}
                    </div>
                    <div className="shrink-0 flex items-center gap-1.5 self-center">
                      {!item.read && (
                        <span aria-label={ticketCopy.unreadLabel} className="size-2 rounded-full bg-red-500 shadow-[0_0_10px_rgba(239,68,68,0.5)]" />
                      )}
                      <ChevronRight className="size-4 text-gray-500 rtl:rotate-180" />
                    </div>
                  </button>
                </li>
              ))}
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
