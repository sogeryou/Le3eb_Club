import { useCallback, useEffect, useState } from 'react';
import { History, Search } from 'lucide-react';
import type { PlayerCenterEntry } from '@shared/playerApplications';
import type { Game } from '@shared/types';
import { matchesGame } from '../../app/gameSearch';
import { useApp } from '../../app/AppContext';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { PageHeader } from '../../components/PageHeader';
import { ResilientImage } from '../../components/ResilientImage';
import { SheetAction } from '../../components/ui/BottomSheet';
import { intlLocale } from '../../i18n/format';
import { useI18n } from '../../i18n/I18nProvider';
import { playerApplicationApi } from '../../services/playerApplicationApi';
import { RowButton, agencyUi } from '../agency/AgencyParts';
import { classifyPlayerFailure } from '../player/playerApplicationModel';
import { usePlayerGameFlow } from '../player/playerGameFlow';

type Load = { status: 'loading' } | { status: 'error' } | { status: 'ready'; entry: PlayerCenterEntry };

const sectionLabel = 'px-4 pb-1.5 pt-[18px] text-[13px] font-semibold text-ink-2';
const fieldInput = 'w-full rounded-xl border-[1.5px] border-transparent bg-surface-1 px-3.5 text-ink outline-none transition-colors placeholder:text-ink-3 focus:border-brand';

/**
 * Become a Player. The first application is a per-game application like any other
 * (`POST /api/player/applications`, type FIRST_PLAYER), so the agency owner and the platform review
 * the same record. This page shows where it stands — choose a game, waiting, refused, or a saved
 * draft — and opens the per-game form.
 */
export function ApplyPlayerPage() {
  const { t, locale } = useI18n();
  const { authToken, handleBack, navigateTo, notify, GAMES } = useApp();
  const openForm = usePlayerGameFlow(state => state.open);
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<'GAMES' | 'CHILLING'>('GAMES');
  const [withdrawing, setWithdrawing] = useState(false);
  const [busy, setBusy] = useState(false);

  const read = useCallback(() => {
    if (!authToken) return () => {};
    let active = true;
    setLoad({ status: 'loading' });
    playerApplicationApi.center(authToken)
      .then(entry => { if (active) setLoad({ status: 'ready', entry }); })
      .catch(() => { if (active) setLoad({ status: 'error' }); });
    return () => { active = false; };
  }, [authToken]);
  useEffect(() => read(), [read]);

  const open = (gameId: string, gameName: string, rejectionReason: string | null) => {
    openForm({ type: 'FIRST_PLAYER', gameId, gameName, rejectionReason });
    navigateTo('PLAYER_GAME_APPLY');
  };

  const withdraw = async (entry: PlayerCenterEntry) => {
    const first = entry.firstApplication;
    if (!authToken || !first || busy) return;
    setBusy(true);
    try {
      await playerApplicationApi.withdraw(authToken, first.applicationId, first.version);
      notify(t('player.first.withdrawn'));
    } catch (error) {
      notify(t(classifyPlayerFailure(error).message));
    } finally {
      setBusy(false);
      setWithdrawing(false);
      read();
    }
  };

  const games = Object.entries(GAMES
    .filter(row => row.category === tab && matchesGame(row, query, locale))
    .reduce((groups, row) => {
      const letter = row.name[0].toLocaleUpperCase(intlLocale(locale));
      (groups[letter] ||= []).push(row);
      return groups;
    }, {} as Record<string, Game[]>))
    .sort(([a], [b]) => a.localeCompare(b, intlLocale(locale)));

  const entry = load.status === 'ready' ? load.entry : null;
  const first = entry?.firstApplication ?? null;
  const status = entry?.eligibilityStatus;

  return <section data-player-first={status ?? load.status} className="flex min-h-screen flex-col bg-canvas pb-12 text-ink">
    <PageHeader sticky title={t('player.first.title')} onBack={handleBack} />

    {load.status === 'loading' && <p role="status" className="px-4 py-8 text-center text-sm text-ink-2">{t('common.loading')}</p>}
    {load.status === 'error' && <div role="alert" className="px-4 py-8 text-center text-sm text-ink-2">
      <p>{t('player.games.loadFailed')}</p>
      <RowButton onClick={() => read()}>{t('player.games.retry')}</RowButton>
    </div>}

    {entry?.blockedReason && <p role="alert" className={agencyUi.message}>{t('player.first.blocked')}</p>}

    {(status === 'APPROVED' || status === 'SUSPENDED') && <div className="space-y-4 px-4 pt-6">
      <p className={agencyUi.note}>{t('player.first.approved')}</p>
      <SheetAction onClick={() => navigateTo('PLAYER_CENTER')}>{t('player.first.openCenter')}</SheetAction>
    </div>}

    {status === 'FIRST_PENDING' && first && <div className="flex flex-1 flex-col items-center justify-center px-8 pb-24 text-center">
      <History aria-hidden="true" className="mb-3 size-6 text-ink-2" />
      <h2 className="font-bold">{t('player.first.pendingTitle')}</h2>
      <p className="mt-1 max-w-[300px] text-sm text-ink-2"><bdi>{t('player.first.pending', { game: first.gameName })}</bdi></p>
      {entry.allowedActions.includes('WITHDRAW_FIRST_APPLICATION') && <RowButton className="mt-4" disabled={busy} onClick={() => setWithdrawing(true)}>{t('player.first.withdraw')}</RowButton>}
      <ConfirmDialog open={withdrawing} title={t('player.first.withdraw')} description={t('player.first.withdrawConfirm')}
        confirmLabel={t('player.first.withdraw')} cancelLabel={t('player.first.cancel')} danger busy={busy}
        onDismiss={() => setWithdrawing(false)} onConfirm={() => void withdraw(entry)} />
    </div>}

    {status === 'FIRST_REJECTED' && first && <div className="space-y-4 px-4 pt-4" data-player-first-rejected>
      <p role="status" className={`text-sm leading-relaxed ${agencyUi.refused}`}>
        <span className="break-words">{first.decision?.reason
          ? t('player.first.rejected', { game: first.gameName, reason: first.decision.reason })
          : t('player.first.rejectedNoReason', { game: first.gameName })}</span>
      </p>
      <SheetAction onClick={() => open(first.gameId, first.gameName, first.decision?.reason ?? null)}>{t('player.first.resubmit')}</SheetAction>
    </div>}

    {status === 'DRAFT' && first && <div className="px-4 pt-4">
      <SheetAction onClick={() => open(first.gameId, first.gameName, null)}><bdi>{t('player.first.continue', { game: first.gameName })}</bdi></SheetAction>
    </div>}

    {status === 'NOT_APPLIED' && !entry?.blockedReason && <>
      <div className="px-4">
        <h2 className="mb-0.5 mt-1.5 text-2xl font-bold">{t('player.first.chooseTitle')}</h2>
        <p className="mb-2.5 text-sm text-ink-2">{t('player.first.chooseSubtitle')}</p>
        <div className="relative">
          <Search aria-hidden="true" className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
          <input type="search" aria-label={t('player.first.search')} placeholder={t('player.first.search')} value={query}
            onChange={event => setQuery(event.target.value)} className={`${fieldInput} h-11 ps-10`} />
        </div>
      </div>
      <div className="mx-4 mb-2 mt-3 flex rounded-xl bg-surface-1 p-[3px]">
        {([['GAMES', t('player.first.tabGames')], ['CHILLING', t('player.first.tabChill')]] as const).map(([id, name]) =>
          <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}
            className={`min-h-11 flex-1 rounded-[10px] text-sm font-semibold transition-colors ${tab === id ? 'bg-surface-2 text-ink' : 'text-ink-2'}`}>{name}</button>)}
      </div>
      {games.length === 0 && <p role="status" className="px-4 py-10 text-center text-sm text-ink-2">
        {query.trim() ? t('category.noGamesForQuery', { query: query.trim() }) : t('player.first.noGames')}
      </p>}
      {games.map(([letter, rows]) => <div key={letter}>
        <p className={sectionLabel}>{letter}</p>
        {rows.sort((a, b) => a.name.localeCompare(b.name, intlLocale(locale))).map(row =>
          <button key={row.id} type="button" data-player-pick={row.id} onClick={() => open(row.id, row.name, null)}
            className="flex min-h-14 w-full items-center gap-3 px-4 text-start transition-colors hover:bg-surface-1">
            <span className="size-10 shrink-0 overflow-hidden rounded-[10px]"><ResilientImage src={row.imageUrl} alt="" className="h-full w-full object-cover" /></span>
            <bdi className="min-w-0 flex-1 truncate font-semibold">{row.name}</bdi>
          </button>)}
      </div>)}
    </>}
  </section>;
}
