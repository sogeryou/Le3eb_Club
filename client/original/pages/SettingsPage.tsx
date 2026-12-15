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
    selectedLanguage,
    t,
    setIsClearCacheConfirmOpen,
  } = usePresentation();
  if (deleting) return <AccountDeletion onBack={() => setDeleting(false)} />;
  return (
            <motion.div
              key="settings"
              className="min-h-screen pb-20 bg-[#0f071a] p-6 space-y-8"
            >
              <div className="-mx-4 -mt-4">
                <PageHeader title={t('settings')} onBack={handleBack} />
              </div>
              <div className="space-y-8">
                <div className="space-y-4">
                  <p className="text-[10px] font-black text-gray-500 uppercase tracking-[0.2em] px-2"><SourceLabel text={"Account"} /></p>
                  <div className="space-y-1">
                    <button
                      onClick={() => navigateTo('SETTINGS_EDIT_PROFILE')}
                      className="w-full flex items-center justify-between p-5 hover:bg-white/5 rounded-2xl transition-all group"
                    >
                      <div className="flex items-center gap-3">
                        <span className="font-bold text-gray-300"><SourceLabel text={"Edit Profile"} /></span>
                      </div>
                      <ChevronRight className="w-4 h-4 text-gray-600 group-hover:translate-x-1 transition-transform" />
                    </button>
                    <button
                      onClick={() => navigateTo('SETTINGS_CHANGE_PASSWORD')}
                      className="w-full flex items-center justify-between p-5 hover:bg-white/5 rounded-2xl transition-all group"
                    >
                      <span className="font-bold text-gray-300">
                        <SourceLabel text={authUser?.hasPassword ? 'Change Password' : 'Set Password'} />
                      </span>
                      <ChevronRight className="w-4 h-4 text-gray-600 rtl:rotate-180 group-hover:translate-x-1 rtl:group-hover:-translate-x-1 transition-transform" />
                    </button>
                    <button
                      onClick={() => navigateTo('SETTINGS_LINKED_ACCOUNTS')}
                      className="w-full flex items-center justify-between p-5 hover:bg-white/5 rounded-2xl transition-all group"
                    >
                      <span className="font-bold text-gray-300"><SourceLabel text={"Linked Accounts"} /></span>
                      <ChevronRight className="w-4 h-4 text-gray-600 group-hover:translate-x-1 transition-transform" />
                    </button>
                  </div>
                </div>

                <div className="space-y-4">
                  <p className="text-[10px] font-black text-gray-500 uppercase tracking-[0.2em] px-2"><SourceLabel text={"General"} /></p>
                  <div className="space-y-1">
                    <button
                      onClick={() => navigateTo('SETTINGS_LANGUAGE')}
                      className="w-full flex items-center justify-between p-5 hover:bg-white/5 rounded-2xl transition-all group"
                    >
                      <span className="font-bold text-gray-300">{t('language')}</span>
                      <div className="flex items-center gap-2">
                        <ChevronRight className={`w-4 h-4 text-gray-600 transition-transform ${selectedLanguage === 'Arabic' ? 'group-hover:-translate-x-1' : 'group-hover:translate-x-1'}`} />
                      </div>
                    </button>
                    <button
                      onClick={() => navigateTo('SETTINGS_NOTIFICATIONS')}
                      className="w-full flex items-center justify-between p-5 hover:bg-white/5 rounded-2xl transition-all group"
                    >
                      <span className="font-bold text-gray-300"><SourceLabel text={"Notifications"} /></span>
                      <ChevronRight className="w-4 h-4 text-gray-600 group-hover:translate-x-1 transition-transform" />
                    </button>
                    <button
                      onClick={() => setShowReports(true)}
                      className="w-full flex items-center justify-between p-5 hover:bg-white/5 rounded-2xl transition-all group"
                    >
                      <span className="font-bold text-gray-300">{localizeStatic("My reports", "بلاغاتي")}</span>
                      <ChevronRight className="w-4 h-4 text-gray-600 group-hover:translate-x-1 transition-transform" />
                    </button>
                    <button
                      onClick={() => setIsClearCacheConfirmOpen(true)}
                      className="w-full flex items-center justify-between p-5 hover:bg-white/5 rounded-2xl transition-all group"
                    >
                      <span className="font-bold text-gray-300"><SourceLabel text={"Clear Cache"} /></span>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-bold text-gray-600">{cacheSize}</span>
                        <ChevronRight className="w-4 h-4 text-gray-600 group-hover:translate-x-1 transition-transform" />
                      </div>
                    </button>
                  </div>
                </div>

                <div className="space-y-4">
                  <p className="text-[10px] font-black text-gray-500 uppercase tracking-[0.2em] px-2"><SourceLabel text={"About"} /></p>
                  <div className="space-y-1">
                    <button
                      onClick={() => { window.location.href = '/privacy'; }}
                      className="w-full flex items-center justify-between p-5 hover:bg-white/5 rounded-2xl transition-all group"
                    >
                      <span className="font-bold text-gray-300"><SourceLabel text={"Privacy Policy"} /></span>
                      <ChevronRight className="w-4 h-4 text-gray-600 group-hover:translate-x-1 transition-transform" />
                    </button>
                    <button
                      onClick={() => { window.location.href = '/terms'; }}
                      className="w-full flex items-center justify-between p-5 hover:bg-white/5 rounded-2xl transition-all group"
                    >
                      <span className="font-bold text-gray-300"><SourceLabel text={"Terms of Service"} /></span>
                      <ChevronRight className="w-4 h-4 text-gray-600 group-hover:translate-x-1 transition-transform" />
                    </button>
                    <div className="w-full flex items-center justify-between p-5">
                      <span className="font-bold text-gray-300"><SourceLabel text={"Version"} /></span>
                      <span className="text-[10px] font-bold text-gray-600"><SourceLabel text={"v1.2.0 (MVP)"} /></span>
                    </div>
                  </div>
                </div>

                <div className="pt-8">
                  <button onClick={() => setDeleting(true)} className="w-full min-h-11 mb-4 p-4 rounded-xl border border-red-500/30 text-red-300">{accountDeletionCopy(locale).title}</button>
                  <button onClick={handleLogout} className="w-full flex items-center justify-center gap-2 p-5 bg-red-500/10 rounded-2xl border border-red-500/20 text-red-400 font-bold hover:bg-red-500/20 active:scale-[0.98] transition-all">
                    <LogOut className="w-5 h-5" />
                    <span><SourceLabel text={"Logout Account"} /></span>
                  </button>
                </div>
              </div>
              {showReports && <MyReportsDialog onClose={() => setShowReports(false)} />}
            </motion.div>
  );
}
