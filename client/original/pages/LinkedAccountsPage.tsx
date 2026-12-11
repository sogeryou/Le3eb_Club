import { SourceLabel } from '../SourceLabel';
import { useSourceCopy } from '../../i18n/sourceCopy';

















import React from 'react';
import { MessageSquare, ChevronRight, Smartphone, Phone, Mail, Globe } from 'lucide-react';
import { motion } from 'motion/react';






import { SettingsSubPage } from '../presentationPrimitives';
import { usePresentation } from '../presentationModel';

export function LinkedAccountsPage() {
  const localizeStatic = useSourceCopy();
  const {
    handleBack,
    userProfile,
    handleStartBind,
  } = usePresentation();
  return (
            <motion.div
              key="settings_linked_accounts"
            >
              <SettingsSubPage title={localizeStatic("Linked Accounts")} onBack={handleBack}>
                <div className="space-y-2 pt-4">
                  {/* Critical Bindings: Phone & Email */}
                  <div className="space-y-2">
                    {[
                      { id: 'PHONE', name: 'Phone Number', icon: <Phone className="w-5 h-5 text-purple-400" />, value: userProfile.phone },
                      { id: 'EMAIL', name: 'Email Address', icon: <Mail className="w-5 h-5 text-blue-400" />, value: userProfile.email },
                    ].map(acc => (
                      <div
                        key={acc.id}
                        onClick={() => acc.value ? handleStartBind(acc.id as any, acc.value) : handleStartBind(acc.id as any)}
                        className="p-5 bg-white/5 border border-white/10 rounded-2xl flex items-center justify-between cursor-pointer hover:bg-white/10 transition-all group"
                      >
                        <div className="flex items-center gap-4">
                          <div className="w-10 h-10 rounded-xl bg-white/5 flex items-center justify-center border border-white/10 group-hover:border-purple-500/50 transition-all">
                            {acc.icon}
                          </div>
                          <div>
                            <p className="font-bold text-white text-sm">{acc.name}</p>
                            <p className="text-[11px] font-bold text-gray-500 mt-0.5">
                              {acc.value || (acc.id === 'EMAIL' ? 'Not bound' : '')}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          {acc.value ? (
                            <ChevronRight className="w-5 h-5 text-gray-700 group-hover:translate-x-1 transition-transform" />
                          ) : (
                            <button
                              className="px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest bg-purple-600 text-white shadow-lg shadow-purple-600/20 hover:scale-105 active:scale-95 transition-all"
                            >
                              <SourceLabel text={"Bind"} /></button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Third Party Bindings */}
                  <div className="space-y-2">
                    {[
                      { name: 'Discord', icon: <MessageSquare className="w-5 h-5" />, color: 'bg-[#5865F2]', linked: userProfile.linkedAccounts.Discord, username: '' },
                      { name: 'Google', icon: <Globe className="w-5 h-5" />, color: 'bg-[#DB4437]', linked: userProfile.linkedAccounts.Google },
                      { name: 'Facebook', icon: <Globe className="w-5 h-5" />, color: 'bg-[#4267B2]', linked: userProfile.linkedAccounts.Facebook },
                      { name: 'Apple', icon: <Smartphone className="w-5 h-5" />, color: 'bg-white text-black text-black', linked: userProfile.linkedAccounts.Apple },
                    ].map(acc => (
                      <div key={acc.name} className="p-5 bg-white/5 border border-white/10 rounded-2xl flex items-center justify-between">
                        <div className="flex items-center gap-4">
                          <div className={`w-10 h-10 rounded-xl ${acc.color} flex items-center justify-center shadow-lg transition-transform group-hover:scale-110`}>
                            {acc.icon}
                          </div>
                          <div>
                            <p className="font-bold text-white text-sm">{acc.name}</p>
                            {acc.linked && <p className="text-[10px] font-bold text-gray-500 mt-0.5">{acc.username || 'Linked'}</p>}
                          </div>
                        </div>
                        <button
                          disabled={acc.linked}
                          className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${
                            acc.linked ? 'bg-white/5 text-gray-700 border border-white/10 cursor-not-allowed' : 'bg-purple-600 text-white shadow-lg'
                          }`}
                        >
                          {acc.linked ? <SourceLabel text={"Linked"} /> : <SourceLabel text={"Link"} />}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </SettingsSubPage>
            </motion.div>
  );
}
