import { useCallback, useEffect, useState } from 'react';
import { api } from './runtime';
import { useApp } from '../providers/app-provider';
import { browsePath } from './browse-language';
/**
 * Loads one GET resource. `auth` sends the session (required for personal data, and for discovery
 * so a signed-in user browses their own region); `enabled: false` waits, for example until sign-in.
 * A signed-out read carries the interface language, so a visitor browses the matching region and the
 * list reloads when the language changes.
 */
export function useResource<T>(path: string, { auth = false, enabled = true }: { auth?: boolean; enabled?: boolean } = {}) {
  const [state, setState] = useState<{ data?: T; error: boolean; loading: boolean }>({ error: false, loading: enabled });
  const [revision, setRevision] = useState(0);
  const retry = useCallback(() => setRevision(value => value + 1), []);
  const set = useCallback((data: T) => setState({ data, error: false, loading: false }), []);
  const { locale } = useApp();
  const url = browsePath(path, auth, locale);
  useEffect(() => {
    if (!enabled) { setState({ error: false, loading: false }); return; }
    const controller = new AbortController();
    setState(previous => ({ ...previous, error: false, loading: true }));
    void api.request<T>(url, { public: !auth, signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setState({ data, error: false, loading: false });
    }).catch(() => { if (!controller.signal.aborted) setState(previous => ({ ...previous, error: true, loading: false })); });
    return () => controller.abort();
  }, [url, revision, auth, enabled]);
  return { ...state, retry, set };
}
