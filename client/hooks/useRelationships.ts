import { useEffect, useRef, useState } from 'react';
import type { RelationshipAction, RelationshipSnapshot } from '@shared/social';
import { socialApi } from '../services/socialApi';

const empty: RelationshipSnapshot = { following: [], followers: [], friends: [], blocked: [] };

export function useRelationships(token: string | null) {
  const [state, setState] = useState<{ token: string; value: RelationshipSnapshot }>();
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
        if (active && oldVersion === version.current) setState({ token, value });
      }).catch(() => {});
    };
    refresh();
    const interval = window.setInterval(refresh, 5000);
    window.addEventListener('focus', refresh);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener('focus', refresh);
    };
  }, [token]);

  async function change(id: string, action: RelationshipAction) {
    if (!token || pending.current.size) return false;
    const request = ++version.current;
    pending.current.add(id);
    setBusy(new Set(pending.current));
    try {
      const value = await socialApi.change(token, id, action);
      if (currentToken.current !== token || request !== version.current) return false;
      setState({ token, value });
      return true;
    } finally {
      pending.current.delete(id);
      setBusy(new Set(pending.current));
    }
  }

  return { relationships: state?.token === token ? state.value : empty, busy, change };
}
