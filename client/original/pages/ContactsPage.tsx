import { useI18n } from '../../i18n/I18nProvider';
import { SourceLabel } from '../SourceLabel';










import { ResilientImage } from '../../components/ResilientImage';







import React from 'react';
import { ArrowLeft, Users } from 'lucide-react';
import { motion } from 'motion/react';







import { usePresentation } from '../presentationModel';

export function ContactsPage() {
  const { t } = useI18n();
  const {
    backLabel,
    contactsTab,
    setContactsTab,
    followedEPals,
    followersOfMe,
    mutualFollowers,
    handleBack,
    openCommunityProfile,
    profilesForContacts,
  } = usePresentation();
  return (
            <motion.div
              key="contacts"
              className="min-h-screen pb-20 pt-6 px-6 space-y-6"
            >
              <div className="flex items-center gap-4">
                <button aria-label={backLabel} onClick={handleBack} className="inline-grid min-h-11 min-w-11 shrink-0 place-items-center p-2 bg-white/5 rounded-xl border border-white/10">
                  <ArrowLeft className="w-5 h-5 rtl:rotate-180" />
                </button>
                <h1 className="text-xl font-bold"><SourceLabel text={"Contacts"} /></h1>
              </div>

              {/* Contacts Tabs */}
              <div className="flex items-center border-b border-white/5">
                {[
                  { id: 'FRIENDS', label: 'Friends' },
                  { id: 'FOLLOWING', label: 'Following' },
                  { id: 'FOLLOWERS', label: 'Followers' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setContactsTab(tab.id as any)}
                    className={`flex-1 text-center pb-3 text-sm font-bold transition-all relative ${
                      contactsTab === tab.id ? 'text-purple-400' : 'text-gray-500'
                    }`}
                  >
                    <SourceLabel text={tab.label} />
                    {contactsTab === tab.id && (
                      <motion.div
                        layoutId="contactsTabUnderline"
                        className="absolute bottom-0 left-0 right-0 h-0.5 bg-purple-500"
                      />
                    )}
                  </button>
                ))}
              </div>

                  <div className="grid grid-cols-2 gap-x-4 gap-y-6">
                    {(() => {
                      const filteredList = contactsTab === 'FRIENDS'
                        ? mutualFollowers
                        : contactsTab === 'FOLLOWING'
                        ? profilesForContacts.filter(e => followedEPals.has(e.id))
                        : profilesForContacts.filter(e => followersOfMe.has(e.id));

                      if (filteredList.length === 0) {
                        return (
                          <div className="col-span-2 py-20 text-center space-y-4">
                            <div className="w-16 h-16 bg-white/5 rounded-full flex items-center justify-center mx-auto border border-white/5">
                              <Users className="w-8 h-8 text-gray-700" />
                            </div>
                            <p className="text-gray-500 font-bold">{t(contactsTab === 'FRIENDS' ? 'contacts.emptyFriends' : contactsTab === 'FOLLOWING' ? 'contacts.emptyFollowing' : 'contacts.emptyFollowers')}</p>
                          </div>
                        );
                      }

                      return filteredList.map(epal => (
                        <div
                          key={`contact-${contactsTab}-${epal.id}`}
                          onClick={() => openCommunityProfile(epal.userId ?? epal.id)}
                          className="flex items-center gap-3 hover:bg-white/5 transition-all cursor-pointer p-2 rounded-xl group"
                        >
                          <div className="relative shrink-0">
                            <ResilientImage kind="avatar" src={epal.avatarUrl} className="w-12 h-12 rounded-full object-cover border border-white/10 group-hover:border-purple-500/50 transition-colors" referrerPolicy="no-referrer" />
                            <div className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-[#0f071a] ${epal.onlineStatus === 'Online' ? 'bg-purple-500' : 'bg-gray-500'}`} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <h4 className="font-bold text-white text-sm truncate group-hover:text-purple-400 transition-colors">{epal.name}</h4>
                            <p className="text-[10px] text-gray-500 truncate">{epal.game}</p>
                          </div>
                        </div>
                      ));
                    })()}
                  </div>
            </motion.div>
  );
}
