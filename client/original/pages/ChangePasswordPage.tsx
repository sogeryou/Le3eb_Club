import { SourceLabel } from '../SourceLabel';
import { useSourceCopy } from '../../i18n/sourceCopy';

















import React from 'react';
import { Lock } from 'lucide-react';
import { motion } from 'motion/react';






import { SettingsSubPage } from '../presentationPrimitives';
import { usePresentation } from '../presentationModel';

export function ChangePasswordPage() {
  const localizeStatic = useSourceCopy();
  const {
    handleBack,
    handleUpdatePassword,
    passwordForm,
    setPasswordForm,
  } = usePresentation();
  return (
            <motion.div
              key="settings_change_password"
            >
              <SettingsSubPage title={localizeStatic("Change Password")} onBack={handleBack}>
                <div className="space-y-4 pt-4">
                  <div className="space-y-2">
                    <p className="text-[10px] font-black text-gray-500 uppercase tracking-[0.2em] px-2"><SourceLabel text={"Current Password"} /></p>
                    <div className="relative">
                      <Lock className="absolute left-5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-600" />
                      <input
                        type="password"
                        value={passwordForm.current}
                        onChange={(e) => setPasswordForm(prev => ({ ...prev, current: e.target.value }))}
                        placeholder="••••••••"
                        className="w-full p-5 pl-12 bg-white/5 border border-white/10 rounded-2xl text-white font-bold placeholder:text-gray-700 focus:border-purple-500/50 outline-none transition-all"
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <p className="text-[10px] font-black text-gray-500 uppercase tracking-[0.2em] px-2"><SourceLabel text={"New Password"} /></p>
                    <div className="relative">
                      <Lock className="absolute left-5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-600" />
                      <input
                        type="password"
                        value={passwordForm.new}
                        onChange={(e) => setPasswordForm(prev => ({ ...prev, new: e.target.value }))}
                        placeholder={localizeStatic("Min. 8 characters")}
                        className="w-full p-5 pl-12 bg-white/5 border border-white/10 rounded-2xl text-white font-bold placeholder:text-gray-700 focus:border-purple-500/50 outline-none transition-all"
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <p className="text-[10px] font-black text-gray-500 uppercase tracking-[0.2em] px-2"><SourceLabel text={"Confirm New Password"} /></p>
                    <div className="relative">
                      <Lock className="absolute left-5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-600" />
                      <input
                        type="password"
                        value={passwordForm.confirm}
                        onChange={(e) => setPasswordForm(prev => ({ ...prev, confirm: e.target.value }))}
                        placeholder={localizeStatic("Repeat new password")}
                        className="w-full p-5 pl-12 bg-white/5 border border-white/10 rounded-2xl text-white font-bold placeholder:text-gray-700 focus:border-purple-500/50 outline-none transition-all"
                      />
                    </div>
                  </div>
                  <button
                    onClick={handleUpdatePassword}
                    className="w-full py-5 bg-purple-600 rounded-2xl font-black text-white shadow-[0_0_40px_rgba(168,85,247,0.4)] active:scale-95 transition-all uppercase tracking-widest text-xs mt-8"
                  >
                    <SourceLabel text={"Update Password"} /></button>
                </div>
              </SettingsSubPage>
            </motion.div>
  );
}
