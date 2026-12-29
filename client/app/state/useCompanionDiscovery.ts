



import { useState, useEffect, useRef, useCallback } from 'react';
import { Game, EPal } from '@shared/types';
import { GAMES as BASE_GAMES } from '../../constants';
import { toEPal } from '../companionDiscovery';

import { businessApi } from '../../services/businessApi';



import type { Dispatch, SetStateAction, RefObject } from 'react';

/** Companion discovery list and companion detail loading. */
export function useCompanionDiscovery({ authToken, authTokenRef, setActiveServiceId, setGames, setSelectedEPal }: {
  authToken: string;
  authTokenRef: RefObject<string>;
  setActiveServiceId: Dispatch<SetStateAction<string>>;
  setGames: Dispatch<SetStateAction<Game[]>>;
  setSelectedEPal: Dispatch<SetStateAction<EPal>>;
}) {
  const [moreEPals, setMoreEPals] = useState<EPal[]>([]);
  const EPALS = moreEPals;
  const [discoveryStatus, setDiscoveryStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [detailStatus, setDetailStatus] = useState<'loading' | 'ready' | 'error'>('ready');
  const detailRequest = useRef(0);
  const reloadDiscovery = useCallback(async () => {
    setDiscoveryStatus('loading');
    try {
      const [players, games] = await Promise.all([
        businessApi.discoverCompanions(authToken ?? undefined),
        businessApi.listGames(authToken ?? undefined).catch(() => null),
      ]);
      if (authTokenRef.current !== authToken) return;
      setMoreEPals(players.map(toEPal));
      setGames(games ?? BASE_GAMES);
      setDiscoveryStatus('ready');
    } catch {
      if (authTokenRef.current !== authToken) return;
      setMoreEPals([]);
      setDiscoveryStatus('error');
    }
  }, [authToken, authTokenRef, setGames]);
  useEffect(() => { void reloadDiscovery(); }, [reloadDiscovery]);
  const reloadDetail = async (id: string) => {
    const request = ++detailRequest.current;
    setDetailStatus('loading');
    try {
      const detail = toEPal(await businessApi.getCompanion(id, authTokenRef.current ?? undefined));
      if (request !== detailRequest.current) return;
      setSelectedEPal(current => current?.id === detail.id ? {
        ...detail, followersCount: current.followersCount, followingCount: current.followingCount,
        canChat: current.canChat, chatCompanionId: current.chatCompanionId,
        ...(current.playlinks ? { name: current.name, avatarUrl: current.avatarUrl, bio: current.bio, playlinks: current.playlinks } : {}),
      } : detail);
      setActiveServiceId(detail.services?.[0]?.id ?? null);
      setDetailStatus('ready');
    } catch {
      if (request === detailRequest.current) setDetailStatus('error');
    }
  };

  return {
    EPALS,
    detailRequest,
    detailStatus,
    discoveryStatus,
    moreEPals,
    reloadDetail,
    reloadDiscovery,
    setDetailStatus,
    setMoreEPals,
  };
}
