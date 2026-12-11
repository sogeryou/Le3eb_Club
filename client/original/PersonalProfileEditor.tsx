import { intlLocale } from '../i18n/format';
import { useSourceCopy } from '../i18n/sourceCopy';
import { useRef, useState } from 'react';
import { ArrowLeft, ChevronRight, Gamepad2 } from 'lucide-react';
import { profileBioLimit, profileCountries, type PersonalProfile, type ProfileChanges } from '@shared/personalProfile';
import { isValidNickname } from '@shared/registration';
import { useApp } from '../app/AppContext';
import { ResilientImage } from '../components/ResilientImage';
import { OriginalAvatarUpload } from './SupportingPages';
import { SourceLabel } from './SourceLabel';

const field = 'w-full rounded-2xl border border-white/10 bg-white/5 p-4 text-white outline-none focus:border-purple-400';

export function PersonalProfileEditor({ profile, busy, onSave, onBack, onPlaylinks }: {
  profile: PersonalProfile;
  busy: boolean;
  onSave: (changes: ProfileChanges) => Promise<boolean>;
  onBack: () => void;
  onPlaylinks: () => void;
}) {
  const localizeStatic = useSourceCopy();
  const { authUser, locale } = useApp();
  const [draft, setDraft] = useState<ProfileChanges>({});
  const exitDialog = useRef<HTMLDialogElement>(null);
  const exitAction = useRef(onBack);
  const username = draft.username ?? profile.username;
  const country = draft.country ?? profile.country ?? '';
  const bio = draft.bio ?? profile.bio;
  const changes: ProfileChanges = {
    ...(username !== profile.username ? { username } : {}),
    ...(country !== (profile.country ?? '') ? { country } : {}),
    ...(bio !== profile.bio ? { bio } : {}),
  };
  const hasChanges = Object.keys(changes).length > 0;
  const valid = changes.username === undefined || isValidNickname(changes.username);
  const regionNames = new Intl.DisplayNames([intlLocale(locale)], { type: 'region' });
  const birthday = profile.birthDate && new Date(profile.birthDate + 'T00:00:00Z');
  const birthdayLabel = birthday && Number.isFinite(birthday.getTime())
    ? new Intl.DateTimeFormat(intlLocale(locale), { dateStyle: 'medium', calendar: 'gregory', timeZone: 'UTC' }).format(birthday)
    : '—';

  function leave(action: () => void) {
    if (hasChanges) {
      exitAction.current = action;
      exitDialog.current?.showModal();
    } else action();
  }

  return (
    <section className="min-h-screen bg-[#0f071a] pb-24">
      <form onSubmit={async event => {
        event.preventDefault();
        if (hasChanges && valid && !busy && await onSave(changes)) setDraft({});
      }}>
        <header className="sticky top-0 z-30 grid grid-cols-[1fr_auto_1fr] items-center gap-2 bg-[#0f071a] px-4 py-3">
          <button type="button" onClick={() => leave(onBack)} disabled={busy} aria-label={localizeStatic("Back", "رجوع")}
            className="grid size-11 place-items-center rounded-xl border border-white/10 bg-white/5">
            <ArrowLeft className="size-5 rtl:rotate-180" />
          </button>
          <h1 className="text-lg font-bold"><SourceLabel text={"Edit Profile"} /></h1>
          <button type="submit" disabled={busy || !hasChanges || !valid}
            className="min-h-11 justify-self-end rounded-xl bg-purple-600 px-3 text-sm font-semibold disabled:opacity-50">
            <SourceLabel text={busy ? 'Saving…' : 'Save'} />
          </button>
        </header>

        <div className="mx-auto max-w-lg space-y-6 px-6 py-5">
          <div className="relative mx-auto size-24 rounded-3xl border border-purple-400/60">
            <ResilientImage kind="avatar" src={authUser?.avatarUrl ?? profile.avatarUrl ?? ''} alt={localizeStatic("Avatar", "الصورة الشخصية")}
              className="size-full rounded-3xl object-cover" />
            <OriginalAvatarUpload onUploaded={() => {}} />
          </div>

          <label className="block space-y-2 text-sm font-semibold">
            <span><SourceLabel text={"Nickname"} /></span>
            <input dir="auto" className={field} name="nickname" autoComplete="nickname" disabled={busy} value={username}
              onChange={event => setDraft(current => ({ ...current, username: event.target.value }))}
              maxLength={128} aria-invalid={!valid} aria-describedby={!valid ? 'profile-nickname-error' : undefined} />
            {!valid && <span className="block text-rose-300" id="profile-nickname-error"><SourceLabel text={"Enter a valid nickname (2–24 characters)."} /></span>}
          </label>

          <dl className="grid grid-cols-2 gap-4 text-sm">
            <div className="space-y-2"><dt><SourceLabel text={"Gender"} /></dt><dd className={field + ' text-gray-300'}><SourceLabel text={profile.gender === 'F' ? 'Female' : profile.gender === 'M' ? 'Male' : '—'} /></dd></div>
            <div className="space-y-2"><dt><SourceLabel text={"Birthday"} /></dt><dd className={field + ' text-gray-300'}>{birthdayLabel}</dd></div>
          </dl>

          <label className="block space-y-2 text-sm font-semibold">
            <span><SourceLabel text={"Country / Region"} /></span>
            <select className={field} name="country" autoComplete="country" disabled={busy} value={country}
              onChange={event => setDraft(current => ({ ...current, country: event.target.value }))}>
              <option value="" disabled>{localizeStatic("Select country", "اختر بلدًا")}</option>
              {country && !profileCountries.includes(country) && <option value={country}>{country}</option>}
              {profileCountries.map(code => <option value={code} key={code}>{regionNames.of(code)}</option>)}
            </select>
          </label>

          <label className="block space-y-2 text-sm font-semibold">
            <span><SourceLabel text={"Bio"} /></span>
            <textarea dir="auto" className={field + ' min-h-28'} name="bio" disabled={busy} value={bio} maxLength={profileBioLimit}
              onChange={event => setDraft(current => ({ ...current, bio: event.target.value }))} />
          </label>

          <button type="button" onClick={() => leave(onPlaylinks)} disabled={busy}
            className="flex min-h-11 w-full items-center gap-3 rounded-2xl border border-white/10 bg-white/5 p-4 text-start text-sm font-semibold">
            <Gamepad2 className="size-5 shrink-0 text-purple-400" />
            <span className="flex-1"><SourceLabel text={"Manage Playlinks"} /></span>
            <ChevronRight className="size-5 rtl:rotate-180" />
          </button>
        </div>
      </form>

      <dialog ref={exitDialog} aria-labelledby="profile-exit-title"
        className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-white/10 bg-[#1a0b2e] p-6 text-white backdrop:bg-black/70">
        <h2 id="profile-exit-title" className="text-lg font-bold"><SourceLabel text={"Discard unsaved changes?"} /></h2>
        <div className="mt-4 flex justify-end gap-3">
          <button type="button" onClick={() => exitDialog.current?.close()} className="min-h-11 rounded-xl border border-white/10 px-3"><SourceLabel text={"Cancel"} /></button>
          <button type="button" onClick={() => { exitDialog.current?.close(); exitAction.current(); }}
            className="min-h-11 rounded-xl bg-red-600 px-3"><SourceLabel text={"Discard"} /></button>
        </div>
      </dialog>
    </section>
  );
}
