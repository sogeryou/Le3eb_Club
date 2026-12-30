import React, { useEffect } from 'react';
import { motion } from 'motion/react';
import type { NotificationCategory } from '@shared/notificationPreferences';
import { useApp } from '../../app/AppContext';
import { useSourceCopy } from '../../i18n/sourceCopy';
import { useNotificationPreferenceStore } from '../../stores/notificationPreferences';
import { SourceLabel } from '../SourceLabel';
import { FlatRows, SettingsSubPage, flatRowClass } from '../presentationPrimitives';
import { usePresentation } from '../presentationModel';

const switches: { key: NotificationCategory; label: string }[] = [
  { key: 'message', label: 'Message Messages' },
  { key: 'order', label: 'Order Messages' },
  { key: 'system', label: 'System Messages' },
  { key: 'post', label: 'Post Messages' },
];

export function NotificationSettingsPage() {
  const localizeStatic = useSourceCopy();
  const { handleBack } = usePresentation();
  const { authToken, notify } = useApp();
  const { preferences, saving, change } = useNotificationPreferenceStore();
  // Read the account's switches again on opening: another device may have changed them.
  useEffect(() => {
    if (!authToken) return;
    useNotificationPreferenceStore.setState({ token: null });
    useNotificationPreferenceStore.getState().load(authToken);
  }, [authToken]);
  async function toggle(key: NotificationCategory) {
    if (!authToken) return;
    const saved = await change(authToken, key, !preferences[key]);
    if (!saved) notify(localizeStatic("Could not save your changes. Try again.", "تعذر حفظ التغييرات. حاول مجددًا."));
  }
  return (
            <motion.div
              key="settings_notifications"
            >
              <SettingsSubPage flush title={localizeStatic("Notifications")} onBack={handleBack}>
                <FlatRows>
                  {switches.map(({ key, label }) => {
                    const on = preferences[key];
                    return (
                      <li key={key}>
                        <div className={`${flatRowClass} justify-between`}>
                          <span className="min-w-0 text-[15px] font-semibold text-ink"><SourceLabel text={label} /></span>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={on}
                            aria-busy={saving[key] || undefined}
                            aria-label={localizeStatic(label)}
                            onClick={() => { void toggle(key); }}
                            className="-my-2 grid h-11 w-[50px] shrink-0 place-items-center"
                          >
                            <span className={`relative block h-[30px] w-[50px] rounded-full transition-colors ${on ? 'bg-brand' : 'bg-surface-2'}`}>
                              <span className={`absolute start-[3px] top-[3px] size-6 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-5 rtl:-translate-x-5' : ''}`} />
                            </span>
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </FlatRows>
                <p className="px-4 pt-3 text-[13px] leading-relaxed text-ink-2">
                  {localizeStatic("Account security, bans, review results, refunds, withdrawals and support replies are always sent.",
                    "إشعارات أمان الحساب والحظر ونتائج المراجعة والاسترداد والسحب وردود الدعم تُرسل دائمًا.")}
                </p>
              </SettingsSubPage>
            </motion.div>
  );
}
