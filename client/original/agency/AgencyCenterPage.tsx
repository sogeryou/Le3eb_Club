import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import type { AgencyEntry, AgencyLeaveRequest, AgencyMember, AgencySummary } from '@shared/agency';
import { useApp } from '../../app/AppContext';
import { useI18n } from '../../i18n/I18nProvider';
import type { AgencyMessageKey } from '../../i18n/agencyMessages';
import { agencyApi } from '../../services/agencyApi';
import { nonMemberState } from './agencyModel';
import { ApplicationItem } from './AgencyMyPages';
import {
  AgencyLoadState, AgencyPage, AgencyProfileHeader, AgencyTime, CooldownLine, DetailRows, LoadMore, MemberRow, NoticeDialog, agencyUi, useNow,
} from './AgencyParts';
import { useAgencyEntry, useAgencyList } from './agencyState';

export const leaveStatusCopy: Record<AgencyLeaveRequest['status'], AgencyMessageKey> = {
  WAITING_OWNER: 'agency.leave.waitingOwner',
  OWNER_REJECTED: 'agency.leave.ownerRejected',
  WAITING_PLATFORM: 'agency.leave.waitingPlatform',
  PLATFORM_REJECTED: 'agency.leave.platformRejected',
  APPROVED: 'agency.status.approved',
  WITHDRAWN: 'agency.status.withdrawn',
};

/** A leave request the member still has to follow: under review, or refused by the owner (appeal open). */
export const leaveInProgress = (request: AgencyLeaveRequest | null): request is AgencyLeaveRequest =>
  Boolean(request) && ['WAITING_OWNER', 'OWNER_REJECTED', 'WAITING_PLATFORM'].includes(request!.status);

const navRow = 'flex min-h-14 w-full items-center gap-3 py-3 text-start hover:bg-white/5 active:bg-white/10';
const chevron = <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-gray-400 rtl:rotate-180" />;

/** Me → Agency Center. The entry query decides which of the three homes this is. */
export function AgencyCenterPage() {
  const { t } = useI18n();
  const agency = useAgencyEntry();
  const entry = agency.entry;
  if (!entry) return <AgencyPage title={t('agency.center')}><AgencyLoadState status={agency.status} retry={() => void agency.reload()} /></AgencyPage>;
  if (entry.role === 'OWNER' && entry.agency) return <OwnerHome entry={entry} agency={entry.agency} />;
  if (entry.role === 'MEMBER' && entry.agency) return <MemberHome entry={entry} agency={entry.agency} token={agency.token} />;
  return <NonMemberHome entry={entry} reload={() => void agency.reload()} />;
}

function NonMemberHome({ entry, reload }: { entry: AgencyEntry; reload: () => void }) {
  const { t } = useI18n();
  const { navigateTo } = useApp();
  const now = useNow();
  const state = nonMemberState(entry, now);
  const invitations = entry.pendingInvitations;
  return <AgencyPage title={t('agency.center')}>
    {state.cooldown && entry.cooldownUntil && <CooldownLine until={entry.cooldownUntil} />}
    {state.invited && (
      <button type="button" data-agency-invitations onClick={() => navigateTo('AGENCY_MY_INVITATIONS')}
        className="flex min-h-16 w-full items-center gap-3 border-b border-white/[0.07] px-4 py-3 text-start hover:bg-white/5 active:bg-white/10">
        <span className="min-w-0 flex-1">
          <span className="block font-bold">{t('agency.invitations')}</span>
          {invitations.latest && <span className="block truncate text-[13px] text-gray-400"><bdi>{invitations.latest.agency.name}</bdi></span>}
        </span>
        <bdi className="shrink-0 text-sm font-bold tabular-nums text-purple-300">{invitations.count}</bdi>
        {chevron}
      </button>
    )}
    <div className="space-y-3 px-4 pt-4">
      <button type="button" disabled={!state.canCreate} onClick={() => navigateTo('AGENCY_CREATE')} className={agencyUi.primary}>{t('agency.create')}</button>
      <button type="button" onClick={() => navigateTo('AGENCY_JOIN')} className={agencyUi.secondary}>{t('agency.join')}</button>
      {state.blockedBy === 'CREATION_PENDING' && <p className={agencyUi.note}>{t('agency.blocked.creationPending')}</p>}
      {state.blockedBy === 'REGION_UNPLACED' && <p className={agencyUi.note}>{t('agency.blocked.regionUnplaced')}</p>}
    </div>

    <div className="flex items-end justify-between pe-4 pt-5">
      <h2 className="px-4 py-3 text-sm font-bold text-gray-300">{t('agency.myApplications')}</h2>
      {entry.latestApplication && <button type="button" className={agencyUi.textAction} onClick={() => navigateTo('AGENCY_MY_APPLICATIONS')}>{t('agency.viewAll')}</button>}
    </div>
    {entry.latestApplication
      ? <div className="mx-4 border-y border-white/[0.07]"><ApplicationItem application={entry.latestApplication} onChanged={reload} /></div>
      : <p className="px-4 py-3 text-sm text-gray-400">{t('agency.myApplications.empty')}</p>}
  </AgencyPage>;
}

function MemberList({ agencyId, token }: { agencyId: string; token: string | null }) {
  const { t } = useI18n();
  const members = useAgencyList<AgencyMember>(token ? 'members:' + agencyId : null, cursor => agencyApi.members(token!, agencyId, { cursor }));
  return <>
    <h2 className={agencyUi.sectionTitle}>{t('agency.members')}</h2>
    {members.status !== 'ready' ? <AgencyLoadState status={members.status} retry={members.reload} />
      : <ul data-agency-members className={agencyUi.list}>{members.items.map(member => <MemberRow key={member.membershipId} member={member} />)}</ul>}
    <LoadMore visible={members.hasMore} busy={members.loadingMore} onClick={() => void members.loadMore()} />
  </>;
}

/** Agency Information: what an ordinary member sees. No orders, income or wallets of other members. */
function MemberHome({ entry, agency, token }: { entry: AgencyEntry; agency: AgencySummary; token: string | null }) {
  const { t } = useI18n();
  const { navigateTo } = useApp();
  const request = entry.leaveRequest;
  return <AgencyPage title={t('agency.information')}>
    <AgencyProfileHeader agency={agency} />
    <div className="px-4 pt-4">
      <DetailRows rows={[
        [t('agency.owner'), <bdi key="owner">{agency.owner.nickname}</bdi>],
        [t('agency.members'), <bdi key="members">{agency.memberCount}</bdi>],
        [t('agency.joinedAt'), <AgencyTime key="joined" value={entry.membership?.joinedAt} />],
      ]} />
    </div>
    <MemberList agencyId={agency.id} token={token} />
    <div className="px-4 pt-6">
      {leaveInProgress(request)
        ? <button type="button" data-agency-leave-status onClick={() => navigateTo('AGENCY_LEAVE')} className={`${navRow} border-y border-white/[0.07]`}>
          <span className="min-w-0 flex-1 font-semibold">{t('agency.leave.request')}</span>
          <span className={`shrink-0 text-sm ${request.status === 'OWNER_REJECTED' ? 'text-rose-300' : 'text-amber-300'}`}>{t(leaveStatusCopy[request.status])}</span>
          {chevron}
        </button>
        : <button type="button" onClick={() => navigateTo('AGENCY_LEAVE')} className={agencyUi.danger}>{t('agency.leave')}</button>}
    </div>
  </AgencyPage>;
}

/** Agency Overview: the owner's workbench. Commission (phases B and C) has no entry here yet. */
function OwnerHome({ entry, agency }: { entry: AgencyEntry; agency: AgencySummary }) {
  const { t } = useI18n();
  const { navigateTo } = useApp();
  const [leaveNotice, setLeaveNotice] = useState(false);
  const overview = entry.owner;
  const pending = overview ? overview.pending.joinRequests + overview.pending.playerApplications + overview.pending.leaveRequests : null;
  const change = overview?.profileChange;
  const stats: [string, number | null][] = [
    [t('agency.members'), agency.memberCount],
    [t('agency.players'), overview?.playerCount ?? null],
    [t('agency.todo'), pending],
  ];
  return <AgencyPage title={t('agency.overview')}>
    <AgencyProfileHeader agency={agency}>
      <p className="flex flex-wrap items-center gap-x-3">
        <button type="button" className={agencyUi.textAction} onClick={() => navigateTo('AGENCY_EDIT')}>{t('agency.edit')}</button>
        {change?.status === 'PENDING_REVIEW' && <span data-agency-edit-status className="text-sm text-amber-300">{t('agency.edit.pending')}</span>}
        {change?.status === 'REJECTED' && <span data-agency-edit-status className="text-sm text-rose-300">{t('agency.edit.rejected')}</span>}
      </p>
    </AgencyProfileHeader>

    <dl data-agency-stats className="mx-4 mt-3 grid grid-cols-3 border-y border-white/10 py-3 text-center">
      {stats.map(([label, value]) => <div key={label} className="min-w-0 px-1">
        <dd className="text-xl font-bold tabular-nums"><bdi>{value ?? '—'}</bdi></dd>
        <dt className="break-words text-[13px] text-gray-400">{label}</dt>
      </div>)}
    </dl>

    <ul className="mx-4 divide-y divide-white/[0.07] border-b border-white/[0.07]">
      <li><button type="button" className={navRow} onClick={() => navigateTo('AGENCY_MEMBERS')}>
        <span className="min-w-0 flex-1 font-semibold">{t('agency.members')}</span>{chevron}
      </button></li>
      <li><button type="button" className={navRow} onClick={() => navigateTo('AGENCY_APPLICATIONS')}>
        <span className="min-w-0 flex-1 font-semibold">{t('agency.applications')}</span>
        {pending ? <bdi className="shrink-0 text-sm font-bold tabular-nums text-purple-300">{pending}</bdi> : null}{chevron}
      </button></li>
      <li><button type="button" className={navRow} onClick={() => navigateTo('AGENCY_INVITATIONS')}>
        <span className="min-w-0 flex-1 font-semibold">{t('agency.invitations')}</span>{chevron}
      </button></li>
    </ul>

    <div className="px-4 pt-6">
      <button type="button" aria-haspopup="dialog" onClick={() => setLeaveNotice(true)} className={agencyUi.danger}>{t('agency.leave')}</button>
    </div>
    {leaveNotice && <NoticeDialog title={t('agency.leave')} body={t('agency.leave.ownerNotice')} onClose={() => setLeaveNotice(false)} />}
  </AgencyPage>;
}
