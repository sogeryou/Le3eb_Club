import { intlLocale } from '../i18n/format';
import { useSourceCopy } from '../i18n/sourceCopy';
import { useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Gamepad2 } from 'lucide-react';
import { profileBioLimit, profileCountries, type PersonalProfile, type ProfileChanges } from '@shared/personalProfile';
import { isValidNickname } from '@shared/registration';
import { useApp } from '../app/AppContext';
import { PageHeader } from '../components/PageHeader';
import { ResilientImage } from '../components/ResilientImage';
import { businessApi } from '../services/businessApi';
import { CountrySheet } from './CountrySheet';
import { DatePickerModal } from './DatePickerModal';
import { useActiveSessionGuard } from './useActiveSessionGuard';
import type { ProfileSaveResult } from './usePersonalProfile';
import { CONTENT_WORDLIST_BLOCKED_CODE } from '@shared/moderation';
import { wordlistMessage } from '../i18n/wordlistCopy';

const field = 'w-full rounded-xl bg-surface-1 px-3.5 text-[15px] text-ink outline-none focus:ring-1 focus:ring-brand';
const caption = 'block pb-1.5 text-[13px] font-semibold text-ink-2';

/** The avatar is the control: tapping it picks a new photo. */
function AvatarPicker({ src }: { src: string }) {
  const copy = useSourceCopy();
  const { authToken, authUser, setAuthUser, notify } = useApp();
  const [busy, setBusy] = useState(false);
  const captureSession = useActiveSessionGuard();
  return (
    <label className={`relative mx-auto block size-24 rounded-full ${busy ? 'cursor-progress' : 'cursor-pointer'} focus-within:ring-2 focus-within:ring-brand`}>
      <ResilientImage kind="avatar" src={src} alt={copy('Avatar', 'الصورة الشخصية')}
        className={`size-full rounded-full object-cover transition-opacity ${busy ? 'opacity-50' : ''}`} />
      <input aria-label={copy('Change avatar', 'تغيير الصورة الشخصية')} type="file" accept="image/jpeg,image/png,image/webp"
        disabled={busy || !authToken} className="sr-only" onChange={async event => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (!file || !authToken || !authUser) return;
          setBusy(true);
          const stillCurrent = captureSession();
          try {
            const result = await businessApi.uploadAvatar(authToken, file);
            if (!stillCurrent()) return;
            setAuthUser(current => current?.id === authUser.id ? { ...current, avatarUrl: result.avatarUrl } : current);
            notify(copy('Avatar updated.', 'تم تحديث الصورة.'));
          } catch (error) {
            if (stillCurrent()) notify((error as Error).message);
          } finally {
            if (stillCurrent()) setBusy(false);
          }
        }} />
    </label>
  );
}

export function PersonalProfileEditor({ profile, busy, onSave, onBack, onPlaylinks }: {
  profile: PersonalProfile;
  busy: boolean;
  onSave: (changes: ProfileChanges) => Promise<ProfileSaveResult>;
  onBack: () => void;
  onPlaylinks: () => void;
}) {
  const localizeStatic = useSourceCopy();
  const { authUser, locale } = useApp();
  const [draft, setDraft] = useState<ProfileChanges>({});
  const [pickingCountry, setPickingCountry] = useState(false);
  const [pickingBirthday, setPickingBirthday] = useState(false);
  // The date of birth the server last refused; its message stays until another date is picked.
  const [refusedBirthDate, setRefusedBirthDate] = useState<string | null>(null);
  // Text the server refused for its wording; each message stays until that text is changed.
  const [blockedText, setBlockedText] = useState<{ username?: string; bio?: string }>({});
  const exitDialog = useRef<HTMLDialogElement>(null);
  const exitAction = useRef(onBack);
  const username = draft.username ?? profile.username;
  const country = draft.country ?? profile.country ?? '';
  const bio = draft.bio ?? profile.bio;
  const birthDate = draft.birthDate ?? profile.birthDate ?? '';
  const birthDateRefused = refusedBirthDate !== null && refusedBirthDate === birthDate;
  const nicknameBlocked = blockedText.username !== undefined && blockedText.username === username;
  const bioBlocked = blockedText.bio !== undefined && blockedText.bio === bio;
  const changes: ProfileChanges = {
    ...(username !== profile.username ? { username } : {}),
    ...(country !== (profile.country ?? '') ? { country } : {}),
    ...(bio !== profile.bio ? { bio } : {}),
    ...(birthDate !== (profile.birthDate ?? '') ? { birthDate } : {}),
  };
  const hasChanges = Object.keys(changes).length > 0;
  const valid = changes.username === undefined || isValidNickname(changes.username);
  const countries = useMemo(() => {
    const names = new Intl.DisplayNames([intlLocale(locale)], { type: 'region' });
    const collator = new Intl.Collator(intlLocale(locale));
    return [...new Set([...profileCountries, ...(country ? [country] : [])])]
      .map(code => ({ code, name: names.of(code) ?? code }))
      .sort((a, b) => collator.compare(a.name, b.name));
  // eslint-disable-next-line react-hooks/exhaustive-deps -- a stored code outside the list is fixed for this profile
  }, [locale, profile.country]);
  const countryName = countries.find(option => option.code === country)?.name;
  const birthday = birthDate && new Date(birthDate + 'T00:00:00Z');
  const birthdayValue = birthday && Number.isFinite(birthday.getTime())
    ? new Intl.DateTimeFormat(intlLocale(locale), { dateStyle: 'medium', calendar: 'gregory', timeZone: 'UTC' }).format(birthday)
    : '';
  const birthdayLabel = localizeStatic("Birthday", "تاريخ الميلاد");
  const countryLabel = localizeStatic("Country / Region", "البلد أو المنطقة");

  function leave(action: () => void) {
    if (hasChanges) {
      exitAction.current = action;
      exitDialog.current?.showModal();
    } else action();
  }

  return (
    <section className="min-h-screen bg-canvas pb-24">
      <form onSubmit={async event => {
        event.preventDefault();
        if (!hasChanges || !valid || busy) return;
        const result = await onSave(changes);
        if (result.ok) setDraft({});
        // The server decides what a valid date of birth is (a real date, 1900 or later, 18 or older).
        else if (result.code === 'PROFILE_BIRTHDATE_INVALID') setRefusedBirthDate(changes.birthDate ?? null);
        else if (result.code === CONTENT_WORDLIST_BLOCKED_CODE && result.field === 'username') setBlockedText({ username });
        else if (result.code === CONTENT_WORDLIST_BLOCKED_CODE && result.field === 'bio') setBlockedText({ bio });
      }}>
        <PageHeader sticky title={localizeStatic("Edit Profile", "تعديل الملف الشخصي")} onBack={() => leave(onBack)} backDisabled={busy}
          end={<button type="submit" disabled={busy || !hasChanges || !valid}
            className="min-h-11 px-3 text-[15px] font-bold text-brand-ink disabled:opacity-40">
            {busy ? localizeStatic('Saving…', 'جارٍ الحفظ…') : localizeStatic('Save', 'حفظ')}
          </button>} />

        <div className="mx-auto max-w-lg space-y-4 px-4 pb-5 pt-3">
          <AvatarPicker src={authUser?.avatarUrl ?? profile.avatarUrl ?? ''} />

          <label className="block">
            <span className={caption}>{localizeStatic("Nickname", "الاسم المستعار")}</span>
            <input dir="auto" className={field + ' h-[50px]'} name="nickname" autoComplete="nickname" disabled={busy} value={username}
              onChange={event => setDraft(current => ({ ...current, username: event.target.value }))}
              maxLength={128} aria-invalid={!valid || nicknameBlocked} aria-describedby={!valid || nicknameBlocked ? 'profile-nickname-error' : undefined} />
            {!valid && <span className="block pt-1.5 text-sm text-rose-300" id="profile-nickname-error">{localizeStatic("Enter a valid nickname (2–24 characters).", "أدخل اسمًا مستعارًا صالحًا من 2 إلى 24 حرفًا.")}</span>}
            {valid && nicknameBlocked && <span role="alert" className="block pt-1.5 text-sm text-rose-300" id="profile-nickname-error">{wordlistMessage(locale, 'username')}</span>}
          </label>

          <div>
            <dl className="grid grid-cols-2 gap-4">
              <div>
                <dt className={caption}>{localizeStatic("Gender", "الجنس")}</dt>
                <dd className={field + ' flex h-[50px] items-center text-ink-2'}>
                  {profile.gender === 'F' ? localizeStatic('Female', 'أنثى') : profile.gender === 'M' ? localizeStatic('Male', 'ذكر') : '—'}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className={caption} id="profile-birthday-label">{birthdayLabel}</dt>
                <dd>
                  <button type="button" disabled={busy} onClick={() => setPickingBirthday(true)}
                    aria-haspopup="dialog" aria-labelledby="profile-birthday-label profile-birthday-value"
                    aria-invalid={birthDateRefused} aria-describedby={birthDateRefused ? 'profile-birthday-error' : undefined}
                    className={field + ' flex h-[50px] items-center justify-between gap-2 text-start'}>
                    <span id="profile-birthday-value" className={`min-w-0 truncate ${birthdayValue ? '' : 'text-ink-2'}`}>
                      {birthdayValue || localizeStatic("Select Date", "اختر التاريخ")}
                    </span>
                    <ChevronDown className="size-[18px] shrink-0 text-ink-3" aria-hidden="true" />
                  </button>
                </dd>
              </div>
            </dl>
            {birthDateRefused && <p role="alert" id="profile-birthday-error" className="pt-1.5 text-sm text-rose-300">
              {localizeStatic("Enter a valid date of birth. You must be at least 18.", "أدخل تاريخ ميلاد صالحًا. يجب ألا يقل عمرك عن 18 عامًا.")}
            </p>}
          </div>

          <div>
            <span className={caption} id="profile-country-label">{countryLabel}</span>
            <button type="button" disabled={busy} onClick={() => setPickingCountry(true)}
              aria-haspopup="dialog" aria-labelledby="profile-country-label profile-country-value"
              className={field + ' flex h-[50px] items-center justify-between gap-2 text-start'}>
              <span id="profile-country-value" className={`min-w-0 truncate ${countryName ? '' : 'text-ink-2'}`}>
                {countryName ?? localizeStatic("Select country", "اختر بلدًا")}
              </span>
              <ChevronDown className="size-[18px] shrink-0 text-ink-3" aria-hidden="true" />
            </button>
          </div>

          <label className="block">
            <span className={caption + ' flex items-baseline justify-between gap-2'}>
              <span>{localizeStatic("Bio", "نبذة عنك")}</span>
              <bdi aria-hidden="true" className="font-normal text-ink-3">{bio.length} / {profileBioLimit}</bdi>
            </span>
            <textarea dir="auto" className={field + ' block min-h-28 py-3'} name="bio" disabled={busy} value={bio} maxLength={profileBioLimit}
              aria-invalid={bioBlocked || undefined} aria-describedby={bioBlocked ? 'profile-bio-error' : undefined}
              onChange={event => setDraft(current => ({ ...current, bio: event.target.value }))} />
            {bioBlocked && <span role="alert" className="block pt-1.5 text-sm text-rose-300" id="profile-bio-error">{wordlistMessage(locale, 'bio')}</span>}
          </label>

          <button type="button" onClick={() => leave(onPlaylinks)} disabled={busy}
            className="flex min-h-[54px] w-full items-center gap-3 text-start font-semibold">
            <Gamepad2 className="size-6 shrink-0" aria-hidden="true" />
            <span className="flex-1">{localizeStatic("Manage Playlinks", "إدارة روابط اللعب")}</span>
            <ChevronRight className="size-[18px] text-ink-3 rtl:rotate-180" aria-hidden="true" />
          </button>
        </div>
      </form>

      {pickingCountry && (
        <CountrySheet title={countryLabel} options={countries} value={country}
          onClose={() => setPickingCountry(false)}
          onConfirm={code => {
            setDraft(current => ({ ...current, country: code }));
            setPickingCountry(false);
          }} />
      )}

      <DatePickerModal isOpen={pickingBirthday} onClose={() => setPickingBirthday(false)} mode="BIRTHDAY"
        title={birthdayLabel} value={birthDate} language={locale === 'ar' ? 'Arabic' : 'English'}
        onChange={day => setDraft(current => ({ ...current, birthDate: day }))}
        // This wheel picks one day, not one end of a date range.
        startsAfterEnd={() => false} />

      <dialog ref={exitDialog} aria-labelledby="profile-exit-title"
        className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-line raised p-6 text-ink backdrop:bg-scrim">
        <h2 id="profile-exit-title" className="text-lg font-bold">{localizeStatic("Discard unsaved changes?", "هل تريد تجاهل التغييرات غير المحفوظة؟")}</h2>
        <div className="mt-4 flex justify-end gap-3">
          <button type="button" onClick={() => exitDialog.current?.close()} className="min-h-11 rounded-xl border border-line px-3">{localizeStatic("Cancel", "إلغاء")}</button>
          <button type="button" onClick={() => { exitDialog.current?.close(); exitAction.current(); }}
            className="min-h-11 rounded-xl bg-red-600 px-3">{localizeStatic("Discard", "تجاهل")}</button>
        </div>
      </dialog>
    </section>
  );
}
