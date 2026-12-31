import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode, type Ref } from 'react';
import { Check, ChevronRight, Copy, ImagePlus } from 'lucide-react';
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
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { PageHeader } from '../../components/PageHeader';
import { PrivateImage } from '../../components/PrivateImage';
import { ResilientImage } from '../../components/ResilientImage';
import { BottomSheet, SheetAction } from '../../components/ui/BottomSheet';
import { useI18n } from '../../i18n/I18nProvider';
import { formatOrderTime } from '../../lib/orderTime';
import { agencyApi } from '../../services/agencyApi';
import { classifyAgencyFailure, formatRemaining, validAgencyName, type AgencyFailure } from './agencyModel';
import type { AgencyLoadStatus } from './agencyState';

/** Fields, labels and row shapes in the prototype v4 look: theme colours only, flat rows, no cards. */
export const agencyUi = {
  field: 'block w-full rounded-xl border-[1.5px] border-transparent bg-surface-1 px-3.5 py-3 text-[15px] text-ink outline-none placeholder:text-ink-3 focus:border-brand disabled:opacity-60',
  label: 'block text-[13px] font-semibold text-ink-2',
  /** A block inside a list: page gutter, and a hairline above every block but the first. */
  row: 'relative px-4 before:absolute before:end-0 before:start-4 before:top-0 before:h-px before:bg-surface-2 first:before:hidden',
  note: 'text-[13.5px] leading-relaxed text-ink-2',
  meta: 'text-[13.5px] text-ink-2',
  empty: 'px-7 py-14 text-center text-sm text-ink-2',
  message: 'px-4 py-8 text-sm text-ink-2',
  error: 'text-sm text-rose-300',
  waiting: 'text-amber-300',
  refused: 'text-rose-300',
  done: 'text-emerald-300',
};

/** The 34px pill of a row (Approve, Reject, Withdraw …) inside a 44px touch target. */
export function RowButton({ tone = 'plain', children, className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: 'primary' | 'plain'; ref?: Ref<HTMLButtonElement> }) {
  return <button type="button" {...props} className={`group inline-flex min-h-11 shrink-0 items-center disabled:opacity-35 ${className}`}>
    <span className={`inline-flex h-[34px] items-center whitespace-nowrap rounded-full px-3.5 text-sm font-semibold transition-transform group-active:scale-[0.97] ${tone === 'primary' ? 'bg-brand text-white' : 'bg-surface-1 text-ink'}`}>{children}</span>
  </button>;
}

/** A text link at the end of a heading or line (prototype `.sec .a`). */
export function TextButton({ className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...props} className={`min-h-11 min-w-11 shrink-0 px-1 text-sm font-semibold text-brand-ink disabled:opacity-35 ${className}`} />;
}

/** What goes at the end of a navigation row: an optional value, then the chevron. */
export function RowEnd({ children }: { children?: ReactNode }) {
  return <span className="flex shrink-0 items-center gap-1.5 text-sm">
    {children}
    <ChevronRight className="size-[18px] shrink-0 text-ink-3 rtl:rotate-180" aria-hidden="true" />
  </span>;
}

export function AgencyPage({ title, end, children }: { title: string; end?: ReactNode; children: ReactNode }) {
  const { handleBack } = useApp();
  return <section data-agency-page className="mx-auto min-h-screen max-w-2xl bg-canvas pb-10 text-ink">
    <PageHeader title={title} onBack={handleBack} end={end} sticky />
    {children}
  </section>;
}

/** Loading, failed (with a retry) or access lost. A failed read never falls back to made-up data. */
export function AgencyLoadState({ status, retry }: { status: AgencyLoadStatus; retry: () => void }) {
  const { t } = useI18n();
  if (status === 'forbidden') return <p role="alert" className={agencyUi.message}>{t('agency.error.forbidden')}</p>;
  if (status === 'error') return <div role="alert" className="px-4 py-8 text-center text-sm text-ink-2">
    <p>{t('agency.loadFailed')}</p>
    <RowButton onClick={retry}>{t('agency.retry')}</RowButton>
  </div>;
  return <p role="status" className="px-4 py-8 text-center text-sm text-ink-2">{t('common.loading')}</p>;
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
  return <p data-agency-cooldown className={`px-4 pt-3 text-sm leading-relaxed ${agencyUi.waiting}`}>
    {t('agency.cooldown.line', { date: agencyTimeText(until), remaining })}
  </p>;
}

/**
 * An agency cover. The cover of a live agency is public and loads like any image. A cover that is
 * still under review, or was refused, can only be read by its submitter and reviewers: it is
 * fetched with the sign-in token and falls back to the placeholder when it cannot be read.
 */
export function AgencyCover({ src, restricted = false, className }: { src: string | null; restricted?: boolean; className: string }) {
  const { authToken } = useApp();
  return restricted
    ? <PrivateImage kind="cover" src={src} token={authToken} alt="" className={className} />
    : <ResilientImage kind="cover" src={src} alt="" className={className} />;
}

export function CopyAgencyId({ publicId }: { publicId: string }) {
  const { t } = useI18n();
  const { copyToClipboard, copied } = useApp();
  return <p className="flex items-center text-sm text-ink-2">
    <span>{t('agency.id')}</span>&nbsp;<bdi dir="ltr" className="font-semibold tabular-nums text-ink">{publicId}</bdi>
    <button type="button" aria-label={t('agency.copyId')} onClick={() => copyToClipboard(publicId)}
      className="-my-2 grid size-11 shrink-0 place-items-center rounded-full hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-brand-ink">
      {copied ? <Check className="size-4 text-brand-ink" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
    </button>
  </p>;
}

/** Cover, name, copyable ID and intro: the top of the member page and of the owner overview. */
export function AgencyProfileHeader({ agency }: { agency: AgencySummary }) {
  return <div>
    <AgencyCover src={agency.coverUrl} className="aspect-[16/9] w-full bg-surface-1 object-cover" />
    <div className="px-4 pt-3.5">
      <h2 className="break-words text-xl font-bold"><bdi>{agency.name}</bdi></h2>
      <CopyAgencyId publicId={agency.publicId} />
      {agency.intro && <p dir="auto" className="whitespace-pre-wrap break-words pt-1.5 text-[14.5px] leading-relaxed text-ink-2">{agency.intro}</p>}
    </div>
  </div>;
}

/** An agency as a row: used wherever the user must be sure which agency this is. */
export function AgencyIdentity({ agency, children }: { agency: AgencySummary; children?: ReactNode }) {
  const { t } = useI18n();
  return <div className="flex min-w-0 gap-3">
    <AgencyCover src={agency.coverUrl} className="size-14 shrink-0 rounded-xl bg-surface-2 object-cover" />
    <div className={`min-w-0 flex-1 ${agencyUi.meta}`}>
      <p className="truncate text-[15px] font-semibold text-ink"><bdi>{agency.name}</bdi></p>
      {agency.status === 'DISSOLVED' && <p data-agency-dissolved className={`font-semibold ${agencyUi.refused}`}>{t('agency.status.dissolved')}</p>}
      <p className="truncate">{t('agency.id')} <bdi dir="ltr" className="tabular-nums">{agency.publicId}</bdi> · {t('agency.members')} <bdi>{agency.memberCount}</bdi></p>
      <p className="truncate">{t('agency.owner')}: <bdi>{agency.owner.nickname}</bdi></p>
      {children}
    </div>
  </div>;
}

/** User / Player / Owner. An owner who also plays shows both Owner and Player. */
export function RoleTags({ isOwner, platformRole }: { isOwner?: boolean; platformRole: AgencyPlatformRole }) {
  const { t } = useI18n();
  const tags = [isOwner ? t('agency.tag.owner') : null, platformRole === 'PLAYER' ? t('agency.tag.player') : isOwner ? null : t('agency.tag.user')];
  return <span data-agency-tags className={`block truncate ${agencyUi.meta}`}>{tags.filter(Boolean).join(' · ')}</span>;
}

export function PersonCell({ person, children }: { person: AgencyPerson; children?: ReactNode }) {
  return <div className="flex min-w-0 flex-1 items-center gap-3">
    <ResilientImage kind="avatar" src={person.avatarUrl} alt="" className="size-11 shrink-0 rounded-full bg-surface-2 object-cover" />
    <div className="min-w-0 flex-1">
      <p className="laeeb-nickname truncate text-[15px] font-semibold text-ink"><bdi>{person.nickname}</bdi></p>
      {children}
    </div>
  </div>;
}

export function MemberRow({ member, end }: { member: AgencyMember; end?: ReactNode }) {
  return <li className={`${agencyUi.row} flex min-h-16 items-center gap-3 py-2.5 before:start-[72px]`}>
    <PersonCell person={member}><RoleTags isOwner={member.isOwner} platformRole={member.platformRole} /></PersonCell>
    {end}
  </li>;
}

/** "ID: …" on one line. The ID itself is left to right and cut at its own end, also in Arabic. */
export function PersonId({ userId }: { userId: string }) {
  const { t } = useI18n();
  return <span data-id-label="true" className={`flex min-w-0 gap-1 ${agencyUi.meta}`}>
    <span className="shrink-0">{t('search.epalIdPrefix')}</span>
    <span dir="ltr" className="min-w-0 truncate">{userId}</span>
  </span>;
}

export function LoadMore({ visible, busy, onClick }: { visible: boolean; busy: boolean; onClick: () => void }) {
  const { t } = useI18n();
  return visible ? <div className="px-4 pt-3">
    <SheetAction tone="secondary" disabled={busy} onClick={onClick}>{busy ? t('common.loading') : t('agency.loadMore')}</SheetAction>
  </div> : null;
}

/** Label and value pairs. Unlike a fixed-width value column, a long value wraps under its label's line. */
export function DetailRows({ rows }: { rows: [string, ReactNode][] }) {
  return <dl className="divide-y divide-line">{rows.map(([label, value]) => <div key={label} className="flex justify-between gap-4 px-4 py-[11px] text-[14.5px]">
    <dt className="shrink-0 text-ink-2">{label}</dt>
    <dd className="min-w-0 text-end text-ink [overflow-wrap:anywhere]">{value}</dd>
  </div>)}</dl>;
}

/** A message with one Close button. */
export function NoticeDialog({ title, body, onClose }: { title: string; body: string; onClose: () => void }) {
  const { t } = useI18n();
  return <ConfirmDialog open single title={title} description={body} confirmLabel={t('agency.close')} onDismiss={onClose} onConfirm={onClose} />;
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
  const close = () => { if (!busy) onClose(); };
  return <BottomSheet open onClose={close} title={title} initialFocus="sheet" titleEnd={<TextButton onClick={close} className="px-2">{t('agency.cancel')}</TextButton>}>
    <form className="space-y-2.5 px-4 pt-1" onSubmit={async event => {
      event.preventDefault();
      if (busy) return;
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
        onChange={event => { setReason(event.target.value); setError(null); }} className={`${agencyUi.field} resize-none`} />
      {error && <p id={fieldId + '-error'} role="alert" className={agencyUi.error}>{error}</p>}
      <SheetAction type="submit" tone="danger" disabled={busy} className="mt-1">{t('agency.review.reject')}</SheetAction>
    </form>
  </BottomSheet>;
}

type ProfileErrors = Partial<Record<'name' | 'cover' | 'intro', string>>;

/**
 * Name, cover and intro: the create form and the owner's edit form. A server 422 marks its field
 * and keeps everything typed. The cover goes through the existing signed-upload route.
 * `restrictedCover` says the cover already on file is not public (a refused application's).
 */
export function AgencyProfileForm({ initial, restrictedCover = false, busy, submitLabel, onSubmit }: {
  initial: AgencyProfile;
  restrictedCover?: boolean;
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
      {errors.name && <p id={ids + 'name-error'} role="alert" className={agencyUi.error}>{errors.name}</p>}
    </div>

    <div className="space-y-2">
      <span className={agencyUi.label}>{t('agency.form.cover')}</span>
      {/* Empty, it is the prototype's dashed upload box; with a cover, the picture fills it. */}
      <label data-agency-cover-picker className={`relative grid aspect-[16/9] w-full cursor-pointer place-items-center overflow-hidden rounded-[10px] text-ink-2 outline-2 outline-offset-2 outline-transparent focus-within:outline-brand ${shownCover ? 'bg-surface-1' : 'border-[1.5px] border-dashed border-surface-3'} ${disabled ? 'opacity-60' : ''}`}>
        {cover ? <img src={cover.previewUrl} alt="" className="absolute inset-0 size-full object-cover" />
          : initial.coverUrl ? <AgencyCover src={initial.coverUrl} restricted={restrictedCover} className="absolute inset-0 size-full object-cover" /> : null}
        <span className={`relative flex flex-col items-center gap-1 px-3 text-center text-[13.5px] ${shownCover ? 'rounded-xl bg-canvas/70 px-3 py-2 text-ink' : ''}`}>
          <ImagePlus aria-hidden="true" className="size-6" />
          {uploading ? t('agency.form.coverUploading') : shownCover ? t('agency.form.coverChange') : t('agency.form.coverUpload')}
        </span>
        <input ref={coverField} type="file" accept={AGENCY_COVER_MIMES.join(',')} disabled={disabled} className="sr-only"
          aria-label={t('agency.form.cover')} aria-invalid={Boolean(errors.cover)} aria-describedby={errors.cover ? ids + 'cover-error' : undefined}
          onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; void pickCover(file); }} />
      </label>
      {errors.cover && <p id={ids + 'cover-error'} role="alert" className={agencyUi.error}>{errors.cover}</p>}
    </div>

    <div className="space-y-2">
      <label htmlFor={ids + 'intro'} className={agencyUi.label}>{t('agency.form.intro')}</label>
      <textarea id={ids + 'intro'} ref={introField} dir="auto" rows={4} maxLength={AGENCY_INTRO_MAX} value={intro} disabled={busy}
        aria-invalid={Boolean(errors.intro)} aria-describedby={errors.intro ? ids + 'intro-error' : undefined}
        onChange={event => { setIntro(event.target.value); setErrors(previous => ({ ...previous, intro: undefined })); }} className={`${agencyUi.field} resize-none`} />
      <p dir="ltr" className="text-end text-xs tabular-nums text-ink-3">{intro.length} / {AGENCY_INTRO_MAX}</p>
      {errors.intro && <p id={ids + 'intro-error'} role="alert" className={agencyUi.error}>{errors.intro}</p>}
    </div>

    <SheetAction type="submit" disabled={disabled}>{busy ? t('agency.submitting') : submitLabel}</SheetAction>
  </form>;
}

/**
 * A submitted profile, read-only: a pending creation or a pending edit. Its cover is not public
 * until the platform approves it, so it is read with the sign-in token.
 */
export function AgencyProfilePreview({ profile }: { profile: AgencyProfile }) {
  const { t } = useI18n();
  return <div>
    <div className="px-4"><AgencyCover restricted src={profile.coverUrl} className="aspect-[16/9] w-full rounded-xl bg-surface-1 object-cover" /></div>
    <div className="pt-2">
      <DetailRows rows={[
        [t('agency.form.name'), <bdi key="name">{profile.name}</bdi>],
        [t('agency.form.intro'), <span key="intro" dir="auto" className="whitespace-pre-wrap">{profile.intro || '—'}</span>],
      ]} />
    </div>
  </div>;
}
