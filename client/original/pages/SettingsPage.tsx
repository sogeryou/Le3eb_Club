import React, { useEffect, useRef, useState } from 'react';
import { ChevronRight, LogOut } from 'lucide-react';
import { motion } from 'motion/react';
import { AccountDeletion } from '../../components/AccountDeletion';
import { accountDeletionCopy } from '../../components/accountDeletionCopy';
import { PageHeader } from '../../components/PageHeader';
import { useApp } from '../../app/AppContext';
import { greetingCopy } from '../../lib/greetingCopy';
import { businessApi } from '../../services/businessApi';
import { SourceLabel } from '../SourceLabel';
import { loginMethodsCopy } from '../loginMethodsCopy';
import { usePresentation } from '../presentationModel';
import { FlatRows, flatRowClass } from '../presentationPrimitives';

export function SettingsPage() {
  const [deleting, setDeleting] = useState(false);
  const { locale, authUser, authToken, notify } = useApp();
  const greetingLabels = greetingCopy(locale);
  // Whether companions may send this account a first greeting. Shown once the saved value is known.
  const [allowGreetings, setAllowGreetings] = useState<boolean>();
  const savingGreetings = useRef(false);
  useEffect(() => {
    if (!authToken || authUser?.role === 'ADMIN') return;
    let active = true;
    void businessApi.getGreetingSettings(authToken).then(value => { if (active) setAllowGreetings(value.allowGreetings); }).catch(() => {});
    return () => { active = false; };
  }, [authToken, authUser?.role]);
  async function toggleGreetings() {
    if (!authToken || allowGreetings === undefined || savingGreetings.current) return;
    const before = allowGreetings;
    savingGreetings.current = true;
    setAllowGreetings(!before);
    try { setAllowGreetings((await businessApi.updateGreetingSettings(authToken, !before)).allowGreetings); }
    catch { setAllowGreetings(before); notify(greetingLabels.saveFailed); }
    finally { savingGreetings.current = false; }
  }
  const {
    handleLogout,
    cacheSize,
    navigateTo,
    handleBack,
    t,
    setIsClearCacheConfirmOpen,
  } = usePresentation();
  if (deleting) return <AccountDeletion onBack={() => setDeleting(false)} />;
  const row = (label: React.ReactNode, onClick: () => void, detail?: React.ReactNode) => (
    <li>
      <button type="button" onClick={onClick} className={`${flatRowClass} w-full justify-between hover:bg-surface-1`}>
        <span className="min-w-0 text-[15px] font-semibold">{label}</span>
        <span className="flex shrink-0 items-center gap-2 text-ink-3">
          {detail !== undefined && <span className="text-sm">{detail}</span>}
          <ChevronRight className="size-[18px] rtl:rotate-180" aria-hidden="true" />
        </span>
      </button>
    </li>
  );
  const sectionLabel = (text: string) => (
    <h2 className="px-4 pb-1.5 pt-[18px] text-[13px] font-semibold text-ink-2"><SourceLabel text={text} /></h2>
  );
  return (
            <motion.div
              key="settings"
              className="min-h-[calc(100dvh-5rem)] bg-canvas pb-5"
            >
              <PageHeader title={t('settings')} onBack={handleBack} />
              {sectionLabel('Account')}
              <FlatRows>
                {row(<SourceLabel text={"Edit Profile"} />, () => navigateTo('SETTINGS_EDIT_PROFILE'))}
                {row(<SourceLabel text={authUser?.hasPassword ? 'Change Password' : 'Set Password'} />, () => navigateTo('SETTINGS_CHANGE_PASSWORD'))}
                {/* Administrators manage their sign-in elsewhere; the endpoints refuse them. */}
                {authUser?.role !== 'ADMIN' && row(loginMethodsCopy(locale).title, () => navigateTo('SETTINGS_LOGIN_METHODS'))}
              </FlatRows>
              {sectionLabel('General')}
              <FlatRows>
                {row(t('language'), () => navigateTo('SETTINGS_LANGUAGE'))}
                {row(<SourceLabel text={"Notifications"} />, () => navigateTo('SETTINGS_NOTIFICATIONS'))}
                {row(<SourceLabel text={"Clear Cache"} />, () => setIsClearCacheConfirmOpen(true), cacheSize)}
                {allowGreetings !== undefined && <li>
                  <div className={`${flatRowClass} justify-between`}>
                    <span className="min-w-0">
                      <span className="block text-[15px] font-semibold text-ink">{greetingLabels.allow}</span>
                      <span id="greeting-switch-hint" className="block text-[13px] text-ink-2">{greetingLabels.allowHint}</span>
                    </span>
                    <button type="button" role="switch" aria-checked={allowGreetings} aria-label={greetingLabels.allow} aria-describedby="greeting-switch-hint"
                      onClick={() => { void toggleGreetings(); }} className="-my-2 grid h-11 w-[50px] shrink-0 place-items-center">
                      <span className={`relative block h-[30px] w-[50px] rounded-full transition-colors ${allowGreetings ? 'bg-brand' : 'bg-surface-2'}`}>
                        <span className={`absolute start-[3px] top-[3px] size-6 rounded-full bg-white shadow transition-transform ${allowGreetings ? 'translate-x-5 rtl:-translate-x-5' : ''}`} />
                      </span>
                    </button>
                  </div>
                </li>}
              </FlatRows>
              {sectionLabel('About')}
              <FlatRows>
                {row(<SourceLabel text={"Privacy Policy"} />, () => navigateTo('SETTINGS_PRIVACY'))}
                {row(<SourceLabel text={"Terms of Service"} />, () => navigateTo('SETTINGS_TERMS'))}
                <li>
                  <div className={`${flatRowClass} justify-between`}>
                    <span className="text-[15px] font-semibold"><SourceLabel text={"Version"} /></span>
                    <span className="text-sm text-ink-3"><SourceLabel text={"v1.2.0 (MVP)"} /></span>
                  </div>
                </li>
              </FlatRows>
              <div className="space-y-2.5 px-4 pt-6">
                <button onClick={() => setDeleting(true)} className="min-h-12 w-full rounded-[14px] border border-red-500/40 px-4 font-bold text-red-400">{accountDeletionCopy(locale).title}</button>
                <button onClick={handleLogout} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-[14px] bg-red-500 px-4 font-bold text-white hover:bg-red-600 active:scale-[0.98] transition-all">
                  <LogOut className="size-5 rtl:rotate-180" aria-hidden="true" />
                  <span><SourceLabel text={"Logout Account"} /></span>
                </button>
              </div>
            </motion.div>
  );
}
