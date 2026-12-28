import { useCallback, useEffect, useRef } from 'react';
import { useApp } from '../app/AppContext';

/**
 * Capture the initiating UI session; late responses must never mutate another account.
 *
 * The returned function keeps the same identity for the life of the component (it reads the
 * session from refs), so callers can list it in hook dependencies without re-running their
 * effects on every render — a new function each render made My Feedback reload its list forever.
 */
export function useActiveSessionGuard() {
  const { authToken, authUser } = useApp();
  const identity = useRef({ token: authToken, userId: authUser?.id });
  const mounted = useRef(false);
  identity.current = { token: authToken, userId: authUser?.id };
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  return useCallback(() => {
    const expected = identity.current;
    return () => mounted.current && expected.token === identity.current.token && expected.userId === identity.current.userId;
  }, []);
}
