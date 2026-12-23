import { useCallback, useEffect, useRef, useState } from 'react';
import type { PublicMoneyPolicy } from '@shared/money';
import { businessApi } from '../services/businessApi';

/** The money policy plus a way to read it again, for when the server says the quote changed. */
export function useMoneyPolicyState() {
  const [policy, setPolicy] = useState<PublicMoneyPolicy | null>(null);
  const active = useRef(true);
  const refresh = useCallback(async () => {
    try {
      const value = await businessApi.getMoneyPolicy();
      if (active.current) setPolicy(value);
      return value;
    } catch {
      return null;
    }
  }, []);
  useEffect(() => {
    active.current = true;
    void refresh();
    return () => { active.current = false; };
  }, [refresh]);
  return { policy, refresh };
}

export function useMoneyPolicy() {
  return useMoneyPolicyState().policy;
}
