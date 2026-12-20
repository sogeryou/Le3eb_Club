import { useState } from 'react';
import type { AgencyInvitation, AgencyMyApplication, AgencySummary } from '@shared/agency';
import { useApp } from '../../app/AppContext';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useI18n } from '../../i18n/I18nProvider';
import type { AgencyMessageKey } from '../../i18n/agencyMessages';
import { agencyApi } from '../../services/agencyApi';
import { nonMemberState } from './agencyModel';
import { AgencyIdentity, AgencyLoadState, AgencyPage, AgencyTime, CooldownLine, LoadMore, RowButton, agencyUi, useNow } from './AgencyParts';
import { useAgencyAction, useAgencyEntry, useAgencyList } from './agencyState';

export const applicationStatusCopy: Record<AgencyMyApplication['status'], AgencyMessageKey> = {
  PENDING_REVIEW: 'agency.status.pending',
  APPROVED: 'agency.status.approved',
  REJECTED: 'agency.status.rejected',
  WITHDRAWN: 'agency.status.withdrawn',
  EXPIRED: 'agency.status.expired',
};

const statusTone: Record<AgencyMyApplication['status'], string> = {
  PENDING_REVIEW: agencyUi.waiting,
  APPROVED: agencyUi.done,
  REJECTED: agencyUi.refused,
  WITHDRAWN: 'text-ink-2',
  EXPIRED: 'text-ink-2',
};

export const invitationStatusCopy: Record<AgencyInvitation['status'], AgencyMessageKey> = {
  PENDING: 'agency.invite.pending',
  ACCEPTED: 'agency.invite.accepted',
  DECLINED: 'agency.invite.declined',
  EXPIRED: 'agency.status.expired',
  REVOKED: 'agency.invite.revoked',
  INVALID: 'agency.invite.invalid',
};

/** Name, ID and owner in one line for a confirmation, each isolated so mixed scripts keep their order. */
export function agencyConfirmLine(agency: AgencySummary, idLabel: string, ownerLabel: string): string {
  const isolate = (value: string) => `⁨${value}⁩`;
  return `${isolate(agency.name)} · ${idLabel} ${isolate(agency.publicId)} · ${ownerLabel}: ${isolate(agency.owner.nickname)}`;
}

/**
 * One of the user's own applications (create an agency, or join one) with its status and what the
 * server lets them do next. The home shows the latest one; "My Applications" lists them all.
 */
export function ApplicationItem({ application, onChanged }: { application: AgencyMyApplication; onChanged: () => void }) {
  const { t, locale } = useI18n();
  const { authToken, navigateTo, notify } = useApp();
  const action = useAgencyAction(onChanged);
  const [confirming, setConfirming] = useState(false);
  const pending = application.status === 'PENDING_REVIEW';
  const creation = application.type === 'CREATE_AGENCY';
  // What can be done next is the server's list for this application, not something derived from its status.
  const canWithdraw = application.allowedActions.includes('WITHDRAW');
  const canResubmit = application.type === 'CREATE_AGENCY' && application.allowedActions.includes('RESUBMIT');

  const withdraw = async () => {
    if (!authToken) return;
    await action.run('withdraw', async () => {
      if (creation) await agencyApi.withdrawCreation(authToken, application.applicationId, application.version);
      else await agencyApi.withdrawJoinRequest(authToken, application.applicationId, application.version);
      notify(t('agency.withdrawn'));
      onChanged();
    });
    setConfirming(false);
  };

  return <div data-agency-application={application.type} className={`${agencyUi.row} py-3.5`}>
    <div className="flex items-baseline justify-between gap-3">
      <p className={agencyUi.meta}>{t(creation ? 'agency.application.create' : 'agency.application.join')}</p>
      <p data-agency-status className={`shrink-0 text-sm font-semibold ${statusTone[application.status]}`}>{t(applicationStatusCopy[application.status])}</p>
    </div>
    <div className="pt-2">
      {creation
        ? <p className="break-words text-[15px] font-semibold"><bdi>{application.profile.name}</bdi></p>
        : <AgencyIdentity agency={application.agency} />}
    </div>
    <p className={`pt-2 ${agencyUi.meta}`}>
      {t('agency.submittedAt')} <AgencyTime value={application.submittedAt} />
      {pending && application.expiresAt ? <> · {t('agency.expiresAt')} <AgencyTime value={application.expiresAt} /></> : null}
    </p>
    {application.status === 'REJECTED' && application.decision?.reason && (
      <p className={`pt-1 ${agencyUi.error}`}>{t('agency.reason')}: <bdi dir="auto" className="break-words">{application.decision.reason}</bdi></p>
    )}
    {((creation && pending) || canResubmit || canWithdraw) && <div className="flex flex-wrap justify-end gap-2 pt-1.5">
      {creation && pending && <RowButton onClick={() => navigateTo('AGENCY_CREATE')}>{t('agency.viewDetails')}</RowButton>}
      {canResubmit && <RowButton tone="primary" onClick={() => navigateTo('AGENCY_CREATE')}>{t('agency.create.resubmit')}</RowButton>}
      {canWithdraw && <RowButton disabled={Boolean(action.busy)} aria-haspopup="dialog" onClick={() => setConfirming(true)}>{t('agency.withdraw')}</RowButton>}
    </div>}
    <ConfirmDialog open={confirming} busy={Boolean(action.busy)} ar={locale === 'ar'} title={t('agency.withdraw.confirm')}
      onDismiss={() => setConfirming(false)} onConfirm={() => void withdraw()} />
  </div>;
}

export function AgencyMyApplicationsPage() {
  const { t } = useI18n();
  const agency = useAgencyEntry();
  const token = agency.token;
  const list = useAgencyList<AgencyMyApplication>(token ? 'my-applications' : null, cursor => agencyApi.myApplications(token!, cursor));
  return <AgencyPage title={t('agency.myApplications')}>
    {list.status !== 'ready' ? <AgencyLoadState status={list.status} retry={list.reload} />
      : list.items.length === 0 ? <p className={agencyUi.empty}>{t('agency.myApplications.empty')}</p>
      : <div>{list.items.map(item => (
        <ApplicationItem key={item.applicationId} application={item} onChanged={() => { list.reload(); void agency.reload(); }} />
      ))}</div>}
    <LoadMore visible={list.hasMore} busy={list.loadingMore} onClick={() => void list.loadMore()} />
  </AgencyPage>;
}

/**
 * Invitations the user has received, answered and lapsed ones included. Accepting joins at once;
 * an invitation lasts 7 days. Only an invitation that still allows it shows Accept or Decline.
 */
export function AgencyMyInvitationsPage() {
  const { t, locale } = useI18n();
  const { handleBack, notify } = useApp();
  const agency = useAgencyEntry();
  const token = agency.token;
  const list = useAgencyList<AgencyInvitation>(token ? 'my-invitations' : null, () => agencyApi.myInvitations(token!));
  const action = useAgencyAction(list.reload);
  const [accepting, setAccepting] = useState<AgencyInvitation | null>(null);
  const now = useNow();
  const state = agency.entry ? nonMemberState(agency.entry, now) : null;
  // Both lists come from the server: the invitation says what may be done with it, the entry says
  // whether this user may accept any invitation right now (closed during the cooldown).
  const canDecline = (item: AgencyInvitation) => item.allowedActions.includes('DECLINE');
  const canAccept = (item: AgencyInvitation) => item.allowedActions.includes('ACCEPT') && Boolean(state?.canAcceptInvitation);

  const respond = async (invitation: AgencyInvitation, choice: 'ACCEPT' | 'DECLINE') => {
    if (!token) return;
    const failure = await action.run(choice + ':' + invitation.invitationId, async () => {
      await agencyApi.respondToInvitation(token, invitation.invitationId, choice, invitation.version);
      notify(t(choice === 'ACCEPT' ? 'agency.invitation.joined' : 'agency.invitation.declined'));
      await agency.reload();
    });
    setAccepting(null);
    if (failure) return;
    if (choice === 'ACCEPT') handleBack();
    else list.reload();
  };

  return <AgencyPage title={t('agency.invitations')}>
    {state?.blockedBy === 'COOLDOWN' && agency.entry?.cooldownUntil && <CooldownLine until={agency.entry.cooldownUntil} />}
    {state?.blockedBy === 'CREATION_PENDING' && <p className={`px-4 pt-3 ${agencyUi.note}`}>{t('agency.blocked.creationPending')}</p>}
    {state?.blockedBy === 'REGION_UNPLACED' && <p className={`px-4 pt-3 ${agencyUi.note}`}>{t('agency.blocked.regionUnplaced')}</p>}
    {list.status !== 'ready' ? <AgencyLoadState status={list.status} retry={list.reload} />
      : list.items.length === 0 ? <p className={agencyUi.empty}>{t('agency.invitations.empty')}</p>
      : <ul className="pt-1">{list.items.map(item => <li key={item.invitationId} data-agency-invitation className={`${agencyUi.row} py-3.5`}>
        <AgencyIdentity agency={item.agency}>
          {item.status === 'PENDING'
            ? <p>{t('agency.expiresAt')} <AgencyTime value={item.expiresAt} /></p>
            : <p data-agency-status>{t(invitationStatusCopy[item.status] ?? 'agency.invite.invalid')}</p>}
        </AgencyIdentity>
        {(canDecline(item) || canAccept(item)) && <div className="flex justify-end gap-2 pt-1.5">
          {canDecline(item) && <RowButton disabled={Boolean(action.busy)} onClick={() => void respond(item, 'DECLINE')}>{t('agency.invitation.decline')}</RowButton>}
          {canAccept(item) && <RowButton tone="primary" disabled={Boolean(action.busy)} aria-haspopup="dialog" onClick={() => setAccepting(item)}>{t('agency.invitation.accept')}</RowButton>}
        </div>}
      </li>)}</ul>}
    <ConfirmDialog open={Boolean(accepting)} busy={Boolean(action.busy)} ar={locale === 'ar'} title={t('agency.invitation.confirm')}
      description={accepting ? agencyConfirmLine(accepting.agency, t('agency.id'), t('agency.owner')) : undefined}
      onDismiss={() => setAccepting(null)} onConfirm={() => { if (accepting) void respond(accepting, 'ACCEPT'); }} />
  </AgencyPage>;
}
