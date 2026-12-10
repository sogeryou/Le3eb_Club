



import { CommunityNotifications } from '../CommunityNotifications';

import { RelativeEventTime } from '../../components/RelativeEventTime';

import { SourceLabel } from '../SourceLabel';











import React from 'react';
import { ArrowLeft, Bell, CheckCheck } from 'lucide-react';
import { motion } from 'motion/react';







import { usePresentation } from '../presentationModel';

export function NotificationsPage() {
  const {
    backLabel,
    authToken,
    handleBack,
    selectedLanguage,
    notifications,
    unavailable,
    notificationLabels,
    notificationTab,
    setNotificationTab,
    setIsMarkReadConfirmOpen,
  } = usePresentation();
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
                  <h1 className="text-xl font-bold"><SourceLabel text="Notifications" /></h1>
                </div>
                {notificationTab !== 'SOCIAL' && <button
                  onClick={() => setIsMarkReadConfirmOpen(true)}
                  className="p-2 text-gray-500 hover:text-purple-400 transition-colors"
                  title={selectedLanguage === 'Arabic' ? 'تحديد الكل كمقروء' : 'Mark all as read'}
                >
                  <CheckCheck className="w-6 h-6" />
                </button>}
              </div>

              {/* Tabs */}
              <div className="flex px-6 pt-6 border-b border-white/5">
                {(['ORDER', 'SOCIAL', 'SYSTEM'] as const).map((tab) => (
                  <button
                    key={`notif-tab-${tab}`}
                    onClick={() => setNotificationTab(tab)}
                    className={`flex-1 pb-4 text-xs font-black uppercase tracking-widest transition-all relative ${
                      notificationTab === tab ? 'text-white' : 'text-gray-600'
                    }`}
                  >
                    {notificationLabels[tab]}
                    {notifications.some(n => n.type === tab && n.unread) && (
                      <span className="absolute top-0 right-[20%] w-2 h-2 rounded-full bg-red-500 border border-[#0f071a]" />
                    )}
                    {notificationTab === tab && (
                      <motion.div
                        layoutId="activeTabNotif"
                        className="absolute bottom-0 left-1/4 right-1/4 h-0.5 bg-purple-500 rounded-full"
                      />
                    )}
                  </button>
                ))}
              </div>

              {/* List */}
              {notificationTab === 'SOCIAL' ? <CommunityNotifications key={authToken ?? 'guest'} /> : <div className="space-y-1">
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
                          {notif.type === 'SOCIAL'
                            ? <RelativeEventTime timestamp={notif.timestamp} language={selectedLanguage === 'Arabic' ? 'ar' : 'en'}
                                className="text-xs text-gray-400" />
                            : <span className="text-[10px] font-bold text-gray-600">{notif.time}</span>}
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
                    <p className="text-gray-500 font-bold uppercase tracking-widest text-xs">{selectedLanguage === 'Arabic' ? 'لا توجد إشعارات بعد' : 'No notifications yet'}</p>
                  </div>
                )}
              </div>}
            </motion.div>
  );
}
