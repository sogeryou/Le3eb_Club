




















import React from 'react';
import { motion } from 'motion/react';
import { useSourceCopy } from '../../i18n/sourceCopy';
import { SourceLabel } from '../SourceLabel';
import { SettingsSubPage } from '../presentationPrimitives';
import { usePresentation } from '../presentationModel';

export function NotificationSettingsPage() {
  const localizeStatic = useSourceCopy();
  const {
    handleBack,
    unavailable,
    notificationSettings,
  } = usePresentation();
  return (
            <motion.div
              key="settings_notifications"
            >
              <SettingsSubPage title={localizeStatic("Notifications")} onBack={handleBack}>
                <div className="px-6 space-y-4">
                  {[
                    { key: 'message', label: 'Message Messages' },
                    { key: 'order', label: 'Order Messages' },
                    { key: 'system', label: 'System Messages' },
                    { key: 'post', label: 'Post Messages' }
                  ].map(({ key, label }) => (
                    <div key={key} className="w-full flex items-center justify-between p-6 bg-white/[0.02] border border-white/5 rounded-3xl">
                      <span className="font-bold text-gray-300"><SourceLabel text={label} /></span>
                      <button
                        onClick={unavailable}
                        className={`w-10 h-5 rounded-full relative transition-colors ${notificationSettings[key as keyof typeof notificationSettings] ? 'bg-purple-600' : 'bg-white/10'}`}
                      >
                        <motion.div
                          animate={{ x: notificationSettings[key as keyof typeof notificationSettings] ? 24 : 4 }}
                          className="absolute top-1 w-3 h-3 rounded-full bg-white"
                        />
                      </button>
                    </div>
                  ))}
                </div>
              </SettingsSubPage>
            </motion.div>
  );
}
