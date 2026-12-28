import { useEffect, useRef, useState } from 'react';
import { create } from 'zustand';
import type { AgencyEntry, AgencyPage } from '@shared/agency';
import { useApp } from '../../app/AppContext';
import { useI18n } from '../../i18n/I18nProvider';
import { agencyApi, agencyErrorStatus } from '../../services/agencyApi';
import { useActiveSessionGuard } from '../useActiveSessionGuard';
import { classifyAgencyFailure, type AgencyFailure } from './agencyModel';

export type AgencyLoadStatus = 'loading' | 'ready' | 'error' | 'forbidden';

const failedStatus = (error: unknown): AgencyLoadStatus => {
  const status = agencyErrorStatus(error);
  return status === 401 || status === 403 ? 'forbidden' : 'error';
};

type EntryStore = {
  token: string | null;
  entry: AgencyEntry | null;
  status: AgencyLoadStatus;
  request: number;
  load: (token: string) => Promise<void>;
};

/**
 * The entry query, shared by every agency page so moving between them does not flash a loader.
 * It is re-read each time a page opens and after every write. A failed read drops the cached
 * entry: a page never keeps showing agency data the server no longer confirms.
 */
const useEntryStore = create<EntryStore>((set, get) => ({
  token: null,
  entry: null,
  status: 'loading',
  request: 0,
  load: async token => {
    const request = get().request + 1;
    const cached = get().token === token ? get().entry : null;
    set({ token, request, entry: cached, status: cached ? 'ready' : 'loading' });
    try {
      const entry = await agencyApi.entry(token);
      if (get().request === request) set({ entry, status: 'ready' });
    } catch (error) {
      if (get().request === request) set({ entry: null, status: failedStatus(error) });
    }
  },
}));

export function useAgencyEntry() {
  const { authToken } = useApp();
  const token = useEntryStore(state => state.token);
  const entry = useEntryStore(state => state.entry);
  const status = useEntryStore(state => state.status);
  const load = useEntryStore(state => state.load);
  useEffect(() => { if (authToken) void load(authToken); }, [authToken, load]);
  const current = Boolean(authToken) && token === authToken;
  return {
    token: authToken,
    entry: current ? entry : null,
    status: current ? status : 'loading' as AgencyLoadStatus,
    reload: () => authToken ? load(authToken) : Promise.resolve(),
  };
}

/**
 * One list of a page. `key` names what is listed (agency, tab, search text): a new key starts
 * over, `reload()` re-reads the same list in place.
 */
export function useAgencyList<T>(key: string | null, load: (cursor?: string) => Promise<AgencyPage<T>>) {
  const loader = useRef(load);
  loader.current = load;
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<{ key: string | null; items: T[]; nextCursor: string | null; status: AgencyLoadStatus }>(
    { key: null, items: [], nextCursor: null, status: 'loading' });
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    if (key === null) return;
    let active = true;
    setState(previous => previous.key === key ? previous : { key, items: [], nextCursor: null, status: 'loading' });
    loader.current().then(page => {
      if (active) setState({ key, items: page.items, nextCursor: page.nextCursor, status: 'ready' });
    }).catch(error => {
      if (active) setState({ key, items: [], nextCursor: null, status: failedStatus(error) });
    });
    return () => { active = false; };
  }, [key, revision]);

  const current = state.key === key;
  return {
    items: current ? state.items : [],
    status: current ? state.status : 'loading' as AgencyLoadStatus,
    hasMore: current && Boolean(state.nextCursor),
    loadingMore,
    reload: () => setRevision(value => value + 1),
    loadMore: async () => {
      const cursor = state.nextCursor;
      if (!current || !cursor || loadingMore) return;
      setLoadingMore(true);
      try {
        const page = await loader.current(cursor);
        setState(previous => previous.key === key && previous.nextCursor === cursor
          ? { ...previous, items: [...previous.items, ...page.items], nextCursor: page.nextCursor } : previous);
      } catch {
        // The rows already shown stay; the button remains for another try.
      } finally {
        setLoadingMore(false);
      }
    },
  };
}

/**
 * Runs one write at a time. While it runs `busy` names it, so its button is disabled and a second
 * press does nothing. Failures follow the joint note §5.2:
 *   409  say what happened and re-read the latest state (the action is not repeated)
 *   403  say access was lost and re-read, which closes the entry points
 *   422  returned to the form, which marks the field and keeps the typed values
 *   else a toast; the same press can be tried again
 */
export function useAgencyAction(refresh?: () => void) {
  const { notify } = useApp();
  const { t } = useI18n();
  const reloadEntry = useAgencyEntryReload();
  const captureSession = useActiveSessionGuard();
  const lock = useRef(false);
  const [busy, setBusy] = useState<string | null>(null);

  const run = async (name: string, task: () => Promise<unknown>): Promise<AgencyFailure | 'busy' | null> => {
    if (lock.current) return 'busy';
    lock.current = true;
    setBusy(name);
    const stillCurrent = captureSession();
    try {
      await task();
      return null;
    } catch (error) {
      const failure = classifyAgencyFailure(error);
      if (!stillCurrent()) return failure;
      if (failure.kind !== 'field') notify(t(failure.message));
      if (failure.kind === 'conflict' || failure.kind === 'forbidden') {
        void reloadEntry();
        refresh?.();
      }
      return failure;
    } finally {
      lock.current = false;
      setBusy(null);
    }
  };
  return { busy, run };
}

function useAgencyEntryReload() {
  const { authToken } = useApp();
  const load = useEntryStore(state => state.load);
  return () => authToken ? load(authToken) : Promise.resolve();
}

type ReviewTabName = 'JOIN' | 'PLAYER' | 'LEAVE';
/**
 * The review queue a notification asked for. The Applications page starts on it and then clears
 * it, so opening the page again later starts on its usual first tab.
 */
export const useReviewTabRequest = create<{ tab: ReviewTabName | null; request: (tab: ReviewTabName | null) => void }>(set => ({
  tab: null,
  request: tab => set({ tab }),
}));
