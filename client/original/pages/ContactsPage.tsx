import { useI18n } from '../../i18n/I18nProvider';
import { ResilientImage } from '../../components/ResilientImage';
import { PageHeader } from '../../components/PageHeader';
import { EqualTabs } from '../../components/SectionNavigation';
import { motion } from 'motion/react';
import { usePresentation } from '../presentationModel';

export function ContactsPage() {
  const { t } = useI18n();
  const {
    contactsTab,
    setContactsTab,
    followedEPals,
    followersOfMe,
    mutualFollowers,
    handleBack,
    openCommunityProfile,
    profilesForContacts,
  } = usePresentation();
  const people = contactsTab === 'FRIENDS'
    ? mutualFollowers
    : contactsTab === 'FOLLOWING'
    ? profilesForContacts.filter(e => followedEPals.has(e.id))
    : profilesForContacts.filter(e => followersOfMe.has(e.id));
  return (
            <motion.div
              key="contacts"
              className="mx-auto min-h-screen max-w-2xl pb-20"
            >
              <div className="sticky top-0 z-50 bg-[#0f071a]/95 backdrop-blur-md">
                <PageHeader title={t('contacts.title')} onBack={handleBack} />
                <EqualTabs label={t('contacts.title')} selected={contactsTab} onSelect={setContactsTab} options={[
                  { id: 'FRIENDS', label: t('contacts.tabFriends') },
                  { id: 'FOLLOWING', label: t('contacts.tabFollowing') },
                  { id: 'FOLLOWERS', label: t('contacts.tabFollowers') },
                ]} />
              </div>

              {people.length === 0 ? (
                <p className="px-7 py-14 text-center text-sm text-gray-400">
                  {t(contactsTab === 'FRIENDS' ? 'contacts.emptyFriends' : contactsTab === 'FOLLOWING' ? 'contacts.emptyFollowing' : 'contacts.emptyFollowers')}
                </p>
              ) : (
                <ul className="mx-4 divide-y divide-white/[0.07] border-b border-white/[0.07] sm:mx-6">
                  {people.map(epal => (
                    <li key={`contact-${contactsTab}-${epal.id}`}>
                      <button
                        type="button"
                        onClick={() => openCommunityProfile(epal.userId ?? epal.id)}
                        className="flex min-h-[72px] w-full items-center gap-3 py-3 text-start hover:bg-white/5 active:bg-white/10"
                      >
                        <ResilientImage kind="avatar" src={epal.avatarUrl} alt="" className="size-12 shrink-0 rounded-full object-cover" referrerPolicy="no-referrer" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold text-white"><bdi>{epal.name}</bdi></span>
                          {epal.game && <span className="block truncate text-[13px] text-gray-400"><bdi>{epal.game}</bdi></span>}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </motion.div>
  );
}
