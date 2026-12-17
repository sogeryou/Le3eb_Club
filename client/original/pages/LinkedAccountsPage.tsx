import React from 'react';
import { ChevronRight, Phone, Mail } from 'lucide-react';
import { motion } from 'motion/react';
import { SourceLabel } from '../SourceLabel';
import { useSourceCopy } from '../../i18n/sourceCopy';
import { FlatRows, SettingsSubPage, flatRowClass } from '../presentationPrimitives';
import { usePresentation } from '../presentationModel';

/** Small pill used as the trailing action of a row ("Bind" in brand purple, "Link" in neutral gray). */
const pillClass = 'inline-flex h-[34px] shrink-0 items-center rounded-full px-3.5 text-sm font-bold';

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
              <SettingsSubPage flush title={localizeStatic("Linked Accounts")} onBack={handleBack}>
                {/* Critical Bindings: Phone & Email */}
                <FlatRows className="mt-1.5">
                  {([
                    { id: 'PHONE', name: 'Phone Number', Icon: Phone, value: userProfile.phone },
                    { id: 'EMAIL', name: 'Email Address', Icon: Mail, value: userProfile.email },
                  ] as const).map(acc => (
                    <li key={acc.id}>
                      <button
                        type="button"
                        onClick={() => acc.value ? handleStartBind(acc.id as any, acc.value) : handleStartBind(acc.id as any)}
                        className={`${flatRowClass} active:bg-white/5`}
                      >
                        <acc.Icon aria-hidden="true" className="size-6 shrink-0" strokeWidth={1.8} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[15px] font-semibold text-white"><SourceLabel text={acc.name} /></span>
                          {acc.value
                            ? <bdi dir="ltr" className="block truncate text-[13.5px] text-gray-400 rtl:text-right">{acc.value}</bdi>
                            : acc.id === 'EMAIL' && <span className="block truncate text-[13.5px] text-gray-400"><SourceLabel text={"Not bound"} /></span>}
                        </span>
                        {acc.value ? (
                          <ChevronRight aria-hidden="true" className="size-[18px] shrink-0 text-gray-500 rtl:rotate-180" />
                        ) : (
                          <span className={`${pillClass} bg-purple-600 text-white`}><SourceLabel text={"Bind"} /></span>
                        )}
                      </button>
                    </li>
                  ))}
                </FlatRows>

                {/* Third Party Bindings */}
                <FlatRows className="mt-3.5">
                  {[
                    { name: 'Discord', color: 'bg-[#3f4ba6]', linked: userProfile.linkedAccounts.Discord },
                    { name: 'Google', color: 'bg-[#a6453f]', linked: userProfile.linkedAccounts.Google },
                    { name: 'Facebook', color: 'bg-[#3f61a6]', linked: userProfile.linkedAccounts.Facebook },
                    { name: 'Apple', color: 'bg-[#4d4d4d]', linked: userProfile.linkedAccounts.Apple },
                  ].map(acc => (
                    <li key={acc.name}>
                      <div className={flatRowClass}>
                        <span aria-hidden="true" className={`grid size-9 shrink-0 place-items-center rounded-[10px] text-[15px] font-bold text-white ${acc.color}`}>
                          {acc.name[0]}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-white" dir="ltr"><span className="block rtl:text-right">{acc.name}</span></span>
                        <button
                          type="button"
                          disabled={acc.linked}
                          className="-my-2 inline-flex min-h-11 shrink-0 items-center disabled:cursor-not-allowed"
                        >
                          <span className={`${pillClass} ${acc.linked ? 'bg-white/5 text-gray-500' : 'bg-white/10 text-white'}`}>
                            {acc.linked ? <SourceLabel text={"Linked"} /> : <SourceLabel text={"Link"} />}
                          </span>
                        </button>
                      </div>
                    </li>
                  ))}
                </FlatRows>
              </SettingsSubPage>
            </motion.div>
  );
}
