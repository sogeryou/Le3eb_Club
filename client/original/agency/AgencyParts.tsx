import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Check, Copy, ImagePlus } from 'lucide-react';
import {
  AGENCY_COVER_MIMES,
  AGENCY_INTRO_MAX,
  AGENCY_NAME_MAX,
  AGENCY_NOTE_MAX,
  type AgencyField,
  type AgencyMember,
  type AgencyPerson,
  type AgencyPlatformRole,
  type AgencyProfile,
  type AgencyProfileInput,
  type AgencySummary,
} from '@shared/agency';
import { useApp } from '../../app/AppContext';
import { IdLabel } from '../../components/IdLabel';
import { PageHeader } from '../../components/PageHeader';
import { ResilientImage } from '../../components/ResilientImage';
import { useI18n } from '../../i18n/I18nProvider';
import { formatOrderTime } from '../../lib/orderTime';
import { agencyApi } from '../../services/agencyApi';
import { CommunityDialog } from '../CommunityPostMenu';
import { classifyAgencyFailure, formatRemaining, validAgencyName, type AgencyFailure } from './agencyModel';
import type { AgencyLoadStatus } from './agencyState';

/** Buttons and fields in the app's existing look; nothing here is a new style. */
export const agencyUi = {
  primary: 'min-h-12 w-full rounded-xl bg-purple-600 px-4 text-[15px] font-bold text-white hover:bg-purple-500 disabled:opacity-50',
  secondary: 'min-h-12 w-full rounded-xl border border-white/15 bg-white/5 px-4 text-[15px] font-bold text-white hover:bg-white/10 disabled:opacity-50',
  rowAction: 'min-h-11 shrink-0 rounded-xl border border-white/10 bg-white/5 px-3 text-sm font-semibold hover:bg-white/10 disabled:opacity-50',
  rowPrimary: 'min-h-11 shrink-0 rounded-xl bg-purple-600 px-3 text-sm font-bold hover:bg-purple-500 disabled:opacity-50',
  textAction: 'min-h-11 min-w-11 px-1 text-sm font-semibold text-purple-300 underline-offset-4 hover:underline disabled:opacity-50',
  danger: 'min-h-12 w-full rounded-xl px-4 text-[15px] font-semibold text-rose-300 hover:bg-white/5 disabled:opacity-50',
  field: 'block min-h-12 w-full rounded-xl border border-white/10 bg-white/5 px-3 py-3 text-base text-white outline-none placeholder:text-gray-500 focus:border-purple-400/70 disabled:opacity-60',
  label: 'block text-sm font-semibold text-gray-200',
  sectionTitle: 'px-4 pb-1 pt-6 text-sm font-bold text-gray-300',
  list: 'mx-4 divide-y divide-white/[0.07] border-y border-white/[0.07]',
  note: 'text-sm leading-relaxed text-gray-400',
  empty: 'px-7 py-14 text-center text-sm text-gray-400',
};

export function AgencyPage({ title, end, children }: { title: string; end?: ReactNode; children: ReactNode }) {
  const { handleBack } = useApp();
  return <section data-agency-page className="mx-auto min-h-screen max-w-2xl bg-[#0f071a] pb-10">
    <PageHeader title={title} onBack={handleBack} end={end} sticky />
    {children}
  </section>;
}

/** Loading, failed (with a retry) or access lost. A failed read never falls back to made-up data. */
export function AgencyLoadState({ status, retry }: { status: AgencyLoadStatus; retry: () => void }) {
  const { t } = useI18n();
  if (status === 'forbidden') return <p role="alert" className="px-4 py-8 text-sm text-gray-300">{t('agency.error.forbidden')}</p>;
  if (status === 'error') return <div role="alert" className="space-y-2 px-4 py-8 text-center text-sm text-gray-300">
    <p>{t('agency.loadFailed')}</p>
    <button type="button" onClick={retry} className="min-h-11 rounded-xl bg-white/10 px-4 font-semibold text-purple-200 hover:bg-white/15">{t('agency.retry')}</button>
  </div>;
  return <p role="status" className="px-4 py-8 text-center text-sm text-gray-400">{t('common.loading')}</p>;
}

/** A time for use inside a translated sentence: isolated so Arabic text does not reorder "date time". */
export function agencyTimeText(value?: number | null): string {
  return `\u2066${formatOrderTime(value)}\u2069`;
}

export function AgencyTime({ value }: { value?: number | null }) {
  return <bdi dir="ltr" className="whitespace-nowrap">{formatOrderTime(value)}</bdi>;
}

/** Re-renders on a clock tick so countdowns and deadlines stay current. */
export function useNow(stepMs = 30_000): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), stepMs);
    return () => window.clearInterval(timer);
  }, [stepMs]);
  return now;
}

/** "You can join again on 2026/12/25 10:00 (6 days, 3 hours left)." Nothing once the time has passed. */
export function CooldownLine({ until }: { until: number }) {
  const { t, locale } = useI18n();
  const now = useNow();
  const remaining = formatRemaining(until, now, locale);
  if (!remaining) return null;
  return <p data-agency-cooldown className="px-4 pt-3 text-sm leading-relaxed text-amber-300">
    {t('agency.cooldown.line', { date: agencyTimeText(until), remaining })}
  </p>;
}

export function CopyAgencyId({ publicId }: { publicId: string }) {
  const { t } = useI18n();
  const { copyToClipboard, copied } = useApp();
  return <p className="flex items-center text-sm text-gray-400">
    <span>{t('agency.id')}</span>&nbsp;<bdi dir="ltr" className="font-semibold tabular-nums text-gray-200">{publicId}</bdi>
    <button type="button" aria-label={t('agency.copyId')} onClick={() => copyToClipboard(publicId)}
      className="-my-2 grid size-11 shrink-0 place-items-center rounded-full hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-purple-400">
      {copied ? <Check className="size-4 text-purple-300" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
    </button>
  </p>;
}

/** Cover, name, copyable ID and intro: the top of the member page and of the owner overview. */
export function AgencyProfileHeader({ agency, children }: { agency: AgencySummary; children?: ReactNode }) {
  return <div>
    <ResilientImage kind="cover" src={agency.coverUrl} alt="" className="aspect-[16/9] w-full bg-white/5 object-cover" />
    <div className="px-4 pt-4">
      <h2 className="break-words text-xl font-bold"><bdi>{agency.name}</bdi></h2>
      <CopyAgencyId publicId={agency.publicId} />
      {agency.intro && <p dir="auto" className="whitespace-pre-wrap break-words pt-2 text-[15px] leading-relaxed text-gray-300">{agency.intro}</p>}
      {children}
    </div>
  </div>;
}

/** An agency as a row: used wherever the user must be sure which agency this is. */
export function AgencyIdentity({ agency, children }: { agency: AgencySummary; children?: ReactNode }) {
  const { t } = useI18n();
  return <div className="flex min-w-0 gap-3">
    <ResilientImage kind="cover" src={agency.coverUrl} alt="" className="size-16 shrink-0 rounded-xl bg-white/5 object-cover" />
    <div className="min-w-0 flex-1 text-[13px] text-gray-400">
      <p className="truncate text-base font-bold text-white"><bdi>{agency.name}</bdi></p>
      {agency.status === 'DISSOLVED' && <p data-agency-dissolved className="font-semibold text-rose-300">{t('agency.status.dissolved')}</p>}
      <p>{t('agency.id')} <bdi dir="ltr" className="tabular-nums text-gray-200">{agency.publicId}</bdi></p>
      <p className="truncate">{t('agency.owner')}: <bdi className="text-gray-200">{agency.owner.nickname}</bdi></p>
      <p>{t('agency.members')}: <bdi className="text-gray-200">{agency.memberCount}</bdi></p>
      {children}
    </div>
  </div>;
}

/** User / Player / Owner. An owner who also plays shows both Owner and Player. */
export function RoleTags({ isOwner, platformRole }: { isOwner?: boolean; platformRole: AgencyPlatformRole }) {
  const { t } = useI18n();
  const tags = [isOwner ? t('agency.tag.owner') : null, platformRole === 'PLAYER' ? t('agency.tag.player') : isOwner ? null : t('agency.tag.user')];
  return <span data-agency-tags className="block truncate text-[13px] text-gray-400">{tags.filter(Boolean).join(' · ')}</span>;
}

export function PersonCell({ person, children }: { person: AgencyPerson; children?: ReactNode }) {
  return <div className="flex min-w-0 flex-1 items-center gap-3">
    <ResilientImage kind="avatar" src={person.avatarUrl} alt="" className="size-12 shrink-0 rounded-full object-cover" />
    <div className="min-w-0 flex-1">
      <p className="laeeb-nickname truncate font-semibold text-white"><bdi>{person.nickname}</bdi></p>
      {children}
    </div>
  </div>;
}

export function MemberRow({ member, end }: { member: AgencyMember; end?: ReactNode }) {
  return <li className="flex min-h-[72px] items-center gap-3 py-3">
    <PersonCell person={member}><RoleTags isOwner={member.isOwner} platformRole={member.platformRole} /></PersonCell>
    {end}
  </li>;
}

export function PersonId({ userId }: { userId: string }) {
  return <span className="block truncate text-[13px] text-gray-400"><IdLabel value={userId} /></span>;
}

export function LoadMore({ visible, busy, onClick }: { visible: boolean; busy: boolean; onClick: () => void }) {
  const { t } = useI18n();
  return visible ? <div className="px-4 pt-3">
    <button type="button" disabled={busy} onClick={onClick} className={agencyUi.secondary}>{busy ? t('common.loading') : t('agency.loadMore')}</button>
  </div> : null;
}

export function DetailRows({ rows }: { rows: [string, ReactNode][] }) {
  return <dl>{rows.map(([label, value]) => <div key={label} className="flex min-h-11 items-center justify-between gap-3 border-b border-white/10 py-2.5 text-[14.5px] first:border-t">
    <dt className="shrink-0 text-gray-300">{label}</dt>
    <dd className="min-w-0 text-end text-gray-400 [overflow-wrap:anywhere]">{value}</dd>
  </div>)}</dl>;
}

/** A message with one Close button. */
export function NoticeDialog({ title, body, onClose }: { title: string; body: string; onClose: () => void }) {
  const { t } = useI18n();
  return <CommunityDialog title={title} onClose={onClose}>
    <p className="text-sm leading-relaxed text-gray-300">{body}</p>
    <button type="button" className={`mt-4 ${agencyUi.secondary}`} onClick={onClose}>{t('agency.close')}</button>
  </CommunityDialog>;
}

/** Reject with a reason. The reason is required; a 422 on it is shown under the field. */
export function RejectDialog({ title, busy, onClose, onSubmit }: {
  title: string;
  busy: boolean;
  onClose: () => void;
  onSubmit: (reason: string) => Promise<AgencyFailure | 'busy' | null>;
}) {
  const { t } = useI18n();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const fieldId = useId();
  return <CommunityDialog title={title} onClose={() => { if (!busy) onClose(); }}>
    <form className="space-y-3" onSubmit={async event => {
      event.preventDefault();
      if (!reason.trim()) {
        setError(t('agency.error.fieldReason'));
        field.current?.focus();
        return;
      }
      const failure = await onSubmit(reason.trim());
      if (failure && failure !== 'busy' && failure.kind === 'field') {
        setError(t(failure.message));
        field.current?.focus();
      }
    }}>
      <label htmlFor={fieldId} className={agencyUi.label}>{t('agency.review.reasonLabel')}</label>
      <textarea id={fieldId} ref={field} dir="auto" rows={3} maxLength={AGENCY_NOTE_MAX} value={reason} disabled={busy}
        aria-invalid={Boolean(error)} aria-describedby={error ? fieldId + '-error' : undefined}
        onChange={event => { setReason(event.target.value); setError(null); }} className={agencyUi.field} />
      {error && <p id={fieldId + '-error'} role="alert" className="text-sm text-rose-300">{error}</p>}
      <div className="grid grid-cols-2 gap-2 pt-1">
        <button type="button" disabled={busy} className={agencyUi.secondary} onClick={onClose}>{t('agency.cancel')}</button>
        <button type="submit" disabled={busy} className="min-h-12 w-full rounded-xl bg-rose-500 px-4 text-[15px] font-bold text-white disabled:opacity-50">{t('agency.review.reject')}</button>
      </div>
    </form>
  </CommunityDialog>;
}

type ProfileErrors = Partial<Record<'name' | 'cover' | 'intro', string>>;

/**
 * Name, cover and intro: the create form and the owner's edit form. A server 422 marks its field
 * and keeps everything typed. The cover goes through the existing signed-upload route.
 */
export function AgencyProfileForm({ initial, busy, submitLabel, onSubmit }: {
  initial: AgencyProfile;
  busy: boolean;
  submitLabel: string;
  onSubmit: (input: AgencyProfileInput) => Promise<AgencyFailure | 'busy' | null>;
}) {
  const { t } = useI18n();
  const { authToken } = useApp();
  const [name, setName] = useState(initial.name);
  const [intro, setIntro] = useState(initial.intro);
  const [cover, setCover] = useState<{ key: string; previewUrl: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [errors, setErrors] = useState<ProfileErrors>({});
  const nameField = useRef<HTMLInputElement>(null);
  const introField = useRef<HTMLTextAreaElement>(null);
  const coverField = useRef<HTMLInputElement>(null);
  const ids = useId();
  const preview = useRef<string | null>(null);
  useEffect(() => () => { if (preview.current) URL.revokeObjectURL(preview.current); }, []);

  const fail = (field: AgencyField, message: string) => {
    if (field !== 'name' && field !== 'cover' && field !== 'intro') return;
    setErrors(previous => ({ ...previous, [field]: message }));
    (field === 'name' ? nameField : field === 'intro' ? introField : coverField).current?.focus();
  };

  const pickCover = async (file: File | undefined) => {
    if (!file || !authToken || uploading) return;
    setErrors(previous => ({ ...previous, cover: undefined }));
    setUploading(true);
    try {
      const { key } = await agencyApi.uploadCover(authToken, file);
      if (preview.current) URL.revokeObjectURL(preview.current);
      preview.current = URL.createObjectURL(file);
      setCover({ key, previewUrl: preview.current });
    } catch (error) {
      const failure = classifyAgencyFailure(error);
      setErrors(previous => ({ ...previous, cover: t(failure.kind === 'field' ? failure.message : 'agency.form.coverFailed') }));
    } finally {
      setUploading(false);
    }
  };

  const disabled = busy || uploading;
  const shownCover = cover?.previewUrl ?? initial.coverUrl;
  return <form noValidate className="space-y-5 px-4 pt-2" onSubmit={async event => {
    event.preventDefault();
    if (disabled) return;
    if (!validAgencyName(name)) { fail('name', t('agency.error.fieldName')); return; }
    setErrors({});
    const failure = await onSubmit({ name: name.trim(), intro: intro.trim(), ...(cover ? { coverKey: cover.key } : {}) });
    if (failure && failure !== 'busy' && failure.kind === 'field') fail(failure.field, t(failure.message));
  }}>
    <div className="space-y-2">
      <label htmlFor={ids + 'name'} className={agencyUi.label}>{t('agency.form.name')}</label>
      <input id={ids + 'name'} ref={nameField} type="text" dir="auto" maxLength={AGENCY_NAME_MAX} value={name} disabled={busy}
        aria-invalid={Boolean(errors.name)} aria-describedby={errors.name ? ids + 'name-error' : undefined}
        onChange={event => { setName(event.target.value); setErrors(previous => ({ ...previous, name: undefined })); }} className={agencyUi.field} />
      {errors.name && <p id={ids + 'name-error'} role="alert" className="text-sm text-rose-300">{errors.name}</p>}
    </div>

    <div className="space-y-2">
      <span className={agencyUi.label}>{t('agency.form.cover')}</span>
      <label className={`relative grid aspect-[16/9] w-full cursor-pointer place-items-center overflow-hidden rounded-xl border border-dashed border-white/20 bg-white/5 text-gray-400 focus-within:border-purple-400/70 ${disabled ? 'opacity-60' : ''}`}>
        {cover ? <img src={cover.previewUrl} alt="" className="absolute inset-0 size-full object-cover" />
          : initial.coverUrl ? <ResilientImage kind="cover" src={initial.coverUrl} alt="" className="absolute inset-0 size-full object-cover" /> : null}
        <span className={`relative flex flex-col items-center gap-1 px-3 text-center text-[13px] ${shownCover ? 'rounded-lg bg-black/55 px-3 py-2 text-white' : ''}`}>
          <ImagePlus aria-hidden="true" className="size-6" />
          {uploading ? t('agency.form.coverUploading') : shownCover ? t('agency.form.coverChange') : t('agency.form.coverUpload')}
        </span>
        <input ref={coverField} type="file" accept={AGENCY_COVER_MIMES.join(',')} disabled={disabled} className="sr-only"
          aria-label={t('agency.form.cover')} aria-invalid={Boolean(errors.cover)} aria-describedby={errors.cover ? ids + 'cover-error' : undefined}
          onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; void pickCover(file); }} />
      </label>
      {errors.cover && <p id={ids + 'cover-error'} role="alert" className="text-sm text-rose-300">{errors.cover}</p>}
    </div>

    <div className="space-y-2">
      <label htmlFor={ids + 'intro'} className={agencyUi.label}>{t('agency.form.intro')}</label>
      <textarea id={ids + 'intro'} ref={introField} dir="auto" rows={4} maxLength={AGENCY_INTRO_MAX} value={intro} disabled={busy}
        aria-invalid={Boolean(errors.intro)} aria-describedby={errors.intro ? ids + 'intro-error' : undefined}
        onChange={event => { setIntro(event.target.value); setErrors(previous => ({ ...previous, intro: undefined })); }} className={agencyUi.field} />
      <p dir="ltr" className="text-end text-xs tabular-nums text-gray-400">{intro.length} / {AGENCY_INTRO_MAX}</p>
      {errors.intro && <p id={ids + 'intro-error'} role="alert" className="text-sm text-rose-300">{errors.intro}</p>}
    </div>

    <button type="submit" disabled={disabled} className={agencyUi.primary}>{busy ? t('agency.submitting') : submitLabel}</button>
  </form>;
}

/** The submitted profile, read-only: a pending creation or a pending edit. */
export function AgencyProfilePreview({ profile }: { profile: AgencyProfile }) {
  const { t } = useI18n();
  return <div className="space-y-4 px-4">
    <ResilientImage kind="cover" src={profile.coverUrl} alt="" className="aspect-[16/9] w-full rounded-xl bg-white/5 object-cover" />
    <DetailRows rows={[
      [t('agency.form.name'), <bdi key="name">{profile.name}</bdi>],
      [t('agency.form.intro'), <span key="intro" dir="auto" className="whitespace-pre-wrap">{profile.intro || '—'}</span>],
    ]} />
  </div>;
}
