import { useCallback, useEffect, useState } from 'react';
import {
  PLAYER_APPLICATION_ERROR_CODES as E,
  PLAYER_REJECTION_REASON_MAX,
  PLAYER_SUBMITTED_APPLICATION_STATUSES,
  PLAYER_VOICE_REMOVAL_REASON_MAX,
  type PlayerApplicationDetail,
  type PlayerSubmittedApplicationStatus,
} from '../shared/playerApplications';
import { gameFields, gameLabel } from '../shared/gameOptions';
import { PrivateImage } from '../client/components/PrivateImage';
import { adminGameLabel, adminServiceUnit, useAdminRegionCopy } from './sharedCopy';
import { useAdminLocale } from './adminLocale';
import { adminTime } from './format';
import { VoiceClip } from '../client/voice/VoiceKey';
import { stopVoice } from '../client/voice/voicePlayer';
import { useI18n } from '../client/i18n/I18nProvider';
import { localizeServiceUnit } from '../client/i18n/serviceUnit';
import { AgencyApiError } from '../client/services/agencyApi';
import { playerApplicationApi, type PlayerApplicationQueueItem } from '../client/services/playerApplicationApi';

type Queue = { status: 'loading' | 'error' | 'ready'; items: PlayerApplicationQueueItem[]; nextCursor: string | null };
type Detail = { status: 'loading' } | { status: 'error'; forbidden: boolean } | { status: 'ready'; detail: PlayerApplicationDetail };

const panel = 'rounded-2xl border border-white/10 bg-white/5 p-4';
const button = 'rounded-xl px-3 py-2 text-xs font-bold transition-colors disabled:opacity-40';
const time = adminTime;

/** Codes that mean another reviewer (the agency owner or another admin) decided first. */
const TAKEN = new Set<string>([E.ALREADY_DECIDED, E.VERSION_CONFLICT, E.NOT_PENDING]);

/**
 * Per-game player applications for the platform: a queue by status, the full application with its
 * private screenshots (each one read with the admin's sign-in), and approve / reject. The agency
 * owner decides on the same application; whoever decides first wins, and the other side sees the
 * latest state after a refresh.
 */
export function PlayerApplicationReview({ token }: { token: string }) {
  const { t } = useI18n();
  const admin = useAdminLocale();
  const regionNames = useAdminRegionCopy().names;
  const regionName = (region?: string | null) => region ? regionNames[region as keyof typeof regionNames] ?? region : '—';
  const [status, setStatus] = useState<PlayerSubmittedApplicationStatus>('PENDING_REVIEW');
  const [queue, setQueue] = useState<Queue>({ status: 'loading', items: [], nextCursor: null });
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<'APPROVE' | 'REJECT' | 'REMOVE_VOICE' | null>(null);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState(false);
  const [busy, setBusy] = useState(false);

  const loadQueue = useCallback(async (cursor?: string) => {
    setQueue(previous => ({ ...previous, status: 'loading', ...(cursor ? {} : { items: [] }) }));
    try {
      const page = await playerApplicationApi.adminQueue(token, { status, cursor });
      setQueue(previous => ({ status: 'ready', items: cursor ? [...previous.items, ...page.items] : page.items, nextCursor: page.nextCursor }));
    } catch {
      setQueue(previous => ({ ...previous, status: 'error' }));
    }
  }, [token, status]);
  useEffect(() => { void loadQueue(); }, [loadQueue]);

  const loadDetail = useCallback(async (applicationId: string) => {
    setDetail({ status: 'loading' });
    try {
      setDetail({ status: 'ready', detail: await playerApplicationApi.detail(token, applicationId) });
    } catch (error) {
      setDetail({ status: 'error', forbidden: error instanceof AgencyApiError && error.status === 403 });
    }
  }, [token]);

  const select = (applicationId: string) => {
    stopVoice();
    setSelected(applicationId);
    setMessage(null);
    setConfirming(null);
    setReason('');
    setReasonError(false);
    void loadDetail(applicationId);
  };

  const refresh = () => {
    void loadQueue();
    if (selected) void loadDetail(selected);
  };

  const decide = async (current: PlayerApplicationDetail, action: 'APPROVE' | 'REJECT') => {
    if (busy) return;
    if (action === 'REJECT' && !reason.trim()) { setReasonError(true); return; }
    setBusy(true);
    setMessage(null);
    try {
      await playerApplicationApi.decide(token, current.applicationId, {
        action, expectedVersion: current.version, ...(action === 'REJECT' ? { reason: reason.trim() } : {}),
      });
      setMessage(t(action === 'APPROVE' ? 'admin.playerApps.approved' : 'admin.playerApps.rejected'));
      setConfirming(null);
      setReason('');
    } catch (error) {
      const code = error instanceof AgencyApiError ? error.code : '';
      if (error instanceof AgencyApiError && error.status === 422 && error.field === 'reason') { setReasonError(true); setBusy(false); return; }
      setMessage(TAKEN.has(code) ? t('admin.playerApps.taken')
        : error instanceof AgencyApiError && error.status === 403 ? t('admin.playerApps.forbidden')
          : t('admin.playerApps.failed', { code: code || 'NETWORK' }));
      setConfirming(null);
    } finally {
      setBusy(false);
    }
    // Whatever happened, show what the server holds now.
    void loadQueue();
    void loadDetail(current.applicationId);
  };

  // Takes the approved recording off the game. Nothing else about the application changes.
  const removeVoice = async (current: PlayerApplicationDetail) => {
    if (busy) return;
    if (!reason.trim()) { setReasonError(true); return; }
    setBusy(true);
    setMessage(null);
    try {
      const result = await playerApplicationApi.removeVoice(token, current.applicationId, reason.trim());
      stopVoice();
      setMessage(t(result.removed ? 'admin.playerApps.voiceRemoved' : 'admin.playerApps.voiceAlreadyRemoved'));
      setConfirming(null);
      setReason('');
    } catch (error) {
      const code = error instanceof AgencyApiError ? error.code : '';
      if (error instanceof AgencyApiError && error.status === 422 && error.field === 'reason') { setReasonError(true); setBusy(false); return; }
      setMessage(error instanceof AgencyApiError && error.status === 403 ? t('admin.playerApps.forbidden')
        : t('admin.playerApps.failed', { code: code || 'NETWORK' }));
      setConfirming(null);
    } finally {
      setBusy(false);
    }
    void loadDetail(current.applicationId);
  };

  return <section data-admin-player-applications className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
    <div className={`${panel} space-y-3`}>
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-xs text-gray-400" htmlFor="player-app-status">{t('admin.playerApps.filter')}</label>
        <select id="player-app-status" value={status} onChange={event => { setStatus(event.target.value as PlayerSubmittedApplicationStatus); setSelected(null); setDetail(null); }}
          className="rounded-xl bg-[#07382a] p-2 text-xs">
          {PLAYER_SUBMITTED_APPLICATION_STATUSES.map(value => <option key={value} value={value}>{t(`admin.playerApps.status.${value}`)}</option>)}
        </select>
        <button type="button" onClick={refresh} className={`${button} ms-auto bg-white/10 hover:bg-white/20`}>{t('admin.playerApps.refresh')}</button>
      </div>
      {queue.status === 'error' && <p role="alert" className="text-xs text-rose-300">{t('admin.playerApps.loadFailed')}</p>}
      {queue.status === 'ready' && !queue.items.length && <p className="py-6 text-center text-xs text-gray-400">{t('admin.playerApps.empty')}</p>}
      <ul className="divide-y divide-white/5">
        {queue.items.map(item => <li key={item.applicationId}>
          <button type="button" data-player-app={item.applicationId} onClick={() => select(item.applicationId)}
            className={`flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-start text-xs hover:bg-white/5 ${selected === item.applicationId ? 'bg-white/10' : ''}`}>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-bold"><bdi>{item.applicant.nickname}</bdi> · <bdi>{item.gameName}</bdi></span>
              <span className="block truncate text-gray-400">{t(`admin.playerApps.type.${item.type}`)} · {regionName(item.region)} · {time(item.submittedAt)}</span>
            </span>
            <span className="shrink-0 text-gray-300">{t(`admin.playerApps.status.${item.status}`)}</span>
          </button>
        </li>)}
      </ul>
      {queue.status === 'loading' && <p role="status" className="text-xs text-gray-400">…</p>}
      {queue.status === 'ready' && queue.nextCursor && <button type="button" onClick={() => void loadQueue(queue.nextCursor ?? undefined)}
        className={`${button} w-full bg-white/10 hover:bg-white/20`}>{t('admin.playerApps.loadMore')}</button>}
    </div>

    <div className={`${panel} space-y-4 text-xs`} data-admin-player-detail>
      {!detail && <p className="py-6 text-center text-gray-400">{t('admin.playerApps.select')}</p>}
      {detail?.status === 'loading' && <p role="status" className="text-gray-400">…</p>}
      {detail?.status === 'error' && <p role="alert" className="text-rose-300">{detail.forbidden ? t('admin.playerApps.forbidden') : t('admin.playerApps.loadFailed')}</p>}
      {message && <p role="status" className="rounded-xl bg-white/10 px-3 py-2">{message}</p>}
      {detail?.status === 'ready' && (() => {
        const d = detail.detail;
        const facts: [string, string][] = [
          [t('admin.playerApps.applicant'), `${d.applicant.nickname} (${d.applicant.userId})`],
          [t('admin.playerApps.game'), d.gameName],
          [t('admin.playerApps.type'), t(`admin.playerApps.type.${d.type}`)],
          [t('admin.playerApps.region'), regionName(d.region)],
          [t('admin.playerApps.agency'), d.agencyId ?? t('admin.playerApps.noAgency')],
          [t('admin.playerApps.submittedAt'), time(d.submittedAt)],
          ...([[t('player.apply.account'), d.gameDetails.gameAccountId], ...gameFields.map(field => [adminGameLabel(field, admin.locale), d.gameDetails[field]] as const)] as const)
            .filter(([, value]) => value).map(([label, value]) => [label, String(value)] as [string, string]),
        ];
        const pending = d.status === 'PENDING_REVIEW';
        const canDecide = pending && d.allowedActions.includes('APPROVE');
        return <>
          <div className="flex items-center gap-2">
            <h2 className="flex-1 text-sm font-black"><bdi>{d.applicant.nickname}</bdi> · <bdi>{d.gameName}</bdi></h2>
            <span className="rounded-lg bg-white/10 px-2 py-1">{t(`admin.playerApps.status.${d.status}`)}</span>
          </div>
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5">
            {facts.map(([label, value]) => <div key={label} className="contents">
              <dt className="text-gray-400">{label}</dt><dd className="break-words"><bdi>{value}</bdi></dd>
            </div>)}
          </dl>
          <p className="whitespace-pre-wrap break-words rounded-xl bg-white/5 p-3" dir="auto">{d.gameDetails.introduction}</p>

          <div className="flex flex-wrap gap-2" data-admin-player-evidence>
            {d.gameDetails.evidenceAttachments.map((file, index) => <PrivateImage key={file.attachmentId} src={file.accessPath} token={token}
              alt={t('player.apply.screenshotAlt', { index: index + 1 })} className="h-32 w-32 rounded-xl bg-black/30 object-cover" />)}
          </div>
          <div className="flex items-start gap-3">
            <PrivateImage src={d.presentation.coverUrl} token={token} alt={t('player.apply.coverImage')} className="h-32 w-24 shrink-0 rounded-xl bg-black/30 object-cover" />
            <p className="break-words" dir="auto">{d.presentation.coverIntro}</p>
          </div>
          <div data-admin-player-voice>
            <p className="text-gray-400">{t('voice.review')}</p>
            {d.presentation.voiceGreeting
              ? <VoiceClip key={d.applicationId + ':' + d.version} tone="admin" src={d.presentation.voiceGreeting.accessPath} token={token} durationSec={d.presentation.voiceGreeting.durationSec} />
              : <p>{t('voice.reviewNone')}</p>}
            {d.presentation.voiceGreeting?.removable && confirming !== 'REMOVE_VOICE' && <button type="button" data-admin-voice-remove
              onClick={() => { setConfirming('REMOVE_VOICE'); setReason(''); setReasonError(false); }}
              className={`${button} mt-2 bg-rose-600 hover:bg-rose-500`}>{t('admin.playerApps.voiceRemove')}</button>}
            {d.presentation.voiceGreeting?.removable && confirming === 'REMOVE_VOICE' && <form data-admin-voice-remove-confirm
              className="mt-2 space-y-2 rounded-xl bg-white/5 p-3" onSubmit={event => { event.preventDefault(); void removeVoice(d); }}>
              <p>{t('admin.playerApps.voiceRemoveConfirm')}</p>
              <label htmlFor="player-voice-reason" className="block text-gray-300">{t('admin.playerApps.voiceRemoveReason', { max: PLAYER_VOICE_REMOVAL_REASON_MAX })}</label>
              <textarea id="player-voice-reason" rows={2} dir="auto" maxLength={PLAYER_VOICE_REMOVAL_REASON_MAX} value={reason} disabled={busy}
                aria-invalid={reasonError} onChange={event => { setReason(event.target.value); setReasonError(false); }}
                className="w-full rounded-xl bg-[#07382a] p-2" />
              {reasonError && <p role="alert" className="text-rose-300">{t('admin.playerApps.reasonRequired')}</p>}
              <div className="flex gap-2">
                <button type="submit" disabled={busy} className={`${button} bg-rose-600 hover:bg-rose-500`}>{t('admin.playerApps.voiceRemove')}</button>
                <button type="button" disabled={busy} onClick={() => { setConfirming(null); setReasonError(false); }} className={`${button} bg-white/10`}>{t('admin.playerApps.cancel')}</button>
              </div>
            </form>}
          </div>
          {d.services.map((service, index) => <p key={index} className="rounded-xl bg-white/5 p-3">
            <bdi className="font-bold">{service.name}</bdi> · {service.unitPrice} / {adminServiceUnit(service.unit, admin.locale)}
            <span className="block text-gray-400" dir="auto">{service.description}</span>
          </p>)}

          {d.decision && <p className="rounded-xl bg-white/5 p-3">
            {t('admin.playerApps.decision')}: {t(`admin.playerApps.status.${d.decision.action === 'APPROVE' ? 'APPROVED' : 'REJECTED'}`)} · {t(`admin.playerApps.decidedBy.${d.decision.source}`)} · {time(d.decision.decidedAt)}
            {d.decision.reason && <span className="block break-words text-gray-300" dir="auto">{d.decision.reason}</span>}
          </p>}

          {canDecide && !confirming && <div className="flex gap-2">
            <button type="button" data-admin-approve onClick={() => setConfirming('APPROVE')} className={`${button} bg-emerald-600 hover:bg-emerald-500`}>{t('admin.playerApps.approve')}</button>
            <button type="button" data-admin-reject onClick={() => setConfirming('REJECT')} className={`${button} bg-rose-600 hover:bg-rose-500`}>{t('admin.playerApps.reject')}</button>
          </div>}
          {canDecide && confirming === 'APPROVE' && <div className="space-y-2 rounded-xl bg-white/5 p-3">
            <p>{t('admin.playerApps.approveConfirm')}</p>
            <div className="flex gap-2">
              <button type="button" disabled={busy} onClick={() => void decide(d, 'APPROVE')} className={`${button} bg-emerald-600 hover:bg-emerald-500`}>{t('admin.playerApps.confirm')}</button>
              <button type="button" disabled={busy} onClick={() => setConfirming(null)} className={`${button} bg-white/10`}>{t('admin.playerApps.cancel')}</button>
            </div>
          </div>}
          {canDecide && confirming === 'REJECT' && <form className="space-y-2 rounded-xl bg-white/5 p-3" onSubmit={event => { event.preventDefault(); void decide(d, 'REJECT'); }}>
            <label htmlFor="player-app-reason" className="block text-gray-300">{t('admin.playerApps.reason')}</label>
            <textarea id="player-app-reason" rows={3} dir="auto" maxLength={PLAYER_REJECTION_REASON_MAX} value={reason} disabled={busy}
              aria-invalid={reasonError} onChange={event => { setReason(event.target.value); setReasonError(false); }}
              className="w-full rounded-xl bg-[#07382a] p-2" />
            {reasonError && <p role="alert" className="text-rose-300">{t('admin.playerApps.reasonRequired')}</p>}
            <div className="flex gap-2">
              <button type="submit" disabled={busy} className={`${button} bg-rose-600 hover:bg-rose-500`}>{t('admin.playerApps.reject')}</button>
              <button type="button" disabled={busy} onClick={() => { setConfirming(null); setReasonError(false); }} className={`${button} bg-white/10`}>{t('admin.playerApps.cancel')}</button>
            </div>
          </form>}
        </>;
      })()}
    </div>
  </section>;
}
