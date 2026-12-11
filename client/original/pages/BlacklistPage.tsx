















import { ResilientImage } from '../../components/ResilientImage';





import React from 'react';
import { Ban } from 'lucide-react';







import { SettingsSubPage } from '../presentationPrimitives';
import { usePresentation } from '../presentationModel';

export function BlacklistPage() {
  const {
    handleBack,
    selectedLanguage,
    blockedAccounts,
    relationshipStatus,
    retryRelationships,
    setIsUnblockConfirmOpen,
    setUserToUnblock,
  } = usePresentation();
  return (
            <SettingsSubPage title={selectedLanguage === 'Arabic' ? 'الحسابات المحظورة' : 'Blacklist'} onBack={handleBack}>
              <div className="mx-auto max-w-lg space-y-4">
                <p className="text-sm text-gray-300">{selectedLanguage === 'Arabic'
                  ? 'تظهر هنا الحسابات التي حظرتها أنت.'
                  : 'Only accounts you’ve blocked appear here.'}</p>
                {relationshipStatus === 'loading' ? (
                  <p role="status" className="text-sm text-gray-400">{selectedLanguage === 'Arabic' ? 'جارٍ التحميل…' : 'Loading blocked accounts…'}</p>
                ) : relationshipStatus === 'error' ? (
                  <p role="alert" className="text-sm text-gray-300">
                    {selectedLanguage === 'Arabic' ? 'تعذر تحميل القائمة.' : 'Could not load blocked accounts.'}{' '}
                    <button type="button" onClick={retryRelationships} className="min-h-11 text-purple-300 underline">{selectedLanguage === 'Arabic' ? 'إعادة المحاولة' : 'Retry'}</button>
                  </p>
                ) : blockedAccounts.length === 0 ? (
                  <div className="flex flex-col items-center gap-3 py-12 text-center text-gray-400">
                    <Ban aria-hidden="true" className="size-9" />
                    <p>{selectedLanguage === 'Arabic' ? 'لم تحظر أي حساب.' : 'You haven’t blocked anyone.'}</p>
                  </div>
                ) : (
                  <ul className="divide-y divide-white/10">{blockedAccounts.map(person => (
                    <li key={person.id} className="flex items-center gap-3 py-3">
                      <ResilientImage kind="avatar" src={person.avatarUrl} alt="" className="size-11 shrink-0 rounded-xl object-cover" />
                      <bdi className="min-w-0 flex-1 truncate font-semibold">{person.name}</bdi>
                      <button type="button" className="min-h-11 shrink-0 rounded-xl border border-white/10 bg-white/5 px-3 text-sm"
                        onClick={() => { setUserToUnblock(person.id); setIsUnblockConfirmOpen(true); }}>
                        {selectedLanguage === 'Arabic' ? 'إلغاء الحظر' : 'Unblock'}
                      </button>
                    </li>
                  ))}</ul>
                )}
              </div>
            </SettingsSubPage>
  );
}
