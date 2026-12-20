import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import type { PlayerGameSummary } from '@shared/playerApplications';
import { useApp } from '../../app/AppContext';
import { PageHeader } from '../../components/PageHeader';
import { PrivateImage } from '../../components/PrivateImage';
import { ResilientImage } from '../../components/ResilientImage';
import { BottomSheet, SheetClose } from '../../components/ui/BottomSheet';
import { useI18n } from '../../i18n/I18nProvider';
import { LocalizedNumber } from '../../i18n/LocalizedNumber';
import { localizeServiceUnit } from '../../i18n/serviceUnit';
import { playerApplicationApi } from '../../services/playerApplicationApi';
import { CoinIcon } from '../presentationPrimitives';
import { RowButton, agencyUi } from '../agency/AgencyParts';
import { playerGameState } from '../player/playerApplicationModel';
import { usePlayerGameFlow, type PlayerGameTarget } from '../player/playerGameFlow';

type Load = { status: 'loading' } | { status: 'error' } | { status: 'ready'; games: PlayerGameSummary[] };

/**
 * Game Services: one section per game the player has applied for. Each game is applied for and
 * reviewed on its own; a refused game can be corrected and sent again, an approved one edited.
 */
export function PlayerServicesPage() {
  const { t, locale } = useI18n();
  const { authToken, handleBack, navigateTo, GAMES } = useApp();
  const openForm = usePlayerGameFlow(state => state.open);
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [picking, setPicking] = useState(false);

  const read = useCallback(() => {
    if (!authToken) return () => {};
    let active = true;
    setLoad({ status: 'loading' });
    playerApplicationApi.myGames(authToken)
      .then(result => { if (active) setLoad({ status: 'ready', games: result.games.filter(game => game.status !== 'REMOVED') }); })
      .catch(() => { if (active) setLoad({ status: 'error' }); });
    return () => { active = false; };
  }, [authToken]);
  useEffect(() => read(), [read]);

  const open = (target: PlayerGameTarget) => {
    openForm(target);
    navigateTo('PLAYER_GAME_APPLY');
  };
  const games = load.status === 'ready' ? load.games : [];
  const taken = new Set(games.map(game => game.gameId));
  const available = GAMES.filter(game => !taken.has(game.id));

  return <section className="min-h-screen bg-canvas pb-28 text-ink" data-player-games>
    <PageHeader title={t('player.games.title')} onBack={handleBack} sticky />

    {load.status === 'loading' && <p role="status" className="px-4 py-8 text-center text-sm text-ink-2">{t('common.loading')}</p>}
    {load.status === 'error' && <div role="alert" className="px-4 py-8 text-center text-sm text-ink-2">
      <p>{t('player.games.loadFailed')}</p>
      <RowButton onClick={() => read()}>{t('player.games.retry')}</RowButton>
    </div>}
    {load.status === 'ready' && !games.length && <p className={agencyUi.empty}>{t('player.games.empty')}</p>}

    {games.map(game => {
      const state = playerGameState(game);
      const poster = GAMES.find(row => row.id === game.gameId)?.imageUrl ?? null;
      const line = state.kind === 'pending' ? { text: t('player.games.pending'), tone: agencyUi.waiting }
        : state.kind === 'rejected' ? { text: state.reason ? t('player.games.rejected', { reason: state.reason }) : t('player.games.rejectedNoReason'), tone: agencyUi.refused }
          : state.kind === 'editPending' ? { text: t('player.games.editPending'), tone: agencyUi.waiting }
            : state.kind === 'editRejected' ? { text: t('player.games.editRejected', { reason: state.reason }), tone: agencyUi.refused }
              : null;
      const action = state.kind === 'rejected'
        ? { label: t('player.games.resubmit'), target: { type: 'ADD_GAME', gameId: game.gameId, gameName: game.gameName, rejectionReason: state.reason } as const }
        : state.kind === 'editRejected'
          ? { label: t('player.games.resubmit'), target: { type: 'EDIT_GAME_PROFILE', gameId: game.gameId, gameName: game.gameName, rejectionReason: state.reason } as const }
          : state.kind === 'live'
            ? { label: t('player.games.edit'), target: { type: 'EDIT_GAME_PROFILE', gameId: game.gameId, gameName: game.gameName, rejectionReason: null } as const }
            : null;
      return <section key={game.playerGameId} data-player-game={game.gameId} className="pb-2">
        <div className="flex items-center gap-3 px-4 pb-1.5 pt-[18px]">
          {/* A cover still under review is not public, so it is read with the sign-in token; unreadable shows the placeholder. */}
          {game.coverUrl ? <PrivateImage kind="cover" src={game.coverUrl} token={authToken} alt="" className="h-[58px] w-11 shrink-0 rounded-[14px] object-cover" />
            : <ResilientImage kind="cover" src={poster} alt="" className="h-[58px] w-11 shrink-0 rounded-[14px] object-cover" />}
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-[15px] font-semibold text-ink"><bdi>{game.gameName}</bdi></h2>
            {line && <p className={`text-[13.5px] leading-snug ${line.tone}`}><bdi>{line.text}</bdi></p>}
          </div>
          {action && <RowButton tone={state.kind === 'live' ? 'plain' : 'primary'} onClick={() => open(action.target)}>{action.label}</RowButton>}
        </div>
        {game.status === 'APPROVED' && !game.services.length && <p className={`px-4 ${agencyUi.meta}`}>{t('player.games.noServices')}</p>}
        {game.services.map(service => <div key={service.serviceId} className={`${agencyUi.row} flex min-h-[54px] items-center gap-2 py-2.5`}>
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-[15px] font-semibold text-ink"><bdi>{service.name}</bdi></h3>
            <p className="flex items-center gap-1 truncate text-[13.5px] text-ink-2">
              <CoinIcon className="size-3.5" />
              <span className="truncate"><LocalizedNumber value={service.unitPrice} /> / {localizeServiceUnit(service.unit, locale)}</span>
            </p>
          </div>
        </div>)}
      </section>;
    })}

    {load.status === 'ready' && <div className="fixed inset-x-0 bottom-0 z-50 border-t border-line bg-canvas px-4 pb-[calc(16px+env(safe-area-inset-bottom))] pt-2.5">
      <button type="button" onClick={() => setPicking(true)}
        className="flex h-12 w-full items-center justify-center gap-2 rounded-[14px] bg-brand font-bold text-white transition-transform hover:bg-brand/90 active:scale-[0.97]">
        <Plus className="size-[18px]" aria-hidden="true" />
        <span>{t('player.games.add')}</span>
      </button>
    </div>}

    <BottomSheet open={picking} onClose={() => setPicking(false)} title={t('player.games.pickTitle')}
      titleEnd={<SheetClose onClick={() => setPicking(false)}>{t('player.games.close')}</SheetClose>}>
      {available.length ? <ul className="max-h-[60vh] overflow-y-auto">
        {available.map(game => <li key={game.id}>
          <button type="button" data-player-pick={game.id} onClick={() => { setPicking(false); open({ type: 'ADD_GAME', gameId: game.id, gameName: game.name, rejectionReason: null }); }}
            className="flex min-h-[54px] w-full items-center gap-3 px-1 py-2 text-start hover:bg-surface-1">
            <ResilientImage kind="cover" src={game.imageUrl} alt="" className="size-10 shrink-0 rounded-xl object-cover" />
            <bdi className="truncate text-[15px] font-semibold text-ink">{game.name}</bdi>
          </button>
        </li>)}
      </ul> : <p className={agencyUi.empty}>{t('player.games.pickEmpty')}</p>}
    </BottomSheet>
  </section>;
}
