import { useEffect, useState, type ReactNode } from 'react';
import { Search } from 'lucide-react';
import type {
  AgencyEntry, AgencyInvitation, AgencyJoinRequest, AgencyLeaveRequest, AgencyMember, AgencyMemberFilter, AgencyPerson,
  AgencyPlayerApplication, AgencyProfileInput, AgencySummary,
} from '@shared/agency';
import { useApp } from '../../app/AppContext';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { EqualTabs } from '../../components/SectionNavigation';
import { useI18n } from '../../i18n/I18nProvider';
import type { AgencyMessageKey } from '../../i18n/agencyMessages';
import { agencyApi, agencyErrorStatus } from '../../services/agencyApi';
import { CommunityDialog } from '../CommunityPostMenu';
import { leaveReasonCopy } from './AgencyLeavePage';
import {
  AgencyLoadState, AgencyPage, AgencyProfileForm, AgencyProfilePreview, AgencyTime, LoadMore, MemberRow, PersonCell, PersonId, RejectDialog,
  RoleTags, agencyTimeText, agencyUi,
} from './AgencyParts';
import { useAgencyAction, useAgencyEntry, useAgencyList } from './agencyState';

/** Owner pages share one gate: the entry must still say OWNER, otherwise nothing of the agency is shown. */
function OwnerPage({ title, children }: {
  title: string;
  children: (context: { entry: AgencyEntry; agency: AgencySummary; token: string; reloadEntry: () => Promise<void> }) => ReactNode;
}) {
  const { t } = useI18n();
  const state = useAgencyEntry();
  const entry = state.entry;
  if (!entry) return <AgencyPage title={title}><AgencyLoadState status={state.status} retry={() => void state.reload()} /></AgencyPage>;
  if (entry.role !== 'OWNER' || !entry.agency || !state.token) {
    return <AgencyPage title={title}><p role="alert" className="px-4 py-8 text-sm text-gray-300">{t('agency.error.forbidden')}</p></AgencyPage>;
  }
  return <AgencyPage title={title}>{children({ entry, agency: entry.agency, token: state.token, reloadEntry: state.reload })}</AgencyPage>;
}

// --- Members ---------------------------------------------------------------------------------------

export function AgencyMembersPage() {
  const { t } = useI18n();
  return <OwnerPage title={t('agency.members')}>{context => <MembersBody {...context} />}</OwnerPage>;
}

function MembersBody({ agency, token, reloadEntry }: { agency: AgencySummary; token: string; reloadEntry: () => Promise<void> }) {
  const { t } = useI18n();
  const { authUser, notify } = useApp();
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<AgencyMemberFilter>('ALL');
  const [target, setTarget] = useState<AgencyMember | null>(null);
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(text.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [text]);
  const members = useAgencyList<AgencyMember>(`members:${agency.id}:${filter}:${query}`,
    cursor => agencyApi.members(token, agency.id, { q: query, filter, cursor }));
  const action = useAgencyAction(members.reload);

  const remove = async () => {
    if (!target) return;
    await action.run('remove', async () => {
      await agencyApi.removeMember(token, agency.id, target.membershipId);
      notify(t('agency.remove.done'));
      members.reload();
      await reloadEntry();
    });
    setTarget(null);
  };

  return <>
    <div className="relative mx-4">
      <Search aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-gray-400" />
      <input type="search" dir="auto" value={text} maxLength={40} onChange={event => setText(event.target.value)}
        aria-label={t('agency.members.search')} placeholder={t('agency.members.search')} className={`${agencyUi.field} ps-10`} />
    </div>
    <div className="pt-2">
      <EqualTabs label={t('agency.members')} selected={filter} onSelect={setFilter} options={[
        { id: 'ALL', label: t('agency.members.all') },
        { id: 'PLAYERS', label: t('agency.members.players') },
        { id: 'USERS', label: t('agency.members.users') },
      ]} />
    </div>
    {members.status !== 'ready' ? <AgencyLoadState status={members.status} retry={members.reload} />
      : members.items.length === 0 ? <p className={agencyUi.empty}>{t('agency.members.empty')}</p>
      : <ul data-agency-members className={`${agencyUi.list} border-t-0`}>{members.items.map(member => (
        <MemberRow key={member.membershipId} member={member} end={
          // The owner cannot remove themselves.
          !member.isOwner && member.userId !== authUser?.id
            ? <button type="button" aria-haspopup="dialog" disabled={Boolean(action.busy)} className={agencyUi.rowAction}
              onClick={() => setTarget(member)}>{t('agency.remove')}</button> : undefined
        } />
      ))}</ul>}
    <LoadMore visible={members.hasMore} busy={members.loadingMore} onClick={() => void members.loadMore()} />

    {target && <CommunityDialog title={t('agency.remove.title')} onClose={() => { if (!action.busy) setTarget(null); }}>
      <PersonCell person={target}><PersonId userId={target.userId} /></PersonCell>
      <p className={`pt-4 ${agencyUi.note}`}>{t('agency.remove.consequence')}</p>
      <div className="grid grid-cols-2 gap-2 pt-4">
        <button type="button" disabled={Boolean(action.busy)} className={agencyUi.secondary} onClick={() => setTarget(null)}>{t('agency.cancel')}</button>
        <button type="button" disabled={Boolean(action.busy)} className="min-h-12 w-full rounded-xl bg-rose-500 px-4 text-[15px] font-bold text-white disabled:opacity-50"
          onClick={() => void remove()}>{t('agency.remove')}</button>
      </div>
    </CommunityDialog>}
  </>;
}

// --- Applications ----------------------------------------------------------------------------------

type ReviewTab = 'JOIN' | 'PLAYER' | 'LEAVE';
type ReviewItem =
  | { tab: 'JOIN'; id: string; version: number; row: AgencyJoinRequest }
  | { tab: 'PLAYER'; id: string; version: number; row: AgencyPlayerApplication }
  | { tab: 'LEAVE'; id: string; version: number; row: AgencyLeaveRequest };

const playerTypeCopy: Record<AgencyPlayerApplication['type'], AgencyMessageKey> = {
  FIRST_PLAYER: 'agency.review.playerFirst',
  ADD_GAME: 'agency.review.playerAddGame',
  EDIT_GAME_PROFILE: 'agency.review.playerEdit',
};

export function AgencyApplicationsPage() {
  const { t } = useI18n();
  return <OwnerPage title={t('agency.applications')}>{context => <ApplicationsBody {...context} />}</OwnerPage>;
}

/**
 * The owner's three queues. Each decision carries the version the owner was looking at; if the
 * platform (or the applicant) got there first the server answers 409 and the queue is re-read.
 */
function ApplicationsBody({ agency, token, reloadEntry }: { agency: AgencySummary; token: string; reloadEntry: () => Promise<void> }) {
  const { t, locale } = useI18n();
  const { notify } = useApp();
  const [tab, setTab] = useState<ReviewTab>('JOIN');
  const list = useAgencyList<ReviewItem>(`review:${agency.id}:${tab}`, async cursor => {
    if (tab === 'JOIN') {
      const page = await agencyApi.joinRequests(token, agency.id, cursor);
      return { nextCursor: page.nextCursor, items: page.items.map(row => ({ tab, id: row.applicationId, version: row.version, row })) };
    }
    if (tab === 'PLAYER') {
      const page = await agencyApi.playerApplications(token, agency.id, cursor);
      return { nextCursor: page.nextCursor, items: page.items.map(row => ({ tab, id: row.applicationId, version: row.version, row })) };
    }
    const page = await agencyApi.leaveRequests(token, agency.id, cursor);
    return { nextCursor: page.nextCursor, items: page.items.map(row => ({ tab, id: row.requestId, version: row.version, row })) };
  });
  const action = useAgencyAction(list.reload);
  const [approving, setApproving] = useState<ReviewItem | null>(null);
  const [rejecting, setRejecting] = useState<ReviewItem | null>(null);
  const busy = Boolean(action.busy);

  const decide = async (item: ReviewItem, choice: 'APPROVE' | 'REJECT', reason?: string) => {
    const decision = { action: choice, expectedVersion: item.version, ...(reason ? { reason } : {}) };
    const failure = await action.run(choice + ':' + item.id, async () => {
      if (item.tab === 'JOIN') await agencyApi.decideJoinRequest(token, item.id, decision);
      else if (item.tab === 'PLAYER') await agencyApi.decidePlayerApplication(token, item.id, decision);
      else await agencyApi.decideLeaveRequest(token, item.id, decision);
      notify(t(choice === 'APPROVE' ? item.tab === 'LEAVE' ? 'agency.review.leaveForwarded' : 'agency.review.approved' : 'agency.review.rejected'));
      list.reload();
      await reloadEntry();
    });
    // A field error keeps the reject dialog open with what was typed; anything else closes it.
    if (!(failure && failure !== 'busy' && failure.kind === 'field')) {
      setApproving(null);
      setRejecting(null);
    }
    return failure;
  };

  const person = (item: ReviewItem): AgencyPerson => item.tab === 'LEAVE' ? item.row.member : item.row.applicant;
  const empty: Record<ReviewTab, AgencyMessageKey> = { JOIN: 'agency.review.emptyJoin', PLAYER: 'agency.review.emptyPlayer', LEAVE: 'agency.review.emptyLeave' };

  return <>
    <EqualTabs label={t('agency.applications')} selected={tab} onSelect={setTab} options={[
      { id: 'JOIN', label: t('agency.review.shortJoin') },
      { id: 'PLAYER', label: t('agency.review.shortPlayer') },
      { id: 'LEAVE', label: t('agency.review.shortLeave') },
    ]} />
    {/* The three full names do not fit side by side at 360 px, so the tabs are short and the queue is named here. */}
    <h2 className={agencyUi.sectionTitle}>{t(tab === 'JOIN' ? 'agency.review.tabJoin' : tab === 'PLAYER' ? 'agency.review.tabPlayer' : 'agency.review.tabLeave')}</h2>
    {list.status !== 'ready' ? <AgencyLoadState status={list.status} retry={list.reload} />
      : list.items.length === 0 ? <p className={agencyUi.empty}>{t(empty[tab])}</p>
      : <ul className={agencyUi.list}>{list.items.map(item => <li key={item.id} data-agency-review={item.tab} className="py-4">
        <PersonCell person={person(item)}>
          <PersonId userId={person(item).userId} />
          {item.tab === 'JOIN' && <RoleTags platformRole={item.row.applicant.platformRole} />}
        </PersonCell>
        <div className="space-y-0.5 pt-2 text-[13px] text-gray-400">
          {item.tab === 'PLAYER' && <p>{t(playerTypeCopy[item.row.type])} · <bdi className="text-gray-200">{item.row.gameName}</bdi></p>}
          {item.tab === 'LEAVE' && <>
            <p>{t('agency.leave.reasonLabel')}: <span className="text-gray-200">{t(leaveReasonCopy[item.row.reasonCode] ?? 'agency.leave.reason.other')}</span></p>
            {item.row.note && <p dir="auto" className="whitespace-pre-wrap break-words text-gray-300">{item.row.note}</p>}
          </>}
          <p>{t('agency.submittedAt')} <AgencyTime value={item.row.submittedAt} /></p>
          {item.tab === 'LEAVE' && <p>{t('agency.review.leaveDeadline', { date: agencyTimeText(item.row.ownerDeadlineAt) })}</p>}
        </div>
        <div className="flex justify-end gap-2 pt-3">
          {item.row.allowedActions.includes('REJECT') && <button type="button" disabled={busy} aria-haspopup="dialog" className={agencyUi.rowAction}
            onClick={() => setRejecting(item)}>{t('agency.review.reject')}</button>}
          {item.row.allowedActions.includes('APPROVE') && <button type="button" disabled={busy} aria-haspopup="dialog" className={agencyUi.rowPrimary}
            onClick={() => setApproving(item)}>{t('agency.review.approve')}</button>}
        </div>
      </li>)}</ul>}
    <LoadMore visible={list.hasMore} busy={list.loadingMore} onClick={() => void list.loadMore()} />

    <ConfirmDialog open={Boolean(approving)} busy={busy} ar={locale === 'ar'}
      title={t(approving?.tab === 'LEAVE' ? 'agency.review.approveLeaveConfirm' : approving?.tab === 'PLAYER' ? 'agency.review.approvePlayerConfirm' : 'agency.review.approveJoinConfirm')}
      description={approving ? `⁨${person(approving).nickname}⁩${approving.tab === 'LEAVE' ? ' · ' + t('agency.review.approveLeaveNote') : ''}` : undefined}
      onDismiss={() => setApproving(null)} onConfirm={() => { if (approving) void decide(approving, 'APPROVE'); }} />
    {rejecting && <RejectDialog title={t('agency.review.rejectTitle')} busy={busy}
      onClose={() => setRejecting(null)} onSubmit={reason => decide(rejecting, 'REJECT', reason)} />}
  </>;
}

// --- Invitations -----------------------------------------------------------------------------------

const invitationStatusCopy: Record<AgencyInvitation['status'], AgencyMessageKey> = {
  PENDING: 'agency.invite.pending',
  ACCEPTED: 'agency.invite.accepted',
  DECLINED: 'agency.invite.declined',
  EXPIRED: 'agency.status.expired',
  REVOKED: 'agency.invite.revoked',
  INVALID: 'agency.invite.invalid',
};

export function AgencyInvitationsPage() {
  const { t } = useI18n();
  return <OwnerPage title={t('agency.invitations')}>{context => <InvitationsBody {...context} />}</OwnerPage>;
}

/** Find a user of the same region by public ID, check avatar and nickname, then send. */
function InvitationsBody({ agency, token }: { agency: AgencySummary; token: string }) {
  const { t, locale } = useI18n();
  const { notify } = useApp();
  const [revoking, setRevoking] = useState<AgencyInvitation | null>(null);
  const list = useAgencyList<AgencyInvitation>('invitations:' + agency.id, cursor => agencyApi.invitations(token, agency.id, cursor));
  const action = useAgencyAction(list.reload);
  const [text, setText] = useState('');
  const [lookup, setLookup] = useState<{ status: 'idle' | 'searching' | 'missing' | 'failed' } | { status: 'found'; person: AgencyPerson }>({ status: 'idle' });
  const busy = Boolean(action.busy);

  const find = async () => {
    const userId = text.trim();
    if (!userId || lookup.status === 'searching') return;
    setLookup({ status: 'searching' });
    try {
      setLookup({ status: 'found', person: await agencyApi.findInvitee(token, agency.id, userId) });
    } catch (error) {
      const status = agencyErrorStatus(error);
      // 404 and 422 both mean "nobody you can invite has this ID"; other failures can be retried.
      setLookup({ status: status === 404 || status === 422 ? 'missing' : 'failed' });
    }
  };

  const send = async (person: AgencyPerson) => {
    const failure = await action.run('invite', async () => {
      await agencyApi.invite(token, agency.id, person.userId);
      notify(t('agency.invite.sent'));
      list.reload();
    });
    if (!failure) { setLookup({ status: 'idle' }); setText(''); }
    else if (failure !== 'busy' && failure.kind !== 'retry') setLookup({ status: 'idle' });
  };

  const revoke = async (invitation: AgencyInvitation) => {
    await action.run('revoke:' + invitation.invitationId, async () => {
      await agencyApi.revokeInvitation(token, invitation.invitationId, invitation.version);
      notify(t('agency.invite.revokeDone'));
      list.reload();
    });
    setRevoking(null);
  };

  return <>
    <form role="search" className="flex gap-2 px-4 pt-1" onSubmit={event => { event.preventDefault(); void find(); }}>
      <input type="search" dir="ltr" inputMode="text" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={text} maxLength={64}
        onChange={event => { setText(event.target.value); setLookup({ status: 'idle' }); }}
        aria-label={t('agency.invite.placeholder')} placeholder={t('agency.invite.placeholder')} className={`${agencyUi.field} min-w-0 flex-1 placeholder:text-start`} />
      <button type="submit" aria-label={t('agency.search')} disabled={lookup.status === 'searching'}
        className="grid size-12 shrink-0 place-items-center rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50">
        <Search aria-hidden="true" className="size-5" />
      </button>
    </form>
    <div className="px-4" aria-live="polite">
      {lookup.status === 'searching' && <p role="status" className="pt-3 text-sm text-gray-400">{t('common.loading')}</p>}
      {lookup.status === 'missing' && <p role="status" className="pt-3 text-sm text-gray-300">{t('agency.invite.notFound')}</p>}
      {lookup.status === 'failed' && <p role="alert" className="pt-3 text-sm text-gray-300">{t('agency.error.generic')}</p>}
      {lookup.status === 'found' && <div data-agency-invitee className="flex items-center gap-3 pt-4">
        <PersonCell person={lookup.person}><PersonId userId={lookup.person.userId} /></PersonCell>
        <button type="button" disabled={busy} className={agencyUi.rowPrimary} onClick={() => void send(lookup.person)}>{t('agency.invite.send')}</button>
      </div>}
    </div>

    <h2 className={agencyUi.sectionTitle}>{t('agency.invite.history')}</h2>
    {list.status !== 'ready' ? <AgencyLoadState status={list.status} retry={list.reload} />
      : list.items.length === 0 ? <p className="px-4 py-3 text-sm text-gray-400">{t('agency.invite.empty')}</p>
      : <ul className={agencyUi.list}>{list.items.map(item => <li key={item.invitationId} data-agency-invitation className="py-3">
        <div className="flex items-center gap-3">
          <PersonCell person={item.invitee}><PersonId userId={item.invitee.userId} /></PersonCell>
          <span data-agency-status className={`shrink-0 text-sm font-semibold ${item.status === 'PENDING' ? 'text-amber-300' : item.status === 'ACCEPTED' ? 'text-emerald-300' : 'text-gray-400'}`}>
            {t(invitationStatusCopy[item.status] ?? 'agency.invite.invalid')}
          </span>
        </div>
        <p className="pt-1 text-[13px] text-gray-400">
          {t('agency.invite.sentAt')} <AgencyTime value={item.sentAt} /> · {t('agency.expiresAt')} <AgencyTime value={item.expiresAt} />
        </p>
        {item.allowedActions.includes('REVOKE') && <div className="flex justify-end pt-2">
          <button type="button" disabled={busy} aria-haspopup="dialog" className={agencyUi.rowAction}
            onClick={() => setRevoking(item)}>{t('agency.invite.revoke')}</button>
        </div>}
      </li>)}</ul>}
    <LoadMore visible={list.hasMore} busy={list.loadingMore} onClick={() => void list.loadMore()} />
    <ConfirmDialog open={Boolean(revoking)} busy={busy} ar={locale === 'ar'} title={t('agency.invite.revokeConfirm')}
      description={revoking ? `\u2068${revoking.invitee.nickname}\u2069 · \u2066${revoking.invitee.userId}\u2069` : undefined}
      onDismiss={() => setRevoking(null)} onConfirm={() => { if (revoking) void revoke(revoking); }} />
  </>;
}

// --- Edit Agency -----------------------------------------------------------------------------------

export function AgencyEditPage() {
  const { t } = useI18n();
  return <OwnerPage title={t('agency.edit')}>{context => <EditBody {...context} />}</OwnerPage>;
}

/**
 * Name, cover and intro go to the platform for review. While a change is pending this page shows
 * it read-only, and everyone else keeps seeing the approved profile. ID, owner and region are not editable.
 */
function EditBody({ entry, agency, token, reloadEntry }: { entry: AgencyEntry; agency: AgencySummary; token: string; reloadEntry: () => Promise<void> }) {
  const { t } = useI18n();
  const { notify } = useApp();
  const action = useAgencyAction();
  const change = entry.owner?.profileChange ?? null;

  if (change?.status === 'PENDING_REVIEW') {
    return <>
      <p data-agency-status className="px-4 pb-1 pt-2 text-base font-bold text-amber-300">{t('agency.edit.pending')}</p>
      <p className={`px-4 pb-4 ${agencyUi.note}`}>{t('agency.edit.pendingNote')} {t('agency.submittedAt')} <AgencyTime value={change.submittedAt} /></p>
      <AgencyProfilePreview profile={change.profile} />
    </>;
  }

  const submit = (input: AgencyProfileInput) => action.run('submit', async () => {
    await agencyApi.submitProfileChange(token, agency.id, input);
    notify(t('agency.edit.submitted'));
    await reloadEntry();
  });

  return <>
    {change?.status === 'REJECTED' && <p role="status" className="px-4 pb-3 pt-1 text-sm leading-relaxed text-rose-300">
      {t('agency.edit.rejectedLine')}{change.decision?.reason ? <> {t('agency.reason')}: <bdi dir="auto" className="break-words">{change.decision.reason}</bdi></> : null}
    </p>}
    <AgencyProfileForm key={agency.id + ':' + (change?.changeId ?? 'approved')} initial={agency} busy={Boolean(action.busy)}
      submitLabel={t('agency.edit.submit')} onSubmit={submit} />
  </>;
}
