import { useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { AGENCY_LEAVE_REASONS, AGENCY_NOTE_MAX, type AgencyEntry, type AgencyLeaveReason, type AgencyLeaveRequest } from '@shared/agency';
import { useApp } from '../../app/AppContext';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { intlLocale } from '../../i18n/format';
import { useI18n } from '../../i18n/I18nProvider';
import type { AgencyMessageKey } from '../../i18n/agencyMessages';
import { agencyApi } from '../../services/agencyApi';
import { leaveInProgress, leaveStatusCopy } from './AgencyCenterPage';
import { AgencyLoadState, AgencyPage, AgencyTime, CooldownLine, DetailRows, agencyTimeText, agencyUi } from './AgencyParts';
import { useAgencyAction, useAgencyEntry } from './agencyState';

export const leaveReasonCopy: Record<AgencyLeaveReason, AgencyMessageKey> = {
  NO_TIME: 'agency.leave.reason.noTime',
  JOIN_ANOTHER: 'agency.leave.reason.joinAnother',
  MANAGEMENT: 'agency.leave.reason.management',
  OTHER: 'agency.leave.reason.other',
};

/**
 * Leave Agency. A member picks a reason and sends the request; the owner reviews it, then the
 * platform gives the final approval. Until then the member stays in the agency. The page shows
 * the form, the progress of a request under review, or the cooldown once the member has left.
 */
export function AgencyLeavePage() {
  const { t } = useI18n();
  const agency = useAgencyEntry();
  const entry = agency.entry;
  const title = t('agency.leave');
  if (!entry) return <AgencyPage title={title}><AgencyLoadState status={agency.status} retry={() => void agency.reload()} /></AgencyPage>;
  const request = entry.leaveRequest;

  if (entry.role === 'NONE' && request?.status === 'APPROVED') {
    return <AgencyPage title={title}>
      <p data-agency-status className="px-4 pb-1 pt-2 text-base font-bold">{t('agency.leave.left')}</p>
      <div className="px-4 pt-2">
        <DetailRows rows={[
          [t('agency.agency'), <bdi key="agency">{request.agencyName}</bdi>],
          [t('agency.leave.leftAt'), <AgencyTime key="left" value={request.leftAt} />],
        ]} />
      </div>
      {entry.cooldownUntil && <CooldownLine until={entry.cooldownUntil} />}
    </AgencyPage>;
  }
  if (entry.role === 'OWNER') return <AgencyPage title={title}><p role="status" className="px-4 py-8 text-sm leading-relaxed text-gray-300">{t('agency.leave.ownerNotice')}</p></AgencyPage>;
  if (entry.role !== 'MEMBER' || !entry.agency) return <AgencyPage title={title}><p role="status" className="px-4 py-8 text-sm text-gray-300">{t('agency.unavailable')}</p></AgencyPage>;

  return <AgencyPage title={title}>
    {leaveInProgress(request)
      ? <LeaveProgress request={request} reload={agency.reload} />
      : <LeaveForm entry={entry} agencyId={entry.agency.id} reload={agency.reload} />}
  </AgencyPage>;
}

function LeaveForm({ entry, agencyId, reload }: { entry: AgencyEntry; agencyId: string; reload: () => Promise<void> }) {
  const { t, locale } = useI18n();
  const { authToken, notify } = useApp();
  const action = useAgencyAction();
  const [reason, setReason] = useState<AgencyLeaveReason | null>(null);
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<{ reasonCode?: string; note?: string }>({});
  const noteField = useRef<HTMLTextAreaElement>(null);
  const firstReason = useRef<HTMLInputElement>(null);
  const ids = useId();
  const previous = entry.leaveRequest;
  const allowed = entry.allowedActions.includes('REQUEST_LEAVE');
  const cooldown = new Intl.NumberFormat(intlLocale(locale), { style: 'unit', unit: 'day', unitDisplay: 'long' }).format(entry.leaveCooldownDays);
  const busy = Boolean(action.busy);

  return <form noValidate className="space-y-5 px-4 pt-1" onSubmit={async event => {
    event.preventDefault();
    if (busy || !authToken || !allowed) return;
    if (!reason) {
      setErrors({ reasonCode: t('agency.error.fieldReasonCode') });
      firstReason.current?.focus();
      return;
    }
    setErrors({});
    const failure = await action.run('leave', async () => {
      await agencyApi.requestLeave(authToken, agencyId, { reasonCode: reason, note: note.trim() });
      notify(t('agency.leave.submitted'));
      await reload();
    });
    if (failure && failure !== 'busy' && failure.kind === 'field') {
      if (failure.field === 'note') { setErrors({ note: t(failure.message) }); noteField.current?.focus(); }
      else if (failure.field === 'reasonCode') { setErrors({ reasonCode: t(failure.message) }); firstReason.current?.focus(); }
    }
  }}>
    {previous?.status === 'PLATFORM_REJECTED' && <p role="status" className="text-sm leading-relaxed text-rose-300">
      {t('agency.leave.platformRejectedLine')}{previous.platformDecision?.reason ? <> {t('agency.reason')}: <bdi dir="auto" className="break-words">{previous.platformDecision.reason}</bdi></> : null}
    </p>}
    <fieldset disabled={busy || !allowed} aria-describedby={errors.reasonCode ? ids + 'reason-error' : undefined}>
      <legend className={agencyUi.label}>{t('agency.leave.reasonLabel')}</legend>
      <div className="mt-2 divide-y divide-white/[0.07] border-y border-white/[0.07]">
        {AGENCY_LEAVE_REASONS.map((code, index) => <label key={code} className="flex min-h-12 cursor-pointer items-center gap-3 py-2 text-[15px]">
          <input ref={index === 0 ? firstReason : undefined} type="radio" name={ids + 'reason'} value={code} checked={reason === code}
            onChange={() => { setReason(code); setErrors(current => ({ ...current, reasonCode: undefined })); }} className="size-5 shrink-0 accent-purple-500" />
          <span>{t(leaveReasonCopy[code])}</span>
        </label>)}
      </div>
      {errors.reasonCode && <p id={ids + 'reason-error'} role="alert" className="pt-2 text-sm text-rose-300">{errors.reasonCode}</p>}
    </fieldset>

    <div className="space-y-2">
      <label htmlFor={ids + 'note'} className={agencyUi.label}>{t('agency.leave.noteLabel')}</label>
      <textarea id={ids + 'note'} ref={noteField} dir="auto" rows={3} maxLength={AGENCY_NOTE_MAX} value={note} disabled={busy || !allowed}
        aria-invalid={Boolean(errors.note)} aria-describedby={errors.note ? ids + 'note-error' : undefined}
        onChange={event => { setNote(event.target.value); setErrors(current => ({ ...current, note: undefined })); }} className={agencyUi.field} />
      {errors.note && <p id={ids + 'note-error'} role="alert" className="text-sm text-rose-300">{errors.note}</p>}
    </div>

    <ul data-agency-leave-rules className={`list-disc space-y-1 ps-5 ${agencyUi.note}`}>
      <li>{t('agency.leave.ruleReview')}</li>
      <li>{t('agency.leave.ruleTimeout')}</li>
      <li>{t('agency.leave.ruleMember')}</li>
      <li>{t('agency.leave.ruleCooldown', { duration: cooldown })}</li>
    </ul>

    {!allowed && <p role="status" className="text-sm text-gray-300">{t('agency.unavailable')}</p>}
    <button type="submit" disabled={busy || !allowed} className={agencyUi.primary}>{busy ? t('agency.submitting') : t('agency.leave.submit')}</button>
  </form>;
}

function LeaveProgress({ request, reload }: { request: AgencyLeaveRequest; reload: () => Promise<void> }) {
  const { t, locale } = useI18n();
  const { authToken, notify } = useApp();
  const action = useAgencyAction();
  const [confirming, setConfirming] = useState<'WITHDRAW' | 'APPEAL' | null>(null);
  const busy = Boolean(action.busy);
  // Submitted → owner review → platform review → left. An owner refusal stops at the owner step.
  const current = request.status === 'WAITING_PLATFORM' ? 2 : 1;
  const steps = [t('agency.leave.stepSubmitted'), t('agency.leave.stepOwner'), t('agency.leave.stepPlatform'), t('agency.leave.stepLeft')];
  const explanation: AgencyMessageKey | null = request.status === 'WAITING_PLATFORM'
    ? request.escalation === 'OWNER_TIMEOUT' ? 'agency.leave.platformAfterTimeout'
      : request.escalation === 'APPEAL' ? 'agency.leave.platformAfterAppeal' : 'agency.leave.platformAfterOwner'
    : request.status === 'OWNER_REJECTED' ? 'agency.leave.ownerRejectedLine' : null;

  const perform = async (kind: 'WITHDRAW' | 'APPEAL') => {
    if (!authToken) return;
    await action.run(kind, async () => {
      if (kind === 'WITHDRAW') await agencyApi.withdrawLeave(authToken, request.requestId, request.version);
      else await agencyApi.appealLeave(authToken, request.requestId, request.version);
      notify(t(kind === 'WITHDRAW' ? 'agency.withdrawn' : 'agency.leave.appealed'));
      await reload();
    });
    setConfirming(null);
  };

  return <div className="px-4 pt-1">
    <p data-agency-status className={`text-base font-bold ${request.status === 'OWNER_REJECTED' ? 'text-rose-300' : 'text-amber-300'}`}>{t(leaveStatusCopy[request.status])}</p>
    <ol aria-label={t('agency.leave.progress')} className="pb-1 pt-4">
      {steps.map((label, index) => <li key={label} aria-current={index === current ? 'step' : undefined}
        className={`relative flex gap-3 pb-[18px] text-[14.5px] last:pb-0 ${index > current ? 'text-gray-500' : index === current ? 'font-bold text-white' : 'text-white'}`}>
        <span aria-hidden="true" className={`relative z-[1] mt-1 size-3 shrink-0 rounded-full ${index <= current ? request.status === 'OWNER_REJECTED' && index === current ? 'bg-rose-400' : 'bg-purple-500' : 'bg-white/15'}`} />
        {index < steps.length - 1 && <span aria-hidden="true" className={`absolute -bottom-1 start-[5px] top-3.5 w-0.5 ${index < current ? 'bg-purple-500' : 'bg-white/15'}`} />}
        {label}
      </li>)}
    </ol>

    <div className={`space-y-1 pt-3 ${agencyUi.note}`}>
      {request.status === 'WAITING_OWNER' && <p>{t('agency.leave.ownerDeadline', { date: agencyTimeText(request.ownerDeadlineAt) })}</p>}
      {explanation && <p>{t(explanation)}</p>}
      {request.status === 'OWNER_REJECTED' && request.ownerDecision?.reason && (
        <p className="text-rose-300">{t('agency.reason')}: <bdi dir="auto" className="break-words">{request.ownerDecision.reason}</bdi></p>
      )}
      <p>{t('agency.leave.stillMember')}</p>
    </div>

    <div className="pt-4">
      <DetailRows rows={[
        [t('agency.leave.reasonLabel'), t(leaveReasonCopy[request.reasonCode] ?? 'agency.leave.reason.other')],
        ...(request.note ? [[t('agency.leave.noteLabel'), <span key="note" dir="auto" className="whitespace-pre-wrap">{request.note}</span>] as [string, ReactNode]] : []),
        [t('agency.submittedAt'), <AgencyTime key="submitted" value={request.submittedAt} />],
      ]} />
    </div>

    <div className="space-y-3 pt-6">
      {request.allowedActions.includes('APPEAL') && <button type="button" disabled={busy} aria-haspopup="dialog" className={agencyUi.primary}
        onClick={() => setConfirming('APPEAL')}>{t('agency.leave.appeal')}</button>}
      {request.allowedActions.includes('WITHDRAW') && <button type="button" disabled={busy} aria-haspopup="dialog" className={agencyUi.secondary}
        onClick={() => setConfirming('WITHDRAW')}>{t('agency.leave.withdraw')}</button>}
    </div>
    <ConfirmDialog open={confirming !== null} busy={busy} ar={locale === 'ar'}
      title={t(confirming === 'APPEAL' ? 'agency.leave.appealConfirm' : 'agency.leave.withdrawConfirm')}
      description={confirming === 'APPEAL' ? t('agency.leave.appealNote') : t('agency.leave.withdrawNote')}
      onDismiss={() => setConfirming(null)} onConfirm={() => { if (confirming) void perform(confirming); }} />
  </div>;
}
