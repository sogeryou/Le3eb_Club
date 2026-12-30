import { useCallback, useEffect, useState } from 'react';
import type { CompanionLevelSummaryResponse, CompanionTaskProgressResponse } from '../../backend/domain/companionLevelService';
import { businessApi } from '../services/businessApi';

export type CompanionLevelData = { level: CompanionLevelSummaryResponse; tasks: CompanionTaskProgressResponse };
export type CompanionLevelState =
  | { status: 'loading' }
  | { status: 'failed' }
  /** The account is not an approved companion: it has no level to show. */
  | { status: 'forbidden' }
  | ({ status: 'ready' } & CompanionLevelData);

/** Reads the signed-in companion's level and this week's tasks; `retry` reads them again. */
export function useCompanionLevel(token: string | null | undefined): CompanionLevelState & { retry: () => void } {
  const [state, setState] = useState<CompanionLevelState>({ status: 'loading' });
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!token) { setState({ status: 'forbidden' }); return; }
    let current = true;
    setState({ status: 'loading' });
    Promise.all([businessApi.getCompanionLevel(token), businessApi.getCompanionTasks(token)])
      .then(([level, tasks]) => { if (current) setState({ status: 'ready', level, tasks }); })
      .catch((error: unknown) => {
        if (current) setState({ status: /COMPANION_LEVEL_FORBIDDEN/.test((error as Error)?.message ?? '') ? 'forbidden' : 'failed' });
      });
    return () => { current = false; };
  }, [token, revision]);
  const retry = useCallback(() => setRevision(value => value + 1), []);
  return { ...state, retry };
}
