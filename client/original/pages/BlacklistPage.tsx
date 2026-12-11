















import { ResilientImage } from '../../components/ResilientImage';
import { useSourceCopy } from '../../i18n/sourceCopy';
import React from 'react';
import { Ban } from 'lucide-react';
import { SettingsSubPage } from '../presentationPrimitives';
import { usePresentation } from '../presentationModel';

export function BlacklistPage() {
  const localizeStatic = useSourceCopy();
  const {
    handleBack,
    blockedAccounts,
    relationshipStatus,
    retryRelationships,
    setIsUnblockConfirmOpen,
    setUserToUnblock,
  } = usePresentation();
  return (
            <SettingsSubPage title={localizeStatic("Blacklist", "الحسابات المحظورة")} onBack={handleBack}>
              <div className="mx-auto max-w-lg space-y-4">
                <p className="text-sm text-gray-300">{localizeStatic("Only accounts you’ve blocked appear here.", "تظهر هنا الحسابات التي حظرتها أنت.")}</p>
                {relationshipStatus === 'loading' ? (
                  <p role="status" className="text-sm text-gray-400">{localizeStatic("Loading blocked accounts…", "جارٍ التحميل…")}</p>
                ) : relationshipStatus === 'error' ? (
                  <p role="alert" className="text-sm text-gray-300">
                    {localizeStatic("Could not load blocked accounts.", "تعذر تحميل القائمة.")}{' '}
                    <button type="button" onClick={retryRelationships} className="min-h-11 text-purple-300 underline">{localizeStatic("Retry", "إعادة المحاولة")}</button>
                  </p>
                ) : blockedAccounts.length === 0 ? (
                  <div className="flex flex-col items-center gap-3 py-12 text-center text-gray-400">
                    <Ban aria-hidden="true" className="size-9" />
                    <p>{localizeStatic("You haven’t blocked anyone.", "لم تحظر أي حساب.")}</p>
                  </div>
                ) : (
                  <ul className="divide-y divide-white/10">{blockedAccounts.map(person => (
                    <li key={person.id} className="flex items-center gap-3 py-3">
                      <ResilientImage kind="avatar" src={person.avatarUrl} alt="" className="size-11 shrink-0 rounded-xl object-cover" />
                      <bdi className="min-w-0 flex-1 truncate font-semibold">{person.name}</bdi>
                      <button type="button" className="min-h-11 shrink-0 rounded-xl border border-white/10 bg-white/5 px-3 text-sm"
                        onClick={() => { setUserToUnblock(person.id); setIsUnblockConfirmOpen(true); }}>
                        {localizeStatic("Unblock", "إلغاء الحظر")}
                      </button>
                    </li>
                  ))}</ul>
                )}
              </div>
            </SettingsSubPage>
  );
}
