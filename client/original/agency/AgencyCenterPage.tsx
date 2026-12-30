import { useState } from 'react';
import type { AgencyEntry, AgencyLeaveRequest, AgencyMember, AgencySummary } from '@shared/agency';
import { useApp } from '../../app/AppContext';
import { SheetAction } from '../../components/ui/BottomSheet';
import { FlatRow, FlatRows, GroupLabel, SectionHeading } from '../../components/ui/FlatRows';
import { useI18n } from '../../i18n/I18nProvider';
import type { AgencyMessageKey } from '../../i18n/agencyMessages';
import { agencyApi } from '../../services/agencyApi';
import { nonMemberState } from './agencyModel';
import { ApplicationItem } from './AgencyMyPages';
import {
  AgencyLoadState, AgencyPage, AgencyProfileHeader, AgencyTime, CooldownLine, DetailRows, LoadMore, MemberRow, NoticeDialog, RowEnd, TextButton,
  agencyUi, useNow,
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
  const { navigateTo, authUser } = useApp();
  const now = useNow();
  const state = nonMemberState(entry, now);
  const invitations = entry.pendingInvitations;
  return <AgencyPage title={t('agency.center')}>
    {state.cooldown && entry.cooldownUntil && <CooldownLine until={entry.cooldownUntil} />}
    {/* Waiting invitations come first: accepting one is the shortest way into an agency. */}
    {state.invited && <div data-agency-invitations>
      <FlatRow title={t('agency.invitations')} onClick={() => navigateTo('AGENCY_MY_INVITATIONS')}
        description={invitations.latest ? <bdi>{invitations.latest.agency.name}</bdi> : undefined}
        trailing={<RowEnd><bdi className="font-bold tabular-nums text-brand-ink">{invitations.count}</bdi></RowEnd>} />
    </div>}
    <div className="space-y-2.5 px-4 pt-3">
      {authUser?.agencyAccess === 'LEGACY' && <SheetAction disabled={!state.canCreate} onClick={() => navigateTo('AGENCY_CREATE')}>{t('agency.create')}</SheetAction>}
      {/* Without a region there is no agency to search: the server refuses with AGENCY_REGION_UNPLACED. */}
      <SheetAction tone="secondary" disabled={state.blockedBy === 'REGION_UNPLACED'} onClick={() => navigateTo('AGENCY_JOIN')}>{t('agency.join')}</SheetAction>
      {state.blockedBy === 'CREATION_PENDING' && <p className={agencyUi.note}>{t('agency.blocked.creationPending')}</p>}
      {state.blockedBy === 'REGION_UNPLACED' && <p className={agencyUi.note}>{t('agency.blocked.regionUnplaced')}</p>}
    </div>

    <SectionHeading small title={t('agency.myApplications')}
      end={entry.latestApplication ? <TextButton onClick={() => navigateTo('AGENCY_MY_APPLICATIONS')}>{t('agency.viewAll')}</TextButton> : undefined} />
    {entry.latestApplication
      ? <ApplicationItem application={entry.latestApplication} onChanged={reload} />
      : <p className="px-4 py-2 text-sm text-ink-2">{t('agency.myApplications.empty')}</p>}
  </AgencyPage>;
}

function MemberList({ agencyId, token }: { agencyId: string; token: string | null }) {
  const { t } = useI18n();
  const members = useAgencyList<AgencyMember>(token ? 'members:' + agencyId : null, cursor => agencyApi.members(token!, agencyId, { cursor }));
  return <>
    <GroupLabel>{t('agency.members')}</GroupLabel>
    {members.status !== 'ready' ? <AgencyLoadState status={members.status} retry={members.reload} />
      : <ul data-agency-members>{members.items.map(member => <MemberRow key={member.membershipId} member={member} />)}</ul>}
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
    <div className="pt-3">
      <DetailRows rows={[
        [t('agency.owner'), <bdi key="owner">{agency.owner.nickname}</bdi>],
        [t('agency.members'), <bdi key="members">{agency.memberCount}</bdi>],
        [t('agency.joinedAt'), <AgencyTime key="joined" value={entry.membership?.joinedAt} />],
      ]} />
    </div>
    <MemberList agencyId={agency.id} token={token} />
    <div className="pt-5">
      {leaveInProgress(request)
        ? <div data-agency-leave-status><FlatRow title={t('agency.leave.request')} onClick={() => navigateTo('AGENCY_LEAVE')}
          trailing={<RowEnd><span className={request.status === 'OWNER_REJECTED' ? agencyUi.refused : agencyUi.waiting}>{t(leaveStatusCopy[request.status])}</span></RowEnd>} /></div>
        : <FlatRow title={t('agency.leave')} onClick={() => navigateTo('AGENCY_LEAVE')} />}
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
    {/* While a change is under review everyone, the owner included, keeps seeing the approved profile. */}
    <AgencyProfileHeader agency={agency} />

    <dl data-agency-stats className="mt-3.5 grid grid-cols-3 border-y border-line py-3 text-center">
      {stats.map(([label, value]) => <div key={label} className="min-w-0 px-1">
        <dd className="text-xl font-bold tabular-nums"><bdi>{value ?? '—'}</bdi></dd>
        <dt className="break-words text-[13px] text-ink-2">{label}</dt>
      </div>)}
    </dl>

    <FlatRows>
      <FlatRow title={t('agency.members')} onClick={() => navigateTo('AGENCY_MEMBERS')} />
      <FlatRow title={t('agency.applications')} onClick={() => navigateTo('AGENCY_APPLICATIONS')}
        trailing={<RowEnd>{pending ? <bdi className="font-bold tabular-nums text-brand-ink">{pending}</bdi> : null}</RowEnd>} />
      <FlatRow title={t('agency.invitations')} onClick={() => navigateTo('AGENCY_INVITATIONS')} />
      <FlatRow title={t('agency.edit')} onClick={() => navigateTo('AGENCY_EDIT')} trailing={<RowEnd>
        {change?.status === 'PENDING_REVIEW' && <span data-agency-edit-status className={agencyUi.waiting}>{t('agency.edit.pending')}</span>}
        {change?.status === 'REJECTED' && <span data-agency-edit-status className={agencyUi.refused}>{t('agency.edit.rejected')}</span>}
      </RowEnd>} />
      <FlatRow title={t('agency.leave')} onClick={() => setLeaveNotice(true)} />
    </FlatRows>
    {leaveNotice && <NoticeDialog title={t('agency.leave')} body={t('agency.leave.ownerNotice')} onClose={() => setLeaveNotice(false)} />}
  </AgencyPage>;
}
