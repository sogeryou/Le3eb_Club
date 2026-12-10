import { useEffect, useRef, useState } from 'react';
import type { RelationshipAction, RelationshipSnapshot } from '@shared/social';
import { socialApi } from '../services/socialApi';

const empty: RelationshipSnapshot = { following: [], followers: [], friends: [], blocked: [] };

export function useRelationships(token: string | null) {
  const [state, setState] = useState<{ token: string; value: RelationshipSnapshot }>();
  const [failedToken, setFailedToken] = useState<string>();
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const version = useRef(0);
  const pending = useRef(new Set<string>());
  const currentToken = useRef(token);
  currentToken.current = token;

  useEffect(() => {
    if (!token) return;
    let active = true;
    const refresh = () => {
      if (pending.current.size) return;
      const oldVersion = version.current;
      void socialApi.relationships(token).then(value => {
        if (!active || oldVersion !== version.current) return;
        setState({ token, value });
        setFailedToken(undefined);
      }).catch(() => {
        if (active && oldVersion === version.current) setFailedToken(token);
      });
    };
    refresh();
    const interval = window.setInterval(refresh, 5000);
    window.addEventListener('focus', refresh);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener('focus', refresh);
    };
  }, [token, revision]);

  async function change(id: string, action: RelationshipAction) {
    if (!token || pending.current.size) return false;
    const request = ++version.current;
    pending.current.add(id);
    setBusy(new Set(pending.current));
    try {
      const value = await socialApi.change(token, id, action);
      if (currentToken.current !== token || request !== version.current) return false;
      setState({ token, value });
      setFailedToken(undefined);
      return true;
    } finally {
      pending.current.delete(id);
      setBusy(new Set(pending.current));
    }
  }

  const loaded = state?.token === token;
  return {
    relationships: loaded ? state.value : empty,
    relationshipStatus: loaded ? 'ready' : failedToken === token ? 'error' : 'loading',
    retryRelationships: () => setRevision(value => value + 1),
    busy, change,
  } as const;
}
