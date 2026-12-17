import React, { useState } from 'react';
import { ChevronRight, LogOut } from 'lucide-react';
import { motion } from 'motion/react';
import { AccountDeletion } from '../../components/AccountDeletion';
import { accountDeletionCopy } from '../../components/accountDeletionCopy';
import { PageHeader } from '../../components/PageHeader';
import { useApp } from '../../app/AppContext';
import { useSourceCopy } from '../../i18n/sourceCopy';
import { MyReportsDialog } from '../MyReportsDialog';
import { SourceLabel } from '../SourceLabel';
import { usePresentation } from '../presentationModel';
import { FlatRows, flatRowClass } from '../presentationPrimitives';

export function SettingsPage() {
  const [deleting, setDeleting] = useState(false);
  const [showReports, setShowReports] = useState(false);
  const localizeStatic = useSourceCopy();
  const { locale, authUser } = useApp();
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
      <button type="button" onClick={onClick} className={`${flatRowClass} w-full justify-between hover:bg-white/5`}>
        <span className="min-w-0 text-[15px] font-semibold">{label}</span>
        <span className="flex shrink-0 items-center gap-2 text-gray-500">
          {detail !== undefined && <span className="text-sm">{detail}</span>}
          <ChevronRight className="size-[18px] rtl:rotate-180" aria-hidden="true" />
        </span>
      </button>
    </li>
  );
  const sectionLabel = (text: string) => (
    <h2 className="px-4 pb-1.5 pt-[18px] text-[13px] font-semibold text-gray-400"><SourceLabel text={text} /></h2>
  );
  return (
            <motion.div
              key="settings"
              className="min-h-[calc(100dvh-5rem)] bg-[#0f071a] pb-5"
            >
              <PageHeader title={t('settings')} onBack={handleBack} />
              {sectionLabel('Account')}
              <FlatRows>
                {row(<SourceLabel text={"Edit Profile"} />, () => navigateTo('SETTINGS_EDIT_PROFILE'))}
                {row(<SourceLabel text={authUser?.hasPassword ? 'Change Password' : 'Set Password'} />, () => navigateTo('SETTINGS_CHANGE_PASSWORD'))}
                {row(<SourceLabel text={"Linked Accounts"} />, () => navigateTo('SETTINGS_LINKED_ACCOUNTS'))}
              </FlatRows>
              {sectionLabel('General')}
              <FlatRows>
                {row(t('language'), () => navigateTo('SETTINGS_LANGUAGE'))}
                {row(<SourceLabel text={"Notifications"} />, () => navigateTo('SETTINGS_NOTIFICATIONS'))}
                {row(localizeStatic("My reports", "بلاغاتي"), () => setShowReports(true))}
                {row(<SourceLabel text={"Clear Cache"} />, () => setIsClearCacheConfirmOpen(true), cacheSize)}
              </FlatRows>
              {sectionLabel('About')}
              <FlatRows>
                {row(<SourceLabel text={"Privacy Policy"} />, () => navigateTo('SETTINGS_PRIVACY'))}
                {row(<SourceLabel text={"Terms of Service"} />, () => navigateTo('SETTINGS_TERMS'))}
                <li>
                  <div className={`${flatRowClass} justify-between`}>
                    <span className="text-[15px] font-semibold"><SourceLabel text={"Version"} /></span>
                    <span className="text-sm text-gray-500"><SourceLabel text={"v1.2.0 (MVP)"} /></span>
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
              {showReports && <MyReportsDialog onClose={() => setShowReports(false)} />}
            </motion.div>
  );
}
