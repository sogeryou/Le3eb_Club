import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import {
  AGENCY_ERROR_CODES as E,
  AGENCY_LEAVE_COOLDOWN_MAX_DAYS,
  AGENCY_LEAVE_COOLDOWN_MIN_DAYS,
  AGENCY_REJECTION_REASON_MAX,
  type AdminAgencyCreateApplication,
  type AdminAgencyJoinRequest,
  type AdminAgencyLeaveRequest,
  type AdminAgencyProfileChange,
  type AgencyAdminConfig,
  type AgencyDecision,
  type AgencyDecisionAction,
  type AgencyLeaveReason,
  type AgencyProfile,
} from '../shared/agency';
import { PrivateImage } from '../client/components/PrivateImage';
import { useAdminRegionCopy } from './sharedCopy';
import { useI18n } from '../client/i18n/I18nProvider';
import type { AgencyMessageKey } from '../client/i18n/agencyMessages';
import { AgencyApiError, agencyAdminApi } from '../client/services/agencyApi';
import { button, day, failed, field, panel, usePaged, type Load } from './AgencyManagement';

type QueueId = 'CREATE' | 'PROFILE' | 'JOIN' | 'LEAVE';
const QUEUES: readonly QueueId[] = ['CREATE', 'PROFILE', 'JOIN', 'LEAVE'];
/** The status that means "waiting for the platform" in each queue. */
const PENDING: Record<QueueId, string> = { CREATE: 'PENDING_REVIEW', PROFILE: 'PENDING_REVIEW', JOIN: 'PENDING_REVIEW', LEAVE: 'WAITING_PLATFORM' };

const STATUS: Record<string, AgencyMessageKey> = {
  PENDING_REVIEW: 'agency.status.pending', APPROVED: 'agency.status.approved', REJECTED: 'agency.status.rejected',
  WITHDRAWN: 'agency.status.withdrawn', EXPIRED: 'agency.status.expired',
  WAITING_OWNER: 'agency.leave.waitingOwner', OWNER_REJECTED: 'agency.leave.ownerRejected',
  WAITING_PLATFORM: 'agency.leave.waitingPlatform', PLATFORM_REJECTED: 'agency.leave.platformRejected',
};
const LEAVE_REASON: Record<AgencyLeaveReason, AgencyMessageKey> = {
  NO_TIME: 'agency.leave.reason.noTime', JOIN_ANOTHER: 'agency.leave.reason.joinAnother',
  MANAGEMENT: 'agency.leave.reason.management', OTHER: 'agency.leave.reason.other',
};
/** Server answers to a decision, by what the reviewer should be told. */
const DECISION_ERRORS: Record<string, AgencyMessageKey> = {
  [E.VERSION_CONFLICT]: 'agency.adminReview.stale',
  [E.REQUEST_ALREADY_DECIDED]: 'agency.adminReview.stale',
  [E.LEAVE_NOT_ESCALATED]: 'agency.adminReview.stale',
  [E.APPLICATION_NOT_FOUND]: 'agency.adminReview.stale',
  [E.LEAVE_REQUEST_NOT_FOUND]: 'agency.adminReview.stale',
  [E.PROFILE_CHANGE_NOT_FOUND]: 'agency.adminReview.stale',
  [E.SELF_REVIEW_FORBIDDEN]: 'agency.adminReview.self',
  [E.REGION_MISMATCH]: 'agency.adminReview.regionMismatch',
  [E.DISSOLVED]: 'agency.adminReview.dissolved',
  [E.MEMBER_GONE]: 'agency.adminReview.memberGone',
};

/** One request in any queue, reduced to what the list and the confirmation need. */
type Row = {
  id: string; version: number; status: string; canDecide: boolean; canApprove?: boolean; submittedAt: number;
  applicant: { userId?: string; nickname?: string; region?: string | null }; agencyName: string;
  /** Approving needs a written reason too (platform ruling after an owner timeout or an appeal). */
  approveNeedsReason: boolean;
  approveTitle: AgencyMessageKey; approveBody: AgencyMessageKey;
  decision?: AgencyDecision | null;
  body: ReactNode;
  decide: (action: AgencyDecisionAction, reason: string) => Promise<unknown>;
};
type Pending = { row: Row; action: AgencyDecisionAction };

function ProfileCard({ profile, token, label }: { profile: AgencyProfile; token: string; label?: string }) {
  const { t } = useI18n();
  return <div className="min-w-0 flex-1 basis-56 space-y-1.5 rounded-xl bg-white/5 p-3">
    {label && <p className="text-gray-400">{label}</p>}
    {/* Covers under review are private: they are read with the admin's token, never by a public link. */}
    {profile.coverUrl && <PrivateImage kind="cover" src={profile.coverUrl} token={token} alt="" className="aspect-[16/9] w-full max-w-xs rounded-lg bg-black/30 object-cover" />}
    <p className="break-words font-bold"><bdi>{profile.name}</bdi></p>
    <p dir="auto" className="whitespace-pre-wrap break-words text-gray-300">{profile.intro || t('agency.adminReview.noIntro')}</p>
  </div>;
}

/**
 * Platform review of guild requests: new agencies, profile changes, join requests and escalated
 * leave requests, plus the leave cooldown setting. Every decision asks for confirmation, a rejection
 * needs a reason, and the queue is read again whatever the server answers.
 */
export function AgencyReviews({ token }: { token: string }) {
  const { t } = useI18n();
  const regionNames = useAdminRegionCopy().names;
  const regionName = (region?: string | null) => region ? regionNames[region as keyof typeof regionNames] ?? region : '';
  const [queue, setQueue] = useState<QueueId>('CREATE');
  const [pendingOnly, setPendingOnly] = useState(true);
  const [revision, setRevision] = useState(0);
  const [pending, setPending] = useState<Pending | null>(null);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const status = pendingOnly ? PENDING[queue] : undefined;
  const key = (id: QueueId) => queue === id ? `${id}|${status ?? ''}|${revision}` : null;
  const creations = usePaged<AdminAgencyCreateApplication>(key('CREATE'), cursor => agencyAdminApi.createApplications(token, { status, cursor }));
  const profiles = usePaged<AdminAgencyProfileChange>(key('PROFILE'), cursor => agencyAdminApi.profileChanges(token, { status, cursor }));
  const joins = usePaged<AdminAgencyJoinRequest>(key('JOIN'), cursor => agencyAdminApi.joinRequests(token, { status, cursor }));
  const leaves = usePaged<AdminAgencyLeaveRequest>(key('LEAVE'), cursor => agencyAdminApi.leaveRequests(token, { status, cursor }));

  const line = (text: string) => <p dir="auto" className="whitespace-pre-wrap break-words text-gray-300">{text}</p>;
  const rows: Row[] = queue === 'CREATE' ? creations.items.map(item => ({
    id: item.applicationId, version: item.version, status: item.status, canDecide: item.status === 'PENDING_REVIEW', canApprove: item.canApprove,
    submittedAt: item.submittedAt, applicant: item.applicant, agencyName: item.profile.name, approveNeedsReason: false,
    approveTitle: 'agency.adminReview.approveCreate', approveBody: 'agency.adminReview.approveCreateBody', decision: item.decision,
    body: <ProfileCard profile={item.profile} token={token} />,
    decide: (action, text) => agencyAdminApi.decideCreateApplication(token, item.applicationId, { action, expectedVersion: item.version, ...(text ? { reason: text } : {}) }),
  })) : queue === 'PROFILE' ? profiles.items.map(item => ({
    id: item.changeId, version: item.version, status: item.status, canDecide: item.allowedActions.includes('APPROVE'),
    submittedAt: item.submittedAt, applicant: item.applicant, agencyName: item.agencyName, approveNeedsReason: false,
    approveTitle: 'agency.adminReview.approveProfile', approveBody: 'agency.adminReview.approveProfileBody', decision: item.decision,
    body: <div className="flex flex-wrap gap-2">
      {item.previousProfile && <ProfileCard profile={item.previousProfile} token={token} label={t('agency.adminReview.current')} />}
      <ProfileCard profile={item.profile} token={token} label={t('agency.adminReview.proposed')} />
    </div>,
    decide: (action, text) => agencyAdminApi.decideProfileChange(token, item.changeId, { action, expectedVersion: item.version, ...(text ? { reason: text } : {}) }),
  })) : queue === 'JOIN' ? joins.items.map(item => ({
    id: item.applicationId, version: item.version, status: item.status, canDecide: item.allowedActions.includes('APPROVE'),
    submittedAt: item.submittedAt, applicant: item.applicant, agencyName: item.agencyName, approveNeedsReason: false,
    approveTitle: 'agency.adminReview.approveJoin', approveBody: 'agency.adminReview.approveJoinBody', decision: item.decision,
    body: <p className="text-gray-300">{t(item.applicant.platformRole === 'PLAYER' ? 'agency.tag.player' : 'agency.tag.user')}</p>,
    decide: (action, text) => agencyAdminApi.decideJoinRequest(token, item.applicationId, { action, expectedVersion: item.version, ...(text ? { reason: text } : {}) }),
  })) : leaves.items.map(item => ({
    id: item.requestId, version: item.version, status: item.status,
    canDecide: item.status === 'WAITING_PLATFORM' && Boolean(item.escalation) && item.allowedActions.includes('APPROVE'),
    submittedAt: item.submittedAt, applicant: item.applicant, agencyName: item.agencyName,
    approveNeedsReason: item.escalation !== 'OWNER_APPROVED',
    approveTitle: 'agency.adminReview.approveLeave', approveBody: 'agency.adminReview.approveLeaveBody', decision: item.platformDecision,
    body: <div className="space-y-1">
      {item.escalation && <p className="font-bold">{t(`agency.adminReview.leave.${item.escalation}` as AgencyMessageKey)}</p>}
      <p className="text-gray-300">{t('agency.leave.reasonLabel')}: {t(LEAVE_REASON[item.reasonCode])}</p>
      {item.note && line(t('agency.adminReview.memberNote', { note: item.note }))}
      {item.ownerDecision?.reason && line(t('agency.adminReview.ownerReason', { reason: item.ownerDecision.reason }))}
      {item.appealNote && line(t('agency.adminReview.appealNote', { note: item.appealNote }))}
    </div>,
    decide: (action, text) => agencyAdminApi.decideLeaveRequest(token, item.requestId,
      { action, expectedVersion: item.version, escalation: item.escalation!, ...(text ? { reason: text } : {}) }),
  }));
  const load: Load<unknown> = queue === 'CREATE' ? creations : queue === 'PROFILE' ? profiles : queue === 'JOIN' ? joins : leaves;
  const more = queue === 'CREATE' ? creations.more : queue === 'PROFILE' ? profiles.more : queue === 'JOIN' ? joins.more : leaves.more;

  const closeConfirm = () => { setPending(null); setReason(''); setReasonError(false); };
  const reasonNeeded = pending ? pending.action === 'REJECT' || pending.row.approveNeedsReason : false;

  const confirm = async (event: FormEvent) => {
    event.preventDefault();
    if (!pending || busy) return;
    if (reasonNeeded && !reason.trim()) { setReasonError(true); return; }
    setBusy(true);
    setMessage(null);
    try {
      await pending.row.decide(pending.action, reason.trim());
      setMessage(t(pending.action === 'APPROVE' ? 'agency.adminReview.approved' : 'agency.adminReview.rejected'));
      closeConfirm();
    } catch (error) {
      if (error instanceof AgencyApiError && error.status === 422 && error.field === 'reason') {
        setReasonError(true);
        setBusy(false);
        return;
      }
      const code = error instanceof AgencyApiError ? error.code : '';
      setMessage(DECISION_ERRORS[code] ? t(DECISION_ERRORS[code])
        : failed(error) === 'forbidden' ? t('agency.admin.forbidden')
          : t('agency.admin.failed', { code: code || 'NETWORK' }));
      closeConfirm();
    } finally {
      setBusy(false);
    }
    // Whatever happened, show what the server holds now.
    setRevision(value => value + 1);
  };

  const names = (row: Row) => ({ name: row.agencyName, applicant: row.applicant.nickname });

  return <section data-admin-agency-reviews className={`${panel} mb-4 space-y-3 text-xs`}>
    <div className="flex flex-wrap items-center gap-2">
      <h2 className="me-auto text-sm font-black">{t('agency.adminReview.title')}</h2>
      <label className="text-gray-400" htmlFor="admin-agency-review-status">{t('agency.admin.filter')}</label>
      <select id="admin-agency-review-status" value={pendingOnly ? 'PENDING' : ''} className={field}
        onChange={event => { setPendingOnly(event.target.value === 'PENDING'); closeConfirm(); }}>
        <option value="PENDING">{t('agency.status.pending')}</option>
        <option value="">{t('agency.admin.all')}</option>
      </select>
      <button type="button" onClick={() => setRevision(value => value + 1)} className={`${button} bg-white/10 hover:bg-white/20`}>{t('agency.admin.refresh')}</button>
    </div>
    <div role="tablist" className="flex flex-wrap gap-2">
      {QUEUES.map(id => <button key={id} type="button" role="tab" aria-selected={queue === id} data-admin-review-tab={id}
        onClick={() => { setQueue(id); closeConfirm(); setMessage(null); }}
        className={`${button} ${queue === id ? 'bg-white/20' : 'bg-white/5 hover:bg-white/10'}`}>{t(`agency.adminReview.tab.${id}` as AgencyMessageKey)}</button>)}
    </div>
    {message && <p role="status" className="rounded-xl bg-white/10 px-3 py-2">{message}</p>}
    {load.status === 'forbidden' ? <p role="alert" className="text-rose-300">{t('agency.admin.forbidden')}</p>
      : load.status === 'error' ? <p role="alert" className="text-rose-300">{t('agency.admin.loadFailed')}</p>
        : load.status === 'ready' && !rows.length ? <p className="py-6 text-center text-gray-400">{t('agency.adminReview.empty')}</p>
          : load.status === 'loading' ? <p role="status" className="text-gray-400">…</p> : null}
    <ul className="divide-y divide-white/5">
      {rows.map(row => <li key={row.id} data-admin-review={row.id} data-status={row.status} className="space-y-2 py-3">
        <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
          <div className="min-w-0 flex-1 basis-60 space-y-0.5">
            <p className="break-words font-bold"><bdi>{row.agencyName}</bdi> <span className="ms-1 rounded bg-white/10 px-1.5 py-0.5 font-normal">{STATUS[row.status] ? t(STATUS[row.status]) : row.status}</span></p>
            <p className="break-words text-gray-400">
              {t('agency.adminReview.applicant')}: <bdi>{row.applicant.nickname}</bdi> (<bdi dir="ltr">{row.applicant.userId}</bdi>)
              {row.applicant.region ? <> · {regionName(row.applicant.region)}</> : null} · {t('agency.adminReview.submitted', { date: day(row.submittedAt) })}
            </p>
          </div>
          {row.canDecide && <div className="flex shrink-0 gap-2">
            {row.canApprove !== false && <button type="button" disabled={busy || Boolean(pending)} data-admin-review-approve
              onClick={() => { setPending({ row, action: 'APPROVE' }); setMessage(null); }}
              className={`${button} bg-brand text-white hover:opacity-90`}>{t('agency.review.approve')}</button>}
            <button type="button" disabled={busy || Boolean(pending)} data-admin-review-reject
              onClick={() => { setPending({ row, action: 'REJECT' }); setMessage(null); }}
              className={`${button} bg-white/10 hover:bg-white/20`}>{t('agency.review.reject')}</button>
          </div>}
        </div>
        {row.body}
        {row.decision?.reason && <p dir="auto" className="whitespace-pre-wrap break-words text-gray-400">{t('agency.adminReview.decisionReason', { reason: row.decision.reason })}</p>}
        {pending?.row.id === row.id && <form onSubmit={event => void confirm(event)} data-admin-review-confirm={pending.action}
          className={`space-y-2 rounded-xl border p-3 ${pending.action === 'REJECT' ? 'border-rose-400/40 bg-rose-500/10' : 'border-brand/40 bg-brand/10'}`}>
          <p className="font-bold">{t(pending.action === 'APPROVE' ? row.approveTitle : 'agency.adminReview.rejectTitle', names(row))}</p>
          <p className="text-gray-300">{t(pending.action === 'APPROVE' ? row.approveBody : 'agency.adminReview.rejectBody', names(row))}</p>
          {/* Only a leave ruling keeps a reason with an approval; elsewhere the server would drop it. */}
          {(reasonNeeded || queue === 'LEAVE') && <>
            <label htmlFor="admin-agency-review-reason" className="block text-gray-300">{t(reasonNeeded ? 'agency.admin.reason' : 'agency.adminReview.reasonOptional')}</label>
            <textarea id="admin-agency-review-reason" rows={3} dir="auto" maxLength={AGENCY_REJECTION_REASON_MAX} value={reason} disabled={busy}
              aria-invalid={reasonError} onChange={event => { setReason(event.target.value); setReasonError(false); }}
              className={`${field} w-full`} />
          </>}
          {reasonError && <p role="alert" className="text-rose-300">{t('agency.admin.reasonRequired')}</p>}
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className={`${button} ${pending.action === 'REJECT' ? 'bg-rose-600 hover:bg-rose-500' : 'bg-brand text-white hover:opacity-90'}`}>{t('agency.admin.confirm')}</button>
            <button type="button" disabled={busy} onClick={closeConfirm} className={`${button} bg-white/10`}>{t('agency.admin.cancel')}</button>
          </div>
        </form>}
      </li>)}
    </ul>
    {load.status === 'ready' && load.nextCursor && <button type="button" onClick={() => void more()}
      className={`${button} w-full bg-white/10 hover:bg-white/20`}>{t('agency.admin.loadMore')}</button>}
    <CooldownSetting token={token} />
  </section>;
}

/** The platform-wide wait after leaving an agency. Each change needs a reason and is kept in the audit trail. */
function CooldownSetting({ token }: { token: string }) {
  const { t } = useI18n();
  const [config, setConfig] = useState<AgencyAdminConfig | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'forbidden' | 'error'>('loading');
  const [days, setDays] = useState('');
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState<'days' | 'reason' | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    agencyAdminApi.config(token).then(value => { if (live) { setConfig(value); setDays(String(value.leaveCooldownDays)); setState('ready'); } })
      .catch(error => { if (live) setState(failed(error)); });
    return () => { live = false; };
  }, [token]);

  if (state === 'forbidden' || state === 'loading') return null;
  const save = async (event: FormEvent) => {
    event.preventDefault();
    const value = Number(days);
    if (!/^\d+$/.test(days.trim()) || value < AGENCY_LEAVE_COOLDOWN_MIN_DAYS || value > AGENCY_LEAVE_COOLDOWN_MAX_DAYS) { setProblem('days'); return; }
    if (!reason.trim()) { setProblem('reason'); return; }
    setBusy(true);
    setMessage(null);
    try {
      const next = await agencyAdminApi.updateCooldown(token, { leaveCooldownDays: value, reason: reason.trim() });
      setConfig(next);
      setDays(String(next.leaveCooldownDays));
      setReason('');
      setMessage(t('agency.adminReview.config.saved'));
    } catch (error) {
      setMessage(failed(error) === 'forbidden' ? t('agency.admin.forbidden')
        : t('agency.admin.failed', { code: error instanceof AgencyApiError ? error.code || 'NETWORK' : 'NETWORK' }));
    } finally {
      setBusy(false);
    }
  };
  return <form onSubmit={event => void save(event)} data-admin-agency-cooldown className="space-y-2 border-t border-white/10 pt-3">
    <h3 className="font-black">{t('agency.adminReview.config.title')}</h3>
    {state === 'error' && <p role="alert" className="text-rose-300">{t('agency.admin.loadFailed')}</p>}
    {config && <p className="text-gray-300">{t('agency.adminReview.config.current', { days: config.leaveCooldownDays })}</p>}
    {config && <div className="flex flex-wrap items-end gap-2">
      <label className="block">
        <span className="block pb-1 text-gray-400">{t('agency.adminReview.config.days')}</span>
        <input inputMode="numeric" dir="ltr" value={days} disabled={busy} aria-invalid={problem === 'days'}
          onChange={event => { setDays(event.target.value); setProblem(null); }} className={`${field} w-24`} />
      </label>
      <label className="block min-w-0 flex-1 basis-56">
        <span className="block pb-1 text-gray-400">{t('agency.admin.reason')}</span>
        <input dir="auto" maxLength={AGENCY_REJECTION_REASON_MAX} value={reason} disabled={busy} aria-invalid={problem === 'reason'}
          onChange={event => { setReason(event.target.value); setProblem(null); }} className={`${field} w-full`} />
      </label>
      <button type="submit" disabled={busy || Number(days) === config.leaveCooldownDays} className={`${button} bg-white/10 hover:bg-white/20`}>{t('agency.adminReview.config.save')}</button>
    </div>}
    {problem && <p role="alert" className="text-rose-300">{t(problem === 'days' ? 'agency.adminReview.config.invalid' : 'agency.admin.reasonRequired')}</p>}
    {message && <p role="status" className="rounded-xl bg-white/10 px-3 py-2">{message}</p>}
  </form>;
}
