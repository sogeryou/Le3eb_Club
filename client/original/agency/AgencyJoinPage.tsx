import { useState } from 'react';
import { Search } from 'lucide-react';
import { AGENCY_SEARCH_QUERY_MAX, type AgencySearchResult } from '@shared/agency';
import { useApp } from '../../app/AppContext';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useI18n } from '../../i18n/I18nProvider';
import { agencyApi } from '../../services/agencyApi';
import { nonMemberState } from './agencyModel';
import { agencyConfirmLine } from './AgencyMyPages';
import { AgencyIdentity, AgencyLoadState, AgencyPage, CooldownLine, LoadMore, RowButton, agencyUi, useNow } from './AgencyParts';
import { useAgencyAction, useAgencyEntry, useAgencyList } from './agencyState';

/**
 * Join Agency: one box that takes an agency ID, a name or the owner's public ID. The server only
 * returns active agencies of the user's region. Applying asks once more, showing name, ID and owner,
 * so two agencies with the same name cannot be confused.
 */
export function AgencyJoinPage() {
  const { t, locale } = useI18n();
  const { notify } = useApp();
  const agency = useAgencyEntry();
  const token = agency.token;
  const [text, setText] = useState('');
  const [searched, setSearched] = useState<string | null>(null);
  const results = useAgencyList<AgencySearchResult>(token && searched !== null ? 'search:' + searched : null,
    cursor => agencyApi.search(token!, searched!, cursor));
  const action = useAgencyAction(results.reload);
  const [target, setTarget] = useState<AgencySearchResult | null>(null);
  const now = useNow();
  const entry = agency.entry;
  const title = t('agency.join');
  if (!entry) return <AgencyPage title={title}><AgencyLoadState status={agency.status} retry={() => void agency.reload()} /></AgencyPage>;
  if (entry.role !== 'NONE') return <AgencyPage title={title}><p role="status" className={agencyUi.message}>{t('agency.unavailable')}</p></AgencyPage>;
  const state = nonMemberState(entry, now);
  // The result says whether this agency can be applied to; the entry says whether the user may apply at all.
  const canApplyTo = (item: AgencySearchResult) => item.allowedActions.includes('APPLY_JOIN') && state.canApply;
  // An account without a region cannot search (AGENCY_REGION_UNPLACED); say so instead of failing.
  const unplaced = state.blockedBy === 'REGION_UNPLACED';

  const apply = async () => {
    if (!token || !target) return;
    await action.run('apply', async () => {
      await agencyApi.applyToJoin(token, target.id);
      notify(t('agency.join.submitted'));
      await agency.reload();
      results.reload();
    });
    setTarget(null);
  };

  return <AgencyPage title={title}>
    <form role="search" className="flex items-center gap-2 px-4 pt-1" onSubmit={event => {
      event.preventDefault();
      const value = text.trim();
      if (!value || unplaced) return;
      setSearched(value);
      results.reload();
    }}>
      <input type="search" dir="auto" enterKeyHint="search" disabled={unplaced} value={text} maxLength={AGENCY_SEARCH_QUERY_MAX} onChange={event => setText(event.target.value)}
        aria-label={t('agency.join.placeholder')} placeholder={t('agency.join.placeholder')}
        className="h-11 min-w-0 flex-1 rounded-full border border-line bg-surface-1 px-4 text-[15px] text-ink outline-none placeholder:text-ink-3 focus:border-brand disabled:opacity-60" />
      <button type="submit" aria-label={t('agency.search')} disabled={unplaced} className="grid size-11 shrink-0 place-items-center rounded-full bg-brand text-white transition-transform active:scale-[0.97] disabled:opacity-35">
        <Search aria-hidden="true" className="size-5" />
      </button>
    </form>
    {state.blockedBy === 'COOLDOWN' && entry.cooldownUntil && <CooldownLine until={entry.cooldownUntil} />}
    {state.blockedBy === 'CREATION_PENDING' && <p className={`px-4 pt-3 ${agencyUi.note}`}>{t('agency.blocked.creationPending')}</p>}
    {state.blockedBy === 'REGION_UNPLACED' && <p className={`px-4 pt-3 ${agencyUi.note}`}>{t('agency.blocked.regionUnplaced')}</p>}

    {searched === null ? null
      : results.status !== 'ready' ? <AgencyLoadState status={results.status} retry={results.reload} />
      : results.items.length === 0 ? <p className={agencyUi.empty}>{t('agency.join.empty')}</p>
      : <ul className="pt-3">{results.items.map(item => <li key={item.id} data-agency-result className={`${agencyUi.row} py-3.5`}>
        <AgencyIdentity agency={item} />
        {(item.joinRequestPending || canApplyTo(item)) && <div className="flex justify-end pt-1.5">
          {item.joinRequestPending
            ? <p data-agency-status className={`grid min-h-11 place-items-center text-sm font-semibold ${agencyUi.waiting}`}>{t('agency.status.pending')}</p>
            : <RowButton tone="primary" disabled={Boolean(action.busy)} aria-haspopup="dialog" onClick={() => setTarget(item)}>{t('agency.join.apply')}</RowButton>}
        </div>}
      </li>)}</ul>}
    <LoadMore visible={results.hasMore} busy={results.loadingMore} onClick={() => void results.loadMore()} />

    <ConfirmDialog open={Boolean(target)} busy={Boolean(action.busy)} ar={locale === 'ar'} title={t('agency.join.confirm')}
      description={target ? agencyConfirmLine(target, t('agency.id'), t('agency.owner')) : undefined}
      onDismiss={() => setTarget(null)} onConfirm={() => void apply()} />
  </AgencyPage>;
}
