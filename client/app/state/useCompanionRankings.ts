


import { useState, useMemo, useCallback } from 'react';



import { businessApi, type CompanionRanking } from '../../services/businessApi';




import type { MessageKey } from '../../i18n/messages';

/** Companion leaderboard: data, loading and error state, sort order and the ranking modal. */
export function useCompanionRankings({ t }: {
  t: (key: MessageKey, vars?: Record<string, string | number>) => string;
}) {
  const [companionRankings, setCompanionRankings] = useState<CompanionRanking[]>([]);
  const [rankingsLoading, setRankingsLoading] = useState(false);
  const [rankingsError, setRankingsError] = useState('');
  const [rankingSortBy, setRankingSortBy] = useState<'SCORE' | 'RATING' | 'COMPLETED'>('SCORE');
  const [showRankingModal, setShowRankingModal] = useState(false);
  const [expandedRankingId, setExpandedRankingId] = useState<string | null>(null);
  const fetchCompanionRankings = useCallback(async (token: string) => {
    setRankingsLoading(true);
    setRankingsError('');
    try {
      const list = await businessApi.listCompanionRankings(token, 10);
      setCompanionRankings(list);
    } catch (error) {
      setRankingsError((error as Error).message || t('ranking.loadFailed'));
    } finally {
      setRankingsLoading(false);
    }
  }, [t]);
  const sortedRankings = useMemo(() => {
    const cloned = [...companionRankings];
    if (rankingSortBy === 'RATING') {
      return cloned.sort((a, b) => b.avgRating - a.avgRating || b.rankingScore - a.rankingScore);
    }
    if (rankingSortBy === 'COMPLETED') {
      return cloned.sort((a, b) => b.completedOrderCount - a.completedOrderCount || b.rankingScore - a.rankingScore);
    }
    return cloned.sort((a, b) => b.rankingScore - a.rankingScore || b.avgRating - a.avgRating);
  }, [companionRankings, rankingSortBy]);

  return {
    companionRankings,
    expandedRankingId,
    fetchCompanionRankings,
    rankingSortBy,
    rankingsError,
    rankingsLoading,
    setCompanionRankings,
    setExpandedRankingId,
    setRankingSortBy,
    setRankingsError,
    setRankingsLoading,
    setShowRankingModal,
    showRankingModal,
    sortedRankings,
  };
}
