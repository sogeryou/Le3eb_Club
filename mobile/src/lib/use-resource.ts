import { useCallback, useEffect, useState } from 'react';
import { api } from './runtime';
export function useResource<T>(path: string) {
  const [state, setState] = useState<{ data?: T; error: boolean; loading: boolean }>({ error: false, loading: true });
  const [revision, setRevision] = useState(0);
  const retry = useCallback(() => setRevision(value => value + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    setState(previous => ({ ...previous, error: false, loading: true }));
    void api.request<T>(path, { public: true, signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setState({ data, error: false, loading: false });
    }).catch(() => { if (!controller.signal.aborted) setState(previous => ({ ...previous, error: true, loading: false })); });
    return () => controller.abort();
  }, [path, revision]);
  return { ...state, retry };
}
