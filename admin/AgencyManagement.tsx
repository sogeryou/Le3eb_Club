import { ProvisionAgency } from './ProvisionAgency';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AGENCY_ERROR_CODES as E,
  AGENCY_REJECTION_REASON_MAX,
  type AdminAgencySummary,
  type AgencyInvitation,
  type AgencyMember,
  type AgencyPage,
} from '../shared/agency';
import { useAdminRegionCopy } from './sharedCopy';
import { useI18n } from '../client/i18n/I18nProvider';
import { formatOrderTime } from '../client/lib/orderTime';
import type { AgencyMessageKey } from '../client/i18n/agencyMessages';
import { AgencyApiError, agencyAdminApi } from '../client/services/agencyApi';

export type Load<T> = { status: 'loading' | 'error' | 'forbidden' | 'ready'; items: T[]; nextCursor: string | null };
type Pending = { kind: 'transfer'; member: AgencyMember } | { kind: 'dissolve' };

export const panel = 'rounded-2xl border border-white/10 bg-white/5 p-4';
export const button = 'rounded-xl px-3 py-2 text-xs font-bold transition-colors disabled:opacity-40';
export const field = 'rounded-xl bg-surface-1 p-2 text-xs text-ink outline-none placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-brand-ink';
// Isolated as left-to-right so Arabic text does not reorder the date and time.
export const day = (value?: number | null) => `\u2066${formatOrderTime(value)}\u2069`;
const empty = <T,>(): Load<T> => ({ status: 'loading', items: [], nextCursor: null });
export const failed = (error: unknown) => error instanceof AgencyApiError && (error.status === 401 || error.status === 403) ? 'forbidden' as const : 'error' as const;

/** Server answers to a transfer or dissolve, by what the admin should be told. */
const WRITE_ERRORS: Record<string, AgencyMessageKey> = {
  [E.VERSION_CONFLICT]: 'agency.admin.conflict',
  [E.DISSOLVED]: 'agency.admin.conflict',
  [E.MEMBER_GONE]: 'agency.admin.memberGone',
  [E.LEAVE_REQUEST_EXISTS]: 'agency.admin.memberLeaving',
  [E.REGION_MISMATCH]: 'agency.admin.regionMismatch',
  [E.SELF_REVIEW_FORBIDDEN]: 'agency.admin.selfForbidden',
};

/** A list read page by page; a new `key` starts it over. */
export function usePaged<T>(key: string | null, read: (cursor?: string) => Promise<AgencyPage<T>>) {
  const [state, setState] = useState<Load<T>>(empty);
  const load = useCallback(async (cursor?: string) => {
    if (key === null) return;
    setState(previous => ({ ...previous, status: 'loading', ...(cursor ? {} : { items: [] }) }));
    try {
      const page = await read(cursor);
      setState(previous => ({ status: 'ready', items: cursor ? [...previous.items, ...page.items] : page.items, nextCursor: page.nextCursor }));
    } catch (error) {
      setState(previous => ({ ...previous, status: failed(error) }));
    }
    // `read` changes with `key`; the key alone decides when to start over.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => { void load(); }, [load]);
  return { ...state, reload: () => load(), more: () => state.nextCursor ? load(state.nextCursor) : Promise.resolve() };
}

/**
 * Platform guild management: find an agency, see its members and the invitation audit trail, hand
 * ownership to a member, or dissolve the agency. Both writes ask for a reason and a second
 * confirmation, carry the version on screen, and re-read the latest state whatever the answer.
 */
export function AgencyManagement({ token }: { token: string }) {
  const { t } = useI18n();
  const regionNames = useAdminRegionCopy().names;
  const regionName = (region: string) => regionNames[region as keyof typeof regionNames] ?? region;
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState({ q: '', status: 'ACTIVE' });
  const [selected, setSelected] = useState<AdminAgencySummary | null>(null);
  const [tab, setTab] = useState<'MEMBERS' | 'INVITATIONS'>('MEMBERS');
  const [pending, setPending] = useState<Pending | null>(null);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);

  const agencies = usePaged<AdminAgencySummary>(`${search.q}|${search.status}|${revision}`,
    cursor => agencyAdminApi.agencies(token, { q: search.q || undefined, status: search.status || undefined, cursor }));
  const detailKey = selected ? `${selected.id}|${selected.version}|${revision}` : null;
  const members = usePaged<AgencyMember>(tab === 'MEMBERS' ? detailKey : null, cursor => agencyAdminApi.members(token, selected!.id, cursor));
  const invitations = usePaged<AgencyInvitation>(tab === 'INVITATIONS' ? detailKey : null, cursor => agencyAdminApi.invitations(token, selected!.id, cursor));

  // Keep the open agency in step with the latest list read (owner, status, version).
  useEffect(() => {
    if (!selected) return;
    const fresh = agencies.items.find(item => item.id === selected.id);
    if (fresh && fresh.version > selected.version) setSelected(fresh);
  }, [agencies.items, selected]);

  const choose = (agency: AdminAgencySummary) => {
    setSelected(agency);
    setTab('MEMBERS');
    setPending(null);
    setMessage(null);
  };
  const closeConfirm = () => { setPending(null); setReason(''); setReasonError(false); };

  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    setSearch(previous => ({ ...previous, q: query.trim() }));
  };

  const confirm = async (event: FormEvent) => {
    event.preventDefault();
    if (!selected || !pending || busy) return;
    if (!reason.trim()) { setReasonError(true); return; }
    setBusy(true);
    setMessage(null);
    try {
      const input = { expectedVersion: selected.version, reason: reason.trim() };
      const next = pending.kind === 'transfer'
        ? await agencyAdminApi.transferOwner(token, selected.id, { ...input, targetMembershipId: pending.member.membershipId, targetUserId: pending.member.userId })
        : await agencyAdminApi.dissolve(token, selected.id, input);
      setSelected(next);
      setMessage(t(pending.kind === 'transfer' ? 'agency.admin.transferred' : 'agency.admin.dissolved'));
      closeConfirm();
    } catch (error) {
      if (error instanceof AgencyApiError && error.status === 422 && error.field === 'reason') {
        setReasonError(true);
        setBusy(false);
        return;
      }
      const code = error instanceof AgencyApiError ? error.code : '';
      setMessage(WRITE_ERRORS[code] ? t(WRITE_ERRORS[code])
        : failed(error) === 'forbidden' ? t('agency.admin.forbidden')
          : t('agency.admin.failed', { code: code || 'NETWORK' }));
      closeConfirm();
    } finally {
      setBusy(false);
    }
    // Whatever happened, show what the server holds now.
    setRevision(value => value + 1);
  };

  const listNote = (load: Load<unknown>, none: AgencyMessageKey) =>
    load.status === 'forbidden' ? <p role="alert" className="text-rose-300">{t('agency.admin.forbidden')}</p>
      : load.status === 'error' ? <p role="alert" className="text-rose-300">{t('agency.admin.loadFailed')}</p>
        : load.status === 'ready' && !load.items.length ? <p className="py-6 text-center text-gray-400">{t(none)}</p>
          : load.status === 'loading' ? <p role="status" className="text-gray-400">…</p> : null;

  const active = selected?.status === 'ACTIVE';
  const pendingName = pending?.kind === 'transfer' ? pending.member.nickname : '';

  return <section data-admin-agencies className="grid gap-4 text-xs lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
    <div className={`${panel} space-y-3`}>
      <ProvisionAgency token={token} onCreated={agency => {
        setQuery(agency.publicId);
        setSearch({ q: agency.publicId, status: 'ACTIVE' });
        choose(agency);
        setRevision(value => value + 1);
      }} />
      <form onSubmit={submitSearch} className="flex flex-wrap items-center gap-2">
        <input type="search" value={query} onChange={event => setQuery(event.target.value)} aria-label={t('agency.admin.search')}
          placeholder={t('agency.admin.search')} className={`${field} min-w-0 flex-1`} />
        <button type="submit" className={`${button} bg-white/10 hover:bg-white/20`}>{t('agency.admin.searchAction')}</button>
      </form>
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-gray-400" htmlFor="admin-agency-status">{t('agency.admin.filter')}</label>
        <select id="admin-agency-status" value={search.status} className={field}
          onChange={event => setSearch(previous => ({ ...previous, status: event.target.value }))}>
          <option value="ACTIVE">{t('agency.admin.active')}</option>
          <option value="DISSOLVED">{t('agency.status.dissolved')}</option>
          <option value="">{t('agency.admin.all')}</option>
        </select>
        <button type="button" onClick={() => setRevision(value => value + 1)} className={`${button} ms-auto bg-white/10 hover:bg-white/20`}>{t('agency.admin.refresh')}</button>
      </div>
      {listNote(agencies, 'agency.admin.empty')}
      <ul className="divide-y divide-white/5">
        {agencies.items.map(agency => <li key={agency.id}>
          <button type="button" data-admin-agency={agency.publicId} onClick={() => choose(agency)}
            className={`flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-start hover:bg-white/5 ${selected?.id === agency.id ? 'bg-white/10' : ''}`}>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-bold"><bdi>{agency.name}</bdi> · <bdi dir="ltr">{agency.publicId}</bdi></span>
              <span className="block truncate text-gray-400">
                <bdi>{agency.owner.nickname}</bdi> · {regionName(agency.region)} · {t('agency.admin.memberCount', { count: agency.memberCount })}
              </span>
            </span>
            <span className="shrink-0 text-gray-300">{t(agency.status === 'ACTIVE' ? 'agency.admin.active' : 'agency.status.dissolved')}</span>
          </button>
        </li>)}
      </ul>
      {agencies.status === 'ready' && agencies.nextCursor && <button type="button" onClick={() => void agencies.more()}
        className={`${button} w-full bg-white/10 hover:bg-white/20`}>{t('agency.admin.loadMore')}</button>}
    </div>

    <div className={`${panel} space-y-4`} data-admin-agency-detail>
      {!selected && <p className="py-6 text-center text-gray-400">{t('agency.admin.select')}</p>}
      {message && <p role="status" className="rounded-xl bg-white/10 px-3 py-2">{message}</p>}
      {selected && <>
        <div className="flex items-center gap-2">
          <h2 className="min-w-0 flex-1 truncate text-sm font-black"><bdi>{selected.name}</bdi> · <bdi dir="ltr">{selected.publicId}</bdi></h2>
          <span className="rounded-lg bg-white/10 px-2 py-1">{t(active ? 'agency.admin.active' : 'agency.status.dissolved')}</span>
        </div>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5">
          <dt className="text-gray-400">{t('agency.admin.owner')}</dt>
          <dd className="break-words"><bdi>{selected.owner.nickname}</bdi> (<bdi dir="ltr">{selected.owner.userId}</bdi>)</dd>
          <dt className="text-gray-400">{t('agency.admin.region')}</dt><dd>{regionName(selected.region)}</dd>
          <dt className="text-gray-400">{t('agency.admin.members')}</dt><dd>{selected.memberCount}</dd>
        </dl>
        {selected.intro && <p className="whitespace-pre-wrap break-words rounded-xl bg-white/5 p-3" dir="auto">{selected.intro}</p>}

        {pending && <form onSubmit={event => void confirm(event)} data-admin-agency-confirm={pending.kind}
          className="space-y-2 rounded-xl border border-rose-400/40 bg-rose-500/10 p-3">
          <p className="font-bold">{pending.kind === 'transfer'
            ? t('agency.admin.transferTitle', { name: pendingName })
            : t('agency.admin.dissolveTitle', { agency: selected.name })}</p>
          <p className="text-gray-300">{pending.kind === 'transfer'
            ? t('agency.admin.transferBody', { name: pendingName, agency: selected.name })
            : t('agency.admin.dissolveBody')}</p>
          <label htmlFor="admin-agency-reason" className="block text-gray-300">{t('agency.admin.reason')}</label>
          <textarea id="admin-agency-reason" rows={3} dir="auto" maxLength={AGENCY_REJECTION_REASON_MAX} value={reason} disabled={busy}
            aria-invalid={reasonError} onChange={event => { setReason(event.target.value); setReasonError(false); }}
            className={`${field} w-full`} />
          {reasonError && <p role="alert" className="text-rose-300">{t('agency.admin.reasonRequired')}</p>}
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className={`${button} bg-rose-600 hover:bg-rose-500`}>{t('agency.admin.confirm')}</button>
            <button type="button" disabled={busy} onClick={closeConfirm} className={`${button} bg-white/10`}>{t('agency.admin.cancel')}</button>
          </div>
        </form>}

        <div role="tablist" className="flex gap-2">
          {(['MEMBERS', 'INVITATIONS'] as const).map(id => <button key={id} type="button" role="tab" aria-selected={tab === id}
            onClick={() => setTab(id)} className={`${button} ${tab === id ? 'bg-white/20' : 'bg-white/5 hover:bg-white/10'}`}>
            {t(id === 'MEMBERS' ? 'agency.admin.members' : 'agency.admin.invitations')}
          </button>)}
        </div>

        {tab === 'MEMBERS' && <>
          {listNote(members, 'agency.admin.noMembers')}
          <ul className="divide-y divide-white/5" data-admin-agency-members>
            {members.items.map(member => <li key={member.membershipId} className="flex items-center gap-3 py-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold"><bdi>{member.nickname}</bdi>{member.isOwner && <span className="ms-2 rounded bg-white/10 px-1.5 py-0.5 font-normal">{t('agency.tag.owner')}</span>}</span>
                <span className="block truncate text-gray-400"><bdi dir="ltr">{member.userId}</bdi> · {t(member.platformRole === 'PLAYER' ? 'agency.tag.player' : 'agency.tag.user')} · {t('agency.admin.joinedAt', { date: day(member.joinedAt) })}</span>
              </span>
              {active && !member.isOwner && <button type="button" disabled={busy || Boolean(pending)} data-admin-transfer={member.userId}
                onClick={() => { setPending({ kind: 'transfer', member }); setMessage(null); }}
                className={`${button} shrink-0 bg-white/10 hover:bg-white/20`}>{t('agency.admin.transfer')}</button>}
            </li>)}
          </ul>
          {members.status === 'ready' && members.nextCursor && <button type="button" onClick={() => void members.more()}
            className={`${button} w-full bg-white/10 hover:bg-white/20`}>{t('agency.admin.loadMore')}</button>}
        </>}

        {tab === 'INVITATIONS' && <>
          {listNote(invitations, 'agency.admin.noInvitations')}
          <ul className="divide-y divide-white/5" data-admin-agency-invitations>
            {invitations.items.map(invitation => <li key={invitation.invitationId} className="flex items-center gap-3 py-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold"><bdi>{invitation.invitee.nickname}</bdi> · <bdi dir="ltr">{invitation.invitee.userId}</bdi></span>
                <span className="block truncate text-gray-400">{t('agency.admin.sentAt', { date: day(invitation.sentAt) })}</span>
              </span>
              <span className="shrink-0 text-gray-300">{t(`agency.admin.invitation.${invitation.status}` as AgencyMessageKey)}</span>
            </li>)}
          </ul>
          {invitations.status === 'ready' && invitations.nextCursor && <button type="button" onClick={() => void invitations.more()}
            className={`${button} w-full bg-white/10 hover:bg-white/20`}>{t('agency.admin.loadMore')}</button>}
        </>}

        {active && !pending && <button type="button" data-admin-dissolve disabled={busy}
          onClick={() => { setPending({ kind: 'dissolve' }); setMessage(null); }}
          className={`${button} bg-rose-600 hover:bg-rose-500`}>{t('agency.admin.dissolve')}</button>}
      </>}
    </div>
  </section>;
}
