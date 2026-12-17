




















import React from 'react';
import { motion } from 'motion/react';
import { useSourceCopy } from '../../i18n/sourceCopy';
import { SourceLabel } from '../SourceLabel';
import { FlatRows, SettingsSubPage, flatRowClass } from '../presentationPrimitives';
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
              <SettingsSubPage flush title={localizeStatic("Notifications")} onBack={handleBack}>
                <FlatRows>
                  {[
                    { key: 'message', label: 'Message Messages' },
                    { key: 'order', label: 'Order Messages' },
                    { key: 'system', label: 'System Messages' },
                    { key: 'post', label: 'Post Messages' }
                  ].map(({ key, label }) => {
                    const on = notificationSettings[key as keyof typeof notificationSettings];
                    return (
                      <li key={key}>
                        <div className={`${flatRowClass} justify-between`}>
                          <span className="min-w-0 text-[15px] font-semibold text-white"><SourceLabel text={label} /></span>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={on}
                            aria-label={localizeStatic(label)}
                            onClick={unavailable}
                            className="-my-2 grid h-11 w-[50px] shrink-0 place-items-center"
                          >
                            <span className={`relative block h-[30px] w-[50px] rounded-full transition-colors ${on ? 'bg-purple-600' : 'bg-white/10'}`}>
                              <span className={`absolute start-[3px] top-[3px] size-6 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-5 rtl:-translate-x-5' : ''}`} />
                            </span>
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </FlatRows>
              </SettingsSubPage>
            </motion.div>
  );
}
